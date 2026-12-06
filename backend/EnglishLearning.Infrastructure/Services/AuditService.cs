using EnglishLearning.Domain.Entities;
using EnglishLearning.Infrastructure.Data;

namespace EnglishLearning.Infrastructure.Services;

/// <summary>Request context needed for audit rows, supplied by the API layer.</summary>
public record ClientInfo(string? IpAddress, string? UserAgent)
{
    public string? UserAgentTrimmed => UserAgent is { Length: > 256 } ua ? ua[..256] : UserAgent;
}

public static class AuditActions
{
    public const string LoginSucceeded = "login.success";
    public const string LoginFailed = "login.failed";
    public const string Logout = "logout";
    public const string TokenReuse = "token.reuse";
    public const string PasswordChanged = "password.changed";
    public const string PasswordResetRequested = "password.reset-requested";
    public const string PasswordResetByAdmin = "password.reset-by-admin";
    public const string Registered = "user.registered";
    public const string UserCreated = "user.created";
    public const string UserUpdated = "user.updated";
    public const string UserDisabled = "user.disabled";
    public const string UserEnabled = "user.enabled";
    public const string ParentLinked = "parent.linked";
    public const string ParentUnlinked = "parent.unlinked";
    public const string SettingsChanged = "settings.changed";
    public const string SessionsRevoked = "sessions.revoked";
}

public class AuditService(AppDbContext db)
{
    /// <summary>Adds an audit row to the current unit of work; the caller saves.</summary>
    public void Add(string action, Guid? userId, Guid? actorId, ClientInfo? client, string? detail = null, bool success = true)
    {
        db.AuditLogs.Add(new AuditLog
        {
            Action = action,
            UserId = userId,
            ActorUserId = actorId ?? userId,
            IpAddress = client?.IpAddress,
            UserAgent = client?.UserAgentTrimmed,
            Detail = detail is { Length: > 500 } ? detail[..500] : detail,
            Success = success,
        });
    }
}
