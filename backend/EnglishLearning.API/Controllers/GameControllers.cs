using EnglishLearning.API.Infrastructure;
using EnglishLearning.Application;
using EnglishLearning.Domain.Enums;
using EnglishLearning.Infrastructure.Data;
using EnglishLearning.Infrastructure.Games;
using EnglishLearning.Infrastructure.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace EnglishLearning.API.Controllers;

[ApiController]
[Authorize]
[Route("api")]
public class GamesController(GamesService games) : ControllerBase
{
    [HttpGet("games")]
    public Task<GamesOverviewDto> Overview(CancellationToken ct) => games.OverviewAsync(User.Id(), ct);

    /// <summary>Content for one round. Scores come back through the sync op "game.score".</summary>
    [HttpGet("games/{slug}/data")]
    public async Task<ActionResult<GameDataDto>> Data(string slug, [FromQuery] int level = 1, [FromQuery] string? theme = null, CancellationToken ct = default) =>
        await games.DataAsync(User.Id(), slug, level, theme, ct) is { } d ? d : NotFound();

    [HttpGet("achievements")]
    public Task<IReadOnlyList<AchievementDto>> Achievements(CancellationToken ct) => games.AchievementsAsync(User.Id(), ct);

    [HttpGet("kids/content")]
    public KidsContentDto KidsContent() => GamesService.Kids();

    [HttpGet("kids/today")]
    public Task<KidsTodayDto> KidsToday(CancellationToken ct) => games.KidsTodayAsync(User.Id(), ct);
}

[ApiController]
[Authorize(Roles = Roles.AdminOrAbove)]
[Route("api/admin/games")]
public class AdminGamesController(AppDbContext db, AuditService audit) : ControllerBase
{
    [HttpGet]
    public async Task<IEnumerable<object>> List(CancellationToken ct) =>
        await db.LearningGames.AsNoTracking().OrderBy(g => g.Number).Select(g => new { g.Slug, g.Number, g.Title, g.Audience, g.IsActive }).ToListAsync(ct);

    [HttpPut("{slug}/active")]
    public async Task<IActionResult> SetActive(string slug, ActiveRequest req, CancellationToken ct)
    {
        if (await db.LearningGames.Where(g => g.Slug == slug).ExecuteUpdateAsync(s => s.SetProperty(g => g.IsActive, req.Active!.Value), ct) == 0) return NotFound();
        audit.Add("games.active", null, User.Id(), HttpContext.Client(), $"{slug}: {(req.Active!.Value ? "on" : "off")}");
        await db.SaveChangesAsync(ct);
        return NoContent();
    }
}
