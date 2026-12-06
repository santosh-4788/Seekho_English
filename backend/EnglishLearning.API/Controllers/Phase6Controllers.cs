using EnglishLearning.API.Infrastructure;
using EnglishLearning.Application;
using EnglishLearning.Domain.Entities;
using EnglishLearning.Domain.Enums;
using EnglishLearning.Infrastructure.Data;
using EnglishLearning.Infrastructure.Phase6;
using EnglishLearning.Infrastructure.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;

namespace EnglishLearning.API.Controllers;

[ApiController]
[Authorize]
[Route("api")]
public class Phase6Controller(NewsService news, TranslationService translation, WritingService writing) : ControllerBase
{
    [HttpGet("news")]
    public Task<IReadOnlyList<NewsListItemDto>> News([FromQuery] string? category, [FromQuery] int page = 1, CancellationToken ct = default) => news.ListAsync(category, page, ct);

    [HttpGet("news/{id:int}")]
    public async Task<ActionResult<NewsArticleDto>> Article(int id, CancellationToken ct) => await news.GetAsync(id, ct) is { } a ? a : NotFound();

    [HttpPost("translate"), EnableRateLimiting("speech")]
    public Task<TranslationDto> Translate(TranslateRequest req, CancellationToken ct) => translation.TranslateAsync(req.Text, req.Direction, ct);

    [HttpPost("writing"), EnableRateLimiting("speech")]
    public Task<WritingResultDto> Submit(WritingSubmitRequest req, CancellationToken ct) => writing.SubmitAsync(User.Id(), req, ct);

    [HttpGet("writing")]
    public Task<IReadOnlyList<WritingSubmissionDto>> Writing(CancellationToken ct) => writing.HistoryAsync(User.Id(), ct);

    [HttpDelete("writing/{id:guid}")]
    public async Task<IActionResult> DeleteWriting(Guid id, CancellationToken ct) => await writing.DeleteAsync(User.Id(), id, ct) ? NoContent() : NotFound();

    /// <summary>Writing Academy tasks (all writing questions in the bank, grouped by the app).</summary>
    [HttpGet("writing/tasks")]
    public async Task<IReadOnlyList<QuestionDto>> WritingTasks([FromServices] AppDbContext db, CancellationToken ct) =>
        (await db.PracticeQuestions.AsNoTracking().Include(q => q.Options).Where(q => q.IsActive && q.Type == QuestionType.Writing).OrderBy(q => q.Level).ThenBy(q => q.Key).ToListAsync(ct))
            .Select(q => EnglishLearning.Infrastructure.Practice.QuestionBank.ToDto(q, null)).ToList();

    /// <summary>Reading Academy: every passage (by level) and one passage with its questions.</summary>
    [HttpGet("reading/passages")]
    public async Task<IEnumerable<object>> Passages([FromServices] AppDbContext db, CancellationToken ct) =>
        await db.ReadingPassages.AsNoTracking().Where(p => p.IsActive).OrderBy(p => p.Level).ThenBy(p => p.Title)
            .Select(p => new { p.Slug, p.Title, p.Level, Words = p.Text.Length / 6 }).ToListAsync(ct);

    [HttpGet("reading/passages/{slug}")]
    public async Task<ActionResult<QuizSetDto>> Passage(string slug, [FromServices] AppDbContext db, [FromServices] EnglishLearning.Infrastructure.Practice.QuizService quizzes, CancellationToken ct)
    {
        var p = await db.ReadingPassages.AsNoTracking().SingleOrDefaultAsync(x => x.Slug == slug && x.IsActive, ct);
        if (p is null) return NotFound();
        var keys = await db.PracticeQuestions.AsNoTracking().Where(q => q.PassageId == p.Id && q.IsActive).OrderBy(q => q.Key).Select(q => q.Key).ToListAsync(ct);
        return await quizzes.SetAsync($"reading/{p.Slug}", "reading", p.Title, null, true, keys, ct);
    }
}

[ApiController]
[Authorize(Roles = Roles.AdminOrAbove)]
[Route("api/admin/news")]
public class AdminNewsController(NewsService news, AppDbContext db, AuditService audit) : ControllerBase
{
    [HttpGet("feeds")]
    public Task<IReadOnlyList<NewsFeedDto>> Feeds(CancellationToken ct) => news.FeedsAsync(ct);

    [HttpPost("feeds")]
    public async Task<IActionResult> Add(NewsFeedRequest req, CancellationToken ct)
    {
        if (NewsService.ValidateUrl(req.Url) is { } err) return this.Problem(400, err);
        if (await db.NewsFeeds.AnyAsync(f => f.Url == req.Url, ct)) return this.Problem(409, "This feed is already in the list.");
        db.NewsFeeds.Add(new NewsFeed { Url = req.Url, SourceName = req.SourceName.Trim(), Category = req.Category, IsEnabled = req.IsEnabled, Note = req.Note });
        audit.Add("news.feed.add", null, User.Id(), HttpContext.Client(), req.Url);
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    [HttpPut("feeds/{id:int}")]
    public async Task<IActionResult> Update(int id, NewsFeedRequest req, CancellationToken ct)
    {
        if (NewsService.ValidateUrl(req.Url) is { } err) return this.Problem(400, err);
        var f = await db.NewsFeeds.FindAsync([id], ct);
        if (f is null) return NotFound();
        (f.Url, f.SourceName, f.Category, f.IsEnabled, f.Note) = (req.Url, req.SourceName.Trim(), req.Category, req.IsEnabled, req.Note);
        audit.Add("news.feed.update", null, User.Id(), HttpContext.Client(), $"{req.Url}: {(req.IsEnabled ? "enabled" : "disabled")}");
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    [HttpDelete("feeds/{id:int}")]
    public async Task<IActionResult> Delete(int id, CancellationToken ct)
    {
        if (await db.NewsFeeds.Where(f => f.Id == id).ExecuteDeleteAsync(ct) == 0) return NotFound();
        audit.Add("news.feed.delete", null, User.Id(), HttpContext.Client(), id.ToString());
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    [HttpPost("refresh")]
    public async Task<NewsRefreshResultDto> Refresh(CancellationToken ct)
    {
        var r = await news.RefreshAsync(ct);
        audit.Add("news.refresh", null, User.Id(), HttpContext.Client(), $"{r.Added} added, {r.Errors.Count} errors", r.Errors.Count == 0);
        await db.SaveChangesAsync(ct);
        return r;
    }
}
