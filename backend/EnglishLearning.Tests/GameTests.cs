using System.Net;
using EnglishLearning.Application;
using EnglishLearning.Application.Games;

namespace EnglishLearning.Tests;

public class GameTests : IDisposable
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

    private static object Score(string game, int level, int correct, int total, int? score = null, string? context = null, DateTime? at = null) => new
    {
        operationId = Guid.NewGuid(), type = "game.score", clientTime = at ?? DateTime.UtcNow,
        payload = new { id = Guid.NewGuid(), game, level, score = score ?? correct * 10, maxScore = total * 10, correct, total, durationSeconds = 60, context },
    };

    [Fact]
    public void Stars_and_levels_follow_the_rules()
    {
        Assert.Equal(3, GameCatalog.Stars(9, 10));
        Assert.Equal(2, GameCatalog.Stars(7, 10));
        Assert.Equal(1, GameCatalog.Stars(4, 10));
        Assert.Equal(0, GameCatalog.Stars(3, 10));
        Assert.Equal(20, GameCatalog.All.Count(g => g.Number <= 20));
        Assert.Equal(GameCatalog.All.Length, GameCatalog.All.Select(g => g.Slug).Distinct().Count());
    }

    [Fact]
    public async Task Every_game_gets_content_for_every_level()
    {
        var d = await Learner("gamer");
        foreach (var g in GameCatalog.All)
            for (var level = 1; level <= g.MaxLevel; level++)
            {
                var data = await d.GetJsonAsync<GameDataDto>($"/api/games/{g.Slug}/data?level={level}");
                var items = data.Words.Count + data.Questions.Count + data.Pictures.Count + data.Stories.Count;
                Assert.True(items >= (g.Feeds == "stories" ? 3 : 5), $"{g.Slug} level {level} has only {items} items");
                switch (g.Feeds)
                {
                    case "synant": Assert.All(data.Words, w => Assert.True(w.Synonyms.Count + w.Antonyms.Count > 0)); break;
                    case "missing": Assert.All(data.Words, w => Assert.Contains(w.Word, w.Example!, StringComparison.OrdinalIgnoreCase)); break;
                    case "mistake": Assert.All(data.Questions, q => Assert.Equal(Domain.Enums.QuestionType.FindMistake, q.Type)); break;
                }
            }
        // the daily challenge is the same for everyone today
        var other = await Learner("gamer2");
        var a = await d.GetJsonAsync<GameDataDto>("/api/games/daily-english-challenge/data?level=2");
        var b = await other.GetJsonAsync<GameDataDto>("/api/games/daily-english-challenge/data?level=2");
        Assert.Equal(a.Questions.Select(q => q.Key), b.Questions.Select(q => q.Key));
        Assert.Equal(HttpStatusCode.NotFound, (await d.GetAsync("/api/games/no-such-game/data")).StatusCode);
    }

    [Fact]
    public async Task Scores_are_checked_unlock_levels_award_xp_and_achievements()
    {
        var d = await Learner("asha");
        var res = await d.PushAsync(
            Score("word-scramble", 1, 9, 10),                // 3 stars → unlocks level 2
            Score("word-scramble", 2, 5, 10),                // 1 star → level 3 stays locked
            Score("word-scramble", 9, 5, 10),                // invalid level
            Score("word-scramble", 1, 11, 10),               // more correct than total
            Score("word-scramble", 1, 5, 10, score: 999),    // score above max
            Score("no-such-game", 1, 1, 1));
        Assert.Equal(["applied", "applied", "rejected", "rejected", "rejected", "rejected"], res.Results.Select(r => r.Outcome.ToString().ToLowerInvariant()));

        var o = await d.GetJsonAsync<GamesOverviewDto>("/api/games");
        var scramble = o.Games.Single(g => g.Slug == "word-scramble");
        Assert.Equal(2, scramble.UnlockedLevel);
        Assert.Equal(3, scramble.Levels[0].BestStars);
        Assert.Equal(2, o.TotalPlays);
        Assert.NotNull(o.Achievements.Single(a => a.Key == "first-game").EarnedAt);
        Assert.NotNull(o.Achievements.Single(a => a.Key == "perfect-round").EarnedAt);
        Assert.Null(o.Achievements.Single(a => a.Key == "ten-games").EarnedAt);
        Assert.Equal((2 + 3) + (2 + 1), (await d.GetJsonAsync<DashboardDto>("/api/dashboard")).TotalXp);

        // game XP is capped per day
        await d.PushAsync(Enumerable.Range(0, 12).Select(_ => Score("memory-cards", 1, 10, 10)).ToArray());
        Assert.Equal(GameCatalog.DailyGameXpCap, (await d.GetJsonAsync<DashboardDto>("/api/dashboard")).TotalXp);
    }

    [Fact]
    public async Task Daily_challenge_streak_achievement_counts_consecutive_days()
    {
        var d = await Learner("ravi");
        var now = DateTime.UtcNow;
        await d.PushAsync(Score("daily-english-challenge", 1, 8, 10, at: now.AddDays(-2)), Score("daily-english-challenge", 1, 8, 10, at: now.AddDays(-1)), Score("daily-english-challenge", 1, 8, 10, at: now));
        var a = await d.GetJsonAsync<List<AchievementDto>>("/api/achievements");
        Assert.NotNull(a.Single(x => x.Key == "daily-three").EarnedAt);
        Assert.Null(a.Single(x => x.Key == "daily-seven").EarnedAt);
    }

    [Fact]
    public async Task Kids_zone_tracks_stars_missions_and_the_parent_sees_a_report()
    {
        var child = await Learner("munni", "Child");
        var content = await child.GetJsonAsync<KidsContentDto>("/api/kids/content");
        Assert.Equal(14, content.Themes.Count);
        Assert.True(content.Stories.Count >= 6);
        Assert.Equal("Mitthu", content.Mascot.Name);

        var before = await child.GetJsonAsync<KidsTodayDto>("/api/kids/today");
        Assert.Equal(3, before.Missions.Count);
        Assert.All(before.Missions, m => Assert.False(m.Done));

        // play every kind of kids activity once with full marks
        await child.PushAsync(
            Score("kids-cards", 1, 10, 10, context: "animals"), Score("kids-picture-quiz", 1, 5, 5), Score("kids-matching", 1, 6, 6),
            Score("kids-drag-drop", 1, 4, 4), Score("kids-story", 1, 3, 3, context: content.Stories[0].Slug));
        var after = await child.GetJsonAsync<KidsTodayDto>("/api/kids/today");
        Assert.Equal(15, after.TotalStars);
        Assert.All(after.Missions, m => Assert.True(m.Done, m.Key));
        Assert.Contains("animals", after.LearnedThemes);
        Assert.Contains(content.Stories[0].Slug, after.FinishedStories);
        Assert.Equal(content.Stickers.Count(s => s.Stars <= 15), after.UnlockedStickers.Count);

        // parent report: only for the linked parent
        var (parentId, _) = await _host.CreateUserAsync("papa", "Parent");
        var admin = await _host.AdminAsync();
        var users = await admin.GetJsonAsync<List<AdminUser>>("/api/admin/users");
        var childId = users.Single(u => u.UserName == "munni").Id;
        (await admin.PostAsync("/api/admin/parent-links", new { parentUserId = parentId, childUserId = childId })).EnsureSuccessStatusCode();
        var parent = _host.NewDevice();
        await parent.LoginAsync("papa", "Learner123");
        var report = await parent.GetJsonAsync<ChildReportDto>($"/api/parent/children/{childId}/report");
        Assert.Equal(15, report.TotalStars);
        Assert.Equal(15, report.StarsLast7Days[^1]);
        Assert.Equal(1, report.MissionDaysLast14);
        Assert.Contains("Animals", report.LearnedThemes);
        Assert.Equal(5, report.Games.Count);
        Assert.Contains(report.Achievements, a => a.Key == "first-star");

        var stranger = await Learner("stranger", "Parent");
        Assert.Equal(HttpStatusCode.NotFound, (await stranger.GetAsync($"/api/parent/children/{childId}/report")).StatusCode);
    }

    private sealed record AdminUser(Guid Id, string UserName);
}
