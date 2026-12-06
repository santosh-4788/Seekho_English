using EnglishLearning.API.Infrastructure;
using EnglishLearning.Application;
using EnglishLearning.Domain.Enums;
using EnglishLearning.Infrastructure.Data;
using EnglishLearning.Infrastructure.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace EnglishLearning.API.Controllers;

[ApiController]
[Authorize(Roles = Roles.AdminOrAbove)]
[Route("api/admin")]
public class AdminController(AdminService admin, SettingsService settings, DashboardService dashboards, AuditService audit, AppDbContext db) : ControllerBase
{
    [HttpGet("users")]
    public Task<IReadOnlyList<AdminUserDto>> Users(CancellationToken ct) => admin.ListAsync(ct);

    [HttpPost("users")]
    public async Task<IActionResult> Create(AdminCreateUserRequest req, CancellationToken ct)
    {
        var (outcome, id) = await admin.CreateAsync(req, User.Id(), User.IsSuperAdmin(), HttpContext.Client(), ct);
        return outcome.Ok ? Ok(new { id }) : this.Problem(outcome.Status, outcome.Error);
    }

    [HttpPut("users/{id:guid}")]
    public async Task<IActionResult> Update(Guid id, AdminUpdateUserRequest req, CancellationToken ct) =>
        Result(await admin.UpdateAsync(id, req, User.Id(), User.IsSuperAdmin(), HttpContext.Client(), ct));

    [HttpPost("users/{id:guid}/disabled")]
    public async Task<IActionResult> SetDisabled(Guid id, SetDisabledRequest req, CancellationToken ct) =>
        Result(await admin.SetDisabledAsync(id, req.Disabled, User.Id(), User.IsSuperAdmin(), HttpContext.Client(), ct));

    [HttpPost("users/{id:guid}/reset-password")]
    public async Task<IActionResult> ResetPassword(Guid id, AdminResetPasswordRequest req, CancellationToken ct) =>
        Result(await admin.ResetPasswordAsync(id, req.TemporaryPassword, User.Id(), User.IsSuperAdmin(), HttpContext.Client(), ct));

    [HttpGet("users/{id:guid}/dashboard")]
    public async Task<ActionResult<DashboardDto>> UserDashboard(Guid id, CancellationToken ct) =>
        await dashboards.GetAsync(id, ct) is { } d ? d : NotFound();

    [HttpPost("parent-links")]
    public async Task<IActionResult> Link(LinkParentRequest req, CancellationToken ct) =>
        Result(await admin.LinkParentAsync(req.ParentUserId, req.ChildUserId, true, User.Id(), HttpContext.Client(), ct));

    [HttpDelete("parent-links")]
    public async Task<IActionResult> Unlink([FromQuery] Guid parentUserId, [FromQuery] Guid childUserId, CancellationToken ct) =>
        Result(await admin.LinkParentAsync(parentUserId, childUserId, false, User.Id(), HttpContext.Client(), ct));

    [HttpGet("reset-requests")]
    public Task<List<ResetRequestDto>> ResetRequests(CancellationToken ct) => admin.PendingResetRequestsAsync(ct);

    [HttpGet("audit")]
    public Task<PagedResult<AuditLogDto>> Audit([FromQuery] int page = 1, [FromQuery] int pageSize = 50, [FromQuery] Guid? userId = null, CancellationToken ct = default) =>
        admin.AuditAsync(page, pageSize, userId, ct);

    [HttpGet("settings")]
    public Task<SystemSettingsDto> GetSettings(CancellationToken ct) => settings.GetAsync(ct);

    [HttpPut("settings"), Authorize(Roles = Roles.SuperAdmin)]
    public async Task<IActionResult> SaveSettings(SystemSettingsDto req, CancellationToken ct)
    {
        if (req.MaxUsers is < 1 or > 1000) return this.Problem(400, "Maximum users must be between 1 and 1000.");
        await settings.SaveAsync(req, ct);
        audit.Add(AuditActions.SettingsChanged, null, User.Id(), HttpContext.Client(), $"registration={req.PublicRegistrationEnabled}, maxUsers={req.MaxUsers}");
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    private IActionResult Result(AdminOutcome o) => o.Ok ? NoContent() : this.Problem(o.Status, o.Error);
}
