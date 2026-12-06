using System.Net;
using System.Net.Http.Json;
using EnglishLearning.Application;
using EnglishLearning.Domain.Enums;

namespace EnglishLearning.Tests;

public class Phase7Tests : IDisposable
{
    private readonly TestHost _host = new();
    public void Dispose() => _host.Dispose();

    private async Task<Device> Learner(string name, string role = "Adult")
    {
        await _host.CreateUserAsync(name, role);
        var d = _host.NewDevice();
        await d.LoginAsync(name, "Learner123");
        return d;
    }

    private static string Right(QuestionDto q) => q.Type switch
    {
        QuestionType.FindMistake => q.Mistake!.Value.ToString(),
        QuestionType.Match => System.Text.Json.JsonSerializer.Serialize(Enumerable.Range(0, q.Pairs.Count)),
        _ => q.Answer,
    };

    [Fact]
    public async Task Fluency_assessment_scores_each_skill_honestly_and_compares_with_last_time()
    {
        var d = await Learner("priya");
        var test = await d.GetJsonAsync<FluencyTestDto>("/api/assessment/fluency/start?level=A2");
        Assert.Equal(["grammar", "vocabulary", "reading", "listening", "writing", "speaking"], test.Sections.Select(s => s.Skill));
        Assert.NotNull(test.Sections.Single(s => s.Skill == "reading").Passage);
        Assert.NotNull(test.Sections.Single(s => s.Skill == "listening").Listening);

        var answers = test.Sections.Where(s => s.Skill is not ("writing" or "speaking")).SelectMany(s => s.Questions).Select(q => new { questionKey = q.Key, response = Right(q) }).Cast<object>().ToList();
        var writingKey = test.Sections.Single(s => s.Skill == "writing").Questions[0].Key;
        var speakingKey = test.Sections.Single(s => s.Skill == "speaking").Questions[0].Key;
        answers.Add(new { questionKey = writingKey, response = string.Join(" ", Enumerable.Repeat("I go to the office by bus every day and I like my work.", 20)) });
        answers.Add(new { questionKey = speakingKey, response = "I typed this instead of speaking.", mode = "text" });
        var res = await d.PostAsync("/api/assessment/fluency", new { level = "A2", answers });
        Assert.True(res.IsSuccessStatusCode, await res.Content.ReadAsStringAsync());
        var r = (await res.Content.ReadFromJsonAsync<FluencyResultDto>(TestHost.Json))!;
        Assert.All(r.Skills.Where(s => s.Skill is "grammar" or "vocabulary" or "reading" or "listening"), s => Assert.Equal(100, s.Score));
        Assert.Equal(100, r.Skills.Single(s => s.Skill == "writing").Score);
        Assert.Null(r.Skills.Single(s => s.Skill == "speaking").Score);   // typed: speaking not assessed
        Assert.Equal(100, r.Overall);
        Assert.Equal(CefrLevel.B1, r.EstimatedLevel);
        Assert.Contains("not an official CEFR", r.Disclaimer);
        Assert.NotNull(r.RecommendedLessons);
        Assert.Equal(3, r.RecommendedLessons!.Count);                                   // next unfinished lessons at the estimated level
        Assert.All(r.RecommendedLessons, l => Assert.StartsWith("/learn/", l.Link));
        Assert.Null(r.Previous);

        var second = (await (await d.PostAsync("/api/assessment/fluency", new { level = "A2", answers = new[] { new { questionKey = test.Sections[0].Questions[0].Key, response = "nonsense" } } })).Content.ReadFromJsonAsync<FluencyResultDto>(TestHost.Json))!;
        Assert.Equal(0, second.Overall);
        Assert.Equal(100, second.Previous!.Overall);
        Assert.Contains("grammar", second.Weak);
        var dash = await d.GetJsonAsync<DashboardDto>("/api/dashboard");
        Assert.Equal(20, dash.TotalXp);   // assessment XP at most once a week
        Assert.Equal(3, dash.RecommendedLessons!.Count);
        Assert.Equal(2, (await d.GetJsonAsync<List<FluencyResultDto>>("/api/assessment/fluency/history")).Count);
    }

    [Fact]
    public async Task Challenge_days_complete_from_real_activity_and_reward_once()
    {
        var d = await Learner("arun");
        Assert.Equal(HttpStatusCode.NoContent, (await d.PostAsync("/api/challenges/challenge-7/enrol", new { })).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await d.PostAsync("/api/challenges/challenge-7/enrol", new { })).StatusCode);
        var p = await d.GetJsonAsync<ProgramDto>("/api/challenges/challenge-7");
        Assert.True(p.Days[0].Unlocked);
        Assert.False(p.Days[1].Unlocked);
        Assert.False(p.Days[0].Done);

        // Day 1 = save 5 words + finish the daily vocabulary section
        var daily = await d.GetJsonAsync<DailyPracticeDto>("/api/practice/daily");
        var vocab = daily.Sections.Single(s => s.Key == "vocabulary");
        var ops = Enumerable.Range(0, 5).Select(i => Device.VocabUpsert(Guid.NewGuid(), $"word{i}", 0, DateTime.UtcNow)).ToList();
        ops.Add(new { operationId = Guid.NewGuid(), type = "quiz.submit", clientTime = DateTime.UtcNow, payload = new { id = Guid.NewGuid(), quizKey = vocab.QuizKey, mode = "daily", responses = vocab.Questions.Select(q => new { questionKey = q.Key, response = q.Answer }).ToList() } });
        await d.PushAsync(ops.ToArray());

        p = await d.GetJsonAsync<ProgramDto>("/api/challenges/challenge-7");
        Assert.True(p.Days[0].Done);
        Assert.Equal(1, p.Summary.DaysDone);
        var xp = (await d.GetJsonAsync<DashboardDto>("/api/dashboard")).TotalXp;
        await d.GetJsonAsync<ProgramDto>("/api/challenges/challenge-7");   // looking again doesn't reward again
        Assert.Equal(xp, (await d.GetJsonAsync<DashboardDto>("/api/dashboard")).TotalXp);

        var overview = await d.GetJsonAsync<GamificationDto>("/api/challenges");
        Assert.Equal(4, overview.Programs.Count);
        Assert.Equal(3, overview.Weekly.Count);
        Assert.Equal(2, overview.Monthly.Count);
        Assert.Contains(overview.Milestones, m => m.Key == "words-25" && !m.Reached);
        Assert.Equal(30, (await d.GetJsonAsync<ProgramDto>("/api/challenges/challenge-30")).Days.Count);
        Assert.Equal(90, (await d.GetJsonAsync<ProgramDto>("/api/challenges/challenge-90")).Days.Count);
        Assert.Equal(HttpStatusCode.NoContent, (await d.PostAsync("/api/challenges/challenge-7/leave", new { })).StatusCode);
    }

    [Fact]
    public async Task Leaderboard_is_opt_in_and_never_for_children()
    {
        var a = await Learner("anil");
        var b = await Learner("bela");
        var child = await Learner("chiku", "Child");
        await a.PushAsync(Device.VocabUpsert(Guid.NewGuid(), "alpha", 0, DateTime.UtcNow));
        Assert.Empty((await a.GetJsonAsync<LeaderboardDto>("/api/leaderboard")).Rows);
        (await a.PutAsync("/api/leaderboard/opt-in", new { optIn = true })).EnsureSuccessStatusCode();
        var board = await b.GetJsonAsync<LeaderboardDto>("/api/leaderboard");
        var row = Assert.Single(board.Rows);
        Assert.Equal("anil", row.DisplayName);
        Assert.False(board.OptedIn);
        Assert.Equal(HttpStatusCode.Forbidden, (await child.PutAsync("/api/leaderboard/opt-in", new { optIn = true })).StatusCode);
        Assert.False((await child.GetJsonAsync<LeaderboardDto>("/api/leaderboard")).CanOptIn);
    }

    [Fact]
    public async Task Certificates_reports_and_admin_statistics_come_from_real_records()
    {
        var d = await Learner("tanvi");
        var cur = await d.GetJsonAsync<CurriculumDto>("/api/curriculum");
        var lessons = cur.Levels[0].Courses.SelectMany(c => c.Lessons).ToList();
        await d.PushAsync(lessons.Select(l => (object)new { operationId = Guid.NewGuid(), type = "lesson.complete", clientTime = DateTime.UtcNow, payload = new { contentKey = $"lesson/{l.Slug}", scorePercent = 90 } }).ToArray());
        var certs = await d.GetJsonAsync<List<CertificateDto>>("/api/certificates");
        var c = Assert.Single(certs);
        Assert.Equal("level-absolute-beginner", c.Key);
        Assert.Equal("tanvi", c.Name);
        Assert.Equal(10, c.Code.Length);

        var week = await d.GetJsonAsync<ReportDto>("/api/reports?period=week");
        Assert.Equal(lessons.Count, week.LessonsCompleted);
        Assert.Equal(lessons.Count * 10, week.Xp);
        Assert.Equal(1, week.ActiveDays);
        var month = await d.GetJsonAsync<ReportDto>("/api/reports?period=month");
        Assert.Equal("month", month.Period);

        Assert.Equal(HttpStatusCode.Forbidden, (await d.GetAsync("/api/admin/stats")).StatusCode);
        var admin = await _host.AdminAsync();
        var stats = await admin.GetJsonAsync<List<AdminUserStatsDto>>("/api/admin/stats");
        Assert.Equal(lessons.Count, stats.Single(s => s.DisplayName == "tanvi").Lessons);
    }
}
