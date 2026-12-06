using EnglishLearning.Application;
using EnglishLearning.Domain.Entities;
using EnglishLearning.Domain.Enums;
using EnglishLearning.Infrastructure.Auth;
using EnglishLearning.Infrastructure.Data;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace EnglishLearning.Infrastructure.Services;

public record AuthOutcome(int Status, string? Error, AuthResponse? Response = null, string? RefreshToken = null, DateTime? RefreshExpiresAt = null)
{
    public bool Ok => Error is null;
    public static AuthOutcome Fail(int status, string error) => new(status, error);
}

public class AuthService(
    AppDbContext db,
    UserManager<AppUser> users,
    TokenService tokens,
    AuditService audit,
    SettingsService settings,
    UserMapper mapper,
    IOptions<JwtOptions> jwt)
{
    /// <summary>A rotated token presented again within this window is treated as a benign multi-tab race, not theft.</summary>
    private static readonly TimeSpan RotationGrace = TimeSpan.FromSeconds(30);
    private const string InvalidCredentials = "Incorrect username or password.";

    public async Task<AuthOutcome> LoginAsync(LoginRequest req, ClientInfo client, CancellationToken ct)
    {
        var key = req.UserName.Trim();
        var user = await users.FindByNameAsync(key) ?? (key.Contains('@') ? await users.FindByEmailAsync(key) : null);
        if (user is null)
        {
            audit.Add(AuditActions.LoginFailed, null, null, client, $"unknown user '{Trunc(key, 64)}'", success: false);
            await db.SaveChangesAsync(ct);
            return AuthOutcome.Fail(401, InvalidCredentials);
        }

        if (await users.IsLockedOutAsync(user))
        {
            audit.Add(AuditActions.LoginFailed, user.Id, null, client, "locked out", success: false);
            await db.SaveChangesAsync(ct);
            return AuthOutcome.Fail(423, "Too many failed attempts. Try again in a few minutes.");
        }

        if (!await users.CheckPasswordAsync(user, req.Password))
        {
            await users.AccessFailedAsync(user);
            audit.Add(AuditActions.LoginFailed, user.Id, null, client, "bad password", success: false);
            await db.SaveChangesAsync(ct);
            return AuthOutcome.Fail(401, InvalidCredentials);
        }

        // Only reveal "disabled" once the password is proven, so it can't be used to probe usernames.
        if (user.IsDisabled)
        {
            audit.Add(AuditActions.LoginFailed, user.Id, null, client, "disabled", success: false);
            await db.SaveChangesAsync(ct);
            return AuthOutcome.Fail(403, "This account is disabled. Please contact your administrator.");
        }

        await users.ResetAccessFailedCountAsync(user);
        user.LastLoginAt = DateTime.UtcNow;
        audit.Add(AuditActions.LoginSucceeded, user.Id, null, client);
        return await IssueAsync(user, familyId: Guid.NewGuid(), previous: null, client, ct);
    }

    public async Task<AuthOutcome> RefreshAsync(string? refreshToken, ClientInfo client, CancellationToken ct)
    {
        if (string.IsNullOrEmpty(refreshToken)) return AuthOutcome.Fail(401, "Not signed in.");
        var hash = TokenService.Hash(refreshToken);
        var session = await db.UserSessions.Include(s => s.User).SingleOrDefaultAsync(s => s.TokenHash == hash, ct);
        var now = DateTime.UtcNow;
        if (session?.User is null) return AuthOutcome.Fail(401, "Session not found.");

        if (session.RevokedAt is not null)
        {
            var benignRace = session.ReplacedBySessionId is not null && now - session.RevokedAt.Value < RotationGrace;
            if (session.ReplacedBySessionId is not null && !benignRace)
            {
                // A rotated token came back long after rotation: assume it was stolen; end every session of this login.
                await RevokeFamilyAsync(session.FamilyId, "reuse-detected", ct);
                audit.Add(AuditActions.TokenReuse, session.UserId, null, client, "refresh token reuse; session family revoked", success: false);
                await db.SaveChangesAsync(ct);
            }
            return AuthOutcome.Fail(401, "Session ended. Please sign in again.");
        }
        if (session.ExpiresAt <= now) return AuthOutcome.Fail(401, "Session expired. Please sign in again.");
        if (session.User.IsDisabled)
        {
            session.RevokedAt = now; session.RevokedReason = "disabled";
            await db.SaveChangesAsync(ct);
            return AuthOutcome.Fail(403, "This account is disabled.");
        }

        return await IssueAsync(session.User, session.FamilyId, session, client, ct);
    }

    public async Task LogoutAsync(string? refreshToken, ClientInfo client, CancellationToken ct)
    {
        if (string.IsNullOrEmpty(refreshToken)) return;
        var hash = TokenService.Hash(refreshToken);
        var session = await db.UserSessions.SingleOrDefaultAsync(s => s.TokenHash == hash, ct);
        if (session is null) return;
        await RevokeFamilyAsync(session.FamilyId, "logout", ct);
        audit.Add(AuditActions.Logout, session.UserId, null, client);
        await db.SaveChangesAsync(ct);
    }

    public async Task<AuthOutcome> RegisterAsync(RegisterRequest req, ClientInfo client, CancellationToken ct)
    {
        var s = await settings.GetAsync(ct);
        if (!s.PublicRegistrationEnabled) return AuthOutcome.Fail(403, "Registration is invite-only. Ask your administrator for an account.");
        if (!await settings.HasCapacityAsync(ct)) return AuthOutcome.Fail(409, "This portal has reached its maximum number of users.");

        var user = new AppUser { UserName = req.UserName.Trim(), DisplayName = req.DisplayName.Trim(), Email = NullIfEmpty(req.Email) };
        var result = await users.CreateAsync(user, req.Password);
        if (!result.Succeeded) return AuthOutcome.Fail(400, string.Join(" ", result.Errors.Select(e => e.Description)));
        await users.AddToRoleAsync(user, Roles.Adult);
        db.UserProfiles.Add(new UserProfile { UserId = user.Id });
        db.DailyStreaks.Add(new DailyStreak { UserId = user.Id });
        audit.Add(AuditActions.Registered, user.Id, null, client);
        return await IssueAsync(user, Guid.NewGuid(), null, client, ct);
    }

    public async Task<AuthOutcome> ChangePasswordAsync(Guid userId, ChangePasswordRequest req, string? currentRefreshToken, ClientInfo client, CancellationToken ct)
    {
        var user = await users.FindByIdAsync(userId.ToString());
        if (user is null) return AuthOutcome.Fail(404, "User not found.");
        if (req.CurrentPassword == req.NewPassword) return AuthOutcome.Fail(400, "The new password must be different from the current one.");

        var result = await users.ChangePasswordAsync(user, req.CurrentPassword, req.NewPassword);
        if (!result.Succeeded)
        {
            var msg = result.Errors.Any(e => e.Code == "PasswordMismatch") ? "Current password is incorrect." : string.Join(" ", result.Errors.Select(e => e.Description));
            return AuthOutcome.Fail(400, msg);
        }
        user.MustChangePassword = false;
        user.UpdatedAt = DateTime.UtcNow;
        await users.UpdateAsync(user);

        // Sign out every other device; keep this one by issuing a fresh session.
        await RevokeAllAsync(user.Id, "password-changed", ct);
        audit.Add(AuditActions.PasswordChanged, user.Id, null, client);
        return await IssueAsync(user, Guid.NewGuid(), null, client, ct);
    }

    /// <summary>
    /// No email service is required: the request is queued for an administrator, who resets the password.
    /// The response is identical whether or not the account exists.
    /// </summary>
    public async Task ForgotPasswordAsync(ForgotPasswordRequest req, ClientInfo client, CancellationToken ct)
    {
        var key = req.UserNameOrEmail.Trim();
        var user = await users.FindByNameAsync(key) ?? (key.Contains('@') ? await users.FindByEmailAsync(key) : null);
        if (user is null || user.IsDisabled) return;
        var pending = await db.PasswordResetRequests.AnyAsync(r => r.UserId == user.Id && r.ResolvedAt == null, ct);
        if (!pending) db.PasswordResetRequests.Add(new PasswordResetRequest { UserId = user.Id });
        audit.Add(AuditActions.PasswordResetRequested, user.Id, null, client);
        await db.SaveChangesAsync(ct);
    }

    public async Task RevokeAllAsync(Guid userId, string reason, CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        await db.UserSessions.Where(s => s.UserId == userId && s.RevokedAt == null)
            .ExecuteUpdateAsync(u => u.SetProperty(s => s.RevokedAt, now).SetProperty(s => s.RevokedReason, reason), ct);
    }

    private async Task RevokeFamilyAsync(Guid familyId, string reason, CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        await db.UserSessions.Where(s => s.FamilyId == familyId && s.RevokedAt == null)
            .ExecuteUpdateAsync(u => u.SetProperty(s => s.RevokedAt, now).SetProperty(s => s.RevokedReason, reason), ct);
    }

    private async Task<AuthOutcome> IssueAsync(AppUser user, Guid familyId, UserSession? previous, ClientInfo client, CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        var raw = TokenService.NewRefreshToken();
        var session = new UserSession
        {
            UserId = user.Id,
            FamilyId = familyId,
            TokenHash = TokenService.Hash(raw),
            ExpiresAt = now.AddDays(jwt.Value.RefreshTokenDays),
            UserAgent = client.UserAgentTrimmed,
            IpAddress = client.IpAddress,
            CreatedAt = previous?.CreatedAt ?? now,   // "signed in at" survives rotation
            LastUsedAt = now,
        };
        db.UserSessions.Add(session);
        if (previous is not null)
        {
            previous.RevokedAt = now;
            previous.RevokedReason = "rotated";
            previous.ReplacedBySessionId = session.Id;
        }
        await db.SaveChangesAsync(ct);

        var roles = await users.GetRolesAsync(user);
        var (access, exp) = tokens.CreateAccessToken(user, roles);
        var dto = await mapper.CurrentUserAsync(user, roles, ct);
        return new AuthOutcome(200, null, new AuthResponse(access, exp, dto), raw, session.ExpiresAt);
    }

    private static string? NullIfEmpty(string? s) => string.IsNullOrWhiteSpace(s) ? null : s.Trim();
    private static string Trunc(string s, int n) => s.Length > n ? s[..n] : s;
}
