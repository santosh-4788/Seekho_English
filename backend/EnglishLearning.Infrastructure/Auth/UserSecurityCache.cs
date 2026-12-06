using EnglishLearning.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;

namespace EnglishLearning.Infrastructure.Auth;

public sealed record UserSecurityState(string? SecurityStamp, bool IsDisabled);

/// <summary>
/// Short-lived cache of each user's security stamp / disabled flag, checked on every authenticated request
/// so disabling an account or resetting a password takes effect immediately rather than at token expiry.
/// </summary>
public class UserSecurityCache(IMemoryCache cache)
{
    private static string Key(Guid id) => $"user-state:{id}";

    public void Invalidate(Guid userId) => cache.Remove(Key(userId));

    /// <summary>True if a token carrying <paramref name="tokenStamp"/> is still valid for this user.</summary>
    public async Task<bool> IsValidAsync(AppDbContext db, Guid userId, string? tokenStamp, CancellationToken ct = default)
    {
        async Task<UserSecurityState?> Load()
        {
            var s = await db.Users.AsNoTracking().Where(u => u.Id == userId)
                .Select(u => new UserSecurityState(u.SecurityStamp, u.IsDisabled)).SingleOrDefaultAsync(ct);
            cache.Set(Key(userId), s, TimeSpan.FromSeconds(30));
            return s;
        }
        var state = cache.TryGetValue(Key(userId), out UserSecurityState? cached) ? cached : await Load();
        // A mismatch may just mean the cache predates a freshly issued token: confirm against the database.
        if (state is not null && state.SecurityStamp != tokenStamp) state = await Load();
        return state is not null && !state.IsDisabled && state.SecurityStamp == tokenStamp;
    }
}
