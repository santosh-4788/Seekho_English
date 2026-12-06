using EnglishLearning.Application.Learning;
using EnglishLearning.Domain.Entities;
using EnglishLearning.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;

namespace EnglishLearning.Infrastructure.Services;

/// <summary>Records learning activity and keeps XP-derived state (streak) consistent. The caller saves.</summary>
public class ActivityService(AppDbContext db, UserMapper mapper)
{
    /// <summary>Device clocks can be wrong; activity older than this is accepted but dated at the limit.</summary>
    public static readonly TimeSpan MaxBackdate = TimeSpan.FromDays(30);

    public async Task<UserActivity> RecordAsync(Guid userId, Guid activityId, string type, string? reference, int xp, DateTime clientTime, CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        var occurred = clientTime.ToUniversalTime();
        if (occurred > now) occurred = now;
        if (occurred < now - MaxBackdate) occurred = now - MaxBackdate;

        var profile = await mapper.EnsureProfileAsync(userId, ct);
        var tz = UserMapper.ResolveTimeZone(profile.TimeZone);
        var day = DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(occurred, tz));

        var activity = new UserActivity
        {
            Id = activityId, UserId = userId, ActivityType = type, Reference = reference,
            XpEarned = xp, OccurredAt = occurred, RecordedAt = now, LocalDate = day,
        };
        db.UserActivity.Add(activity);

        var streak = await db.DailyStreaks.FindAsync([userId], ct);
        if (streak is null) { streak = new DailyStreak { UserId = userId }; db.DailyStreaks.Add(streak); }

        var state = new StreakCalculator.State(streak.CurrentStreak, streak.LongestStreak, streak.LastActiveDate);
        if (state.LastActive is { } last && day < last)
        {
            // Late offline activity for an earlier day may fill a gap: rebuild from all known days.
            var days = await db.UserActivity.Where(a => a.UserId == userId).Select(a => a.LocalDate).Distinct().ToListAsync(ct);
            days.Add(day);
            var rebuilt = StreakCalculator.Rebuild(days);
            state = rebuilt with { Longest = Math.Max(rebuilt.Longest, streak.LongestStreak) };
        }
        else
        {
            state = StreakCalculator.Apply(state, day);
        }
        streak.CurrentStreak = state.Current;
        streak.LongestStreak = state.Longest;
        streak.LastActiveDate = state.LastActive;
        streak.UpdatedAt = now;
        return activity;
    }
}
