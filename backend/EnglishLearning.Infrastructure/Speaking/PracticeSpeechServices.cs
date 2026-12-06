using System.Text.Json;
using EnglishLearning.Application;
using EnglishLearning.Application.Content;
using EnglishLearning.Application.Learning;
using EnglishLearning.Application.Speaking;
using EnglishLearning.Domain.Entities;
using EnglishLearning.Infrastructure.Data;
using EnglishLearning.Infrastructure.Practice;
using EnglishLearning.Infrastructure.Services;
using Microsoft.EntityFrameworkCore;

namespace EnglishLearning.Infrastructure.Speaking;

/// <summary>Pronunciation trainer: word-level comparison of what was expected and what the recogniser heard.</summary>
public class PronunciationService(AppDbContext db, GrammarService grammar, ActivityService activity, QuizService quizzes)
{
    public const int DailyXpCap = 20;
    public const double UnsureBelow = 0.6;
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private static IReadOnlyList<PronunciationSetDto>? _sets;

    /// <summary>Sets are read from the bundled content (no database table needed).</summary>
    public static IReadOnlyList<PronunciationSetDto> Sets() => _sets ??=
        BundledContent.Load().FirstOrDefault(f => f.Name == "content/speaking/pronunciation.json") is { } f
            ? JsonSerializer.Deserialize<SetsFile>(f.Text, ContentJson.Options)!.Sets
            : [];
    private record SetsFile(List<PronunciationSetDto> Sets);

    public async Task<PronunciationResultDto> CheckAsync(Guid userId, PronunciationCheckRequest req, CancellationToken ct)
    {
        var diff = WordDiff.Compare(req.Expected, req.Recognised);
        var accuracy = diff.ExpectedWords == 0 ? 0 : (int)Math.Round(100.0 * diff.Matched / diff.ExpectedWords);
        // Only Vosk reports per-word confidence; nothing is guessed for other recognisers.
        var unsure = req.Engine == "vosk" && req.Words is { Count: > 0 }
            ? req.Words.Where(w => w.Conf < UnsureBelow).Select(w => w.Word).Distinct().Take(10).ToList() : [];
        GrammarCheckDto? g = null;
        if (diff.ExpectedWords >= 4 && req.Recognised.Trim().Length > 0) g = await grammar.CheckAsync(req.Recognised, req.Engine != "typed", ct);

        db.PronunciationAttempts.Add(new PronunciationAttempt
        {
            UserId = userId, Expected = Trunc(req.Expected, 300), Recognised = Trunc(req.Recognised, 1000), ExpectedWords = diff.ExpectedWords,
            MatchedWords = diff.Matched, Engine = req.Engine,
        });
        var today = await quizzes.TodayAsync(userId, ct);
        var xpToday = await db.UserActivity.CountAsync(a => a.UserId == userId && a.ActivityType == "pronunciation.practice" && a.LocalDate == today, ct);
        if (req.Engine != "typed" && xpToday < DailyXpCap)
            await activity.RecordAsync(userId, Guid.NewGuid(), "pronunciation.practice", Trunc(req.Expected, 100), XpRules.For("pronunciation.practice"), DateTime.UtcNow, ct);
        await db.SaveChangesAsync(ct);

        var note = req.Engine switch
        {
            "vosk" => "Compared word by word with what the speech recogniser heard. Words it was unsure about are listed — practise those sounds.",
            "browser" => "Compared word by word with what your browser's recogniser heard. It does not report how sure it was, so there is no sound-level feedback.",
            _ => "Typed answer — this checks the words only, not your pronunciation.",
        };
        return new PronunciationResultDto(diff.Tokens, diff.ExpectedWords, diff.Matched, accuracy, unsure, g, note);
    }

    public async Task<IReadOnlyList<PronunciationHistoryDto>> HistoryAsync(Guid userId, CancellationToken ct) =>
        (await db.PronunciationAttempts.AsNoTracking().Where(a => a.UserId == userId).OrderByDescending(a => a.Id).Take(50).ToListAsync(ct))
            .Select(a => new PronunciationHistoryDto(a.Expected, a.Recognised, a.ExpectedWords == 0 ? 0 : (int)Math.Round(100.0 * a.MatchedWords / a.ExpectedWords), a.Engine, a.CreatedAt)).ToList();

    private static string Trunc(string s, int n) => s.Length > n ? s[..n] : s;
}

/// <summary>Listening Academy: exercises with comprehension questions answered through the normal quiz flow.</summary>
public class ListeningService(AppDbContext db)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public async Task<IReadOnlyList<ListeningSummaryDto>> ListAsync(CancellationToken ct)
    {
        var rows = await db.ListeningExercises.AsNoTracking().Where(x => x.IsActive).OrderBy(x => x.Level).ThenBy(x => x.Title).ToListAsync(ct);
        var counts = await db.PracticeQuestions.AsNoTracking().Where(q => q.ListeningId != null && q.IsActive).GroupBy(q => q.ListeningId).Select(g => new { g.Key, N = g.Count() }).ToDictionaryAsync(x => x.Key!.Value, x => x.N, ct);
        return rows.Select(r => new ListeningSummaryDto(r.Slug, r.Title, r.Category, r.Level, counts.GetValueOrDefault(r.Id))).ToList();
    }

    public async Task<ListeningExerciseDto?> GetAsync(string slug, CancellationToken ct)
    {
        var x = await db.ListeningExercises.AsNoTracking().SingleOrDefaultAsync(e => e.Slug == slug && e.IsActive, ct);
        if (x is null) return null;
        var questions = await db.PracticeQuestions.AsNoTracking().Include(q => q.Options).Where(q => q.ListeningId == x.Id && q.IsActive).OrderBy(q => q.Key).ToListAsync(ct);
        return new ListeningExerciseDto(x.Slug, x.Title, x.Category, x.Level, x.HindiSummary,
            JsonSerializer.Deserialize<List<ListeningLineDto>>(x.LinesJson, Json) ?? [],
            questions.Select(q => QuestionBank.ToDto(q, null)).ToList(), $"listening/{x.Slug}");
    }
}
