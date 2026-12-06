using System.Text.Json;
using EnglishLearning.API.Infrastructure;
using EnglishLearning.Application;
using EnglishLearning.Application.Learning;
using EnglishLearning.Domain.Entities;
using EnglishLearning.Domain.Enums;
using EnglishLearning.Infrastructure.Data;
using EnglishLearning.Infrastructure.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace EnglishLearning.API.Controllers;

[ApiController]
[Authorize]
[Route("api/dashboard")]
public class DashboardController(DashboardService dashboards) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<DashboardDto>> Get(CancellationToken ct) =>
        await dashboards.GetAsync(User.Id(), ct) is { } d ? d : NotFound();
}

[ApiController]
[Authorize]
[Route("api/assessment")]
public class AssessmentController(PlacementTest placement, AppDbContext db, ActivityService activity) : ControllerBase
{
    [HttpGet("placement")]
    public IReadOnlyList<PlacementQuestionDto> Questions() => placement.Questions();

    [HttpPost("placement")]
    public async Task<ActionResult<PlacementResultDto>> Submit(PlacementSubmitRequest req, CancellationToken ct)
    {
        var userId = User.Id();
        var result = placement.Score(req.Answers);
        var first = !await db.AssessmentResults.AnyAsync(a => a.UserId == userId && a.AssessmentType == "placement", ct);
        db.AssessmentResults.Add(new AssessmentResult
        {
            UserId = userId, AssessmentType = "placement", Score = result.Score, MaxScore = result.MaxScore,
            RecommendedLevel = result.RecommendedLevel, BreakdownJson = JsonSerializer.Serialize(result.Breakdown),
        });
        if (first)
            await activity.RecordAsync(userId, Guid.NewGuid(), "assessment.placement", placement.Id, XpRules.For("assessment.placement"), DateTime.UtcNow, ct);
        await db.SaveChangesAsync(ct);
        return result;
    }
}

[ApiController]
[Authorize]
[Route("api/sync")]
public class SyncController(SyncService sync) : ControllerBase
{
    [HttpPost("push")]
    public Task<SyncPushResponse> Push(SyncPushRequest req, CancellationToken ct) => sync.PushAsync(User.Id(), req, ct);

    [HttpGet("pull")]
    public Task<SyncPullResponse> Pull([FromQuery] long since, CancellationToken ct) => sync.PullAsync(User.Id(), Math.Max(0, since), ct);
}

/// <summary>Read-only view of linked children's progress for Parent accounts.</summary>
[ApiController]
[Authorize(Roles = Roles.Parent)]
[Route("api/parent")]
public class ParentController(AppDbContext db, DashboardService dashboards, EnglishLearning.Infrastructure.Games.GamesService games) : ControllerBase
{
    /// <summary>Learning report for one linked child (games, stars, missions, time, achievements).</summary>
    [HttpGet("children/{id:guid}/report")]
    public async Task<ActionResult<ChildReportDto>> Report(Guid id, CancellationToken ct) =>
        await games.ReportAsync(User.Id(), id, ct) is { } r ? r : NotFound();

    [HttpGet("children")]
    public async Task<IEnumerable<ChildSummaryDto>> Children(CancellationToken ct)
    {
        var me = User.Id();
        var children = await db.ParentChildAccounts.AsNoTracking().Where(l => l.ParentUserId == me)
            .Select(l => new { l.ChildUserId, l.Child!.DisplayName, l.Child.IsDisabled }).ToListAsync(ct);
        var result = new List<ChildSummaryDto>();
        foreach (var c in children.Where(c => !c.IsDisabled))
        {
            var age = await db.UserProfiles.Where(p => p.UserId == c.ChildUserId).Select(p => p.AgeGroup).SingleOrDefaultAsync(ct);
            if (await dashboards.GetAsync(c.ChildUserId, ct) is { } d) result.Add(new ChildSummaryDto(c.ChildUserId, c.DisplayName, age, d));
        }
        return result;
    }
}
