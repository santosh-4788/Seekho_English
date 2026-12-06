using System.Text;
using EnglishLearning.API.Infrastructure;
using EnglishLearning.Application;
using EnglishLearning.Domain.Enums;
using EnglishLearning.Infrastructure.Content;
using EnglishLearning.Infrastructure.Data;
using EnglishLearning.Infrastructure.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace EnglishLearning.API.Controllers;

[ApiController]
[Authorize]
[Route("api")]
public class CurriculumController(ContentService content) : ControllerBase
{
    [HttpGet("curriculum")]
    public Task<CurriculumDto> Curriculum(CancellationToken ct) => content.CurriculumAsync(ct);

    [HttpGet("lessons/{slug}")]
    public async Task<ActionResult<LessonDto>> Lesson(string slug, CancellationToken ct) =>
        await content.LessonAsync(slug, ct) is { } l ? l : NotFound();

    [HttpGet("grammar")]
    public Task<IReadOnlyList<GrammarSummaryDto>> Grammar(CancellationToken ct) => content.GrammarListAsync(ct);

    [HttpGet("grammar/{slug}")]
    public async Task<ActionResult<GrammarTopicDto>> GrammarTopic(string slug, CancellationToken ct) =>
        await content.GrammarTopicAsync(slug, ct) is { } g ? g : NotFound();
}

[ApiController]
[Authorize]
[Route("api/dictionary")]
public class DictionaryController(DictionaryService dictionary) : ControllerBase
{
    [HttpGet("search")]
    public Task<DictionarySearchDto> Search([FromQuery] string? q, [FromQuery] int limit = 20, CancellationToken ct = default) =>
        dictionary.SearchAsync(q, limit, ct);

    /// <summary>Opening a word adds it to the caller's own search history (pass record=false to skip).</summary>
    [HttpGet("words/{headword}")]
    public async Task<ActionResult<DictionaryWordDto>> Word(string headword, [FromQuery] bool record = true, CancellationToken ct = default) =>
        await dictionary.WordAsync(headword, record ? User.Id() : null, ct) is { } w ? w : NotFound();

    [HttpGet("history")]
    public Task<IReadOnlyList<DictionaryHistoryItemDto>> History(CancellationToken ct) => dictionary.HistoryAsync(User.Id(), ct);

    [HttpDelete("history")]
    public async Task<IActionResult> ClearHistory(CancellationToken ct) { await dictionary.ClearHistoryAsync(User.Id(), ct); return NoContent(); }

    [HttpGet("word-of-the-day")]
    public async Task<ActionResult<WordOfTheDayDto>> WordOfTheDay(CancellationToken ct) =>
        await dictionary.WordOfTheDayAsync(User.Id(), ct) is { } w ? w : NotFound();

    [HttpGet("daily-challenge")]
    public async Task<ActionResult<DailyChallengeDto>> DailyChallenge(CancellationToken ct) =>
        await dictionary.DailyChallengeAsync(User.Id(), ct) is { } c ? c : NotFound();

    [HttpGet("sources")]
    public Task<IReadOnlyList<DictionarySourceDto>> Sources(CancellationToken ct) => dictionary.SourcesAsync(ct);

    /// <summary>The curated entries, so each device can search them offline.</summary>
    [HttpGet("curated")]
    public Task<IReadOnlyList<DictionaryEntryDto>> Curated(CancellationToken ct) => dictionary.CuratedAsync(ct);
}

[ApiController]
[Authorize(Roles = Roles.AdminOrAbove)]
[Route("api/admin/content")]
public class AdminContentController(ContentImporter importer, DictionaryService dictionary, AuditService audit, AppDbContext db) : ControllerBase
{
    public const long MaxPackBytes = 2 * 1024 * 1024;
    public const long MaxCsvBytes = 5 * 1024 * 1024;
    public const long MaxFreeDictBytes = 25 * 1024 * 1024;

    [HttpGet]
    public async Task<ContentStatusDto> Status(CancellationToken ct)
    {
        var lessons = await db.Lessons.AsNoTracking().Include(l => l.Course).OrderBy(l => l.Course!.Level!.Order).ThenBy(l => l.Course!.Order).ThenBy(l => l.Order).ToListAsync(ct);
        var grammar = await db.GrammarTopics.AsNoTracking().OrderBy(g => g.Order).ToListAsync(ct);
        var imports = await db.ContentImports.AsNoTracking().OrderByDescending(i => i.Id).Take(15)
            .Select(i => new ContentImportDto(i.Id, i.Kind, i.Name, i.Added, i.Updated, i.Note, i.ImportedAt)).ToListAsync(ct);
        return new ContentStatusDto(
            await db.LearningLevels.CountAsync(ct), await db.Courses.CountAsync(ct),
            lessons.Count(l => l.IsPublished), lessons.Count(l => !l.IsPublished),
            grammar.Count(g => g.IsPublished), grammar.Count(g => !g.IsPublished),
            await dictionary.SourcesAsync(ct), imports,
            lessons.Select(l => new AdminContentItemDto(l.Slug, l.Title, l.Source.ToString(), l.IsPublished, l.Course?.Title)).ToList(),
            grammar.Select(g => new AdminContentItemDto(g.Slug, g.Title, g.Source.ToString(), g.IsPublished, g.Level.ToString())).ToList());
    }

    /// <summary>Re-imports the content bundled with this server version.</summary>
    [HttpPost("reimport")]
    public async Task<ActionResult<ImportResultDto>> Reimport(CancellationToken ct)
    {
        var r = (await importer.ImportBundledAsync(force: true, User.Id(), ct))!;
        await AuditAsync("content.reimport", $"{r.Added} added, {r.Updated} updated, {r.Problems.Count} problems", ct);
        return r;
    }

    /// <summary>Upload a grammar topic, lesson or dictionary pack (JSON, same format as /learning-content).</summary>
    [HttpPost("upload"), RequestSizeLimit(MaxPackBytes + 64 * 1024)]
    public async Task<ActionResult<ImportResultDto>> Upload(IFormFile file, CancellationToken ct)
    {
        if (file.Length is 0 or > MaxPackBytes) return this.Problem(400, "Choose a JSON file up to 2 MB.");
        if (!file.FileName.EndsWith(".json", StringComparison.OrdinalIgnoreCase)) return this.Problem(400, "Only .json content packs can be uploaded here.");
        using var reader = new StreamReader(file.OpenReadStream(), Encoding.UTF8);
        var r = await importer.ImportPackAsync(file.FileName, await reader.ReadToEndAsync(ct), User.Id(), ct);
        await AuditAsync("content.upload", $"{file.FileName}: {r.Kind} {r.Name}, {(r.Problems.Count == 0 ? "imported" : "rejected")}", ct, r.Problems.Count == 0);
        return r.Problems.Count == 0 ? r : UnprocessableEntity(r);
    }

    /// <summary>Upload a word list: CSV with columns word, pos, hindi, definition, example, example_hindi, synonyms, antonyms, level.</summary>
    [HttpPost("dictionary-csv"), RequestSizeLimit(MaxCsvBytes + 64 * 1024)]
    public async Task<ActionResult<ImportResultDto>> DictionaryCsv(IFormFile file, CancellationToken ct)
    {
        if (file.Length is 0 or > MaxCsvBytes) return this.Problem(400, "Choose a CSV file up to 5 MB.");
        if (!file.FileName.EndsWith(".csv", StringComparison.OrdinalIgnoreCase)) return this.Problem(400, "Only .csv files can be uploaded here.");
        var r = await importer.ImportDictionaryCsvAsync(file.FileName, file.OpenReadStream(), User.Id(), ct);
        await AuditAsync("content.dictionary-csv", $"{file.FileName}: {r.Added} added, {r.Updated} replaced", ct, r.Added + r.Updated > 0);
        return r.Added + r.Updated > 0 ? r : UnprocessableEntity(r);
    }

    /// <summary>Upload the FreeDict eng-hin.tei file (GPL). Replaces any earlier FreeDict import.</summary>
    [HttpPost("freedict"), RequestSizeLimit(MaxFreeDictBytes + 64 * 1024), RequestFormLimits(MultipartBodyLengthLimit = MaxFreeDictBytes + 64 * 1024)]
    public async Task<ActionResult<ImportResultDto>> FreeDict(IFormFile file, CancellationToken ct)
    {
        if (file.Length is 0 or > MaxFreeDictBytes) return this.Problem(400, "Choose the eng-hin.tei file (up to 25 MB).");
        if (!file.FileName.EndsWith(".tei", StringComparison.OrdinalIgnoreCase) && !file.FileName.EndsWith(".xml", StringComparison.OrdinalIgnoreCase))
            return this.Problem(400, "Expected the FreeDict .tei file.");
        ImportResultDto r;
        try { r = await importer.ImportFreeDictAsync(file.FileName, file.OpenReadStream(), User.Id(), ct); }
        catch (System.Xml.XmlException ex) { return this.Problem(400, $"The file is not valid TEI XML: {ex.Message}"); }
        await AuditAsync("content.freedict", $"{file.FileName}: {r.Added} entries", ct, r.Added > 0);
        return r.Added > 0 ? r : UnprocessableEntity(r);
    }

    [HttpPut("lessons/{slug}/published")]
    public async Task<IActionResult> PublishLesson(string slug, PublishRequest req, CancellationToken ct)
    {
        if (!await importer.SetLessonPublishedAsync(slug, req.Published!.Value, ct)) return NotFound();
        await AuditAsync("content.publish", $"lesson {slug}: {(req.Published.Value ? "shown" : "hidden")}", ct);
        return NoContent();
    }

    [HttpPut("grammar/{slug}/published")]
    public async Task<IActionResult> PublishGrammar(string slug, PublishRequest req, CancellationToken ct)
    {
        if (!await importer.SetGrammarPublishedAsync(slug, req.Published!.Value, ct)) return NotFound();
        await AuditAsync("content.publish", $"grammar {slug}: {(req.Published.Value ? "shown" : "hidden")}", ct);
        return NoContent();
    }

    private async Task AuditAsync(string action, string detail, CancellationToken ct, bool success = true)
    {
        audit.Add(action, null, User.Id(), HttpContext.Client(), detail.Length > 500 ? detail[..500] : detail, success);
        await db.SaveChangesAsync(ct);
    }
}
