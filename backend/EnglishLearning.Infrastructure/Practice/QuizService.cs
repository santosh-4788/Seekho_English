using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using EnglishLearning.Application;
using EnglishLearning.Application.Learning;
using EnglishLearning.Application.Practice;
using EnglishLearning.Domain.Entities;
using EnglishLearning.Domain.Enums;
using EnglishLearning.Infrastructure.Data;
using EnglishLearning.Infrastructure.Services;
using Microsoft.EntityFrameworkCore;

namespace EnglishLearning.Infrastructure.Practice;

/// <summary>Quiz &amp; Examination Center: building quizzes from the bank, grading synced attempts, history and analysis.</summary>
public class QuizService(AppDbContext db, ActivityService activity, RevisionService revision)
{
    public static readonly QuestionType[] AutoTypes =
    [
        QuestionType.Mcq, QuestionType.TrueFalse, QuestionType.FillBlank, QuestionType.Match, QuestionType.Rearrange,
        QuestionType.Correction, QuestionType.FindMistake, QuestionType.TranslateHiEn, QuestionType.Dictation,
    ];
    public const int MaxResponses = 100;

    // =====================================================================================================
    // Building
    // =====================================================================================================

    public async Task<(QuizSetDto? Set, string? Error)> BuildAsync(Guid userId, BuildQuizRequest req, CancellationToken ct)
    {
        var level = req.Level ?? await UserLevelAsync(userId, ct);
        var today = await TodayAsync(userId, ct);
        var rand = Guid.NewGuid().ToString("N")[..8];
        var exclude = (req.Exclude ?? []).Take(500).ToHashSet();

        switch (req.Mode)
        {
            case "daily":
            {
                var keys = await PickAsync(new Pick(AutoTypes, level, 1, null, 10, Seed($"{userId}|daily|{today}")), ct);
                return (await SetAsync($"quiz/daily/{today:yyyy-MM-dd}", "daily", $"Daily quiz · {today:d MMM}", null, true, keys, ct), null);
            }
            case "weekly":
            {
                var week = $"{ISOWeek.GetYear(today.ToDateTime(TimeOnly.MinValue))}-w{ISOWeek.GetWeekOfYear(today.ToDateTime(TimeOnly.MinValue)):00}";
                var weak = (await TopicStatsAsync(userId, 90, ct)).Where(t => t.Percent < 70 && t.Answered >= 3).Select(t => t.Topic).Take(6).ToList();
                var seed = Seed($"{userId}|weekly|{week}");
                var fromWeak = weak.Count == 0 ? [] : await PickAsync(new Pick(AutoTypes, level, 1, null, 12, seed, Topics: weak), ct);
                var rest = await PickAsync(new Pick(AutoTypes, level, 1, null, 30 - fromWeak.Count, seed + 1, Exclude: fromWeak.ToHashSet()), ct);
                return (await SetAsync($"quiz/weekly/{week}", "weekly", $"Weekly examination · week {week[^2..]}", 30 * 60, false, [.. fromWeak, .. rest], ct), null);
            }
            case "level":
            {
                var keys = await PickAsync(new Pick(AutoTypes, level, 0, null, 20, Seed(rand)), ct);
                return (await SetAsync($"quiz/level/{level.ToString().ToLowerInvariant()}/{rand}", "level", $"{LevelName(level)} level test", 15 * 60, false, keys, ct), null);
            }
            case "topic":
            {
                if (string.IsNullOrWhiteSpace(req.Topic)) return (null, "Choose a topic.");
                if (req.Topic == "reading") return await ReadingSetAsync(level, rand, exclude, ct);
                var keys = await PickAsync(new Pick(null, level, 6, null, req.Count ?? 15, Seed(rand), Topics: [req.Topic], Exclude: exclude, AutoOnly: false), ct);
                if (keys.Count == 0) return (null, exclude.Count > 0 ? "You have answered every question in this topic. Great work!" : "No questions for this topic yet.");
                return (await SetAsync($"quiz/topic/{req.Topic}/{rand}", "topic", $"Practice · {await TopicTitleAsync(req.Topic, ct)}", null, true, keys, ct), null);
            }
            case "random":
            {
                var keys = await PickAsync(new Pick(AutoTypes, level, 1, null, req.Count ?? 10, Seed(rand), Exclude: exclude), ct);
                return (await SetAsync($"quiz/random/{rand}", "random", "Random questions", null, true, keys, ct), null);
            }
            case "mistakes":
            {
                var wrong = await RecentMistakesAsync(userId, ct);
                if (wrong.Count == 0) return (null, "No mistakes to practise — answer some questions first, or everything you missed has since been answered correctly.");
                var keys = wrong.OrderBy(k => Mix(rand + k)).Take(req.Count ?? 20).ToList();
                return (await SetAsync($"quiz/mistakes/{rand}", "mistakes", "Practise your mistakes", null, true, keys, ct), null);
            }
            default: // custom
            {
                var types = req.Types is { Count: > 0 } ? req.Types.Distinct().ToArray() : AutoTypes;
                var minutes = req.TimeLimitMinutes is > 0 ? req.TimeLimitMinutes : null;
                var topics = string.IsNullOrWhiteSpace(req.Topic) ? null : new List<string> { req.Topic };
                var keys = await PickAsync(new Pick(types, level, req.Level is null ? 1 : 0, null, req.Count ?? 10, Seed(rand), Topics: topics, Exclude: exclude, AutoOnly: false), ct);
                if (keys.Count == 0) return (null, "No questions match these choices. Try another level or type.");
                return (await SetAsync($"quiz/custom/{rand}", "custom", minutes is null ? "Custom practice" : $"Timed test · {minutes} min", minutes * 60, minutes is null, keys, ct), null);
            }
        }
    }

    private async Task<(QuizSetDto?, string?)> ReadingSetAsync(CefrLevel level, string rand, HashSet<string> exclude, CancellationToken ct)
    {
        var passages = await db.ReadingPassages.AsNoTracking().Where(p => p.IsActive).Select(p => new { p.Id, p.Slug, p.Level }).ToListAsync(ct);
        var pick = passages.Where(p => !exclude.Contains($"passage:{p.Slug}"))
            .OrderBy(p => Math.Abs((int)p.Level - (int)level)).ThenBy(p => Mix(rand + p.Slug)).FirstOrDefault();
        if (pick is null) return (null, "No reading passages available.");
        var keys = await db.PracticeQuestions.AsNoTracking().Where(q => q.PassageId == pick.Id && q.IsActive).OrderBy(q => q.Key).Select(q => q.Key).ToListAsync(ct);
        return (await SetAsync($"quiz/topic/reading/{rand}", "topic", "Reading comprehension", null, true, keys, ct), null);
    }

    public record Pick(QuestionType[]? Types, CefrLevel Level, int Spread, Difficulty? Difficulty, int Count, int Seed,
        List<string>? Topics = null, HashSet<string>? Exclude = null, bool AutoOnly = true, bool IncludePassageQuestions = false, string? TopicPrefix = null);

    /// <summary>
    /// Picks question keys: level window first (exact level preferred, widening when there are too few), topics mixed
    /// round-robin so one topic doesn't dominate, deterministic for a given seed.
    /// </summary>
    public async Task<List<string>> PickAsync(Pick p, CancellationToken ct)
    {
        if (p.Count <= 0) return [];
        var q = db.PracticeQuestions.AsNoTracking().Where(x => x.IsActive);
        if (!p.IncludePassageQuestions) q = q.Where(x => x.PassageId == null && x.ListeningId == null);
        if (p.Types is { } types) q = q.Where(x => types.Contains(x.Type));
        if (p.Topics is { Count: > 0 } topics) q = q.Where(x => topics.Contains(x.TopicKey));
        if (p.TopicPrefix is { } prefix) q = q.Where(x => x.TopicKey.StartsWith(prefix));
        var rows = await q.Select(x => new { x.Key, x.Type, x.TopicKey, x.Level, x.Difficulty, x.DataJson }).ToListAsync(ct);
        if (p.AutoOnly) rows = rows.Where(r => r.Type != QuestionType.QuestionAnswer || QuestionDataJson.AutoGrade(r.DataJson)).ToList();
        if (p.Exclude is { Count: > 0 } ex) rows = rows.Where(r => !ex.Contains(r.Key)).ToList();

        var rng = new Random(p.Seed);
        var chosen = new List<string>();
        for (var spread = p.Spread; spread <= 6 && chosen.Count < p.Count; spread++)
        {
            var window = rows.Where(r => Math.Abs((int)r.Level - (int)p.Level) <= spread && !chosen.Contains(r.Key))
                .OrderBy(r => r.Level == p.Level ? 0 : 1)
                .ThenBy(r => p.Difficulty is { } d && r.Difficulty == d ? 0 : 1)
                .ThenBy(_ => rng.Next()).ToList();
            // Round-robin across question types, and within each type across topics, so no type or topic dominates.
            var byType = window.GroupBy(r => r.Type).OrderBy(_ => rng.Next()).Select(t =>
            {
                var topics = t.GroupBy(r => r.TopicKey).Select(g => new Queue<string>(g.Select(x => x.Key))).OrderBy(_ => rng.Next()).ToList();
                var interleaved = new Queue<string>();
                while (topics.Any(q => q.Count > 0))
                    foreach (var q in topics.Where(q => q.Count > 0)) interleaved.Enqueue(q.Dequeue());
                return interleaved;
            }).ToList();
            while (chosen.Count < p.Count && byType.Any(b => b.Count > 0))
                foreach (var b in byType.Where(b => b.Count > 0))
                {
                    chosen.Add(b.Dequeue());
                    if (chosen.Count >= p.Count) break;
                }
        }
        return chosen;
    }

    public async Task<QuizSetDto> SetAsync(string quizKey, string mode, string title, int? timeLimit, bool instant, IReadOnlyList<string> keys, CancellationToken ct)
    {
        var questions = await LoadAsync(keys, ct);
        var passageIds = questions.Where(q => q.PassageId != null).Select(q => q.PassageId!.Value).Distinct().ToList();
        var passages = await db.ReadingPassages.AsNoTracking().Where(p => passageIds.Contains(p.Id)).ToListAsync(ct);
        var slugs = passages.ToDictionary(p => p.Id, p => p.Slug);
        return new QuizSetDto(quizKey, mode, title, timeLimit, instant,
            questions.Select(q => QuestionBank.ToDto(q, q.PassageId is { } id ? slugs[id] : null)).ToList(),
            passages.Select(ToDto).ToList());
    }

    public async Task<List<PracticeQuestion>> LoadAsync(IReadOnlyList<string> keys, CancellationToken ct)
    {
        var rows = await db.PracticeQuestions.AsNoTracking().Include(q => q.Options).Where(q => keys.Contains(q.Key)).ToListAsync(ct);
        var order = keys.Select((k, i) => (k, i)).ToDictionary(x => x.k, x => x.i);
        return rows.OrderBy(r => order[r.Key]).ToList();
    }

    public static PassageDto ToDto(ReadingPassage p) => new(p.Slug, p.Title, p.Level, p.Text, p.HindiSummary);

    // =====================================================================================================
    // Grading a synced attempt (sync op "quiz.submit")
    // =====================================================================================================

    public record SubmitResponse(string? QuestionKey, string? Response, bool? SelfCorrect);
    public record SubmitPayload(Guid Id, string? QuizKey, string? Mode, string? Title, int? DurationSeconds, List<SubmitResponse>? Responses);

    /// <summary>Re-grades with the server's copy of each question; records the attempt, responses, XP and revision.</summary>
    public async Task<string?> SubmitAsync(Guid userId, Guid operationId, SubmitPayload p, string quizKey, DateTime clientTime, long changeSeq, CancellationToken ct)
    {
        var responses = (p.Responses ?? []).Where(r => !string.IsNullOrWhiteSpace(r.QuestionKey)).Take(MaxResponses + 1).ToList();
        if (responses.Count == 0) throw new SyncValidationException("responses are required");
        if (responses.Count > MaxResponses) throw new SyncValidationException($"at most {MaxResponses} responses");
        var keys = responses.Select(r => r.QuestionKey!).Distinct().ToList();
        var questions = (await db.PracticeQuestions.AsNoTracking().Include(q => q.Options).Where(q => keys.Contains(q.Key)).ToListAsync(ct)).ToDictionary(q => q.Key);
        var today = await TodayAsync(userId, ct);

        var attempt = new QuizAttempt
        {
            Id = p.Id, UserId = userId, QuizKey = quizKey, CompletedAt = clientTime, ChangeSeq = changeSeq,
            Mode = Trunc(p.Mode, 20), Title = Trunc(p.Title, 150), DurationSeconds = p.DurationSeconds is >= 0 and <= 86400 ? p.DurationSeconds : null,
        };
        foreach (var r in responses.GroupBy(r => r.QuestionKey!).Select(g => g.Last()))
        {
            if (!questions.TryGetValue(r.QuestionKey!, out var q)) continue;   // question removed since the quiz was built
            var accept = q.AcceptJson is null ? [] : JsonSerializer.Deserialize<List<string>>(q.AcceptJson) ?? [];
            var auto = Grading.Grade(q.Type, q.Answer, accept, q.DataJson, QuestionDataJson.AutoGrade(q.DataJson), r.Response);
            var selfAssessed = auto is null || (auto == false && r.SelfCorrect == true);
            var correct = auto ?? r.SelfCorrect == true;
            if (auto == false && r.SelfCorrect == true) correct = true;   // learner says their wording is also right
            attempt.Responses.Add(new QuizResponse
            {
                UserId = userId, QuestionKey = q.Key, TopicKey = q.TopicKey, Type = q.Type, Response = Trunc(r.Response, 4000),
                IsCorrect = correct, SelfAssessed = selfAssessed, AnsweredAt = clientTime,
            });
            if (auto is not null && q.ListeningId is null) await revision.OnAnsweredAsync(userId, q.Key, q.TopicKey, auto.Value, selfAssessed && correct, today, ct);
        }
        if (attempt.Responses.Count == 0) throw new SyncValidationException("none of these questions exist");

        attempt.MaxScore = attempt.Responses.Count;
        attempt.Score = attempt.Responses.Count(x => x.IsCorrect);
        attempt.SelfCheckedCount = attempt.Responses.Count(x => x.SelfAssessed);
        var topics = attempt.Responses.Select(x => x.TopicKey).Distinct().ToList();
        attempt.TopicKey = topics.Count == 1 ? topics[0] : "mixed";
        db.QuizAttempts.Add(attempt);

        var pct = (int)Math.Round(100.0 * attempt.Score / attempt.MaxScore);
        var xp = attempt.SelfCheckedCount == attempt.MaxScore ? XpRules.For("quiz.complete", 0) : XpRules.For("quiz.complete", pct);
        await activity.RecordAsync(userId, operationId, "quiz.complete", quizKey, xp, clientTime, ct);
        return null;
    }

    // =====================================================================================================
    // History and analysis
    // =====================================================================================================

    public async Task<IReadOnlyList<QuizHistoryItemDto>> HistoryAsync(Guid userId, int take, CancellationToken ct) =>
        await db.QuizAttempts.AsNoTracking().Where(a => a.UserId == userId && a.Mode != null)
            .OrderByDescending(a => a.ChangeSeq).Take(Math.Clamp(take, 1, 200))
            .Select(a => new QuizHistoryItemDto(a.Id, a.QuizKey, a.Mode, a.Title, a.Score, a.MaxScore, a.SelfCheckedCount, a.DurationSeconds, a.CompletedAt))
            .ToListAsync(ct);

    public async Task<QuizReviewDto?> ReviewAsync(Guid userId, Guid attemptId, CancellationToken ct)
    {
        var a = await db.QuizAttempts.AsNoTracking().Include(x => x.Responses).SingleOrDefaultAsync(x => x.Id == attemptId && x.UserId == userId, ct);
        if (a is null) return null;
        var keys = a.Responses.Select(r => r.QuestionKey).ToList();
        var qs = (await db.PracticeQuestions.AsNoTracking().Include(q => q.Options).Where(q => keys.Contains(q.Key)).ToListAsync(ct)).ToDictionary(q => q.Key);
        return new QuizReviewDto(
            new QuizHistoryItemDto(a.Id, a.QuizKey, a.Mode, a.Title, a.Score, a.MaxScore, a.SelfCheckedCount, a.DurationSeconds, a.CompletedAt),
            a.Responses.OrderBy(r => r.Id).Select(r => qs.TryGetValue(r.QuestionKey, out var q)
                ? new QuizResponseReviewDto(r.QuestionKey, r.Type, q.Prompt, r.Response, q.Answer, q.Options.OrderBy(o => o.Order).Select(o => o.Text).ToList(), r.IsCorrect, r.SelfAssessed, q.Explanation, q.ExplanationHindi)
                : new QuizResponseReviewDto(r.QuestionKey, r.Type, "(question removed)", r.Response, "", [], r.IsCorrect, r.SelfAssessed, null, null)).ToList());
    }

    /// <summary>Accuracy per topic over auto-graded answers (self-rated answers are excluded from analysis).</summary>
    public async Task<List<TopicStatDto>> TopicStatsAsync(Guid userId, int days, CancellationToken ct)
    {
        var since = DateTime.UtcNow.AddDays(-days);
        var rows = await db.QuizResponses.AsNoTracking().Where(r => r.UserId == userId && !r.SelfAssessed && r.AnsweredAt >= since)
            .GroupBy(r => r.TopicKey).Select(g => new { g.Key, Answered = g.Count(), Correct = g.Count(x => x.IsCorrect) }).ToListAsync(ct);
        var titles = await TitlesAsync(rows.Select(r => r.Key), ct);
        return rows.Select(r => new TopicStatDto(r.Key, titles[r.Key], r.Answered, r.Correct, (int)Math.Round(100.0 * r.Correct / r.Answered)))
            .OrderBy(t => t.Percent).ThenByDescending(t => t.Answered).ToList();
    }

    public async Task<QuizStatsDto> StatsAsync(Guid userId, CancellationToken ct)
    {
        var since = DateTime.UtcNow.AddDays(-90);
        var responses = await db.QuizResponses.AsNoTracking().Where(r => r.UserId == userId && !r.SelfAssessed && r.AnsweredAt >= since)
            .Select(r => new { r.Type, r.IsCorrect, r.AnsweredAt }).ToListAsync(ct);
        var attempts = await db.QuizAttempts.CountAsync(a => a.UserId == userId && a.Mode != null, ct);
        var types = responses.GroupBy(r => r.Type).Select(g => new TypeStatDto(g.Key, g.Count(), g.Count(x => x.IsCorrect), (int)Math.Round(100.0 * g.Count(x => x.IsCorrect) / g.Count())))
            .OrderBy(t => t.Percent).ToList();
        var weeks = responses.GroupBy(r => $"{ISOWeek.GetYear(r.AnsweredAt)}-w{ISOWeek.GetWeekOfYear(r.AnsweredAt):00}")
            .Select(g => new WeekStatDto(g.Key, g.Count(), (int)Math.Round(100.0 * g.Count(x => x.IsCorrect) / g.Count())))
            .OrderBy(w => w.Week).TakeLast(12).ToList();
        return new QuizStatsDto(attempts, responses.Count, responses.Count(r => r.IsCorrect), await TopicStatsAsync(userId, 90, ct), types, weeks);
    }

    public async Task<IReadOnlyList<TopicInfoDto>> TopicsAsync(CancellationToken ct)
    {
        var counts = await db.PracticeQuestions.AsNoTracking().Where(q => q.IsActive && q.PassageId == null && q.ListeningId == null)
            .GroupBy(q => q.TopicKey).Select(g => new { g.Key, Count = g.Count() }).ToListAsync(ct);
        var titles = await TitlesAsync(counts.Select(c => c.Key), ct);
        var passages = await db.ReadingPassages.CountAsync(p => p.IsActive, ct);
        var list = counts.Select(c => new TopicInfoDto(c.Key, titles[c.Key],
            c.Key.StartsWith("grammar/") ? "Grammar" : c.Key.StartsWith("lesson/") ? "Lessons" : "Skills", c.Count)).ToList();
        if (passages > 0) list.Add(new TopicInfoDto("reading", "Reading comprehension", "Skills", passages));
        return list.OrderBy(t => t.Group).ThenBy(t => t.Title).ToList();
    }

    private static readonly Dictionary<string, string> SkillTitles = new()
    {
        ["vocabulary"] = "Vocabulary", ["sentence-formation"] = "Sentence formation", ["translation"] = "Translation",
        ["conversation"] = "Conversation", ["reading"] = "Reading comprehension", ["listening"] = "Listening (dictation)",
        ["writing"] = "Writing", ["speaking"] = "Speaking", ["mixed"] = "Mixed",
    };

    public async Task<Dictionary<string, string>> TitlesAsync(IEnumerable<string> topicKeys, CancellationToken ct)
    {
        var keys = topicKeys.Distinct().ToList();
        var grammar = keys.Where(k => k.StartsWith("grammar/")).Select(k => k[8..]).ToList();
        var lessons = keys.Where(k => k.StartsWith("lesson/")).Select(k => k[7..]).ToList();
        var g = await db.GrammarTopics.AsNoTracking().Where(x => grammar.Contains(x.Slug)).ToDictionaryAsync(x => "grammar/" + x.Slug, x => x.Title, ct);
        var l = await db.Lessons.AsNoTracking().Where(x => lessons.Contains(x.Slug)).ToDictionaryAsync(x => "lesson/" + x.Slug, x => x.Title, ct);
        return keys.ToDictionary(k => k, k => g.GetValueOrDefault(k) ?? l.GetValueOrDefault(k) ?? SkillTitles.GetValueOrDefault(k) ?? k);
    }

    public Task<string> TopicTitleAsync(string topic, CancellationToken ct) => TitlesAsync([topic], ct).ContinueWith(t => t.Result[topic], ct);

    /// <summary>Questions whose most recent auto-graded answer (last 90 days) was wrong.</summary>
    public async Task<List<string>> RecentMistakesAsync(Guid userId, CancellationToken ct)
    {
        var since = DateTime.UtcNow.AddDays(-90);
        var rows = await db.QuizResponses.AsNoTracking().Where(r => r.UserId == userId && r.AnsweredAt >= since && (!r.SelfAssessed || !r.IsCorrect))
            .Select(r => new { r.QuestionKey, r.IsCorrect, r.Id }).ToListAsync(ct);
        return rows.GroupBy(r => r.QuestionKey).Where(g => !g.OrderByDescending(x => x.Id).First().IsCorrect).Select(g => g.Key).ToList();
    }

    // =====================================================================================================
    // helpers
    // =====================================================================================================

    public async Task<CefrLevel> UserLevelAsync(Guid userId, CancellationToken ct) =>
        await db.UserProfiles.AsNoTracking().Where(p => p.UserId == userId).Select(p => (CefrLevel?)p.CurrentLevel).SingleOrDefaultAsync(ct) ?? CefrLevel.A1;

    public async Task<DateOnly> TodayAsync(Guid userId, CancellationToken ct)
    {
        var tz = await db.UserProfiles.AsNoTracking().Where(p => p.UserId == userId).Select(p => p.TimeZone).SingleOrDefaultAsync(ct);
        return DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, UserMapper.ResolveTimeZone(tz)));
    }

    public static string LevelName(CefrLevel l) => l switch
    {
        CefrLevel.PreA1 => "Pre-A1", _ => l.ToString(),
    };
    public static int Seed(string s) => BitConverter.ToInt32(SHA256.HashData(Encoding.UTF8.GetBytes(s)), 0);
    private static int Mix(string s) => Seed(s);
    private static string? Trunc(string? s, int n) => s is null ? null : s.Length > n ? s[..n] : s;
}
