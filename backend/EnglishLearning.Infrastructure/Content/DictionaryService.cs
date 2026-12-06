using System.Text.Json;
using EnglishLearning.Application;
using EnglishLearning.Application.Content;
using EnglishLearning.Domain.Entities;
using EnglishLearning.Domain.Enums;
using EnglishLearning.Infrastructure.Data;
using EnglishLearning.Infrastructure.Services;
using Microsoft.EntityFrameworkCore;

namespace EnglishLearning.Infrastructure.Content;

/// <summary>Two-way English ↔ Hindi dictionary over the curated entries plus any imported datasets.</summary>
public class DictionaryService(AppDbContext db)
{
    public const int MaxQueryLength = 60;
    public const int HistoryKept = 200;
    private const string Esc = "\\";

    private static bool IsCurated(ContentSource s) => s is ContentSource.Bundled or ContentSource.Admin;
    private static string LikeEscape(string s) => s.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_");

    public async Task<DictionarySearchDto> SearchAsync(string? q, int limit, CancellationToken ct)
    {
        q = (q ?? "").Trim();
        if (q.Length > MaxQueryLength) q = q[..MaxQueryLength];
        limit = Math.Clamp(limit, 1, 50);
        if (q.Length == 0) return new DictionarySearchDto("en", q, []);

        if (HindiText.IsHindi(q))
        {
            var key = HindiText.Key(q);
            var prefix = LikeEscape(key) + "%";
            var rows = await db.DictionaryTranslations.AsNoTracking()
                .Where(t => t.HindiKey == key || EF.Functions.Like(t.HindiKey, prefix, Esc))
                .Join(db.DictionaryEntries, t => t.EntryId, e => e.Id, (t, e) => new { t.HindiKey, t.Order, e.Headword, e.HeadwordKey, e.PartOfSpeech, e.HindiMeaning, e.Level, e.Source, e.Rank })
                .OrderBy(x => x.HindiKey == key ? 0 : 1).ThenBy(x => x.Rank).ThenBy(x => x.Order).ThenBy(x => x.HindiKey.Length)
                .Take(limit * 6).ToListAsync(ct);
            var hits = rows.GroupBy(r => r.HeadwordKey).Select(g => g.First()).Take(limit)
                .Select(r => new DictionaryHitDto(r.Headword, r.PartOfSpeech, r.HindiMeaning, r.Level, IsCurated(r.Source))).ToList();
            return new DictionarySearchDto("hi", q, hits);
        }

        var k = q.ToLowerInvariant();
        var like = LikeEscape(k) + "%";
        var found = await db.DictionaryEntries.AsNoTracking()
            .Where(e => e.HeadwordKey == k || EF.Functions.Like(e.HeadwordKey, like, Esc))
            .OrderBy(e => e.HeadwordKey == k ? 0 : 1).ThenBy(e => e.Rank >= 1000 ? 1 : 0).ThenBy(e => e.HeadwordKey.Length).ThenBy(e => e.HeadwordKey).ThenBy(e => e.Rank)
            .Select(e => new { e.Headword, e.HeadwordKey, e.PartOfSpeech, e.HindiMeaning, e.Level, e.Source })
            .Take(limit * 4).ToListAsync(ct);
        if (found.Count < limit && k.Length >= 3)
        {
            var contains = "%" + LikeEscape(k) + "%";
            found.AddRange(await db.DictionaryEntries.AsNoTracking()
                .Where(e => EF.Functions.Like(e.HeadwordKey, contains, Esc) && !EF.Functions.Like(e.HeadwordKey, like, Esc))
                .OrderBy(e => e.Rank).ThenBy(e => e.HeadwordKey.Length)
                .Select(e => new { e.Headword, e.HeadwordKey, e.PartOfSpeech, e.HindiMeaning, e.Level, e.Source })
                .Take(limit * 2).ToListAsync(ct));
        }
        var result = found.GroupBy(r => r.HeadwordKey).Select(g => g.First()).Take(limit)
            .Select(r => new DictionaryHitDto(r.Headword, r.PartOfSpeech, r.HindiMeaning, r.Level, IsCurated(r.Source))).ToList();
        return new DictionarySearchDto("en", q, result);
    }

    /// <summary>Every entry for a headword (curated first). Records the lookup in the user's history.</summary>
    public async Task<DictionaryWordDto?> WordAsync(string headword, Guid? userId, CancellationToken ct)
    {
        var key = headword.Trim().ToLowerInvariant();
        if (key.Length is 0 or > 120) return null;
        var entries = await Entries(db.DictionaryEntries.Where(e => e.HeadwordKey == key)).OrderBy(e => e.Rank).ThenBy(e => e.Sense).ToListAsync(ct);
        if (entries.Count == 0) return null;

        if (userId is { } uid)
        {
            db.DictionaryLookups.Add(new DictionaryLookup { UserId = uid, Headword = entries[0].Headword });
            await db.SaveChangesAsync(ct);
            var stale = await db.DictionaryLookups.Where(h => h.UserId == uid).OrderByDescending(h => h.Id).Skip(HistoryKept).Select(h => h.Id).ToListAsync(ct);
            if (stale.Count > 0) await db.DictionaryLookups.Where(h => stale.Contains(h.Id)).ExecuteDeleteAsync(ct);
        }
        return new DictionaryWordDto(entries[0].Headword, entries.Select(ToDto).ToList());
    }

    public async Task<IReadOnlyList<DictionaryHistoryItemDto>> HistoryAsync(Guid userId, CancellationToken ct)
    {
        var rows = await db.DictionaryLookups.AsNoTracking().Where(h => h.UserId == userId).OrderByDescending(h => h.Id).Take(HistoryKept).ToListAsync(ct);
        return rows.GroupBy(h => h.Headword.ToLowerInvariant()).Select(g => g.First()).Take(30)
            .Select(h => new DictionaryHistoryItemDto(h.Headword, h.ViewedAt)).ToList();
    }

    public Task<int> ClearHistoryAsync(Guid userId, CancellationToken ct) =>
        db.DictionaryLookups.Where(h => h.UserId == userId).ExecuteDeleteAsync(ct);

    /// <summary>Same word for everyone on a given day; the day follows the learner's own time zone.</summary>
    public async Task<WordOfTheDayDto?> WordOfTheDayAsync(Guid userId, CancellationToken ct)
    {
        var date = await TodayAsync(userId, ct);
        var ids = await db.DictionaryEntries.AsNoTracking().Where(e => e.Source == ContentSource.Bundled).OrderBy(e => e.HeadwordKey).ThenBy(e => e.Sense).Select(e => e.Id).ToListAsync(ct);
        if (ids.Count == 0) return null;
        var id = ids[(int)((long)date.DayNumber * 7919 % ids.Count)];
        var entry = await Entries(db.DictionaryEntries.Where(e => e.Id == id)).SingleAsync(ct);
        return new WordOfTheDayDto(date.ToString("yyyy-MM-dd"), ToDto(entry));
    }

    /// <summary>Five "what does this word mean?" questions for today, from the curated entries.</summary>
    public async Task<DailyChallengeDto?> DailyChallengeAsync(Guid userId, CancellationToken ct)
    {
        var date = await TodayAsync(userId, ct);
        var pool = await db.DictionaryEntries.AsNoTracking().Where(e => e.Source == ContentSource.Bundled && e.HindiMeaning != null)
            .OrderBy(e => e.HeadwordKey).ThenBy(e => e.Sense)
            .Select(e => new { e.Headword, e.HindiMeaning, e.Definition }).ToListAsync(ct);
        var meanings = pool.Select(p => p.HindiMeaning!).Distinct().ToList();
        if (pool.Count < 5 || meanings.Count < 4) return null;

        var rng = new Random(date.DayNumber);   // deterministic per day, so every device shows the same challenge
        var picked = pool.OrderBy(_ => rng.Next()).GroupBy(p => p.Headword).Select(g => g.First()).Take(5).ToList();
        var questions = picked.Select(p =>
        {
            var options = meanings.Where(m => m != p.HindiMeaning).OrderBy(_ => rng.Next()).Take(3).Append(p.HindiMeaning!).OrderBy(_ => rng.Next()).ToList();
            return new ChallengeQuestionDto(p.Headword, $"What does “{p.Headword}” mean?", options, options.IndexOf(p.HindiMeaning!),
                $"{p.Headword} = {p.HindiMeaning}" + (p.Definition is null ? "" : $" — {p.Definition}"));
        }).ToList();
        var d = date.ToString("yyyy-MM-dd");
        return new DailyChallengeDto(d, $"dictionary/daily/{d}", questions);
    }

    public async Task<IReadOnlyList<DictionarySourceDto>> SourcesAsync(CancellationToken ct)
    {
        var counts = await db.DictionaryEntries.AsNoTracking().GroupBy(e => e.Source).Select(g => new { g.Key, Count = g.Count() }).ToListAsync(ct);
        var freedictNote = await db.ContentImports.AsNoTracking().Where(i => i.Kind == "dictionary-freedict").OrderByDescending(i => i.Id).Select(i => i.Name).FirstOrDefaultAsync(ct);
        return counts.OrderBy(c => c.Key).Select(c => c.Key switch
        {
            ContentSource.Bundled => new DictionarySourceDto("Seekho English curated dictionary", c.Count, "Original content of this portal", "Full entries: pronunciation, examples, synonyms, idioms."),
            ContentSource.Admin => new DictionarySourceDto("Added by your administrator", c.Count, "Provided by the portal administrator", null),
            ContentSource.CsvImport => new DictionarySourceDto("Imported word lists", c.Count, "Provided by the portal administrator", null),
            _ => new DictionarySourceDto("FreeDict English–Hindi", c.Count, ContentImporter.FreeDictLicence,
                "Basic entries (Hindi meanings and some examples). Quality varies; curated entries are shown first." + (freedictNote is null ? "" : $" Imported from {freedictNote}.")),
        }).ToList();
    }

    /// <summary>All curated entries, for the offline copy kept on each device.</summary>
    public async Task<IReadOnlyList<DictionaryEntryDto>> CuratedAsync(CancellationToken ct) =>
        (await Entries(db.DictionaryEntries.Where(e => e.Source == ContentSource.Bundled || e.Source == ContentSource.Admin))
            .OrderBy(e => e.HeadwordKey).ThenBy(e => e.Sense).ToListAsync(ct)).Select(ToDto).ToList();

    private static IQueryable<DictionaryEntry> Entries(IQueryable<DictionaryEntry> q) =>
        q.AsNoTracking().AsSplitQuery().Include(e => e.Translations).Include(e => e.Examples).Include(e => e.Synonyms).Include(e => e.Antonyms);

    private async Task<DateOnly> TodayAsync(Guid userId, CancellationToken ct)
    {
        var tzId = await db.UserProfiles.AsNoTracking().Where(p => p.UserId == userId).Select(p => p.TimeZone).SingleOrDefaultAsync(ct);
        return DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, UserMapper.ResolveTimeZone(tzId)));
    }

    public static DictionaryEntryDto ToDto(DictionaryEntry e) => new(
        e.Id, e.Headword, e.Sense, e.PartOfSpeech, e.Ipa, e.Respelling, e.HindiMeaning,
        e.Translations.OrderBy(t => t.Order).Select(t => t.Hindi).Where(h => h != e.HindiMeaning).ToList(),
        e.Definition, e.HindiExplanation, e.Level, e.FormalNote, e.InformalNote,
        e.Examples.OrderBy(x => x.Order).Select(x => new ExampleDto(x.English, x.Hindi)).ToList(),
        e.Synonyms.Select(s => s.Word).ToList(), e.Antonyms.Select(a => a.Word).ToList(),
        e.ExtraJson is null ? null : JsonSerializer.Deserialize<JsonElement>(e.ExtraJson),
        e.Source.ToString(), IsCurated(e.Source));
}
