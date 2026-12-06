using System.Text;
using EnglishLearning.API.Infrastructure;
using EnglishLearning.Application;
using EnglishLearning.Domain.Enums;
using EnglishLearning.Infrastructure.Data;
using EnglishLearning.Infrastructure.Practice;
using EnglishLearning.Infrastructure.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace EnglishLearning.API.Controllers;

[ApiController]
[Authorize]
[Route("api/quizzes")]
public class QuizzesController(QuizService quizzes) : ControllerBase
{
    /// <summary>Builds a quiz from the bank (answers included; the server re-grades when the attempt syncs).</summary>
    [HttpPost("build")]
    public async Task<ActionResult<QuizSetDto>> Build(BuildQuizRequest req, CancellationToken ct)
    {
        var (set, error) = await quizzes.BuildAsync(User.Id(), req, ct);
        return set is not null ? set : this.Problem(400, error);
    }

    [HttpGet("topics")]
    public Task<IReadOnlyList<TopicInfoDto>> Topics(CancellationToken ct) => quizzes.TopicsAsync(ct);

    [HttpGet("history")]
    public Task<IReadOnlyList<QuizHistoryItemDto>> History([FromQuery] int take = 50, CancellationToken ct = default) => quizzes.HistoryAsync(User.Id(), take, ct);

    [HttpGet("stats")]
    public Task<QuizStatsDto> Stats(CancellationToken ct) => quizzes.StatsAsync(User.Id(), ct);

    [HttpGet("{id:guid}")]
    public async Task<ActionResult<QuizReviewDto>> Review(Guid id, CancellationToken ct) =>
        await quizzes.ReviewAsync(User.Id(), id, ct) is { } r ? r : NotFound();
}

[ApiController]
[Authorize]
[Route("api/practice/daily")]
public class DailyPracticeController(DailyPracticeService daily) : ControllerBase
{
    /// <summary>Today's plan. Passing a different difficulty rebuilds the unfinished sections.</summary>
    [HttpGet]
    public Task<DailyPracticeDto> Today([FromQuery] Difficulty? difficulty, CancellationToken ct) => daily.TodayAsync(User.Id(), difficulty, ct);

    [HttpGet("history")]
    public Task<IReadOnlyList<DailyDayDto>> History([FromQuery] int days = 30, CancellationToken ct = default) => daily.HistoryAsync(User.Id(), days, ct);
}

[ApiController]
[Authorize]
[Route("api/revision")]
public class RevisionController(RevisionService revision, QuizService quizzes) : ControllerBase
{
    [HttpGet]
    public Task<RevisionSummaryDto> Summary(CancellationToken ct) => revision.SummaryAsync(User.Id(), quizzes, ct);
}

[ApiController]
[Authorize(Roles = Roles.AdminOrAbove)]
[Route("api/admin/questions")]
public class AdminQuestionsController(QuestionImporter importer, AuditService audit, AppDbContext db) : ControllerBase
{
    public const long MaxImportBytes = 5 * 1024 * 1024;

    [HttpGet]
    public async Task<PagedResult<AdminQuestionDto>> List([FromQuery] string? q, [FromQuery] QuestionType? type, [FromQuery] string? topic,
        [FromQuery] string? source, [FromQuery] int page = 1, [FromQuery] int pageSize = 50, CancellationToken ct = default)
    {
        pageSize = Math.Clamp(pageSize, 10, 200);
        page = Math.Max(1, page);
        var query = db.PracticeQuestions.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(q)) { var t = q.Trim(); query = query.Where(x => x.Key.Contains(t) || x.Prompt.Contains(t)); }
        if (type is { } ty) query = query.Where(x => x.Type == ty);
        if (!string.IsNullOrWhiteSpace(topic)) query = query.Where(x => x.TopicKey == topic);
        if (source == "uploaded") query = query.Where(x => x.Source != ContentSource.Bundled);
        else if (source == "built-in") query = query.Where(x => x.Source == ContentSource.Bundled);
        var total = await query.CountAsync(ct);
        var rows = await query.OrderBy(x => x.Key).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);
        var keys = rows.Select(r => r.Key).ToList();
        var stats = await db.QuizResponses.AsNoTracking().Where(r => keys.Contains(r.QuestionKey) && !r.SelfAssessed)
            .GroupBy(r => r.QuestionKey).Select(g => new { g.Key, N = g.Count(), Ok = g.Count(x => x.IsCorrect) }).ToDictionaryAsync(x => x.Key, ct);
        return new PagedResult<AdminQuestionDto>(rows.Select(r =>
        {
            var s = stats.GetValueOrDefault(r.Key);
            return new AdminQuestionDto(r.Key, r.Type, r.TopicKey, r.Level, r.Difficulty, r.Prompt.Length > 160 ? r.Prompt[..160] + "…" : r.Prompt,
                r.Source.ToString(), r.IsActive, s?.N ?? 0, s is null || s.N == 0 ? 0 : (int)Math.Round(100.0 * s.Ok / s.N));
        }).ToList(), total, page, pageSize);
    }

    [HttpPut("{key}/active")]
    public async Task<IActionResult> SetActive(string key, ActiveRequest req, CancellationToken ct)
    {
        var n = await db.PracticeQuestions.Where(x => x.Key == key).ExecuteUpdateAsync(s => s.SetProperty(x => x.IsActive, req.Active!.Value), ct);
        if (n == 0) return NotFound();
        audit.Add("questions.active", null, User.Id(), HttpContext.Client(), $"{key}: {(req.Active!.Value ? "active" : "inactive")}");
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    /// <summary>Import questions from CSV or Excel (.xlsx) using the template's columns. All-or-nothing.</summary>
    [HttpPost("import"), RequestSizeLimit(MaxImportBytes + 64 * 1024)]
    public async Task<ActionResult<ImportResultDto>> Import(IFormFile file, CancellationToken ct)
    {
        if (file.Length is 0 or > MaxImportBytes) return this.Problem(400, "Choose a CSV or Excel file up to 5 MB.");
        if (!file.FileName.EndsWith(".csv", StringComparison.OrdinalIgnoreCase) && !file.FileName.EndsWith(".xlsx", StringComparison.OrdinalIgnoreCase))
            return this.Problem(400, "Only .csv and .xlsx files can be imported.");
        await using var copy = new MemoryStream();
        await file.CopyToAsync(copy, ct);
        copy.Position = 0;
        var r = await importer.ImportAsync(file.FileName, copy, User.Id(), ct);
        audit.Add("questions.import", null, User.Id(), HttpContext.Client(), $"{file.FileName}: {r.Added} added, {r.Updated} updated, {r.Problems.Count} problems", r.Problems.Count == 0);
        await db.SaveChangesAsync(ct);
        return r.Problems.Count == 0 ? r : UnprocessableEntity(r);
    }

    [HttpGet("export")]
    public async Task<IActionResult> Export([FromQuery] bool all = false, CancellationToken ct = default) =>
        File(Encoding.UTF8.GetBytes(await importer.ExportCsvAsync(all, ct)), "text/csv", all ? "questions-all.csv" : "questions-uploaded.csv");

    [HttpGet("template")]
    public IActionResult Template() => File(Encoding.UTF8.GetBytes(QuestionImporter.Template()), "text/csv", "question-template.csv");
}
