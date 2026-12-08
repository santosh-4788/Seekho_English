using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using EnglishLearning.Application;
using EnglishLearning.Application.Learning;

namespace EnglishLearning.Tests;

/// <summary>My Learning Journey on the server: same rules as the GitHub version (frontend/src/local/journey.test.ts).</summary>
public class JourneyTests : IDisposable
{
    private readonly TestHost _host = new();
    public void Dispose() => _host.Dispose();

    private async Task<Device> Learner(string name)
    {
        await _host.CreateUserAsync(name);
        var d = _host.NewDevice();
        await d.LoginAsync(name, "Learner123");
        return d;
    }

    private static List<JourneyCardDto> Cards(JourneyOverviewDto o) => o.Levels.SelectMany(l => l.Chapters.SelectMany(c => c.Sessions)).ToList();

    [Fact]
    public void Bundled_content_is_complete_and_numbered_in_order()
    {
        var c = JourneyContent.Build(new Dictionary<int, string>());
        Assert.Equal(80, c.PassMark);
        Assert.Equal(Enumerable.Range(1, 8), c.Levels.Select(l => l.Level));
        Assert.Equal(Enumerable.Range(1, c.Entries.Count), c.Entries.Select(e => e.Session.Number));
        Assert.All(c.Entries, e => Assert.Equal($"s{e.Session.Number:000}", e.Session.Id));
        var ready = c.Entries.Where(e => e.Full is not null).ToList();
        Assert.Equal(Enumerable.Range(1, 103).Select(n => $"s{n:000}"), ready.Select(e => e.Session.Id));
        Assert.All(ready, e => Assert.Empty(JourneyContent.SessionProblems(e.Full!)));
    }

    [Fact]
    public async Task Sessions_unlock_in_order_after_an_80_percent_pass_and_progress_is_per_learner()
    {
        var a = await Learner("anita");
        var o = await a.GetJsonAsync<JourneyOverviewDto>("/api/journey");
        Assert.Equal("s001", o.Current!.Id);
        Assert.Equal("locked", Cards(o)[1].Status);
        Assert.Equal("locked", Cards(o)[^1].Status);
        Assert.Equal(HttpStatusCode.Forbidden, (await a.GetAsync("/api/journey/sessions/s002")).StatusCode);

        var view = await a.GetJsonAsync<JsonElement>("/api/journey/sessions/s001");
        var test = view.GetProperty("session").GetProperty("test").EnumerateArray().Select(q => (Answer: q.GetProperty("answer").GetInt32(), Count: q.GetProperty("options").GetArrayLength())).ToList();
        var right = test.Select(q => (int?)q.Answer).ToList();
        var wrong = test.Select(q => (int?)((q.Answer + 1) % q.Count)).ToList();

        Assert.Equal(HttpStatusCode.Conflict, (await a.PostAsync("/api/journey/sessions/s001/attempt", new { answers = right })).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await a.PostAsync("/api/journey/sessions/s001/learned", new { })).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await a.PostAsync("/api/journey/sessions/s001/attempt", new { answers = right })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await a.PostAsync("/api/journey/sessions/s001/practice", new { correct = 5, total = 2 })).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await a.PostAsync("/api/journey/sessions/s001/practice", new { correct = 2, total = 3 })).StatusCode);

        var fail = await (await a.PostAsync("/api/journey/sessions/s001/attempt", new { answers = wrong })).Content.ReadFromJsonAsync<JourneyAttemptResultDto>(TestHost.Json);
        Assert.False(fail!.Passed);
        Assert.Equal(test.Count, fail.Attempt.Wrong.Count);
        o = await a.GetJsonAsync<JourneyOverviewDto>("/api/journey");
        Assert.True(Cards(o)[0].MarkedRevision);
        Assert.Equal("locked", Cards(o)[1].Status);

        var needed = (int)Math.Ceiling(0.8 * test.Count);
        var under = right.Select((x, i) => i < needed - 1 ? x : wrong[i]).ToList();
        Assert.False((await (await a.PostAsync("/api/journey/sessions/s001/attempt", new { answers = under })).Content.ReadFromJsonAsync<JourneyAttemptResultDto>(TestHost.Json))!.Passed);
        var enough = right.Select((x, i) => i < needed ? x : wrong[i]).ToList();
        var pass = await (await a.PostAsync("/api/journey/sessions/s001/attempt", new { answers = enough })).Content.ReadFromJsonAsync<JourneyAttemptResultDto>(TestHost.Json);
        Assert.True(pass!.Passed);
        Assert.Equal("s002", pass.Next!.Id);

        o = await a.GetJsonAsync<JourneyOverviewDto>("/api/journey");
        Assert.Equal("completed", Cards(o)[0].Status);
        Assert.Equal(3, Cards(o)[0].Attempts);
        Assert.False(Cards(o)[0].MarkedRevision);
        Assert.Equal("s002", o.Current!.Id);
        var s2 = await a.GetJsonAsync<JsonElement>("/api/journey/sessions/s002");
        Assert.Equal(1, s2.GetProperty("recap").GetProperty("number").GetInt32());
        Assert.Equal(HttpStatusCode.OK, (await a.GetAsync("/api/journey/sessions/s001")).StatusCode);

        var dash = await a.GetJsonAsync<DashboardDto>("/api/dashboard");
        Assert.Equal(15, dash.TotalXp);
        Assert.Equal("s002", dash.Journey!.Current!.Id);
        Assert.Equal(0, dash.CompletedLessons);   // journey sessions do not change the existing lesson count

        // Another learner starts at the beginning; learners cannot use the admin endpoints.
        var b = await Learner("ravi");
        Assert.Equal("s001", (await b.GetJsonAsync<JourneyOverviewDto>("/api/journey")).Current!.Id);
        Assert.Equal(HttpStatusCode.Forbidden, (await b.GetAsync("/api/admin/journey/progress")).StatusCode);
    }

    [Fact]
    public async Task Admin_sets_the_rules_sees_progress_and_edits_content_safely()
    {
        var admin = await _host.AdminAsync();
        var l = await Learner("meena");
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsync("/api/admin/journey/settings", new { passMark = 120 })).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await admin.PutAsync("/api/admin/journey/settings", new { passMark = 70, requirePractice = false, unlockAll = true })).StatusCode);
        var o = await l.GetJsonAsync<JourneyOverviewDto>("/api/journey");
        Assert.Equal(70, o.PassMark);
        Assert.Equal(HttpStatusCode.OK, (await l.GetAsync("/api/journey/sessions/s005")).StatusCode);
        Assert.Contains(await admin.GetJsonAsync<List<JourneyUserProgressDto>>("/api/admin/journey/progress"), p => p.DisplayName == "meena" && p.Completed == 0);

        var doc = await admin.GetJsonAsync<JsonObject>("/api/admin/journey/content/1");
        var bad = doc.DeepClone().AsObject();
        bad["chapters"]![0]!["sessions"]![0]!["test"]![0]!["answer"] = 99;
        var res = await admin.PutAsync("/api/admin/journey/content/1", bad);
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
        Assert.Contains("problems", await res.Content.ReadAsStringAsync());
        var good = doc.DeepClone().AsObject();
        good["chapters"]![0]!["sessions"]![0]!["title"] = "Welcome to English";
        Assert.Equal(HttpStatusCode.NoContent, (await admin.PutAsync("/api/admin/journey/content/1", good)).StatusCode);
        Assert.Equal("Welcome to English", Cards(await l.GetJsonAsync<JourneyOverviewDto>("/api/journey"))[0].Title);
        Assert.Equal("device", (await admin.GetJsonAsync<List<JourneyLevelInfoDto>>("/api/admin/journey/content"))[0].Source);
        Assert.Equal(HttpStatusCode.NoContent, (await admin.Http.DeleteAsync("/api/admin/journey/content/1")).StatusCode);
        Assert.NotEqual("Welcome to English", Cards(await l.GetJsonAsync<JourneyOverviewDto>("/api/journey"))[0].Title);
    }
}
