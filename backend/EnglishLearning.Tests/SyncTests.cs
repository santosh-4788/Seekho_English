using EnglishLearning.Application;

namespace EnglishLearning.Tests;

public class SyncTests : IDisposable
{
    private readonly TestHost _host = new();
    public void Dispose() => _host.Dispose();

    private async Task<Device> SignedIn(string user)
    {
        var d = _host.NewDevice();
        await d.LoginAsync(user, "Learner123");
        return d;
    }

    [Fact]
    public async Task Progress_made_on_phone_appears_on_laptop()
    {
        await _host.CreateUserAsync("ravi");
        var phone = await SignedIn("ravi");
        var word = Guid.NewGuid();
        await phone.PushAsync(
            Device.VocabUpsert(word, "diligent", 0, DateTime.UtcNow, hindi: "मेहनती", fav: true),
            new { operationId = Guid.NewGuid(), type = "lesson.complete", clientTime = DateTime.UtcNow, payload = new { contentKey = "grammar/nouns", scorePercent = 80 } },
            new { operationId = Guid.NewGuid(), type = "quiz.complete", clientTime = DateTime.UtcNow, payload = new { id = Guid.NewGuid(), quizKey = "grammar/nouns/q1", topicKey = "grammar/nouns", score = 4, maxScore = 10 } });

        var laptop = await SignedIn("ravi");
        var pull = await laptop.GetJsonAsync<SyncPullResponse>("/api/sync/pull?since=0");
        var v = Assert.Single(pull.Vocabulary);
        Assert.Equal("diligent", v.Term);
        Assert.Equal("मेहनती", v.HindiMeaning);
        Assert.True(v.IsFavourite);
        Assert.Single(pull.Progress);
        Assert.Single(pull.QuizAttempts);

        var dash = await laptop.GetJsonAsync<DashboardDto>("/api/dashboard");
        Assert.Equal(1, dash.VocabularyCount);
        Assert.Equal(1, dash.FavouriteCount);
        Assert.Equal(1, dash.CompletedLessons);
        Assert.Equal(1, dash.QuizzesTaken);
        Assert.Equal(1, dash.CurrentStreak);
        Assert.Equal(2 + 10 + 9, dash.TotalXp);   // vocab 2, lesson 10, quiz 5 + 40/10
        Assert.Contains(dash.WeakTopics, t => t.TopicKey == "grammar/nouns");

        // Incremental pull returns nothing new.
        var again = await laptop.GetJsonAsync<SyncPullResponse>($"/api/sync/pull?since={pull.ServerSeq}");
        Assert.Empty(again.Vocabulary);
    }

    [Fact]
    public async Task Replayed_operations_are_applied_once()
    {
        await _host.CreateUserAsync("asha");
        var d = await SignedIn("asha");
        var op = Device.VocabUpsert(Guid.NewGuid(), "brave", 0, DateTime.UtcNow, opId: Guid.NewGuid());
        var first = await d.PushAsync(op);
        var second = await d.PushAsync(op);   // e.g. the response was lost and the device retried
        Assert.Equal("applied", first.Results[0].Outcome);
        Assert.Equal("duplicate", second.Results[0].Outcome);
        Assert.Equal(2, (await d.GetJsonAsync<DashboardDto>("/api/dashboard")).TotalXp);
    }

    [Fact]
    public async Task Users_never_see_or_modify_each_others_data()
    {
        await _host.CreateUserAsync("alice");
        await _host.CreateUserAsync("bob");
        var alice = await SignedIn("alice");
        var bob = await SignedIn("bob");

        var word = Guid.NewGuid();
        await alice.PushAsync(Device.VocabUpsert(word, "secret", 0, DateTime.UtcNow));

        Assert.Empty((await bob.GetJsonAsync<SyncPullResponse>("/api/sync/pull?since=0")).Vocabulary);
        var attack = await bob.PushAsync(Device.VocabUpsert(word, "hacked", 1, DateTime.UtcNow));
        Assert.Equal("rejected", attack.Results[0].Outcome);
        var del = await bob.PushAsync(new { operationId = Guid.NewGuid(), type = "vocab.delete", clientTime = DateTime.UtcNow, payload = new { id = word, baseVersion = 1 } });

        var mine = await alice.GetJsonAsync<SyncPullResponse>("/api/sync/pull?since=0");
        var v = Assert.Single(mine.Vocabulary);
        Assert.Equal("secret", v.Term);
        Assert.False(v.Deleted);
        Assert.Equal(0, (await bob.GetJsonAsync<DashboardDto>("/api/dashboard")).VocabularyCount);
    }

    [Fact]
    public async Task Concurrent_offline_edits_resolve_to_the_newest_edit()
    {
        await _host.CreateUserAsync("dev");
        var phone = await SignedIn("dev");
        var laptop = await SignedIn("dev");
        var word = Guid.NewGuid();
        var t0 = DateTime.UtcNow.AddMinutes(-10);
        await phone.PushAsync(Device.VocabUpsert(word, "colour", 0, t0));

        // Both devices edit version 1 while offline; the laptop's edit happened later.
        var laptopEdit = Device.VocabUpsert(word, "colour (laptop)", 1, t0.AddMinutes(5));
        var phoneEdit = Device.VocabUpsert(word, "colour (phone)", 1, t0.AddMinutes(2));
        Assert.Equal("applied", (await laptop.PushAsync(laptopEdit)).Results[0].Outcome);
        Assert.Equal("stale", (await phone.PushAsync(phoneEdit)).Results[0].Outcome);

        var v = Assert.Single((await phone.GetJsonAsync<SyncPullResponse>("/api/sync/pull?since=0")).Vocabulary);
        Assert.Equal("colour (laptop)", v.Term);
        Assert.Equal(2, v.Version);
    }

    [Fact]
    public async Task Deletes_propagate_as_tombstones()
    {
        await _host.CreateUserAsync("tom");
        var d = await SignedIn("tom");
        var word = Guid.NewGuid();
        await d.PushAsync(Device.VocabUpsert(word, "temporary", 0, DateTime.UtcNow));
        var r = await d.PushAsync(new { operationId = Guid.NewGuid(), type = "vocab.delete", clientTime = DateTime.UtcNow, payload = new { id = word, baseVersion = 1 } });
        Assert.Equal("applied", r.Results[0].Outcome);
        var v = Assert.Single((await d.GetJsonAsync<SyncPullResponse>("/api/sync/pull?since=0")).Vocabulary);
        Assert.True(v.Deleted);
        Assert.Equal(0, (await d.GetJsonAsync<DashboardDto>("/api/dashboard")).VocabularyCount);
    }

    [Fact]
    public async Task Invalid_operations_are_rejected_without_affecting_others()
    {
        await _host.CreateUserAsync("ivy");
        var d = await SignedIn("ivy");
        var res = await d.PushAsync(
            new { operationId = Guid.NewGuid(), type = "quiz.complete", clientTime = DateTime.UtcNow, payload = new { id = Guid.NewGuid(), quizKey = "q", topicKey = "t", score = 11, maxScore = 10 } },
            new { operationId = Guid.NewGuid(), type = "xp.grant", clientTime = DateTime.UtcNow, payload = new { xp = 100000 } },
            Device.VocabUpsert(Guid.NewGuid(), "valid", 0, DateTime.UtcNow));
        Assert.Equal(["rejected", "rejected", "applied"], res.Results.Select(r => r.Outcome).ToArray());
        Assert.Equal(2, (await d.GetJsonAsync<DashboardDto>("/api/dashboard")).TotalXp);
    }

    [Fact]
    public async Task Practice_progress_keeps_best_score_and_awards_xp_once()
    {
        // The keys the Practice module sends (frontend/src/features/practice/content.ts).
        await _host.CreateUserAsync("asha");
        var d = await SignedIn("asha");
        object Lesson(string key, int? pct) => new { operationId = Guid.NewGuid(), type = "lesson.complete", clientTime = DateTime.UtcNow, payload = new { contentKey = key, scorePercent = pct } };
        var res = await d.PushAsync(
            Lesson("practice/replies/thanks", 50),
            Lesson("practice/replies/thanks", 100),
            Lesson("practice/replies/thanks", 75),
            Lesson("practice/interview/hr-general/tell-me-about-yourself", null),
            new { operationId = Guid.NewGuid(), type = "quiz.complete", clientTime = DateTime.UtcNow, payload = new { id = Guid.NewGuid(), quizKey = "practice/stories/lost-wallet", topicKey = "stories/good-behaviour", score = 3, maxScore = 3 } });
        Assert.All(res.Results, r => Assert.Equal("applied", r.Outcome.ToString().ToLowerInvariant()));

        var pull = await d.GetJsonAsync<SyncPullResponse>("/api/sync/pull?since=0");
        Assert.Equal(100, pull.Progress.Single(p => p.ContentKey == "practice/replies/thanks").BestScorePercent);
        Assert.Equal(2, pull.Progress.Count);
        Assert.Equal(10 + 10 + 15, (await d.GetJsonAsync<DashboardDto>("/api/dashboard")).TotalXp); // two first completions + quiz 5 + 100/10
    }

    [Fact]
    public async Task Lesson_xp_is_awarded_only_on_first_completion()
    {
        await _host.CreateUserAsync("lee");
        var d = await SignedIn("lee");
        object Op() => new { operationId = Guid.NewGuid(), type = "lesson.complete", clientTime = DateTime.UtcNow, payload = new { contentKey = "basics/alphabet" } };
        await d.PushAsync(Op());
        await d.PushAsync(Op());
        Assert.Equal(10, (await d.GetJsonAsync<DashboardDto>("/api/dashboard")).TotalXp);
    }

    [Fact]
    public async Task Placement_test_hides_answers_and_recommends_a_level()
    {
        await _host.CreateUserAsync("pat");
        var d = await SignedIn("pat");
        var raw = await (await d.GetAsync("/api/assessment/placement")).Content.ReadAsStringAsync();
        Assert.DoesNotContain("\"answer\"", raw);
        Assert.DoesNotContain("explanation", raw);

        var questions = await d.GetJsonAsync<List<PlacementQuestionDto>>("/api/assessment/placement");
        Assert.Equal(20, questions.Count);
        var res = await d.PostAsync("/api/assessment/placement", new { answers = new Dictionary<string, int>() });
        res.EnsureSuccessStatusCode();
        var dash = await d.GetJsonAsync<DashboardDto>("/api/dashboard");
        Assert.NotNull(dash.LatestPlacement);
        Assert.Equal(20, dash.TotalXp);
    }
}
