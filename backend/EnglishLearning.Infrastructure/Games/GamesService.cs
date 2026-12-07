using System.Text.Json;
using EnglishLearning.Application;
using EnglishLearning.Application.Content;
using EnglishLearning.Application.Games;
using EnglishLearning.Application.Learning;
using EnglishLearning.Domain.Entities;
using EnglishLearning.Domain.Enums;
using EnglishLearning.Infrastructure.Data;
using EnglishLearning.Infrastructure.Practice;
using EnglishLearning.Infrastructure.Services;
using Microsoft.EntityFrameworkCore;

namespace EnglishLearning.Infrastructure.Games;

/// <summary>Games (spec §21) and Kids Zone (§20): content for rounds, checked scores, levels, stars, achievements, missions.</summary>
public class GamesService(AppDbContext db, ActivityService activity, QuizService quizzes)
{
    private static KidsContentDto? _kids;

    /// <summary>Kids content is read from the bundle (no table needed).</summary>
    public static KidsContentDto Kids() => _kids ??=
        BundledContent.Load().FirstOrDefault(f => f.Name == "content/kids/kids.json") is { } f
            ? JsonSerializer.Deserialize<KidsContentDto>(f.Text, ContentJson.Options)!
            : new KidsContentDto(new KidMascotDto("Mitthu", "मिट्ठू", "parrot", [], [], []), [], [], []);

    public async Task SeedCatalogAsync(CancellationToken ct)
    {
        var existing = await db.LearningGames.ToDictionaryAsync(g => g.Slug, ct);
        foreach (var g in GameCatalog.All)
        {
            if (!existing.TryGetValue(g.Slug, out var row)) { row = new LearningGame { Slug = g.Slug }; db.LearningGames.Add(row); }
            (row.Number, row.Title, row.HindiTitle, row.Audience, row.MaxLevel) = (g.Number, g.Title, g.HindiTitle, g.Audience, g.MaxLevel);
        }
        await db.SaveChangesAsync(ct);
    }

    // =====================================================================================================
    // Overview: catalogue + this learner's progress
    // =====================================================================================================

    public async Task<GamesOverviewDto> OverviewAsync(Guid userId, CancellationToken ct)
    {
        var active = (await db.LearningGames.AsNoTracking().Where(g => g.IsActive).Select(g => g.Slug).ToListAsync(ct)).ToHashSet();
        var scores = await db.GameScores.AsNoTracking().Where(s => s.UserId == userId).ToListAsync(ct);
        var games = GameCatalog.All.Where(g => active.Contains(g.Slug)).Select(g =>
        {
            var mine = scores.Where(s => s.GameSlug == g.Slug).ToList();
            var levels = Enumerable.Range(1, g.MaxLevel).Select(l =>
            {
                var at = mine.Where(s => s.Level == l).ToList();
                return new GameLevelProgressDto(l, at.Count == 0 ? 0 : at.Max(s => s.Score), at.Count == 0 ? 0 : at.Max(s => s.Stars), at.Count);
            }).ToList();
            return new GameInfoDto(g.Slug, g.Number, g.Title, g.HindiTitle, g.Description, g.Engine, g.Audience, g.MaxLevel, Unlocked(levels, g.MaxLevel), mine.Count, levels);
        }).ToList();
        var recent = scores.OrderByDescending(s => s.PlayedAt).Take(20)
            .Select(s => new GameHistoryItemDto(s.Id, s.GameSlug, GameCatalog.Find(s.GameSlug)?.Title ?? s.GameSlug, s.Level, s.Score, s.Stars, s.Correct, s.Total, s.DurationSeconds, s.PlayedAt)).ToList();
        return new GamesOverviewDto(games, await AchievementsAsync(userId, ct), recent, scores.Count);
    }

    private static int Unlocked(IReadOnlyList<GameLevelProgressDto> levels, int max)
    {
        var unlocked = 1;
        while (unlocked < max && levels[unlocked - 1].BestStars >= GameCatalog.StarsToUnlock) unlocked++;
        return unlocked;
    }

    public async Task<IReadOnlyList<AchievementDto>> AchievementsAsync(Guid userId, CancellationToken ct)
    {
        var earned = await db.UserAchievements.AsNoTracking().Where(a => a.UserId == userId).ToDictionaryAsync(a => a.AchievementKey, a => a.EarnedAt, ct);
        return AchievementCatalog.All.Select(a => new AchievementDto(a.Key, a.Emoji, a.Title, a.HindiTitle, a.Description, earned.TryGetValue(a.Key, out var t) ? t : null)).ToList();
    }

    // =====================================================================================================
    // Round content
    // =====================================================================================================

    public async Task<GameDataDto?> DataAsync(Guid userId, string slug, int level, string? theme, CancellationToken ct)
    {
        var g = GameCatalog.Find(slug);
        if (g is null) return null;
        level = Math.Clamp(level, 1, g.MaxLevel);
        var (from, to) = GameCatalog.Band(level);
        var today = await quizzes.TodayAsync(userId, ct);
        // The daily challenge is the same for everyone on a given day; other games vary every time.
        var seed = g.Feeds == "daily" ? QuizService.Seed($"{today}|daily-challenge|{level}") : Random.Shared.Next();
        var rng = new Random(seed);
        List<GameWordDto> words = [];
        List<QuestionDto> questions = [];
        List<GamePictureDto> pictures = [];
        List<KidStoryDto> stories = [];

        switch (g.Feeds)
        {
            case "words": case "missing": case "synant":
                words = await WordsAsync(from, to, g.Feeds, rng, ct);
                break;
            case "pictures":
                var playable = Kids().Themes.Where(t => t.PictureGames).ToList();   // learn-only themes (states, cities, days) have no distinct pictures
                var themes = playable.Where(t => theme is null || t.Slug == theme).ToList();
                if (themes.Count == 0) themes = playable;
                pictures = themes.SelectMany(t => t.Items.Select(i => new GamePictureDto(i.Word, i.Emoji, i.Hindi, i.Sentence, t.Slug)))
                    .Where(p => theme is not null || p.Theme != "alphabet").OrderBy(_ => rng.Next())
                    .DistinctBy(p => p.Emoji)   // one item per picture: some items share a look-alike emoji
                    .Take(40).ToList();
                break;
            case "stories":
                var ages = level == 1 ? "4-7" : "8-12";
                stories = Kids().Stories.Where(s => slug == "kids-story" || s.Ages == ages || s.Ages == "4-12").OrderBy(_ => rng.Next()).ToList();
                break;
            default:
                questions = await QuestionsAsync(g.Feeds, from, to, seed, ct);
                break;
        }
        return new GameDataDto(slug, level, from, to, seed, words, questions, pictures, stories);
    }

    private async Task<List<GameWordDto>> WordsAsync(CefrLevel from, CefrLevel to, string feeds, Random rng, CancellationToken ct)
    {
        var q = db.DictionaryEntries.AsNoTracking().Where(e => (e.Source == ContentSource.Bundled || e.Source == ContentSource.Admin) && e.HindiMeaning != null);
        var rows = await q.Include(e => e.Examples).Include(e => e.Synonyms).Include(e => e.Antonyms).AsSplitQuery().ToListAsync(ct);
        IEnumerable<DictionaryEntry> pool = rows.Where(e => e.Level >= from && e.Level <= to);
        if (pool.Count() < 12) pool = rows;   // small bands fall back to every curated word
        if (feeds == "synant") pool = pool.Where(e => e.Synonyms.Count > 0 || e.Antonyms.Count > 0);
        if (feeds == "missing") pool = pool.Where(e => e.Examples.Any(x => x.English.Contains(e.Headword, StringComparison.OrdinalIgnoreCase)));
        return pool.Where(e => e.Headword.All(c => char.IsLetter(c) || c == '-'))   // single words only (good for letter games)
            .OrderBy(_ => rng.Next()).Take(40)
            .Select(e => new GameWordDto(e.Headword, e.HindiMeaning, e.Definition,
                e.Examples.OrderBy(x => x.Order).Select(x => x.English).FirstOrDefault(x => x.Contains(e.Headword, StringComparison.OrdinalIgnoreCase)) ?? e.Examples.FirstOrDefault()?.English,
                e.Synonyms.Select(s => s.Word).ToList(), e.Antonyms.Select(a => a.Word).ToList(), e.PartOfSpeech)).ToList();
    }

    private async Task<List<QuestionDto>> QuestionsAsync(string feeds, CefrLevel from, CefrLevel to, int seed, CancellationToken ct)
    {
        var mid = (CefrLevel)(((int)from + (int)to) / 2);
        QuizService.Pick pick = feeds switch
        {
            "grammar" => new([QuestionType.Mcq, QuestionType.TrueFalse], mid, 1, null, 30, seed, TopicPrefix: "grammar/"),
            "vocabulary" => new([QuestionType.Mcq], mid, 1, null, 60, seed, Topics: ["vocabulary"]),
            "fill" => new([QuestionType.FillBlank], mid, 1, null, 30, seed),
            "complete" => new([QuestionType.FillBlank], mid, 1, null, 30, seed),
            "mistake" => new([QuestionType.FindMistake], mid, 2, null, 20, seed),
            "rearrange" => new([QuestionType.Rearrange], mid, 2, null, 15, seed),
            "formation" => new([QuestionType.TranslateHiEn], mid, 2, null, 30, seed),
            "listening" => new([QuestionType.Dictation], mid, 2, null, 20, seed),
            _ => new(QuizService.AutoTypes.Where(t => t is not (QuestionType.Dictation or QuestionType.TranslateHiEn)).ToArray(), mid, 1, null, 10, seed),   // daily
        };
        var keys = await quizzes.PickAsync(pick, ct);
        var rows = await quizzes.LoadAsync(keys, ct);
        var list = rows.Select(q => QuestionBank.ToDto(q, null)).ToList();
        // Sentence formation needs short answers so the word tiles stay manageable.
        if (feeds == "formation") list = list.Where(q => q.Answer.Split(' ').Length <= 10).Take(12).ToList();
        return list;
    }

    // =====================================================================================================
    // Scores (sync op "game.score")
    // =====================================================================================================

    public record ScorePayload(Guid Id, string? Game, int Level, int Score, int MaxScore, int Correct, int Total, int? DurationSeconds, string? Context);

    public async Task<string?> RecordAsync(Guid userId, Guid operationId, ScorePayload p, DateTime clientTime, CancellationToken ct)
    {
        var g = GameCatalog.Find(p.Game ?? "") ?? throw new SyncValidationException("unknown game");
        if (p.Id == Guid.Empty) throw new SyncValidationException("id is required");
        if (p.Level < 1 || p.Level > g.MaxLevel) throw new SyncValidationException("level out of range");
        if (p.Total is < 1 or > 200 || p.Correct < 0 || p.Correct > p.Total) throw new SyncValidationException("correct/total out of range");
        if (p.MaxScore < 1 || p.MaxScore > g.ScoreCap || p.Score < 0 || p.Score > p.MaxScore) throw new SyncValidationException("score out of range");
        if (p.DurationSeconds is < 0 or > 7200) throw new SyncValidationException("duration out of range");
        if (await db.GameScores.AnyAsync(s => s.Id == p.Id, ct)) return "already recorded";

        var tz = await db.UserProfiles.AsNoTracking().Where(x => x.UserId == userId).Select(x => x.TimeZone).SingleOrDefaultAsync(ct);
        var localDate = DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(clientTime, UserMapper.ResolveTimeZone(tz)));
        var stars = GameCatalog.Stars(p.Correct, p.Total);
        db.GameScores.Add(new GameScore
        {
            Id = p.Id, UserId = userId, GameSlug = g.Slug, Level = p.Level, Score = p.Score, MaxScore = p.MaxScore, Correct = p.Correct, Total = p.Total,
            Stars = stars, DurationSeconds = p.DurationSeconds, Context = p.Context is { Length: > 0 and <= 64 } c && ContentValidator.Slug().IsMatch(c) ? c : null,
            PlayedAt = clientTime, LocalDate = localDate,
        });

        // XP: 2 + stars per round, at most 40 game XP a day.
        var todayXp = await db.UserActivity.Where(a => a.UserId == userId && a.ActivityType == "game.play" && a.LocalDate == localDate).SumAsync(a => (int?)a.XpEarned, ct) ?? 0;
        var xp = Math.Min(XpRules.For("game.play", stars), Math.Max(0, GameCatalog.DailyGameXpCap - todayXp));
        if (xp > 0) await activity.RecordAsync(userId, operationId, "game.play", g.Slug, xp, clientTime, ct);
        await db.SaveChangesAsync(ct);
        await AwardAchievementsAsync(userId, ct);
        return null;
    }

    private async Task AwardAchievementsAsync(Guid userId, CancellationToken ct)
    {
        var have = (await db.UserAchievements.Where(a => a.UserId == userId).Select(a => a.AchievementKey).ToListAsync(ct)).ToHashSet();
        var s = await db.GameScores.AsNoTracking().Where(x => x.UserId == userId).ToListAsync(ct);
        var games = s.Where(x => !GameCatalog.IsKids(x.GameSlug)).ToList();
        var kids = s.Where(x => GameCatalog.IsKids(x.GameSlug) || x.GameSlug == "cartoon-story-quiz").ToList();
        var dailyDays = games.Where(x => x.GameSlug == "daily-english-challenge").Select(x => x.LocalDate).Distinct().OrderBy(d => d).ToList();
        int Streak() { int best = 0, run = 0; DateOnly? prev = null; foreach (var d in dailyDays) { run = prev is { } p && d == p.AddDays(1) ? run + 1 : 1; best = Math.Max(best, run); prev = d; } return best; }
        var themes = Kids().Themes.Select(t => t.Slug).ToHashSet();

        var rules = new Dictionary<string, bool>
        {
            ["first-game"] = games.Count >= 1,
            ["ten-games"] = games.Count >= 10,
            ["fifty-games"] = games.Count >= 50,
            ["perfect-round"] = s.Any(x => x.Stars == 3),
            ["five-perfect"] = s.Count(x => x.Stars == 3) >= 5,
            ["game-explorer"] = games.Select(x => x.GameSlug).Distinct().Count() >= 10,
            ["all-twenty"] = games.Select(x => x.GameSlug).Distinct().Count() >= 20,
            ["level-five"] = games.Any(x => x.Level == 5 && x.Stars >= 2),
            ["speedster"] = games.Any(x => x.GameSlug == "vocabulary-speed-test" && x.Correct >= 20),
            ["treasure-hunter"] = games.Any(x => x.GameSlug == "grammar-treasure-hunt" && x.Correct == x.Total),
            ["daily-three"] = Streak() >= 3,
            ["daily-seven"] = Streak() >= 7,
            ["first-star"] = kids.Sum(x => x.Stars) >= 1,
            ["stars-50"] = kids.Sum(x => x.Stars) >= 50,
            ["stars-200"] = kids.Sum(x => x.Stars) >= 200,
            ["story-lover"] = s.Where(x => x.GameSlug is "kids-story" or "cartoon-story-quiz" && x.Context != null).Select(x => x.Context).Distinct().Count() >= 5,
            ["all-themes"] = themes.Count > 0 && themes.IsSubsetOf(s.Where(x => x.GameSlug == "kids-cards" && x.Context != null).Select(x => x.Context!)),
        };
        foreach (var (key, ok) in rules)
            if (ok && !have.Contains(key)) db.UserAchievements.Add(new UserAchievement { UserId = userId, AchievementKey = key });
        await db.SaveChangesAsync(ct);
    }

    // =====================================================================================================
    // Kids Zone: stars, stickers, daily missions
    // =====================================================================================================

    private record MissionTemplate(string Key, string Title, string HindiTitle, string Emoji, string Link, int Target, Func<List<GameScore>, int> Count);
    private static readonly MissionTemplate[] Missions =
    [
        new("learn-pictures", "Learn a picture theme", "एक चित्र-विषय सीखो", "🖼️", "/kids", 1, t => t.Count(x => x.GameSlug == "kids-cards")),
        new("picture-quiz", "Play a picture quiz", "चित्र क्विज़ खेलो", "❓", "/kids/play/kids-picture-quiz", 1, t => t.Count(x => x.GameSlug == "kids-picture-quiz")),
        new("matching", "Play the matching game", "जोड़ी मिलाओ खेलो", "🧩", "/kids/play/kids-matching", 1, t => t.Count(x => x.GameSlug == "kids-matching")),
        new("drag-drop", "Drag words to pictures", "शब्दों को चित्रों पर रखो", "✋", "/kids/play/kids-drag-drop", 1, t => t.Count(x => x.GameSlug == "kids-drag-drop")),
        new("story", "Listen to a story", "एक कहानी सुनो", "📖", "/kids/stories", 1, t => t.Count(x => x.GameSlug == "kids-story")),
        new("stars-5", "Earn 5 stars today", "आज 5 सितारे कमाओ", "⭐", "/kids", 5, t => t.Sum(x => x.Stars)),
        new("two-games", "Play 2 games", "2 खेल खेलो", "🎮", "/kids", 2, t => t.Count),
    ];

    public async Task<KidsTodayDto> KidsTodayAsync(Guid userId, CancellationToken ct)
    {
        var today = await quizzes.TodayAsync(userId, ct);
        var kidsScores = await db.GameScores.AsNoTracking().Where(s => s.UserId == userId && (s.GameSlug.StartsWith("kids-") || s.GameSlug == "cartoon-story-quiz")).ToListAsync(ct);
        var todays = kidsScores.Where(s => s.LocalDate == today).ToList();
        var rng = new Random(QuizService.Seed($"{userId}|missions|{today}"));
        var picked = Missions.OrderBy(_ => rng.Next()).Take(3).OrderBy(m => Array.IndexOf(Missions, m)).ToList();
        var total = kidsScores.Sum(s => s.Stars);
        return new KidsTodayDto(today.ToString("yyyy-MM-dd"), total, todays.Sum(s => s.Stars),
            picked.Select(m => { var n = m.Count(todays); return new KidMissionDto(m.Key, m.Title, m.HindiTitle, m.Emoji, m.Link, m.Target, Math.Min(n, m.Target), n >= m.Target); }).ToList(),
            Kids().Stickers.Where(st => st.Stars <= total).Select(st => st.Slug).ToList(),
            kidsScores.Where(s => s.GameSlug == "kids-cards" && s.Context != null).Select(s => s.Context!).Distinct().ToList(),
            kidsScores.Where(s => s.GameSlug == "kids-story" && s.Context != null && s.Stars > 0).Select(s => s.Context!).Distinct().ToList());
    }

    // =====================================================================================================
    // Parent report
    // =====================================================================================================

    public async Task<ChildReportDto?> ReportAsync(Guid parentId, Guid childId, CancellationToken ct)
    {
        var linked = await db.ParentChildAccounts.AsNoTracking().AnyAsync(l => l.ParentUserId == parentId && l.ChildUserId == childId && !l.Child!.IsDisabled, ct);
        if (!linked) return null;
        var name = await db.Users.AsNoTracking().Where(u => u.Id == childId).Select(u => u.DisplayName).SingleAsync(ct);
        var today = await quizzes.TodayAsync(childId, ct);
        var scores = await db.GameScores.AsNoTracking().Where(s => s.UserId == childId).ToListAsync(ct);
        var kidsScores = scores.Where(s => GameCatalog.IsKids(s.GameSlug) || s.GameSlug == "cartoon-story-quiz").ToList();
        var week = Enumerable.Range(0, 7).Select(i => today.AddDays(i - 6)).ToList();
        var since = DateTime.UtcNow.AddDays(-7);
        var quizMinutes = await db.QuizAttempts.AsNoTracking().Where(a => a.UserId == childId && a.CompletedAt >= since && a.DurationSeconds != null).SumAsync(a => (int?)a.DurationSeconds, ct) ?? 0;
        var gameSeconds = scores.Where(s => s.PlayedAt >= since).Sum(s => s.DurationSeconds ?? 0);

        // A "mission day" = every mission of that day completed (recomputed from that day's plays).
        var missionDays = 0;
        for (var i = 0; i < 14; i++)
        {
            var d = today.AddDays(-i);
            var rng = new Random(QuizService.Seed($"{childId}|missions|{d}"));
            var picked = Missions.OrderBy(_ => rng.Next()).Take(3);
            var dayScores = kidsScores.Where(s => s.LocalDate == d).ToList();
            if (dayScores.Count > 0 && picked.All(m => m.Count(dayScores) >= m.Target)) missionDays++;
        }
        var recent = await db.UserActivity.AsNoTracking().Where(a => a.UserId == childId).OrderByDescending(a => a.RecordedAt).Take(15)
            .Select(a => new ActivityDto(a.Id, a.ActivityType, a.Reference, a.XpEarned, a.OccurredAt)).ToListAsync(ct);
        var titles = Kids().Themes.ToDictionary(t => t.Slug, t => t.Title);
        var storyTitles = Kids().Stories.ToDictionary(t => t.Slug, t => t.Title);
        return new ChildReportDto(childId, name, kidsScores.Sum(s => s.Stars), week.Select(d => kidsScores.Where(s => s.LocalDate == d).Sum(s => s.Stars)).ToList(),
            (int)Math.Round((gameSeconds + quizMinutes) / 60.0), missionDays,
            scores.GroupBy(s => s.GameSlug).Select(g => new ReportGameDto(g.Key, GameCatalog.Find(g.Key)?.Title ?? g.Key, g.Count(), g.Max(x => x.Stars), g.Max(x => x.PlayedAt))).OrderByDescending(x => x.LastPlayed).ToList(),
            (await AchievementsAsync(childId, ct)).Where(a => a.EarnedAt != null).ToList(),
            scores.Where(s => s.GameSlug == "kids-cards" && s.Context != null).Select(s => titles.GetValueOrDefault(s.Context!, s.Context!)).Distinct().ToList(),
            scores.Where(s => s.GameSlug == "kids-story" && s.Context != null && s.Stars > 0).Select(s => storyTitles.GetValueOrDefault(s.Context!, s.Context!)).Distinct().ToList(),
            await db.QuizAttempts.CountAsync(a => a.UserId == childId && a.CompletedAt >= since, ct),
            await db.UserProgress.CountAsync(p => p.UserId == childId && p.Status == ProgressStatus.Completed, ct), recent);
    }
}
