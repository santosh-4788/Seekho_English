using EnglishLearning.Application;
using EnglishLearning.Application.Games;
using EnglishLearning.Domain.Enums;
using EnglishLearning.Infrastructure.Data;
using EnglishLearning.Infrastructure.Practice;
using Microsoft.EntityFrameworkCore;

namespace EnglishLearning.Infrastructure.Phase7;

/// <summary>Weekly / monthly reports (spec §26) and admin learning statistics (§28) — all from real records.</summary>
public class ReportService(AppDbContext db, QuizService quizzes)
{
    public async Task<ReportDto> ReportAsync(Guid userId, string period, CancellationToken ct)
    {
        var today = await quizzes.TodayAsync(userId, ct);
        var month = period == "month";
        var from = month ? new DateOnly(today.Year, today.Month, 1) : today.AddDays(-(((int)today.DayOfWeek + 6) % 7));
        var prevFrom = month ? from.AddMonths(-1) : from.AddDays(-7);
        var acts = await db.UserActivity.AsNoTracking().Where(a => a.UserId == userId && a.LocalDate >= prevFrom && a.LocalDate <= today)
            .Select(a => new { a.ActivityType, a.Reference, a.XpEarned, a.LocalDate, a.RecordedAt }).ToListAsync(ct);
        var cur = acts.Where(a => a.LocalDate >= from).ToList();
        var prev = acts.Where(a => a.LocalDate < from).ToList();

        // Approximate UTC window for tables without a local date.
        var utcFrom = from.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc).AddHours(-14);
        var utcPrevFrom = prevFrom.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc).AddHours(-14);
        var responses = await db.QuizResponses.AsNoTracking().Where(r => r.UserId == userId && !r.SelfAssessed && r.AnsweredAt >= utcPrevFrom)
            .Select(r => new { r.TopicKey, r.IsCorrect, r.AnsweredAt }).ToListAsync(ct);
        var curR = responses.Where(r => r.AnsweredAt >= utcFrom).ToList();
        var prevR = responses.Where(r => r.AnsweredAt < utcFrom).ToList();
        static string Skill(string topic) => topic.StartsWith("grammar/") ? "grammar" : topic == "vocabulary" ? "vocabulary" : topic is "reading" ? "reading" : topic is "listening" ? "listening" : topic.StartsWith("lesson/") ? "lessons" : "other";
        var skills = curR.GroupBy(r => Skill(r.TopicKey)).Select(g => new SkillAccuracyDto(g.Key, g.Count(), (int)Math.Round(100.0 * g.Count(x => x.IsCorrect) / g.Count()))).OrderBy(s => s.Skill).ToList();

        var attempts = await db.QuizAttempts.AsNoTracking().Where(a => a.UserId == userId && a.CompletedAt >= utcFrom).Select(a => new { a.QuizKey, a.DurationSeconds }).ToListAsync(ct);
        var gameSeconds = await db.GameScores.AsNoTracking().Where(g => g.UserId == userId && g.LocalDate >= from).SumAsync(g => (int?)g.DurationSeconds, ct) ?? 0;
        var sessions = await db.SpeakingSessions.AsNoTracking().Where(s => s.UserId == userId && s.StartedAt >= utcFrom).Select(s => new { s.StartedAt, s.LastActivityAt, s.LearnerTurns }).ToListAsync(ct);
        var speakingSeconds = sessions.Sum(s => Math.Min(3600, (s.LastActivityAt - s.StartedAt).TotalSeconds));
        var minutes = (int)Math.Round((attempts.Sum(a => a.DurationSeconds ?? 0) + gameSeconds + speakingSeconds) / 60);
        var writing = await db.WritingSubmissions.CountAsync(w => w.UserId == userId && w.CreatedAt >= utcFrom, ct);
        var earned = await db.UserAchievements.AsNoTracking().Where(a => a.UserId == userId && a.EarnedAt >= utcFrom).Select(a => a.AchievementKey).ToListAsync(ct);
        var achievements = AchievementCatalog.All.Where(a => earned.Contains(a.Key)).Select(a => new AchievementDto(a.Key, a.Emoji, a.Title, a.HindiTitle, a.Description, DateTime.UtcNow)).ToList();
        int Acc(IEnumerable<bool> xs) { var l = xs.ToList(); return l.Count == 0 ? 0 : (int)Math.Round(100.0 * l.Count(x => x) / l.Count); }

        var daily = Enumerable.Range(0, today.DayNumber - from.DayNumber + 1).Select(i => from.AddDays(i)).Select(d => new DailyXpPoint(d, cur.Where(a => a.LocalDate == d).Sum(a => a.XpEarned))).ToList();
        return new ReportDto(month ? "month" : "week", from, today, cur.Sum(a => a.XpEarned), prev.Sum(a => a.XpEarned), cur.Select(a => a.LocalDate).Distinct().Count(), minutes,
            cur.Count(a => a.ActivityType == "lesson.complete" && a.Reference is { } r && (r.StartsWith("lesson/") || r.StartsWith("grammar/"))),
            cur.Count(a => a.ActivityType == "quiz.complete"), Acc(curR.Select(r => r.IsCorrect)), prevR.Count == 0 ? null : Acc(prevR.Select(r => r.IsCorrect)), skills,
            cur.Count(a => a.ActivityType == "vocabulary.add"), sessions.Count(s => s.LearnerTurns > 0), writing,
            attempts.Count(a => a.QuizKey.StartsWith("reading/") || a.QuizKey.StartsWith("quiz/topic/reading")), attempts.Count(a => a.QuizKey.StartsWith("listening/")),
            cur.Count(a => a.ActivityType == "game.play"), cur.Where(a => a.ActivityType == "quiz.complete" && a.Reference?.StartsWith("daily/") == true).Select(a => a.LocalDate).Distinct().Count(),
            achievements, daily);
    }

    public async Task<IReadOnlyList<AdminUserStatsDto>> AdminStatsAsync(CancellationToken ct)
    {
        var weekAgo = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(-7));
        var monthAgo = DateTime.UtcNow.AddDays(-30);
        var users = await db.Users.AsNoTracking().OrderBy(u => u.DisplayName).Select(u => new
        {
            u.Id, u.DisplayName,
            Role = db.UserRoles.Where(ur => ur.UserId == u.Id).Join(db.Roles, ur => ur.RoleId, r => r.Id, (ur, r) => r.Name).FirstOrDefault(),
        }).ToListAsync(ct);
        var acts = await db.UserActivity.AsNoTracking().GroupBy(a => a.UserId).Select(g => new
        {
            g.Key, Last = g.Max(a => a.RecordedAt), Total = g.Sum(a => a.XpEarned), Week = g.Where(a => a.LocalDate >= weekAgo).Sum(a => a.XpEarned),
            Lessons = g.Count(a => a.ActivityType == "lesson.complete"), Quizzes = g.Count(a => a.ActivityType == "quiz.complete"),
            Speaking = g.Count(a => a.ActivityType == "speaking.session"), Games = g.Count(a => a.ActivityType == "game.play"), Words = g.Count(a => a.ActivityType == "vocabulary.add"),
        }).ToDictionaryAsync(x => x.Key, ct);
        var acc = await db.QuizResponses.AsNoTracking().Where(r => !r.SelfAssessed && r.AnsweredAt >= monthAgo).GroupBy(r => r.UserId)
            .Select(g => new { g.Key, N = g.Count(), Ok = g.Count(x => x.IsCorrect) }).ToDictionaryAsync(x => x.Key, ct);
        var streaks = await db.DailyStreaks.AsNoTracking().ToDictionaryAsync(s => s.UserId, s => s.CurrentStreak, ct);
        return users.Select(u =>
        {
            var a = acts.GetValueOrDefault(u.Id);
            var r = acc.GetValueOrDefault(u.Id);
            return new AdminUserStatsDto(u.Id, u.DisplayName, u.Role ?? "", a?.Last, a?.Week ?? 0, a?.Total ?? 0, streaks.GetValueOrDefault(u.Id), a?.Lessons ?? 0, a?.Quizzes ?? 0,
                r is null || r.N == 0 ? null : (int)Math.Round(100.0 * r.Ok / r.N), a?.Speaking ?? 0, a?.Games ?? 0, a?.Words ?? 0);
        }).ToList();
    }
}
