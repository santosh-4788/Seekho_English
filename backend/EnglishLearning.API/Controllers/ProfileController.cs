using EnglishLearning.API.Infrastructure;
using EnglishLearning.Application;
using EnglishLearning.Domain.Entities;
using EnglishLearning.Domain.Enums;
using EnglishLearning.Infrastructure.Auth;
using EnglishLearning.Infrastructure.Data;
using EnglishLearning.Infrastructure.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace EnglishLearning.API.Controllers;

[ApiController]
[Authorize]
[Route("api/profile")]
public class ProfileController(AppDbContext db, UserManager<AppUser> users, UserMapper mapper, AvatarStore avatars, IOptions<RefreshCookieOptions> cookie) : ControllerBase
{
    [HttpPut]
    public async Task<ActionResult<CurrentUserDto>> Update(UpdateProfileRequest req, CancellationToken ct)
    {
        var user = await users.FindByIdAsync(User.Id().ToString());
        if (user is null) return NotFound();
        var roles = await users.GetRolesAsync(user);
        var isChild = roles.Contains(Roles.Child);
        var p = await mapper.EnsureProfileAsync(user.Id, ct);

        if (req.DisplayName is { } dn) user.DisplayName = dn.Trim();
        if (req.Email is not null)
        {
            if (isChild) return this.Problem(403, "Child accounts do not store an email address.");
            var r = await users.SetEmailAsync(user, string.IsNullOrWhiteSpace(req.Email) ? null : req.Email.Trim());
            if (!r.Succeeded) return this.Problem(400, string.Join(" ", r.Errors.Select(e => e.Description)));
        }
        if (req.TimeZone is { } tz)
        {
            if (!TimeZoneInfo.TryFindSystemTimeZoneById(tz, out _)) return this.Problem(400, "Unknown time zone.");
            p.TimeZone = tz;
        }
        if (req.LearnerType is { } lt && Enum.IsDefined(lt)) p.LearnerType = isChild ? LearnerType.Child : lt;
        if (req.ExplanationLanguage is { } el && Enum.IsDefined(el)) p.ExplanationLanguage = el;
        if (req.CurrentLevel is { } lvl && Enum.IsDefined(lvl)) p.CurrentLevel = lvl;
        if (req.AgeGroup is { } ag && Enum.IsDefined(ag) && isChild && ag != AgeGroup.NotApplicable) p.AgeGroup = ag;
        if (req.DailyGoalXp is { } goal) p.DailyGoalXp = goal;
        if (req.Theme is { } th && Enum.IsDefined(th)) p.Theme = th;
        if (req.OnboardingCompleted is { } oc) p.OnboardingCompleted = oc;
        p.UpdatedAt = user.UpdatedAt = DateTime.UtcNow;
        await users.UpdateAsync(user);
        await db.SaveChangesAsync(ct);
        return await mapper.CurrentUserAsync(user, roles, ct);
    }

    [HttpPost("avatar"), RequestSizeLimit(AvatarStore.MaxBytes + 64_000)]
    public async Task<IActionResult> UploadAvatar(IFormFile file, CancellationToken ct)
    {
        if (file is null || file.Length == 0) return this.Problem(400, "Choose an image file.");
        if (file.Length > AvatarStore.MaxBytes) return this.Problem(400, "Image must be 1 MB or smaller.");
        using var ms = new MemoryStream();
        await file.CopyToAsync(ms, ct);
        var bytes = ms.ToArray();
        var ext = AvatarStore.DetectImageType(bytes);
        if (ext is null) return this.Problem(400, "Only PNG, JPEG or WebP images are allowed.");

        var p = await mapper.EnsureProfileAsync(User.Id(), ct);
        p.AvatarFile = await avatars.SaveAsync(User.Id(), bytes, ext, ct);
        p.UpdatedAt = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    /// <summary>Own picture, or a linked child's for a parent, or anyone's for an admin.</summary>
    [HttpGet("avatar/{userId:guid}")]
    public async Task<IActionResult> GetAvatar(Guid userId, CancellationToken ct)
    {
        var me = User.Id();
        var allowed = userId == me || User.IsInRole(Roles.SuperAdmin) || User.IsInRole(Roles.Admin)
            || await db.ParentChildAccounts.AnyAsync(l => l.ParentUserId == me && l.ChildUserId == userId, ct);
        if (!allowed) return NotFound();
        var file = await db.UserProfiles.Where(p => p.UserId == userId).Select(p => p.AvatarFile).SingleOrDefaultAsync(ct);
        var path = avatars.PathFor(file);
        if (path is null) return NotFound();
        Response.Headers.CacheControl = "private, max-age=300";
        return PhysicalFile(path, AvatarStore.ContentType(path));
    }

    [HttpDelete("avatar")]
    public async Task<IActionResult> DeleteAvatar(CancellationToken ct)
    {
        var p = await mapper.EnsureProfileAsync(User.Id(), ct);
        avatars.Delete(p.AvatarFile);
        p.AvatarFile = null;
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    [HttpGet("sessions")]
    public async Task<IEnumerable<SessionDto>> Sessions(CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        var currentHash = Request.Cookies[cookie.Value.Name] is { } raw ? TokenService.Hash(raw) : null;
        var rows = await db.UserSessions.AsNoTracking()
            .Where(s => s.UserId == User.Id() && s.RevokedAt == null && s.ExpiresAt > now)
            .OrderByDescending(s => s.LastUsedAt).ToListAsync(ct);
        return rows.Select(s => new SessionDto(s.Id, s.CreatedAt, s.LastUsedAt, s.ExpiresAt, s.UserAgent, s.IpAddress, s.TokenHash == currentHash));
    }

    [HttpDelete("sessions/{id:guid}")]
    public async Task<IActionResult> RevokeSession(Guid id, CancellationToken ct)
    {
        var s = await db.UserSessions.SingleOrDefaultAsync(x => x.Id == id && x.UserId == User.Id(), ct);
        if (s is null) return NotFound();
        await db.UserSessions.Where(x => x.FamilyId == s.FamilyId && x.RevokedAt == null)
            .ExecuteUpdateAsync(u => u.SetProperty(x => x.RevokedAt, DateTime.UtcNow).SetProperty(x => x.RevokedReason, "revoked-by-user"), ct);
        return NoContent();
    }

    [HttpGet("logins")]
    public async Task<IEnumerable<LoginHistoryDto>> Logins(CancellationToken ct) =>
        await db.AuditLogs.AsNoTracking()
            .Where(a => a.UserId == User.Id() && (a.Action == AuditActions.LoginSucceeded || a.Action == AuditActions.LoginFailed || a.Action == AuditActions.Logout))
            .OrderByDescending(a => a.Id).Take(30)
            .Select(a => new LoginHistoryDto(a.CreatedAt, a.Success, a.Action, a.IpAddress, a.UserAgent)).ToListAsync(ct);
}
