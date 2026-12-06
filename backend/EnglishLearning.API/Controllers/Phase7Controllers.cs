using EnglishLearning.API.Infrastructure;
using EnglishLearning.Application;
using EnglishLearning.Domain.Enums;
using EnglishLearning.Infrastructure.Phase7;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace EnglishLearning.API.Controllers;

[ApiController]
[Authorize]
[Route("api")]
public class Phase7Controller(FluencyService fluency, ChallengeService challenges, ReportService reports) : ControllerBase
{
    // ---- fluency assessment
    [HttpGet("assessment/fluency/start")]
    public Task<FluencyTestDto> StartFluency([FromQuery] CefrLevel? level, CancellationToken ct) => fluency.BuildAsync(User.Id(), level, ct);

    [HttpPost("assessment/fluency"), EnableRateLimiting("speech")]
    public Task<FluencyResultDto> SubmitFluency(FluencySubmitRequest req, CancellationToken ct) => fluency.SubmitAsync(User.Id(), req, ct);

    [HttpGet("assessment/fluency/history")]
    public Task<IReadOnlyList<FluencyResultDto>> FluencyHistory(CancellationToken ct) => fluency.HistoryAsync(User.Id(), ct);

    // ---- challenges, milestones, leaderboard, certificates
    [HttpGet("challenges")]
    public Task<GamificationDto> Challenges(CancellationToken ct) => challenges.OverviewAsync(User.Id(), ct);

    [HttpGet("challenges/{slug}")]
    public async Task<ActionResult<ProgramDto>> Program(string slug, CancellationToken ct) => await challenges.ProgramAsync(User.Id(), slug, ct) is { } p ? p : NotFound();

    [HttpPost("challenges/{slug}/enrol")]
    public async Task<IActionResult> Enrol(string slug, CancellationToken ct) => await challenges.EnrolAsync(User.Id(), slug, ct) is { } err ? this.Problem(409, err) : NoContent();

    [HttpPost("challenges/{slug}/leave")]
    public async Task<IActionResult> Leave(string slug, CancellationToken ct) => await challenges.LeaveAsync(User.Id(), slug, ct) ? NoContent() : NotFound();

    [HttpGet("leaderboard")]
    public Task<LeaderboardDto> Leaderboard([FromQuery] string period = "week", CancellationToken ct = default) => challenges.LeaderboardAsync(User.Id(), period, ct);

    [HttpPut("leaderboard/opt-in")]
    public async Task<IActionResult> OptIn(LeaderboardOptInRequest req, CancellationToken ct) => await challenges.SetOptInAsync(User.Id(), req.OptIn!.Value, ct) is { } err ? this.Problem(403, err) : NoContent();

    [HttpGet("certificates")]
    public Task<IReadOnlyList<CertificateDto>> Certificates(CancellationToken ct) => challenges.CertificatesAsync(User.Id(), ct);

    // ---- reports
    [HttpGet("reports")]
    public Task<ReportDto> Report([FromQuery] string period = "week", CancellationToken ct = default) => reports.ReportAsync(User.Id(), period, ct);
}

[ApiController]
[Authorize(Roles = Roles.AdminOrAbove)]
[Route("api/admin/stats")]
public class AdminStatsController(ReportService reports) : ControllerBase
{
    [HttpGet]
    public Task<IReadOnlyList<AdminUserStatsDto>> Stats(CancellationToken ct) => reports.AdminStatsAsync(ct);
}
