using EnglishLearning.Application;
using EnglishLearning.Application.Learning;
using EnglishLearning.Domain.Enums;
using EnglishLearning.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;

namespace EnglishLearning.Infrastructure.Services;

/// <summary>Every number here is computed from the user's own rows; nothing is sample data.</summary>
public class DashboardService(AppDbContext db, UserMapper mapper, Practice.DailyPracticeService dailyPractice, JourneyService journey)
{
    public async Task<DashboardDto?> GetAsync(Guid userId, CancellationToken ct)
    {
        var user = await db.Users.AsNoTracking().SingleOrDefaultAsync(u => u.Id == userId, ct);
        if (user is null) return null;
        var profile = await mapper.EnsureProfileAsync(userId, ct);
        var tz = UserMapper.ResolveTimeZone(profile.TimeZone);
        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, tz));
        var from = today.AddDays(-13);

        var totalXp = await db.UserActivity.Where(a => a.UserId == userId).SumAsync(a => (int?)a.XpEarned, ct) ?? 0;
        var daily = await db.UserActivity.Where(a => a.UserId == userId && a.LocalDate >= from)
            .GroupBy(a => a.LocalDate).Select(g => new { Day = g.Key, Xp = g.Sum(a => a.XpEarned) }).ToListAsync(ct);
        var series = Enumerable.Range(0, 14).Select(i => from.AddDays(i))
            .Select(d => new DailyXpPoint(d, daily.FirstOrDefault(x => x.Day == d)?.Xp ?? 0)).ToList();

        var streak = await db.DailyStreaks.AsNoTracking().SingleOrDefaultAsync(s => s.UserId == userId, ct);
        var state = new StreakCalculator.State(streak?.CurrentStreak ?? 0, streak?.LongestStreak ?? 0, streak?.LastActiveDate);

        var completedLessons = await db.UserProgress.CountAsync(p => p.UserId == userId && p.Status == ProgressStatus.Completed, ct);
        var vocabCount = await db.UserVocabulary.CountAsync(v => v.UserId == userId && v.DeletedAt == null, ct);
        var favCount = await db.UserVocabulary.CountAsync(v => v.UserId == userId && v.DeletedAt == null && v.IsFavourite, ct);

        var quizzes = await db.QuizAttempts.AsNoTracking().Where(q => q.UserId == userId)
            .Select(q => new { q.TopicKey, q.Score, q.MaxScore }).ToListAsync(ct);
        double? quizAvg = quizzes.Count == 0 ? null : Math.Round(quizzes.Average(q => 100.0 * q.Score / q.MaxScore), 1);
        // Weak topics: per-question accuracy where answers exist (Phase 3), otherwise whole-quiz scores (lesson quizzes).
        var since = DateTime.UtcNow.AddDays(-90);
        var byQuestion = await db.QuizResponses.AsNoTracking().Where(r => r.UserId == userId && !r.SelfAssessed && r.AnsweredAt >= since)
            .GroupBy(r => r.TopicKey).Select(g => new { g.Key, N = g.Count(), Ok = g.Count(x => x.IsCorrect) }).ToListAsync(ct);
        var responseTopics = byQuestion.Where(t => t.N >= 3).Select(t => new TopicScore(t.Key, t.N, Math.Round(100.0 * t.Ok / t.N, 1)));
        var attemptTopics = quizzes.Where(q => q.TopicKey != "mixed" && !byQuestion.Any(b => b.Key == q.TopicKey)).GroupBy(q => q.TopicKey)
            .Select(g => new TopicScore(g.Key, g.Count(), Math.Round(g.Average(q => 100.0 * q.Score / q.MaxScore), 1)));
        var weak = responseTopics.Concat(attemptTopics).Where(t => t.AveragePercent < 70).OrderBy(t => t.AveragePercent).Take(5).ToList();
        var revisionDue = await db.RevisionSchedule.CountAsync(r => r.UserId == userId && r.DueDate <= today, ct);
        var (dailyDone, dailyTotal) = await dailyPractice.ProgressAsync(userId, today, ct);
        var speakingSessions = await db.SpeakingSessions.CountAsync(s => s.UserId == userId && s.LearnerTurns > 0, ct);
        var readingDone = await db.QuizAttempts.CountAsync(a => a.UserId == userId && (a.QuizKey.StartsWith("reading/") || a.QuizKey.StartsWith("quiz/topic/reading")), ct);
        var writingDone = await db.WritingSubmissions.CountAsync(w => w.UserId == userId, ct);
        var grammarRows = byQuestion.Where(b => b.Key.StartsWith("grammar/")).ToList();
        int? grammarAccuracy = grammarRows.Sum(b => b.N) == 0 ? null : (int)Math.Round(100.0 * grammarRows.Sum(b => b.Ok) / grammarRows.Sum(b => b.N));
        var achievementsEarned = await db.UserAchievements.CountAsync(a => a.UserId == userId, ct);

        var recent = await db.UserActivity.AsNoTracking().Where(a => a.UserId == userId)
            .OrderByDescending(a => a.RecordedAt).Take(10)
            .Select(a => new ActivityDto(a.Id, a.ActivityType, a.Reference, a.XpEarned, a.OccurredAt)).ToListAsync(ct);

        var placement = await db.AssessmentResults.AsNoTracking().Where(a => a.UserId == userId && a.AssessmentType == "placement")
            .OrderByDescending(a => a.CreatedAt).Select(a => new PlacementSummaryDto(a.Score, a.MaxScore, a.RecommendedLevel, a.CreatedAt))
            .FirstOrDefaultAsync(ct);

        return new DashboardDto(user.DisplayName, profile.CurrentLevel, totalXp, series[^1].Xp, profile.DailyGoalXp,
            StreakCalculator.Effective(state, today), state.Longest, state.LastActive,
            completedLessons, vocabCount, favCount, quizzes.Count, quizAvg, series, weak, recent, placement,
            revisionDue, dailyDone, dailyTotal, speakingSessions, readingDone, writingDone, grammarAccuracy, achievementsEarned,
            await Content.LessonRecommender.NextAsync(db, userId, profile.CurrentLevel, 3, "next in your course", ct),
            await journey.DashboardAsync(userId, ct));
    }
}
