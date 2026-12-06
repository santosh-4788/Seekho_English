using System.Text.Json;
using System.Text.RegularExpressions;
using EnglishLearning.Application;
using EnglishLearning.Application.Learning;
using EnglishLearning.Domain.Entities;
using EnglishLearning.Domain.Enums;
using EnglishLearning.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;

namespace EnglishLearning.Infrastructure.Services;

/// <summary>
/// Offline-first synchronisation. Devices queue operations locally (IndexedDB) and push them here.
/// Guarantees: each operation is applied at most once (idempotency ledger keyed by user + operation id),
/// every row is scoped to the authenticated user, and the server assigns all ordering (ChangeSeq) and timestamps.
/// </summary>
public partial class SyncService(AppDbContext db, ActivityService activity, Practice.QuizService quizzes, Practice.RevisionService revision, Games.GamesService games)
{
    public static class Outcomes
    {
        public const string Applied = "applied";     // change written
        public const string Merged = "merged";       // concurrent edit; this one was newer and won
        public const string Stale = "stale";         // concurrent edit; server copy was newer and kept
        public const string Duplicate = "duplicate"; // already processed earlier (replay)
        public const string Rejected = "rejected";   // invalid; will never succeed
    }

    public const int PullPageSize = 500;
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public async Task<SyncPushResponse> PushAsync(Guid userId, SyncPushRequest req, CancellationToken ct)
    {
        var results = new List<SyncOperationResult>(req.Operations.Count);
        foreach (var op in req.Operations)
            results.Add(await ApplyOneAsync(userId, op, ct));
        var seq = await db.UserSyncStates.Where(s => s.UserId == userId).Select(s => (long?)s.LastChangeSeq).SingleOrDefaultAsync(ct) ?? 0;
        return new SyncPushResponse(results, seq, DateTime.UtcNow);
    }

    private async Task<SyncOperationResult> ApplyOneAsync(Guid userId, SyncOperationDto op, CancellationToken ct)
    {
        var prior = await db.SyncOperations.AsNoTracking().SingleOrDefaultAsync(s => s.UserId == userId && s.OperationId == op.OperationId, ct);
        if (prior is not null) return new SyncOperationResult(op.OperationId, Outcomes.Duplicate, $"already {prior.Outcome}");

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        string outcome; string? message = null;
        try
        {
            (outcome, message) = op.Type switch
            {
                "vocab.upsert" => await VocabUpsertAsync(userId, op, ct),
                "vocab.delete" => await VocabDeleteAsync(userId, op, ct),
                "lesson.complete" => await LessonCompleteAsync(userId, op, ct),
                "quiz.complete" => await QuizCompleteAsync(userId, op, ct),
                "favourite.set" => await FavouriteSetAsync(userId, op, ct),
                "quiz.submit" => await QuizSubmitAsync(userId, op, ct),
                "revision.review" => await RevisionReviewAsync(userId, op, ct),
                "game.score" => (Outcomes.Applied, await games.RecordAsync(userId, op.OperationId, Parse<Games.GamesService.ScorePayload>(op), ClampClientTime(op.ClientTime), ct)),
                _ => (Outcomes.Rejected, $"unknown operation type '{op.Type}'"),
            };
        }
        catch (SyncValidationException ex)
        {
            db.ChangeTracker.Clear();
            (outcome, message) = (Outcomes.Rejected, ex.Message);
        }

        db.SyncOperations.Add(new SyncOperation { UserId = userId, OperationId = op.OperationId, OperationType = Trunc(op.Type, 40), Outcome = outcome });
        try
        {
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
        }
        catch (DbUpdateException)
        {
            // Same operation sent twice concurrently (e.g. retry while the first request was still running).
            await tx.RollbackAsync(ct);
            db.ChangeTracker.Clear();
            var exists = await db.SyncOperations.AnyAsync(s => s.UserId == userId && s.OperationId == op.OperationId, ct);
            if (exists) return new SyncOperationResult(op.OperationId, Outcomes.Duplicate, "processed concurrently");
            throw;
        }
        return new SyncOperationResult(op.OperationId, outcome, message);
    }

    // ---------------- vocabulary ----------------

    private sealed record VocabPayload(Guid Id, string? Term, string? HindiMeaning, string? EnglishMeaning, string? Example,
        string? Notes, string? Collection, string? Kind, bool IsFavourite, int BaseVersion);

    private async Task<(string, string?)> VocabUpsertAsync(Guid userId, SyncOperationDto op, CancellationToken ct)
    {
        var p = Parse<VocabPayload>(op);
        if (p.Id == Guid.Empty) throw new SyncValidationException("id is required");
        var term = Clean(p.Term, 200) ?? throw new SyncValidationException("term is required");
        var kind = p.Kind is "word" or "phrase" or "sentence" ? p.Kind : "word";
        var clientTime = ClampClientTime(op.ClientTime);

        var row = await db.UserVocabulary.SingleOrDefaultAsync(v => v.Id == p.Id, ct);
        if (row is not null && row.UserId != userId) throw new SyncValidationException("not found"); // never touch another user's row

        string outcome = Outcomes.Applied;
        if (row is null)
        {
            row = new UserVocabulary { Id = p.Id, UserId = userId, CreatedAt = DateTime.UtcNow, Version = 0 };
            db.UserVocabulary.Add(row);
            await activity.RecordAsync(userId, op.OperationId, "vocabulary.add", term, XpRules.For("vocabulary.add"), op.ClientTime, ct);
            await revision.AddWordAsync(userId, p.Id, await quizzes.TodayAsync(userId, ct), ct);
        }
        else if (p.BaseVersion != row.Version)
        {
            if (clientTime <= row.LastClientModifiedAt) return (Outcomes.Stale, "a newer edit from another device was kept");
            outcome = Outcomes.Merged;
        }

        row.Term = term;
        row.HindiMeaning = Clean(p.HindiMeaning, 500);
        row.EnglishMeaning = Clean(p.EnglishMeaning, 500);
        row.Example = Clean(p.Example, 500);
        row.Notes = Clean(p.Notes, 1000);
        row.Collection = Clean(p.Collection, 60) ?? "Daily English";
        row.Kind = kind!;
        row.IsFavourite = p.IsFavourite;
        row.DeletedAt = null;
        Touch(row, clientTime, await NextSeqAsync(userId, ct));
        return (outcome, null);
    }

    private sealed record VocabDeletePayload(Guid Id, int BaseVersion);

    private async Task<(string, string?)> VocabDeleteAsync(Guid userId, SyncOperationDto op, CancellationToken ct)
    {
        var p = Parse<VocabDeletePayload>(op);
        var clientTime = ClampClientTime(op.ClientTime);
        var row = await db.UserVocabulary.SingleOrDefaultAsync(v => v.Id == p.Id && v.UserId == userId, ct);
        if (row is null || row.DeletedAt is not null) return (Outcomes.Applied, "nothing to delete");
        if (p.BaseVersion != row.Version && clientTime <= row.LastClientModifiedAt)
            return (Outcomes.Stale, "the word was edited on another device after this delete");

        row.DeletedAt = DateTime.UtcNow;   // tombstone, so other devices learn about the delete
        await revision.RemoveWordAsync(userId, row.Id, ct);
        Touch(row, clientTime, await NextSeqAsync(userId, ct));
        return (p.BaseVersion == row.Version - 1 ? Outcomes.Applied : Outcomes.Merged, null);
    }

    private static void Touch(UserVocabulary row, DateTime clientTime, long seq)
    {
        row.Version++;
        row.UpdatedAt = DateTime.UtcNow;
        row.LastClientModifiedAt = clientTime;
        row.ChangeSeq = seq;
    }

    // ---------------- lessons & quizzes ----------------

    private sealed record LessonPayload(string? ContentKey, int? ScorePercent);

    private async Task<(string, string?)> LessonCompleteAsync(Guid userId, SyncOperationDto op, CancellationToken ct)
    {
        var p = Parse<LessonPayload>(op);
        var key = ValidKey(p.ContentKey, "contentKey");
        if (p.ScorePercent is < 0 or > 100) throw new SyncValidationException("scorePercent must be 0-100");

        var row = await db.UserProgress.SingleOrDefaultAsync(x => x.UserId == userId && x.ContentKey == key, ct);
        var firstCompletion = row is null || row.Status != ProgressStatus.Completed;
        if (row is null) { row = new UserProgress { UserId = userId, ContentKey = key }; db.UserProgress.Add(row); }
        row.Status = ProgressStatus.Completed;
        row.CompletedAt ??= ClampClientTime(op.ClientTime);
        if (p.ScorePercent is { } s) row.BestScorePercent = Math.Max(row.BestScorePercent ?? 0, s);
        row.UpdatedAt = DateTime.UtcNow;
        row.ChangeSeq = await NextSeqAsync(userId, ct);

        // XP only for the first completion, so replays/retakes from other devices can't farm XP.
        if (firstCompletion)
            await activity.RecordAsync(userId, op.OperationId, "lesson.complete", key, XpRules.For("lesson.complete"), op.ClientTime, ct);
        return (Outcomes.Applied, null);
    }

    private sealed record QuizPayload(Guid Id, string? QuizKey, string? TopicKey, int Score, int MaxScore);

    private async Task<(string, string?)> QuizCompleteAsync(Guid userId, SyncOperationDto op, CancellationToken ct)
    {
        var p = Parse<QuizPayload>(op);
        if (p.Id == Guid.Empty) throw new SyncValidationException("id is required");
        var quizKey = ValidKey(p.QuizKey, "quizKey");
        var topicKey = ValidKey(p.TopicKey, "topicKey");
        if (p.MaxScore <= 0 || p.MaxScore > 1000 || p.Score < 0 || p.Score > p.MaxScore) throw new SyncValidationException("invalid score");
        if (await db.QuizAttempts.AnyAsync(q => q.Id == p.Id, ct)) return (Outcomes.Duplicate, "attempt already recorded");

        db.QuizAttempts.Add(new QuizAttempt
        {
            Id = p.Id, UserId = userId, QuizKey = quizKey, TopicKey = topicKey, Score = p.Score, MaxScore = p.MaxScore,
            CompletedAt = ClampClientTime(op.ClientTime), ChangeSeq = await NextSeqAsync(userId, ct),
        });
        var pct = (int)Math.Round(100.0 * p.Score / p.MaxScore);
        await activity.RecordAsync(userId, op.OperationId, "quiz.complete", quizKey, XpRules.For("quiz.complete", pct), op.ClientTime, ct);
        return (Outcomes.Applied, null);
    }

    // ---------------- favourites ----------------

    private sealed record FavouritePayload(string? ItemType, string? ItemKey, bool On);

    /// <summary>Bookmark or un-bookmark a word / grammar topic / lesson. Last change (by device time) wins.</summary>
    private async Task<(string, string?)> FavouriteSetAsync(Guid userId, SyncOperationDto op, CancellationToken ct)
    {
        var p = Parse<FavouritePayload>(op);
        if (p.ItemType is not ("word" or "grammar" or "lesson")) throw new SyncValidationException("itemType must be word, grammar or lesson");
        var key = p.ItemType == "word"
            ? Clean(p.ItemKey, 120)?.ToLowerInvariant() ?? throw new SyncValidationException("itemKey is required")
            : p.ItemKey is { } k && Application.Content.ContentValidator.Slug().IsMatch(k) ? k : throw new SyncValidationException("itemKey is invalid");
        var clientTime = ClampClientTime(op.ClientTime);

        var row = await db.UserFavourites.SingleOrDefaultAsync(f => f.UserId == userId && f.ItemType == p.ItemType && f.ItemKey == key, ct);
        if (row is null)
        {
            if (!p.On) return (Outcomes.Applied, "nothing to remove");
            if (await db.UserFavourites.CountAsync(f => f.UserId == userId && f.DeletedAt == null, ct) >= MaxFavourites)
                throw new SyncValidationException($"you can keep up to {MaxFavourites} bookmarks");
            row = new UserFavourite { UserId = userId, ItemType = p.ItemType, ItemKey = key };
            db.UserFavourites.Add(row);
        }
        else if (clientTime < row.LastClientModifiedAt) return (Outcomes.Stale, "a newer change from another device was kept");

        if (p.On && row.DeletedAt is not null) row.CreatedAt = DateTime.UtcNow;   // bookmarked again
        row.DeletedAt = p.On ? null : row.DeletedAt ?? DateTime.UtcNow;
        row.LastClientModifiedAt = clientTime;
        row.ChangeSeq = await NextSeqAsync(userId, ct);
        return (Outcomes.Applied, null);
    }

    public const int MaxFavourites = 2000;

    // ---------------- Phase 3: graded quizzes and revision ----------------

    /// <summary>A finished quiz / practice section. The server re-grades every answer from its own question bank.</summary>
    private async Task<(string, string?)> QuizSubmitAsync(Guid userId, SyncOperationDto op, CancellationToken ct)
    {
        var p = Parse<Practice.QuizService.SubmitPayload>(op);
        if (p.Id == Guid.Empty) throw new SyncValidationException("id is required");
        var quizKey = ValidKey(p.QuizKey, "quizKey");
        if (await db.QuizAttempts.AnyAsync(q => q.Id == p.Id, ct)) return (Outcomes.Duplicate, "attempt already recorded");
        var message = await quizzes.SubmitAsync(userId, op.OperationId, p, quizKey, ClampClientTime(op.ClientTime), await NextSeqAsync(userId, ct), ct);
        return (Outcomes.Applied, message);
    }

    private sealed record ReviewPayload(string? ItemType, string? ItemKey, int Quality);

    private async Task<(string, string?)> RevisionReviewAsync(Guid userId, SyncOperationDto op, CancellationToken ct)
    {
        var p = Parse<ReviewPayload>(op);
        if (p.ItemType is not (Practice.RevisionService.Question or Practice.RevisionService.Word)) throw new SyncValidationException("itemType must be question or word");
        var key = Clean(p.ItemKey, 80) ?? throw new SyncValidationException("itemKey is required");
        var message = await revision.ReviewAsync(userId, p.ItemType, key, p.Quality, await quizzes.TodayAsync(userId, ct), ct);
        return (Outcomes.Applied, message);
    }

    // ---------------- pull ----------------

    public async Task<SyncPullResponse> PullAsync(Guid userId, long since, CancellationToken ct)
    {
        // Read the cursor first: rows written after this point are excluded below and picked up next pull.
        var serverSeq = await db.UserSyncStates.Where(s => s.UserId == userId).Select(s => (long?)s.LastChangeSeq).SingleOrDefaultAsync(ct) ?? 0;
        var vocab = await db.UserVocabulary.AsNoTracking().Where(v => v.UserId == userId && v.ChangeSeq > since)
            .OrderBy(v => v.ChangeSeq).Take(PullPageSize + 1).ToListAsync(ct);
        var progress = await db.UserProgress.AsNoTracking().Where(v => v.UserId == userId && v.ChangeSeq > since)
            .OrderBy(v => v.ChangeSeq).Take(PullPageSize + 1).ToListAsync(ct);
        var quizRows = await db.QuizAttempts.AsNoTracking().Where(v => v.UserId == userId && v.ChangeSeq > since)
            .OrderBy(v => v.ChangeSeq).Take(PullPageSize + 1).ToListAsync(ct);
        var favourites = await db.UserFavourites.AsNoTracking().Where(v => v.UserId == userId && v.ChangeSeq > since)
            .OrderBy(v => v.ChangeSeq).Take(PullPageSize + 1).ToListAsync(ct);

        // If any list overflowed, cut every list at the lowest overflow point so the cursor never skips a change.
        long cutoff = serverSeq;
        bool hasMore = false;
        foreach (var seqs in new[] { vocab.Select(v => v.ChangeSeq).ToList(), progress.Select(v => v.ChangeSeq).ToList(), quizRows.Select(v => v.ChangeSeq).ToList(), favourites.Select(v => v.ChangeSeq).ToList() })
        {
            if (seqs.Count > PullPageSize) { hasMore = true; cutoff = Math.Min(cutoff, seqs[PullPageSize - 1]); }
        }

        return new SyncPullResponse(cutoff, DateTime.UtcNow, hasMore,
            vocab.Where(v => v.ChangeSeq <= cutoff).Select(ToDto).ToList(),
            progress.Where(v => v.ChangeSeq <= cutoff).Select(x => new ProgressDto(x.ContentKey, x.Status, x.BestScorePercent, x.CompletedAt, x.ChangeSeq)).ToList(),
            quizRows.Where(v => v.ChangeSeq <= cutoff).Select(x => new QuizAttemptDto(x.Id, x.QuizKey, x.TopicKey, x.Score, x.MaxScore, x.CompletedAt, x.ChangeSeq)).ToList(),
            favourites.Where(v => v.ChangeSeq <= cutoff).Select(x => new FavouriteDto(x.ItemType, x.ItemKey, x.CreatedAt, x.DeletedAt is not null, x.ChangeSeq)).ToList());
    }

    public static VocabularyDto ToDto(UserVocabulary v) => new(v.Id, v.Term, v.HindiMeaning, v.EnglishMeaning, v.Example, v.Notes,
        v.Collection, v.Kind, v.IsFavourite, v.CreatedAt, v.UpdatedAt, v.DeletedAt is not null, v.Version, v.ChangeSeq);

    // ---------------- helpers ----------------

    private async Task<long> NextSeqAsync(Guid userId, CancellationToken ct)
    {
        var state = await db.UserSyncStates.FindAsync([userId], ct);
        if (state is null) { state = new UserSyncState { UserId = userId }; db.UserSyncStates.Add(state); }
        return ++state.LastChangeSeq;
    }

    private static T Parse<T>(SyncOperationDto op)
    {
        try { return op.Payload.Deserialize<T>(Json) ?? throw new SyncValidationException("payload is required"); }
        catch (JsonException) { throw new SyncValidationException("payload is malformed"); }
    }

    private static DateTime ClampClientTime(DateTime t)
    {
        var now = DateTime.UtcNow;
        var u = t.ToUniversalTime();
        return u > now ? now : u < now - ActivityService.MaxBackdate ? now - ActivityService.MaxBackdate : u;
    }

    private static string ValidKey(string? key, string name) =>
        key is not null && KeyRegex().IsMatch(key) ? key : throw new SyncValidationException($"{name} is invalid");

    private static string? Clean(string? s, int max)
    {
        if (string.IsNullOrWhiteSpace(s)) return null;
        s = s.Trim();
        return s.Length > max ? s[..max] : s;
    }

    private static string Trunc(string s, int n) => s.Length > n ? s[..n] : s;

    [GeneratedRegex("^[a-z0-9][a-z0-9/_.-]{0,127}$")]
    private static partial Regex KeyRegex();
}

public class SyncValidationException(string message) : Exception(message);
