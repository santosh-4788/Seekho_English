using System.Text.Json.Nodes;
using EnglishLearning.API.Infrastructure;
using EnglishLearning.Application.Learning;
using EnglishLearning.Domain.Enums;
using EnglishLearning.Infrastructure.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace EnglishLearning.API.Controllers;

/// <summary>Turns a refused journey request into the usual problem response (with "problems" for content edits).</summary>
internal static class JourneyErrors
{
    public static async Task<IActionResult> Run(ControllerBase c, Func<Task<IActionResult>> action)
    {
        try { return await action(); }
        catch (JourneyException e)
        {
            var r = c.Problem(e.Status, e.Message);
            if (e.Problems is { Count: > 0 } && r.Value is ProblemDetails pd) pd.Extensions["problems"] = e.Problems;
            return r;
        }
    }
}

[ApiController]
[Authorize]
[Route("api/journey")]
public class JourneyController(JourneyService journey) : ControllerBase
{
    [HttpGet]
    public Task<JourneyOverviewDto> Overview(CancellationToken ct) => journey.OverviewAsync(User.Id(), ct);

    [HttpGet("sessions/{id}")]
    public Task<IActionResult> Session(string id, CancellationToken ct) => JourneyErrors.Run(this, async () => Ok(await journey.SessionAsync(User.Id(), id, ct)));

    [HttpPost("sessions/{id}/learned")]
    public Task<IActionResult> Learned(string id, CancellationToken ct) => JourneyErrors.Run(this, async () => { await journey.LearnedAsync(User.Id(), id, ct); return NoContent(); });

    [HttpPost("sessions/{id}/practice")]
    public Task<IActionResult> Practice(string id, JourneyPracticeRequest req, CancellationToken ct) => JourneyErrors.Run(this, async () => { await journey.PracticeAsync(User.Id(), id, req, ct); return NoContent(); });

    [HttpPut("sessions/{id}/flags")]
    public Task<IActionResult> Flags(string id, JourneyFlagsRequest req, CancellationToken ct) => JourneyErrors.Run(this, async () => { await journey.FlagsAsync(User.Id(), id, req, ct); return NoContent(); });

    [HttpPost("sessions/{id}/attempt")]
    public Task<IActionResult> Attempt(string id, JourneyAttemptRequest req, CancellationToken ct) => JourneyErrors.Run(this, async () => Ok(await journey.AttemptAsync(User.Id(), id, req, ct)));
}

[ApiController]
[Authorize(Roles = Roles.AdminOrAbove)]
[Route("api/admin/journey")]
public class AdminJourneyController(JourneyService journey) : ControllerBase
{
    [HttpGet("settings")]
    public Task<JourneySettingsDto> Settings(CancellationToken ct) => journey.SettingsAsync(ct);

    [HttpPut("settings")]
    public Task<IActionResult> SaveSettings(JourneySettingsRequest req, CancellationToken ct) => JourneyErrors.Run(this, async () => { await journey.SaveSettingsAsync(User.Id(), req, ct); return NoContent(); });

    [HttpGet("progress")]
    public Task<IReadOnlyList<JourneyUserProgressDto>> Progress(CancellationToken ct) => journey.ProgressReportAsync(ct);

    [HttpGet("content")]
    public Task<IReadOnlyList<JourneyLevelInfoDto>> Content(CancellationToken ct) => journey.ContentListAsync(ct);

    [HttpGet("content/{level:int}")]
    public Task<IActionResult> Level(int level, CancellationToken ct) => JourneyErrors.Run(this, async () => Ok(await journey.LevelDocumentAsync(level, ct)));

    [HttpPut("content/{level:int}"), RequestSizeLimit(2_000_000)]
    public Task<IActionResult> SaveLevel(int level, [FromBody] JsonObject doc, CancellationToken ct) => JourneyErrors.Run(this, async () => { await journey.SaveLevelAsync(User.Id(), level, doc, ct); return NoContent(); });

    [HttpDelete("content/{level:int}")]
    public Task<IActionResult> ResetLevel(int level, CancellationToken ct) => JourneyErrors.Run(this, async () => { await journey.ResetLevelAsync(User.Id(), level, ct); return NoContent(); });
}
