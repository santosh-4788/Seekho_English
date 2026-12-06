using EnglishLearning.Application;
using EnglishLearning.Domain.Enums;
using EnglishLearning.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;

namespace EnglishLearning.Infrastructure.Content;

/// <summary>
/// "Recommended lessons": the learner's next unfinished curriculum lessons, in curriculum order, starting at the given
/// level and moving up when that level is finished. Built only from the learner's own progress rows.
/// </summary>
public static class LessonRecommender
{
    public static async Task<IReadOnlyList<RecommendationDto>> NextAsync(AppDbContext db, Guid userId, CefrLevel level, int take, string reason, CancellationToken ct)
    {
        var done = (await db.UserProgress.AsNoTracking()
            .Where(p => p.UserId == userId && p.Status == ProgressStatus.Completed && p.ContentKey.StartsWith("lesson/"))
            .Select(p => p.ContentKey).ToListAsync(ct)).Select(k => k[7..]).ToHashSet();
        var lessons = await db.Lessons.AsNoTracking()
            .Where(l => l.IsPublished && l.Course != null && l.Course.Level != null && l.Course.Level.Cefr >= level)
            .OrderBy(l => l.Course!.Level!.Order).ThenBy(l => l.Course!.Order).ThenBy(l => l.Order)
            .Select(l => new { l.Slug, l.Title, Cefr = l.Course!.Level!.Cefr, l.Minutes }).ToListAsync(ct);
        return lessons.Where(l => !done.Contains(l.Slug)).Take(take)
            .Select(l => new RecommendationDto("lesson", l.Title, $"{reason} · {(l.Cefr == CefrLevel.PreA1 ? "Pre-A1" : l.Cefr.ToString())} · {l.Minutes} min", $"/learn/{l.Slug}"))
            .ToList();
    }
}
