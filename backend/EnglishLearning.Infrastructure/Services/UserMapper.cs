using EnglishLearning.Application;
using EnglishLearning.Domain.Entities;
using EnglishLearning.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;

namespace EnglishLearning.Infrastructure.Services;

public class UserMapper(AppDbContext db)
{
    public async Task<UserProfile> EnsureProfileAsync(Guid userId, CancellationToken ct)
    {
        var p = await db.UserProfiles.FindAsync([userId], ct);
        if (p is not null) return p;
        p = new UserProfile { UserId = userId };
        db.UserProfiles.Add(p);
        return p;
    }

    public async Task<CurrentUserDto> CurrentUserAsync(AppUser user, IList<string> roles, CancellationToken ct)
    {
        var p = await EnsureProfileAsync(user.Id, ct);
        return new CurrentUserDto(user.Id, user.UserName ?? "", user.DisplayName, user.Email, [.. roles],
            user.MustChangePassword, p.AvatarFile is not null, ToDto(p));
    }

    public static ProfileDto ToDto(UserProfile p) => new(p.LearnerType, p.ExplanationLanguage, p.CurrentLevel,
        p.AgeGroup, p.DailyGoalXp, p.TimeZone, p.Theme, p.OnboardingCompleted);

    public static TimeZoneInfo ResolveTimeZone(string? id)
    {
        if (!string.IsNullOrWhiteSpace(id) && TimeZoneInfo.TryFindSystemTimeZoneById(id, out var tz)) return tz;
        return TimeZoneInfo.TryFindSystemTimeZoneById("Asia/Kolkata", out var ist) ? ist : TimeZoneInfo.Utc;
    }
}
