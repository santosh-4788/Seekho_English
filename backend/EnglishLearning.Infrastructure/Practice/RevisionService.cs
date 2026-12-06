using EnglishLearning.Application;
using EnglishLearning.Application.Practice;
using EnglishLearning.Domain.Entities;
using EnglishLearning.Domain.Enums;
using EnglishLearning.Infrastructure.Data;
using EnglishLearning.Infrastructure.Services;
using Microsoft.EntityFrameworkCore;

namespace EnglishLearning.Infrastructure.Practice;

/// <summary>
/// Smart revision: SM-2 spaced repetition over missed questions and notebook words, plus recommendations built
/// from the learner's own answers. Callers save changes (these run inside the sync unit of work).
/// </summary>
public class RevisionService(AppDbContext db)
{
    public const string Question = "question", Word = "word";
    public const int MaxDue = 40;

    /// <summary>Called for every auto-graded answer: a miss schedules the question; a later correct answer advances it.</summary>
    public async Task OnAnsweredAsync(Guid userId, string questionKey, string topic, bool correct, bool selfOverride, DateOnly today, CancellationToken ct)
    {
        var item = await db.RevisionSchedule.FindAsync([userId, Question, questionKey], ct);
        if (item is null)
        {
            if (correct || selfOverride) return;
            item = db.RevisionSchedule.Add(new RevisionItem { UserId = userId, ItemType = Question, ItemKey = questionKey, TopicKey = topic, DueDate = today }).Entity;
        }
        Apply(item, correct ? 4 : selfOverride ? 3 : 1, today);
    }

    public async Task AddWordAsync(Guid userId, Guid vocabId, DateOnly today, CancellationToken ct)
    {
        if (await db.RevisionSchedule.FindAsync([userId, Word, vocabId.ToString()], ct) is not null) return;
        db.RevisionSchedule.Add(new RevisionItem { UserId = userId, ItemType = Word, ItemKey = vocabId.ToString(), TopicKey = "vocabulary", DueDate = today.AddDays(1) });
    }

    public async Task RemoveWordAsync(Guid userId, Guid vocabId, CancellationToken ct)
    {
        if (await db.RevisionSchedule.FindAsync([userId, Word, vocabId.ToString()], ct) is { } item) db.RevisionSchedule.Remove(item);
    }

    /// <summary>Sync op "revision.review": the learner rated how well they remembered an item (0–5).</summary>
    public async Task<string?> ReviewAsync(Guid userId, string itemType, string itemKey, int quality, DateOnly today, CancellationToken ct)
    {
        if (quality is < 0 or > 5) throw new SyncValidationException("quality must be 0-5");
        var item = await db.RevisionSchedule.FindAsync([userId, itemType, itemKey], ct);
        if (item is null)
        {
            if (itemType == Word && Guid.TryParse(itemKey, out var vid) && await db.UserVocabulary.AnyAsync(v => v.Id == vid && v.UserId == userId && v.DeletedAt == null, ct))
                item = db.RevisionSchedule.Add(new RevisionItem { UserId = userId, ItemType = Word, ItemKey = itemKey, TopicKey = "vocabulary", DueDate = today }).Entity;
            else if (itemType == Question && await db.PracticeQuestions.AnyAsync(q => q.Key == itemKey, ct))
                item = db.RevisionSchedule.Add(new RevisionItem { UserId = userId, ItemType = Question, ItemKey = itemKey, DueDate = today }).Entity;
            else return "nothing to review";
        }
        Apply(item, quality, today);
        return null;
    }

    private static void Apply(RevisionItem item, int quality, DateOnly today)
    {
        var s = Sm2.Review(new Sm2.State(item.Ease, item.IntervalDays, item.Repetitions, item.Lapses, item.DueDate), quality, today);
        (item.Ease, item.IntervalDays, item.Repetitions, item.Lapses, item.DueDate) = (s.Ease, s.IntervalDays, s.Repetitions, s.Lapses, s.DueDate);
        item.LastQuality = quality;
        item.LastReviewedAt = DateTime.UtcNow;
    }

    public async Task<RevisionSummaryDto> SummaryAsync(Guid userId, QuizService quizzes, CancellationToken ct)
    {
        var today = await quizzes.TodayAsync(userId, ct);

        // Words saved before revision existed (or on another path) get a schedule now.
        var words = await db.UserVocabulary.AsNoTracking().Where(v => v.UserId == userId && v.DeletedAt == null).Select(v => v.Id).ToListAsync(ct);
        var scheduled = (await db.RevisionSchedule.AsNoTracking().Where(r => r.UserId == userId && r.ItemType == Word).Select(r => r.ItemKey).ToListAsync(ct)).ToHashSet();
        foreach (var id in words.Where(w => !scheduled.Contains(w.ToString())).Take(500))
            db.RevisionSchedule.Add(new RevisionItem { UserId = userId, ItemType = Word, ItemKey = id.ToString(), TopicKey = "vocabulary", DueDate = today });
        await db.SaveChangesAsync(ct);

        var all = await db.RevisionSchedule.AsNoTracking().Where(r => r.UserId == userId).ToListAsync(ct);
        var dueRows = all.Where(r => r.DueDate <= today).OrderBy(r => r.DueDate).ThenBy(r => r.Ease).ToList();
        // Mix questions and words, up to MaxDue.
        var due = dueRows.Where(r => r.ItemType == Question).Take(MaxDue / 2)
            .Concat(dueRows.Where(r => r.ItemType == Word).Take(MaxDue / 2)).ToList();
        if (due.Count < MaxDue) due.AddRange(dueRows.Except(due).Take(MaxDue - due.Count));

        var qKeys = due.Where(d => d.ItemType == Question).Select(d => d.ItemKey).ToList();
        var questions = (await quizzes.LoadAsync(qKeys, ct)).ToDictionary(q => q.Key);
        var passageIds = questions.Values.Where(q => q.PassageId != null).Select(q => q.PassageId!.Value).Distinct().ToList();
        var passages = await db.ReadingPassages.AsNoTracking().Where(p => passageIds.Contains(p.Id)).ToListAsync(ct);
        var wordIds = due.Where(d => d.ItemType == Word).Select(d => Guid.Parse(d.ItemKey)).ToList();
        var vocab = await db.UserVocabulary.AsNoTracking().Where(v => wordIds.Contains(v.Id) && v.UserId == userId && v.DeletedAt == null).ToDictionaryAsync(v => v.Id, ct);

        var items = new List<RevisionItemDto>();
        foreach (var d in due)
        {
            if (d.ItemType == Question && questions.TryGetValue(d.ItemKey, out var q))
                items.Add(new RevisionItemDto(Question, d.ItemKey, d.TopicKey, d.DueDate, d.Repetitions, d.Lapses,
                    QuestionBank.ToDto(q, q.PassageId is { } pid ? passages.First(p => p.Id == pid).Slug : null), null));
            else if (d.ItemType == Word && vocab.TryGetValue(Guid.Parse(d.ItemKey), out var v))
                items.Add(new RevisionItemDto(Word, d.ItemKey, "vocabulary", d.DueDate, d.Repetitions, d.Lapses, null,
                    new RevisionWordDto(v.Id, v.Term, v.HindiMeaning, v.EnglishMeaning, v.Example)));
        }

        var next14 = Enumerable.Range(0, 14).Select(i => today.AddDays(i)).Select(day => all.Count(r => i0(r.DueDate, today) == day)).ToList();
        var stats = await quizzes.TopicStatsAsync(userId, 60, ct);
        var weak = stats.Where(t => t.Answered >= 3 && t.Percent < 70).Take(8).ToList();
        return new RevisionSummaryDto(today.ToString("yyyy-MM-dd"), dueRows.Count, all.Count, next14, items, weak,
            await RecommendAsync(userId, weak, all, ct), passages.Select(QuizService.ToDto).ToList());
    }

    // Overdue items count towards today in the 14-day outlook.
    private static DateOnly i0(DateOnly due, DateOnly today) => due < today ? today : due;

    private async Task<List<RecommendationDto>> RecommendAsync(Guid userId, List<TopicStatDto> weak, List<RevisionItem> all, CancellationToken ct)
    {
        var rec = new List<RecommendationDto>();
        foreach (var t in weak.Where(t => t.Topic.StartsWith("grammar/")).Take(3))
            rec.Add(new("grammar", $"Revise {t.Title}", $"{t.Percent}% correct in your last {t.Answered} answers", $"/grammar/{t.Topic[8..]}"));
        foreach (var t in weak.Where(t => t.Topic.StartsWith("lesson/")).Take(2))
            rec.Add(new("lesson", $"Go over “{t.Title}” again", $"{t.Percent}% correct in your last {t.Answered} answers", $"/learn/{t.Topic[7..]}"));

        var hardWords = all.Count(r => r.ItemType == Word && (r.Lapses >= 2 || r.Ease < 2.0));
        if (hardWords > 0) rec.Add(new("vocabulary", "Difficult vocabulary", $"{hardWords} saved word{(hardWords == 1 ? "" : "s")} you keep forgetting", "/revision"));

        var since = DateTime.UtcNow.AddDays(-30);
        var byType = await db.QuizResponses.AsNoTracking().Where(r => r.UserId == userId && r.AnsweredAt >= since)
            .GroupBy(r => r.Type).Select(g => new { g.Key, N = g.Count(), Ok = g.Count(x => x.IsCorrect) }).ToListAsync(ct);
        int Pct(params QuestionType[] t) { var n = byType.Where(x => t.Contains(x.Key)).Sum(x => x.N); return n == 0 ? -1 : 100 * byType.Where(x => t.Contains(x.Key)).Sum(x => x.Ok) / n; }
        int Count(params QuestionType[] t) => byType.Where(x => t.Contains(x.Key)).Sum(x => x.N);

        var corr = Pct(QuestionType.Correction, QuestionType.FindMistake);
        if (corr is >= 0 and < 70) rec.Add(new("correction", "Sentence correction practice", $"{corr}% correct in the last 30 days", "/quiz?mode=custom&types=Correction,FindMistake"));
        var listen = Pct(QuestionType.Dictation);
        if (Count(QuestionType.Dictation) == 0) rec.Add(new("listening", "Listening practice", "No dictation practice in the last 30 days", "/daily#listening"));
        else if (listen < 70) rec.Add(new("listening", "Listening practice", $"{listen}% of dictations correct", "/quiz?mode=custom&types=Dictation"));
        if (Count(QuestionType.Speaking) == 0) rec.Add(new("speaking", "Speaking practice", "No speaking task done in the last 30 days", "/daily#speaking"));
        if (Count(QuestionType.Writing) == 0) rec.Add(new("writing", "Writing practice", "No writing task done in the last 30 days", "/daily#writing"));
        return rec;
    }
}
