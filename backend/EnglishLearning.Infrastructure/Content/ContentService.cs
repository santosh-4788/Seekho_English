using System.Text.Json;
using EnglishLearning.Application;
using EnglishLearning.Domain.Entities;
using EnglishLearning.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;

namespace EnglishLearning.Infrastructure.Content;

/// <summary>Read side of the curriculum and the Grammar Academy (published content only).</summary>
public class ContentService(AppDbContext db)
{
    public async Task<CurriculumDto> CurriculumAsync(CancellationToken ct)
    {
        var levels = await db.LearningLevels.AsNoTracking().OrderBy(l => l.Order).ToListAsync(ct);
        var courses = await db.Courses.AsNoTracking().OrderBy(c => c.Order).ToListAsync(ct);
        var lessons = await db.Lessons.AsNoTracking().Where(l => l.IsPublished && l.CourseId != null).OrderBy(l => l.Order)
            .Select(l => new { l.CourseId, l.Slug, l.Title, l.HindiTitle, l.Kind, l.GrammarTopicSlug, l.Minutes, l.ContentHash })
            .ToListAsync(ct);
        return new CurriculumDto(levels.Select(l => new LevelDto(l.Slug, l.Title, l.HindiTitle, l.Cefr, l.Order, l.Description, l.HindiDescription,
            courses.Where(c => c.LevelId == l.Id).Select(c => new CourseDto(c.Slug, c.Title, c.HindiTitle, c.Order,
                lessons.Where(x => x.CourseId == c.Id).Select(x => new LessonSummaryDto(x.Slug, x.Title, x.HindiTitle, x.Kind, x.GrammarTopicSlug, x.Minutes, x.ContentHash)).ToList()
            )).ToList())).ToList());
    }

    public async Task<LessonDto?> LessonAsync(string slug, CancellationToken ct)
    {
        var l = await db.Lessons.AsNoTracking().Include(x => x.Course).ThenInclude(c => c!.Level).SingleOrDefaultAsync(x => x.Slug == slug && x.IsPublished, ct);
        if (l is null) return null;

        // Previous / next follow the curriculum order across courses and levels.
        var order = await db.Lessons.AsNoTracking().Where(x => x.IsPublished && x.CourseId != null)
            .OrderBy(x => x.Course!.Level!.Order).ThenBy(x => x.Course!.Order).ThenBy(x => x.Order)
            .Select(x => x.Slug).ToListAsync(ct);
        var i = order.IndexOf(l.Slug);
        GrammarTopicDto? grammar = null;
        if (l.Kind == "grammar" && l.GrammarTopicSlug is { } g) grammar = await GrammarTopicAsync(g, ct);

        return new LessonDto(l.Slug, l.Title, l.HindiTitle, l.Kind, l.GrammarTopicSlug, l.Minutes, l.ContentHash,
            l.Course?.Level?.Slug, l.Course?.Level?.Title, l.Course?.Slug, l.Course?.Title,
            i > 0 ? order[i - 1] : null, i >= 0 && i < order.Count - 1 ? order[i + 1] : null,
            Parse(l.BodyJson), grammar);
    }

    public async Task<IReadOnlyList<GrammarSummaryDto>> GrammarListAsync(CancellationToken ct) =>
        await db.GrammarTopics.AsNoTracking().Where(g => g.IsPublished).OrderBy(g => g.Order)
            .Select(g => new GrammarSummaryDto(g.Slug, g.Title, g.HindiTitle, g.Category, g.Level, g.Order, g.Summary, g.ContentHash))
            .ToListAsync(ct);

    public async Task<GrammarTopicDto?> GrammarTopicAsync(string slug, CancellationToken ct)
    {
        var g = await db.GrammarTopics.AsNoTracking().SingleOrDefaultAsync(x => x.Slug == slug && x.IsPublished, ct);
        return g is null ? null : ToDto(g);
    }

    public static GrammarTopicDto ToDto(GrammarTopic g) =>
        new(g.Slug, g.Title, g.HindiTitle, g.Category, g.Level, g.Order, g.Summary, g.ContentHash, Parse(g.BodyJson));

    private static JsonElement Parse(string json) => JsonSerializer.Deserialize<JsonElement>(json);
}
