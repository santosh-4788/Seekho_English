using EnglishLearning.Application;
using EnglishLearning.Domain.Entities;
using EnglishLearning.Domain.Enums;
using EnglishLearning.Infrastructure.Data;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace EnglishLearning.Infrastructure.Services;

public record AdminOutcome(int Status, string? Error)
{
    public static readonly AdminOutcome Success = new(200, null);
    public static AdminOutcome Fail(int status, string error) => new(status, error);
    public bool Ok => Error is null;
}

/// <summary>
/// User administration. Rules: only a SuperAdmin may create, edit or reset Admin/SuperAdmin accounts;
/// nobody can disable or demote themselves; the last enabled SuperAdmin can never be removed.
/// </summary>
public class AdminService(AppDbContext db, UserManager<AppUser> users, AuditService audit, AuthService auth, SettingsService settings, EnglishLearning.Infrastructure.Auth.UserSecurityCache securityCache)
{
    private static bool IsPrivileged(string role) => role is Roles.SuperAdmin or Roles.Admin;

    public async Task<IReadOnlyList<AdminUserDto>> ListAsync(CancellationToken ct)
    {
        var list = await db.Users.AsNoTracking().OrderBy(u => u.DisplayName).ToListAsync(ct);
        var roles = await (from ur in db.UserRoles join r in db.Roles on ur.RoleId equals r.Id select new { ur.UserId, r.Name }).ToListAsync(ct);
        var profiles = await db.UserProfiles.AsNoTracking().ToDictionaryAsync(p => p.UserId, ct);
        var streaks = await db.DailyStreaks.AsNoTracking().ToDictionaryAsync(s => s.UserId, ct);
        var xp = await db.UserActivity.GroupBy(a => a.UserId).Select(g => new { g.Key, Xp = g.Sum(a => a.XpEarned) }).ToDictionaryAsync(x => x.Key, x => x.Xp, ct);
        var links = await db.ParentChildAccounts.AsNoTracking().ToListAsync(ct);
        var now = DateTimeOffset.UtcNow;

        return list.Select(u => new AdminUserDto(
            u.Id, u.UserName ?? "", u.DisplayName, u.Email,
            roles.Where(r => r.UserId == u.Id).Select(r => r.Name!).ToArray(),
            u.IsDisabled, u.MustChangePassword, u.LockoutEnd > now, u.CreatedAt, u.LastLoginAt,
            profiles.TryGetValue(u.Id, out var p) ? p.CurrentLevel : CefrLevel.PreA1,
            xp.GetValueOrDefault(u.Id),
            streaks.TryGetValue(u.Id, out var s) ? s.CurrentStreak : 0,
            links.Where(l => l.ParentUserId == u.Id).Select(l => l.ChildUserId).ToArray(),
            links.Where(l => l.ChildUserId == u.Id).Select(l => l.ParentUserId).ToArray())).ToList();
    }

    public async Task<(AdminOutcome, Guid?)> CreateAsync(AdminCreateUserRequest req, Guid actorId, bool actorIsSuper, ClientInfo client, CancellationToken ct)
    {
        if (!Roles.All.Contains(req.Role)) return (AdminOutcome.Fail(400, "Unknown role."), null);
        if (IsPrivileged(req.Role) && !actorIsSuper) return (AdminOutcome.Fail(403, "Only a Super Admin can create administrator accounts."), null);
        if (!await settings.HasCapacityAsync(ct)) return (AdminOutcome.Fail(409, "The maximum number of active users has been reached. Raise the limit in Settings or disable an account first."), null);

        var user = new AppUser
        {
            UserName = req.UserName.Trim(), DisplayName = req.DisplayName.Trim(),
            // Child accounts never store an email address.
            Email = req.Role == Roles.Child ? null : NullIfEmpty(req.Email),
            MustChangePassword = true,
        };
        var result = await users.CreateAsync(user, req.TemporaryPassword);
        if (!result.Succeeded) return (AdminOutcome.Fail(400, string.Join(" ", result.Errors.Select(e => e.Description))), null);
        await users.AddToRoleAsync(user, req.Role);

        db.UserProfiles.Add(new UserProfile
        {
            UserId = user.Id,
            AgeGroup = req.Role == Roles.Child ? (req.AgeGroup is AgeGroup.Age4To7 or AgeGroup.Age8To12 ? req.AgeGroup.Value : AgeGroup.Age8To12) : AgeGroup.NotApplicable,
            LearnerType = req.Role == Roles.Child ? LearnerType.Child : LearnerType.NotSet,
        });
        db.DailyStreaks.Add(new DailyStreak { UserId = user.Id });
        audit.Add(AuditActions.UserCreated, user.Id, actorId, client, $"role={req.Role}");
        await db.SaveChangesAsync(ct);
        return (AdminOutcome.Success, user.Id);
    }

    public async Task<AdminOutcome> UpdateAsync(Guid id, AdminUpdateUserRequest req, Guid actorId, bool actorIsSuper, ClientInfo client, CancellationToken ct)
    {
        var user = await users.FindByIdAsync(id.ToString());
        if (user is null) return AdminOutcome.Fail(404, "User not found.");
        var currentRoles = await users.GetRolesAsync(user);
        var currentRole = currentRoles.FirstOrDefault() ?? Roles.Adult;
        if (IsPrivileged(currentRole) && !actorIsSuper) return AdminOutcome.Fail(403, "Only a Super Admin can edit administrator accounts.");

        var changes = new List<string>();
        if (req.Role is { } newRole && newRole != currentRole)
        {
            if (!Roles.All.Contains(newRole)) return AdminOutcome.Fail(400, "Unknown role.");
            if (IsPrivileged(newRole) && !actorIsSuper) return AdminOutcome.Fail(403, "Only a Super Admin can grant administrator roles.");
            if (id == actorId) return AdminOutcome.Fail(400, "You cannot change your own role.");
            if (currentRole == Roles.SuperAdmin && await CountEnabledSuperAdminsAsync(ct) <= 1)
                return AdminOutcome.Fail(400, "This is the last Super Admin; create another one first.");
            await users.RemoveFromRolesAsync(user, currentRoles);
            await users.AddToRoleAsync(user, newRole);
            await users.UpdateSecurityStampAsync(user);   // existing tokens carry the old role
            securityCache.Invalidate(id);
            changes.Add($"role {currentRole}->{newRole}");
            currentRole = newRole;
        }
        if (req.DisplayName is { } dn && dn.Trim() != user.DisplayName) { user.DisplayName = dn.Trim(); changes.Add("displayName"); }
        if (req.Email is not null)
        {
            var email = currentRole == Roles.Child ? null : NullIfEmpty(req.Email);
            if (email != user.Email)
            {
                var r = await users.SetEmailAsync(user, email);
                if (!r.Succeeded) return AdminOutcome.Fail(400, string.Join(" ", r.Errors.Select(e => e.Description)));
                changes.Add("email");
            }
        }
        if (currentRole == Roles.Child && user.Email is not null) { await users.SetEmailAsync(user, null); changes.Add("email cleared (child)"); }

        var profile = await db.UserProfiles.FindAsync([id], ct);
        if (profile is not null && req.AgeGroup is { } ag)
        {
            profile.AgeGroup = currentRole == Roles.Child ? ag : AgeGroup.NotApplicable;
            changes.Add("ageGroup");
        }
        user.UpdatedAt = DateTime.UtcNow;
        await users.UpdateAsync(user);
        if (changes.Count > 0) audit.Add(AuditActions.UserUpdated, id, actorId, client, string.Join(", ", changes));
        await db.SaveChangesAsync(ct);
        return AdminOutcome.Success;
    }

    public async Task<AdminOutcome> SetDisabledAsync(Guid id, bool disabled, Guid actorId, bool actorIsSuper, ClientInfo client, CancellationToken ct)
    {
        if (id == actorId) return AdminOutcome.Fail(400, "You cannot disable your own account.");
        var user = await users.FindByIdAsync(id.ToString());
        if (user is null) return AdminOutcome.Fail(404, "User not found.");
        var role = (await users.GetRolesAsync(user)).FirstOrDefault() ?? "";
        if (IsPrivileged(role) && !actorIsSuper) return AdminOutcome.Fail(403, "Only a Super Admin can disable administrator accounts.");
        if (disabled && role == Roles.SuperAdmin && await CountEnabledSuperAdminsAsync(ct) <= 1)
            return AdminOutcome.Fail(400, "This is the last Super Admin.");
        if (!disabled && user.IsDisabled && !await settings.HasCapacityAsync(ct))
            return AdminOutcome.Fail(409, "The maximum number of active users has been reached.");

        user.IsDisabled = disabled;
        user.UpdatedAt = DateTime.UtcNow;
        await users.UpdateAsync(user);
        if (disabled)
        {
            await users.UpdateSecurityStampAsync(user);         // invalidates outstanding access tokens
            await auth.RevokeAllAsync(id, "disabled", ct);      // and refresh tokens
        }
        securityCache.Invalidate(id);
        audit.Add(disabled ? AuditActions.UserDisabled : AuditActions.UserEnabled, id, actorId, client);
        await db.SaveChangesAsync(ct);
        return AdminOutcome.Success;
    }

    public async Task<AdminOutcome> ResetPasswordAsync(Guid id, string temporaryPassword, Guid actorId, bool actorIsSuper, ClientInfo client, CancellationToken ct)
    {
        var user = await users.FindByIdAsync(id.ToString());
        if (user is null) return AdminOutcome.Fail(404, "User not found.");
        var role = (await users.GetRolesAsync(user)).FirstOrDefault() ?? "";
        if (IsPrivileged(role) && !actorIsSuper && id != actorId) return AdminOutcome.Fail(403, "Only a Super Admin can reset administrator passwords.");

        var token = await users.GeneratePasswordResetTokenAsync(user);
        var result = await users.ResetPasswordAsync(user, token, temporaryPassword);   // also rotates the security stamp
        if (!result.Succeeded) return AdminOutcome.Fail(400, string.Join(" ", result.Errors.Select(e => e.Description)));
        user.MustChangePassword = true;
        user.UpdatedAt = DateTime.UtcNow;
        await users.SetLockoutEndDateAsync(user, null);
        await users.ResetAccessFailedCountAsync(user);
        await users.UpdateAsync(user);
        await auth.RevokeAllAsync(id, "password-reset", ct);
        securityCache.Invalidate(id);

        var now = DateTime.UtcNow;
        await db.PasswordResetRequests.Where(r => r.UserId == id && r.ResolvedAt == null)
            .ExecuteUpdateAsync(u => u.SetProperty(r => r.ResolvedAt, now).SetProperty(r => r.ResolvedByUserId, actorId), ct);
        audit.Add(AuditActions.PasswordResetByAdmin, id, actorId, client);
        await db.SaveChangesAsync(ct);
        return AdminOutcome.Success;
    }

    public async Task<AdminOutcome> LinkParentAsync(Guid parentId, Guid childId, bool link, Guid actorId, ClientInfo client, CancellationToken ct)
    {
        var parent = await users.FindByIdAsync(parentId.ToString());
        var child = await users.FindByIdAsync(childId.ToString());
        if (parent is null || child is null) return AdminOutcome.Fail(404, "User not found.");
        var existing = await db.ParentChildAccounts.FindAsync([parentId, childId], ct);
        if (link)
        {
            if (!await users.IsInRoleAsync(parent, Roles.Parent)) return AdminOutcome.Fail(400, "The first account must have the Parent role.");
            if (!await users.IsInRoleAsync(child, Roles.Child) && !await users.IsInRoleAsync(child, Roles.Student))
                return AdminOutcome.Fail(400, "Only Child or Student accounts can be linked to a parent.");
            if (existing is null) db.ParentChildAccounts.Add(new ParentChildLink { ParentUserId = parentId, ChildUserId = childId });
        }
        else if (existing is not null) db.ParentChildAccounts.Remove(existing);
        audit.Add(link ? AuditActions.ParentLinked : AuditActions.ParentUnlinked, childId, actorId, client, $"parent={parent.UserName}");
        await db.SaveChangesAsync(ct);
        return AdminOutcome.Success;
    }

    public Task<List<ResetRequestDto>> PendingResetRequestsAsync(CancellationToken ct) =>
        db.PasswordResetRequests.AsNoTracking().Where(r => r.ResolvedAt == null).OrderBy(r => r.RequestedAt)
            .Select(r => new ResetRequestDto(r.Id, r.UserId, r.User!.UserName!, r.User.DisplayName, r.RequestedAt)).ToListAsync(ct);

    public async Task<PagedResult<AuditLogDto>> AuditAsync(int page, int pageSize, Guid? userId, CancellationToken ct)
    {
        page = Math.Max(1, page); pageSize = Math.Clamp(pageSize, 10, 200);
        var q = db.AuditLogs.AsNoTracking().AsQueryable();
        if (userId is { } uid) q = q.Where(a => a.UserId == uid);
        var total = await q.CountAsync(ct);
        var rows = await q.OrderByDescending(a => a.Id).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);
        var ids = rows.SelectMany(r => new[] { r.UserId, r.ActorUserId }).OfType<Guid>().Distinct().ToList();
        var names = await db.Users.Where(u => ids.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.UserName, ct);
        return new PagedResult<AuditLogDto>(rows.Select(r => new AuditLogDto(r.Id, r.CreatedAt, r.UserId,
            r.UserId is { } u ? names.GetValueOrDefault(u) : null, r.ActorUserId,
            r.ActorUserId is { } a ? names.GetValueOrDefault(a) : null, r.Action, r.Detail, r.IpAddress, r.Success)).ToList(), total, page, pageSize);
    }

    private async Task<int> CountEnabledSuperAdminsAsync(CancellationToken ct) =>
        (await users.GetUsersInRoleAsync(Roles.SuperAdmin)).Count(u => !u.IsDisabled);

    private static string? NullIfEmpty(string? s) => string.IsNullOrWhiteSpace(s) ? null : s.Trim();
}
