using System.Text.Json;
using EnglishLearning.Application;
using EnglishLearning.Domain.Entities;
using EnglishLearning.Domain.Enums;
using EnglishLearning.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;

namespace EnglishLearning.Infrastructure.Practice;

/// <summary>Daily Practice Center (spec §13): one plan per learner per day, the same on every device.</summary>
public class DailyPracticeService(AppDbContext db, QuizService quizzes)
{
    public record Section(string Key, string Title, string HindiTitle, int Count, QuestionType[] Types, string? Topic = null, string? TopicPrefix = null);

    public static readonly Section[] Sections =
    [
        new("vocabulary", "10 vocabulary words", "10 शब्द", 10, [QuestionType.Mcq], Topic: "vocabulary"),
        new("grammar", "10 grammar questions", "10 व्याकरण प्रश्न", 10, [QuestionType.Mcq, QuestionType.TrueFalse], TopicPrefix: "grammar/"),
        new("fill", "10 fill in the blanks", "10 रिक्त स्थान", 10, [QuestionType.FillBlank]),
        new("correction", "10 sentence corrections", "10 वाक्य सुधार", 10, [QuestionType.Correction, QuestionType.FindMistake]),
        new("hi-en", "5 Hindi → English translations", "5 हिंदी से अंग्रेज़ी अनुवाद", 5, [QuestionType.TranslateHiEn]),
        new("en-hi", "5 English → Hindi translations", "5 अंग्रेज़ी से हिंदी अनुवाद", 5, [QuestionType.TranslateEnHi]),
        new("conversation", "5 conversation questions", "5 बातचीत के प्रश्न", 5, [QuestionType.QuestionAnswer], Topic: "conversation"),
        new("reading", "1 reading passage", "1 पठन अभ्यास", 1, []),
        new("listening", "1 listening exercise", "1 सुनने का अभ्यास", 5, [QuestionType.Dictation]),
        new("writing", "1 writing task", "1 लेखन कार्य", 1, [QuestionType.Writing]),
        new("speaking", "1 speaking task", "1 बोलने का कार्य", 1, [QuestionType.Speaking]),
    ];

    private record Plan(List<PlanSection> Sections);
    private record PlanSection(string Key, List<string> Questions, string? Passage);
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public static string QuizKey(DateOnly date, string section) => $"daily/{date:yyyy-MM-dd}/{section}";

    public async Task<DailyPracticeDto> TodayAsync(Guid userId, Difficulty? difficulty, CancellationToken ct)
    {
        var today = await quizzes.TodayAsync(userId, ct);
        var level = await quizzes.UserLevelAsync(userId, ct);
        var row = await db.DailyPractice.SingleOrDefaultAsync(d => d.UserId == userId && d.LocalDate == today, ct);
        var done = await CompletedAsync(userId, today, ct);

        if (row is null || (difficulty is { } wanted && wanted != row.Difficulty))
        {
            // New plan; sections already finished today keep their questions.
            var chosen = difficulty ?? await LastDifficultyAsync(userId, ct) ?? Difficulty.Medium;
            var old = row is null ? null : JsonSerializer.Deserialize<Plan>(row.PlanJson, Json);
            var plan = await GenerateAsync(userId, today, level, chosen, old, done.Keys.ToHashSet(), ct);
            row ??= db.DailyPractice.Add(new DailyPractice { UserId = userId, LocalDate = today }).Entity;
            row.Difficulty = chosen;
            row.PlanJson = JsonSerializer.Serialize(plan, Json);
            row.UpdatedAt = DateTime.UtcNow;
            try { await db.SaveChangesAsync(ct); }
            catch (DbUpdateException)
            {
                // Another device created today's plan at the same moment: use that one.
                db.ChangeTracker.Clear();
                row = await db.DailyPractice.SingleAsync(d => d.UserId == userId && d.LocalDate == today, ct);
            }
        }

        var p = JsonSerializer.Deserialize<Plan>(row.PlanJson, Json)!;
        var keys = p.Sections.SelectMany(s => s.Questions).ToList();
        var questions = (await quizzes.LoadAsync(keys, ct)).ToDictionary(q => q.Key);
        var passageSlugs = p.Sections.Where(s => s.Passage != null).Select(s => s.Passage!).ToList();
        var passages = await db.ReadingPassages.AsNoTracking().Where(x => passageSlugs.Contains(x.Slug)).ToDictionaryAsync(x => x.Slug, ct);

        var sections = new List<DailySectionDto>();
        foreach (var def in Sections)
        {
            var s = p.Sections.FirstOrDefault(x => x.Key == def.Key);
            var qs = (s?.Questions ?? []).Where(questions.ContainsKey).Select(k => QuestionBank.ToDto(questions[k], s!.Passage)).ToList();
            if (qs.Count == 0) continue;   // nothing in the bank for this section yet
            done.TryGetValue(def.Key, out var result);
            sections.Add(new DailySectionDto(def.Key, def.Title, def.HindiTitle, QuizKey(today, def.Key), qs,
                s!.Passage is { } slug && passages.TryGetValue(slug, out var pas) ? QuizService.ToDto(pas) : null,
                result is not null, result?.Score, result?.MaxScore));
        }
        return new DailyPracticeDto(today.ToString("yyyy-MM-dd"), row.Difficulty, level, sections);
    }

    private async Task<Plan> GenerateAsync(Guid userId, DateOnly today, CefrLevel level, Difficulty difficulty, Plan? old, HashSet<string> completed, CancellationToken ct)
    {
        // Easy: one level below to your level. Medium: your level. Hard: your level and one above.
        var target = difficulty switch
        {
            Difficulty.Easy => (CefrLevel)Math.Max(0, (int)level - 1),
            Difficulty.Hard => (CefrLevel)Math.Min((int)CefrLevel.C2, (int)level + 1),
            _ => level,
        };
        var recent = await RecentlySeenAsync(userId, ct);
        var seed = QuizService.Seed($"{userId}|{today}|{difficulty}");
        var sections = new List<PlanSection>();
        var used = new HashSet<string>();
        foreach (var def in Sections)
        {
            if (completed.Contains(def.Key) && old?.Sections.FirstOrDefault(s => s.Key == def.Key) is { } keep) { sections.Add(keep); continue; }
            if (def.Key == "reading")
            {
                var passages = await db.ReadingPassages.AsNoTracking().Where(x => x.IsActive).Select(x => new { x.Id, x.Slug, x.Level }).ToListAsync(ct);
                var pick = passages.OrderBy(x => Math.Abs((int)x.Level - (int)target)).ThenBy(x => QuizService.Seed($"{seed}|{x.Slug}")).FirstOrDefault();
                if (pick is null) continue;
                var pq = await db.PracticeQuestions.AsNoTracking().Where(q => q.PassageId == pick.Id && q.IsActive).OrderBy(q => q.Key).Select(q => q.Key).ToListAsync(ct);
                sections.Add(new PlanSection(def.Key, pq, pick.Slug));
                continue;
            }
            var exclude = used.Concat(recent).ToHashSet();
            var keys = await quizzes.PickAsync(new QuizService.Pick(def.Types, target, 0, difficulty, def.Count, seed + def.Key.Length * 7919,
                Topics: def.Topic is null ? null : [def.Topic], TopicPrefix: def.TopicPrefix, Exclude: exclude, AutoOnly: def.Key != "conversation"), ct);
            if (keys.Count < def.Count)   // not enough unseen questions: allow recently seen ones
                keys.AddRange(await quizzes.PickAsync(new QuizService.Pick(def.Types, target, 0, difficulty, def.Count - keys.Count, seed + 17,
                    Topics: def.Topic is null ? null : [def.Topic], TopicPrefix: def.TopicPrefix, Exclude: used.Concat(keys).ToHashSet(), AutoOnly: def.Key != "conversation"), ct));
            used.UnionWith(keys);
            sections.Add(new PlanSection(def.Key, keys, null));
        }
        return new Plan(sections);
    }

    private async Task<HashSet<string>> RecentlySeenAsync(Guid userId, CancellationToken ct)
    {
        var since = DateTime.UtcNow.AddDays(-14);
        return (await db.QuizResponses.AsNoTracking().Where(r => r.UserId == userId && r.AnsweredAt >= since).Select(r => r.QuestionKey).Distinct().ToListAsync(ct)).ToHashSet();
    }

    private async Task<Difficulty?> LastDifficultyAsync(Guid userId, CancellationToken ct) =>
        await db.DailyPractice.AsNoTracking().Where(d => d.UserId == userId).OrderByDescending(d => d.LocalDate).Select(d => (Difficulty?)d.Difficulty).FirstOrDefaultAsync(ct);

    /// <summary>Best result per section for a day, from synced attempts with keys daily/&lt;date&gt;/&lt;section&gt;.</summary>
    private async Task<Dictionary<string, QuizAttempt>> CompletedAsync(Guid userId, DateOnly date, CancellationToken ct)
    {
        var prefix = $"daily/{date:yyyy-MM-dd}/";
        var attempts = await db.QuizAttempts.AsNoTracking().Where(a => a.UserId == userId && a.QuizKey.StartsWith(prefix)).ToListAsync(ct);
        return attempts.GroupBy(a => a.QuizKey[prefix.Length..]).ToDictionary(g => g.Key, g => g.OrderByDescending(a => (double)a.Score / a.MaxScore).First());
    }

    /// <summary>Completed sections per day for the last N days (streak calendar).</summary>
    public async Task<IReadOnlyList<DailyDayDto>> HistoryAsync(Guid userId, int days, CancellationToken ct)
    {
        var today = await quizzes.TodayAsync(userId, ct);
        var from = today.AddDays(-(Math.Clamp(days, 1, 90) - 1));
        var keys = await db.QuizAttempts.AsNoTracking().Where(a => a.UserId == userId && a.QuizKey.StartsWith("daily/")).Select(a => a.QuizKey).Distinct().ToListAsync(ct);
        var byDay = keys.Select(k => k.Split('/')).Where(p => p.Length == 3 && DateOnly.TryParse(p[1], out _))
            .GroupBy(p => DateOnly.Parse(p[1])).ToDictionary(g => g.Key, g => g.Select(p => p[2]).Distinct().Count());
        var plans = await db.DailyPractice.AsNoTracking().Where(d => d.UserId == userId && d.LocalDate >= from).Select(d => new { d.LocalDate, d.PlanJson }).ToListAsync(ct);
        var totals = plans.ToDictionary(p => p.LocalDate, p => JsonSerializer.Deserialize<Plan>(p.PlanJson, Json)!.Sections.Count(s => s.Questions.Count > 0));
        return Enumerable.Range(0, (today.DayNumber - from.DayNumber) + 1).Select(i => from.AddDays(i))
            .Select(d => new DailyDayDto(d.ToString("yyyy-MM-dd"), byDay.GetValueOrDefault(d), totals.GetValueOrDefault(d, Sections.Length))).ToList();
    }

    /// <summary>For the dashboard: sections done today / sections in today's plan.</summary>
    public async Task<(int Done, int Total)> ProgressAsync(Guid userId, DateOnly today, CancellationToken ct)
    {
        var done = (await CompletedAsync(userId, today, ct)).Count;
        var plan = await db.DailyPractice.AsNoTracking().Where(d => d.UserId == userId && d.LocalDate == today).Select(d => d.PlanJson).SingleOrDefaultAsync(ct);
        var total = plan is null ? Sections.Length : JsonSerializer.Deserialize<Plan>(plan, Json)!.Sections.Count(s => s.Questions.Count > 0);
        return (done, total);
    }
}
