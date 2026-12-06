using System.Text;
using System.Text.Json;
using System.Xml;
using EnglishLearning.Application;
using EnglishLearning.Application.Content;
using EnglishLearning.Domain.Entities;
using EnglishLearning.Domain.Enums;
using EnglishLearning.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace EnglishLearning.Infrastructure.Content;

/// <summary>
/// Loads learning content into the database: the bundled /learning-content files (automatically, when they change),
/// admin-uploaded content packs and CSV word lists, and the optional FreeDict English–Hindi dataset.
/// </summary>
public class ContentImporter(AppDbContext db, Practice.QuestionBank bank, ILogger<ContentImporter> log)
{
    public const string BundleKind = "bundle";
    public const string FreeDictLicence = "FreeDict English–Hindi (eng-hin), GPL-2.0-or-later. © 1999–2017 its authors; based on the Shabdanjali dictionary (IIIT Hyderabad). https://freedict.org";

    private static class Rank { public const int Curated = 0, Admin = 100, Csv = 500, FreeDict = 1000; }

    // =====================================================================================================
    // Bundled content
    // =====================================================================================================

    /// <summary>Imports /learning-content if it changed since the last import (or always, when forced).</summary>
    public async Task<ImportResultDto?> ImportBundledAsync(bool force, Guid? byUserId = null, CancellationToken ct = default)
    {
        var files = BundledContent.Load();
        var hash = BundledContent.HashOf(files);
        var last = await db.ContentImports.AsNoTracking().Where(i => i.Kind == BundleKind).OrderByDescending(i => i.Id).FirstOrDefaultAsync(ct);
        if (!force && last?.Hash == hash) return null;

        var problems = new List<string>();
        int added = 0, updated = 0;
        await using var tx = await db.Database.BeginTransactionAsync(ct);

        // ---- grammar ----
        var grammarSlugs = new HashSet<string>();
        foreach (var f in files.Where(f => f.Name.StartsWith("content/grammar/", StringComparison.Ordinal)))
        {
            var r = await UpsertGrammarAsync(f.Text, ContentSource.Bundled, allowOverwriteBundled: true, ct);
            if (r.Problems.Count > 0) { problems.AddRange(r.Problems.Select(p => $"{f.Name}: {p}")); continue; }
            grammarSlugs.Add(r.Name); added += r.Added; updated += r.Updated;
        }
        await db.GrammarTopics.Where(g => g.Source == ContentSource.Bundled && !grammarSlugs.Contains(g.Slug))
            .ExecuteUpdateAsync(s => s.SetProperty(g => g.IsPublished, false), ct);

        // ---- curriculum structure ----
        var placement = new Dictionary<string, (int CourseId, int Order)>();
        var curFile = files.SingleOrDefault(f => f.Name == "content/curriculum/curriculum.json");
        if (curFile is not null)
        {
            var cur = ContentJson.Parse<CurriculumFile>(curFile.Text);
            var levelSlugs = cur.Levels.Select(l => l.Slug).ToHashSet();
            var courseSlugs = cur.Levels.SelectMany(l => l.Courses).Select(c => c.Slug).ToHashSet();
            await db.Courses.Where(c => !courseSlugs.Contains(c.Slug)).ExecuteDeleteAsync(ct);
            await db.LearningLevels.Where(l => !levelSlugs.Contains(l.Slug)).ExecuteDeleteAsync(ct);
            foreach (var lf in cur.Levels)
            {
                var level = await db.LearningLevels.SingleOrDefaultAsync(l => l.Slug == lf.Slug, ct) ?? db.LearningLevels.Add(new LearningLevel { Slug = lf.Slug }).Entity;
                (level.Title, level.HindiTitle, level.Cefr, level.Order, level.Description, level.HindiDescription) =
                    (lf.Title, lf.HindiTitle, lf.Cefr, lf.Order, lf.Description, lf.HindiDescription);
                await db.SaveChangesAsync(ct);
                foreach (var cf in lf.Courses)
                {
                    var course = await db.Courses.SingleOrDefaultAsync(c => c.Slug == cf.Slug, ct) ?? db.Courses.Add(new Course { Slug = cf.Slug }).Entity;
                    (course.LevelId, course.Title, course.HindiTitle, course.Order) = (level.Id, cf.Title, cf.HindiTitle, cf.Order);
                    await db.SaveChangesAsync(ct);
                    for (var i = 0; i < cf.Lessons.Count; i++) placement[cf.Lessons[i]] = (course.Id, i + 1);
                }
            }
        }

        // ---- lessons ----
        var lessonSlugs = new HashSet<string>();
        foreach (var f in files.Where(f => f.Name.StartsWith("content/lessons/", StringComparison.Ordinal)))
        {
            var r = await UpsertLessonAsync(f.Text, ContentSource.Bundled, allowOverwriteBundled: true, placement, ct);
            if (r.Problems.Count > 0) { problems.AddRange(r.Problems.Select(p => $"{f.Name}: {p}")); continue; }
            lessonSlugs.Add(r.Name); added += r.Added; updated += r.Updated;
        }
        await db.Lessons.Where(l => l.Source == ContentSource.Bundled && !lessonSlugs.Contains(l.Slug))
            .ExecuteUpdateAsync(s => s.SetProperty(l => l.IsPublished, false), ct);
        foreach (var missing in placement.Keys.Where(k => !lessonSlugs.Contains(k)))
            problems.Add($"curriculum.json lists '{missing}' but no valid lesson file exists");

        // ---- curated dictionary (replaced as a whole) ----
        await db.DictionaryEntries.Where(e => e.Source == ContentSource.Bundled).ExecuteDeleteAsync(ct);
        foreach (var f in files.Where(f => f.Name.StartsWith("content/dictionary/", StringComparison.Ordinal)))
        {
            try
            {
                var d = ContentJson.Parse<DictionaryFile>(f.Text);
                var rank = Rank.Curated;
                foreach (var e in d.Entries) { db.DictionaryEntries.Add(FromFile(e, ContentSource.Bundled, rank++)); added++; }
                await db.SaveChangesAsync(ct);
            }
            catch (Exception ex) when (ex is JsonException or ContentException)
            {
                problems.Add($"{f.Name}: {ex.Message}");
                db.ChangeTracker.Clear();
            }
        }

        // ---- speaking scenarios (Phase 4) ----
        var scenarioFile = files.SingleOrDefault(f => f.Name == "content/speaking/scenarios.json");
        if (scenarioFile is not null)
        {
            var doc = JsonSerializer.Deserialize<JsonElement>(scenarioFile.Text);
            var seenScenarios = new HashSet<string>();
            foreach (var el in doc.GetProperty("scenarios").EnumerateArray())
            {
                var slug = ContentValidator.Str(el, "slug") ?? "";
                if (!ContentValidator.Slug().IsMatch(slug) || !seenScenarios.Add(slug)) { problems.Add($"scenario '{slug}': invalid or duplicate slug"); continue; }
                var row = await db.ConversationScenarios.SingleOrDefaultAsync(x => x.Slug == slug, ct) ?? db.ConversationScenarios.Add(new ConversationScenario { Slug = slug }).Entity;
                row.Kind = ContentValidator.Str(el, "kind") ?? "tutor";
                row.Category = ContentValidator.Str(el, "category") ?? "general";
                row.Title = ContentValidator.Str(el, "title") ?? slug;
                row.HindiTitle = ContentValidator.Str(el, "hindiTitle") ?? row.Title;
                row.Level = Enum.TryParse<CefrLevel>(ContentValidator.Str(el, "level"), out var lv) ? lv : CefrLevel.A1;
                row.Audience = ContentValidator.Str(el, "audience") ?? "all";
                row.BodyJson = JsonSerializer.Serialize(el);
                row.IsActive = true;
            }
            // Mock interviews (Phase 6): one per job role in learning-content/practice/interview.json.
            if (files.SingleOrDefault(f => f.Name == "content/practice/interview.json") is { } interviewFile)
            {
                foreach (var role in JsonSerializer.Deserialize<JsonElement>(interviewFile.Text).GetProperty("roles").EnumerateArray())
                {
                    var roleSlug = ContentValidator.Str(role, "id") ?? "";
                    var roleTitle = ContentValidator.Str(role, "title") ?? roleSlug;
                    var roleHindi = ContentValidator.Str(role, "hindiTitle") ?? roleTitle;
                    var questions = role.GetProperty("questions").EnumerateArray().ToList();
                    var slug = $"mock-interview-{roleSlug}";
                    if (!ContentValidator.Slug().IsMatch(slug) || !seenScenarios.Add(slug)) continue;
                    var body = new
                    {
                        slug, kind = "interview", category = "interview", title = $"Mock interview: {roleTitle}", hindiTitle = $"मॉक इंटरव्यू: {roleHindi}",
                        level = "B1", audience = "adults",
                        description = $"Practise a job interview for {roleTitle} roles. {ContentValidator.Str(role, "description")}",
                        hindiDescription = $"{roleHindi} की नौकरी के इंटरव्यू का अभ्यास कीजिए।",
                        aiRole = $"You are a friendly but professional interviewer at a fictional Indian company, interviewing the learner for a {roleTitle} position. Ask one interview question at a time, react briefly to each answer, and keep it realistic. Use these questions as your guide: " + string.Join(" | ", questions.Select(q => ContentValidator.Str(q, "question"))),
                        learnerRole = $"You are a candidate applying for a {roleTitle} job.",
                        goal = "Give clear, honest answers with an example, in a polite and confident tone.",
                        opening = "Good morning, and thank you for coming in today. Please have a seat. Shall we begin?",
                        followUps = questions.Select(q => ContentValidator.Str(q, "question")).Where(q => q is not null).ToList(),
                        usefulPhrases = questions.SelectMany(q => q.TryGetProperty("keyPhrases", out var kp) ? kp.EnumerateArray().Select(x => x.GetString() ?? "") : []).Where(x => x.Length > 0).Distinct().Take(8).Select(x => new { en = x, hi = "" }).ToList(),
                        vocabulary = Array.Empty<object>(),
                        evaluationFocus = new[] { "Answers have a clear structure (situation, action, result)", "Uses a relevant example from experience", "Polite, confident, professional tone" },
                    };
                    var row = await db.ConversationScenarios.SingleOrDefaultAsync(x => x.Slug == slug, ct) ?? db.ConversationScenarios.Add(new ConversationScenario { Slug = slug }).Entity;
                    (row.Kind, row.Category, row.Title, row.HindiTitle, row.Level, row.Audience, row.IsActive) = ("interview", "interview", body.title, body.hindiTitle, CefrLevel.B1, "adults", true);
                    row.BodyJson = JsonSerializer.Serialize(body);
                }
            }
            await db.ConversationScenarios.Where(x => !seenScenarios.Contains(x.Slug)).ExecuteUpdateAsync(s => s.SetProperty(x => x.IsActive, false), ct);
            await db.SaveChangesAsync(ct);
        }

        // ---- question bank (authored files + questions derived from the content above) ----
        db.ChangeTracker.Clear();
        var (qAdded, qUpdated, qProblems) = await bank.ImportBundledAsync(files, ct);
        added += qAdded; updated += qUpdated; problems.AddRange(qProblems);

        db.ContentImports.Add(new ContentImport
        {
            Kind = BundleKind, Name = "learning-content", Hash = hash, Added = added, Updated = updated, ByUserId = byUserId,
            Note = problems.Count == 0 ? null : Trunc(string.Join(" | ", problems), 1000),
        });
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        db.ChangeTracker.Clear();

        foreach (var p in problems) log.LogWarning("Content problem: {Problem}", p);
        log.LogInformation("Imported bundled learning content ({Added} added, {Updated} updated, {Problems} problems).", added, updated, problems.Count);
        return new ImportResultDto(BundleKind, "learning-content", added, updated, problems);
    }

    // =====================================================================================================
    // Admin packs (same JSON format as the bundled files)
    // =====================================================================================================

    public async Task<ImportResultDto> ImportPackAsync(string fileName, string json, Guid byUserId, CancellationToken ct)
    {
        JsonElement root;
        try { root = JsonSerializer.Deserialize<JsonElement>(json); }
        catch (JsonException ex) { return Fail("pack", fileName, $"Not valid JSON: {ex.Message}"); }
        if (root.ValueKind != JsonValueKind.Object) return Fail("pack", fileName, "The file must contain one JSON object.");

        ImportResultDto result;
        if (root.TryGetProperty("exercises", out _))
            result = await UpsertGrammarAsync(json, ContentSource.Admin, allowOverwriteBundled: false, ct);
        else if (root.TryGetProperty("kind", out _))
        {
            var course = ContentValidator.Str(root, "course");
            if (course is null) return Fail("lesson", fileName, "Add \"course\": \"<course-slug>\" so the lesson has a place in the curriculum.");
            var c = await db.Courses.AsNoTracking().SingleOrDefaultAsync(x => x.Slug == course, ct);
            if (c is null) return Fail("lesson", fileName, $"Course '{course}' does not exist.");
            var order = root.TryGetProperty("order", out var o) && o.ValueKind == JsonValueKind.Number ? o.GetInt32()
                : (await db.Lessons.Where(l => l.CourseId == c.Id).MaxAsync(l => (int?)l.Order, ct) ?? 0) + 1;
            var slug = ContentValidator.Str(root, "slug") ?? "";
            result = await UpsertLessonAsync(json, ContentSource.Admin, allowOverwriteBundled: false, new() { [slug] = (c.Id, order) }, ct);
        }
        else if (root.TryGetProperty("entries", out _))
            result = await ImportDictionaryPackAsync(json, ct);
        else return Fail("pack", fileName, "Unknown content type: expected a grammar topic, a lesson or a dictionary pack.");

        if (result.Problems.Count == 0) await LogImportAsync($"pack-{result.Kind}", result.Name, json, result, byUserId, null, ct);
        return result;
    }

    private async Task<ImportResultDto> ImportDictionaryPackAsync(string json, CancellationToken ct)
    {
        DictionaryFile d;
        try { d = ContentJson.Parse<DictionaryFile>(json); }
        catch (Exception ex) when (ex is JsonException or ContentException) { return Fail("dictionary", "pack", ex.Message); }
        var problems = new List<string>();
        foreach (var (e, i) in d.Entries.Select((e, i) => (e, i)))
        {
            if (string.IsNullOrWhiteSpace(e.Word) || e.Word.Length > 120) problems.Add($"entry {i + 1}: word missing or too long");
            if (string.IsNullOrWhiteSpace(e.Hindi)) problems.Add($"entry {i + 1} ({e.Word}): hindi missing");
            if (!ContentValidator.PartsOfSpeech.Contains(e.Pos)) problems.Add($"entry {i + 1} ({e.Word}): pos is not valid");
        }
        if (problems.Count > 0) return new ImportResultDto("dictionary", "pack", 0, 0, problems);

        int added = 0, updated = 0;
        foreach (var e in d.Entries)
        {
            var key = e.Word.Trim().ToLowerInvariant();
            var sense = e.Sense ?? 1;
            var removed = await db.DictionaryEntries.Where(x => x.HeadwordKey == key && x.Sense == sense && (x.Source == ContentSource.Admin || x.Source == ContentSource.CsvImport)).ExecuteDeleteAsync(ct);
            if (removed > 0) updated++; else added++;
            db.DictionaryEntries.Add(FromFile(e, ContentSource.Admin, Rank.Admin));
        }
        await db.SaveChangesAsync(ct);
        return new ImportResultDto("dictionary", "pack", added, updated, []);
    }

    // =====================================================================================================
    // CSV word lists: word,pos,hindi,definition,example,example_hindi,synonyms,antonyms,level
    // =====================================================================================================

    public const int MaxCsvRows = 20000;

    public async Task<ImportResultDto> ImportDictionaryCsvAsync(string fileName, Stream csv, Guid byUserId, CancellationToken ct)
    {
        using var reader = new StreamReader(csv, Encoding.UTF8, detectEncodingFromByteOrderMarks: true);
        var rows = Csv.Parse(await reader.ReadToEndAsync(ct));
        if (rows.Count == 0) return Fail("csv", fileName, "The file is empty.");
        var header = rows[0].Select(h => h.Trim().ToLowerInvariant().Replace(' ', '_')).ToList();
        int Col(string n) => header.IndexOf(n);
        if (Col("word") < 0 || Col("hindi") < 0) return Fail("csv", fileName, "The first row must be a header with at least 'word' and 'hindi' columns.");
        if (rows.Count - 1 > MaxCsvRows) return Fail("csv", fileName, $"At most {MaxCsvRows} rows per file.");

        string? Get(List<string> r, string n) => Col(n) is var i && i >= 0 && i < r.Count && !string.IsNullOrWhiteSpace(r[i]) ? r[i].Trim() : null;
        var problems = new List<string>();
        var entries = new List<DictionaryEntry>();
        for (var i = 1; i < rows.Count; i++)
        {
            var r = rows[i];
            if (r.All(string.IsNullOrWhiteSpace)) continue;
            var word = Get(r, "word"); var hindi = Get(r, "hindi");
            if (word is null || hindi is null) { problems.Add($"row {i + 1}: word and hindi are required"); continue; }
            if (word.Length > 120) { problems.Add($"row {i + 1}: word is too long"); continue; }
            var pos = Get(r, "pos")?.ToLowerInvariant();
            var level = Enum.TryParse<CefrLevel>(Get(r, "level"), true, out var lv) ? lv : (CefrLevel?)null;
            var e = new DictionaryEntry
            {
                Headword = word, HeadwordKey = word.ToLowerInvariant(), PartOfSpeech = ContentValidator.PartsOfSpeech.Contains(pos) ? pos : null,
                HindiMeaning = Trunc(hindi, 300), Definition = Trunc(Get(r, "definition"), 1000), Level = level,
                Source = ContentSource.CsvImport, Rank = Rank.Csv,
            };
            var hindis = hindi.Split([';', ','], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).Distinct().Take(10).ToList();
            e.HindiMeaning = hindis.FirstOrDefault() ?? hindi;
            e.Translations = hindis.Select((h, n) => new DictionaryTranslation { Hindi = Trunc(h, 300)!, HindiKey = Trunc(HindiText.Key(h), 300)!, Order = n }).ToList();
            if (Get(r, "example") is { } ex) e.Examples.Add(new ExampleSentence { English = Trunc(ex, 500)!, Hindi = Trunc(Get(r, "example_hindi"), 500) });
            e.Synonyms = Split(Get(r, "synonyms")).Select(w => new Synonym { Word = w }).ToList();
            e.Antonyms = Split(Get(r, "antonyms")).Select(w => new Antonym { Word = w }).ToList();
            entries.Add(e);
        }
        if (entries.Count == 0) return new ImportResultDto("csv", fileName, 0, 0, problems.Count > 0 ? problems : ["No rows to import."]);

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var keys = entries.Select(e => e.HeadwordKey).Distinct().ToList();
        var updated = 0;
        foreach (var chunk in keys.Chunk(500))
            updated += await db.DictionaryEntries.Where(x => x.Source == ContentSource.CsvImport && chunk.Contains(x.HeadwordKey)).ExecuteDeleteAsync(ct);
        foreach (var chunk in entries.Chunk(1000)) { db.DictionaryEntries.AddRange(chunk); await db.SaveChangesAsync(ct); db.ChangeTracker.Clear(); }
        var result = new ImportResultDto("csv", fileName, entries.Count - Math.Min(updated, entries.Count), Math.Min(updated, entries.Count), problems.Take(50).ToList());
        await LogImportAsync("dictionary-csv", fileName, null, result, byUserId, null, ct);
        await tx.CommitAsync(ct);
        return result;
    }

    private static IEnumerable<string> Split(string? s) =>
        (s ?? "").Split([';', '|'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).Where(w => w.Length <= 120).Distinct().Take(20);

    // =====================================================================================================
    // FreeDict English–Hindi (TEI XML). Replaces all previously imported FreeDict entries.
    // =====================================================================================================

    public async Task<ImportResultDto> ImportFreeDictAsync(string fileName, Stream tei, Guid? byUserId, CancellationToken ct)
    {
        var settings = new XmlReaderSettings { DtdProcessing = DtdProcessing.Prohibit, XmlResolver = null, IgnoreComments = true, Async = true };
        var entries = new List<DictionaryEntry>();
        var senseCount = new Dictionary<string, int>();
        using (var xr = XmlReader.Create(tei, settings))
        {
            while (await xr.ReadAsync())
            {
                if (xr.NodeType != XmlNodeType.Element || xr.LocalName != "entry") continue;
                using var sub = xr.ReadSubtree();
                var e = ParseTeiEntry(sub);
                if (e is null) continue;
                senseCount[e.HeadwordKey] = e.Sense = senseCount.GetValueOrDefault(e.HeadwordKey) + 1;
                entries.Add(e);
            }
        }
        if (entries.Count == 0) return Fail("freedict", fileName, "No dictionary entries were found. Is this the eng-hin.tei file?");

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var previous = await db.DictionaryEntries.Where(e => e.Source == ContentSource.FreeDict).ExecuteDeleteAsync(ct);
        db.ChangeTracker.AutoDetectChangesEnabled = false;
        foreach (var chunk in entries.Chunk(2000)) { db.DictionaryEntries.AddRange(chunk); await db.SaveChangesAsync(ct); db.ChangeTracker.Clear(); }
        db.ChangeTracker.AutoDetectChangesEnabled = true;
        var result = new ImportResultDto("freedict", fileName, entries.Count, 0, previous > 0 ? [$"Replaced {previous} previously imported FreeDict entries."] : []);
        await LogImportAsync("dictionary-freedict", fileName, null, result, byUserId, FreeDictLicence, ct);
        await tx.CommitAsync(ct);
        log.LogInformation("Imported {Count} FreeDict entries.", entries.Count);
        return result;
    }

    private static readonly Dictionary<string, string> TeiPos = new(StringComparer.OrdinalIgnoreCase)
    {
        ["N"] = "noun", ["Adj"] = "adjective", ["V"] = "verb", ["VT"] = "verb", ["VI"] = "verb", ["VTI"] = "verb",
        ["Adv"] = "adverb", ["Prep"] = "preposition", ["Pron"] = "pronoun", ["Conj"] = "conjunction", ["Det"] = "determiner",
        ["N/Det"] = "determiner", ["Interj"] = "interjection", ["PhrV"] = "phrase", ["PhrVT"] = "phrase", ["IDM"] = "phrase", ["VP"] = "phrase",
    };

    private static DictionaryEntry? ParseTeiEntry(XmlReader r)
    {
        string? orth = null, pos = null;
        var hindi = new List<string>();
        var examples = new List<string>();
        string? citType = null;
        while (r.Read())
        {
            if (r.NodeType == XmlNodeType.Element)
            {
                switch (r.LocalName)
                {
                    case "orth": orth = r.ReadElementContentAsString().Trim(); break;
                    case "pos": pos = r.ReadElementContentAsString().Trim(); break;
                    case "cit": citType = r.GetAttribute("type"); break;
                    case "quote":
                        var q = r.ReadElementContentAsString().Replace('~', ' ').Trim();   // FreeDict writes multi-word Hindi with ~
                        if (q.Length == 0) break;
                        if (citType == "trans") hindi.Add(q);
                        else if (citType == "example" && !HindiText.IsHindi(q) && q.Length <= 300) examples.Add(q);   // keep English examples only
                        break;
                }
            }
        }
        if (string.IsNullOrWhiteSpace(orth) || orth.Length > 120 || hindi.Count == 0) return null;
        var distinct = hindi.Where(h => h.Length <= 300).Distinct().Take(12).ToList();
        if (distinct.Count == 0) return null;
        return new DictionaryEntry
        {
            Headword = orth, HeadwordKey = orth.ToLowerInvariant(),
            PartOfSpeech = pos is not null && TeiPos.TryGetValue(pos, out var p) ? p : null,
            HindiMeaning = distinct[0], Source = ContentSource.FreeDict, Rank = Rank.FreeDict,
            Translations = distinct.Select((h, i) => new DictionaryTranslation { Hindi = h, HindiKey = Trunc(HindiText.Key(h), 300)!, Order = i }).ToList(),
            Examples = examples.Distinct().Take(3).Select((x, i) => new ExampleSentence { English = x, Order = i }).ToList(),
        };
    }

    // =====================================================================================================
    // publish / hide
    // =====================================================================================================

    public async Task<bool> SetLessonPublishedAsync(string slug, bool published, CancellationToken ct) =>
        await db.Lessons.Where(l => l.Slug == slug).ExecuteUpdateAsync(s => s.SetProperty(l => l.IsPublished, published), ct) > 0;

    public async Task<bool> SetGrammarPublishedAsync(string slug, bool published, CancellationToken ct) =>
        await db.GrammarTopics.Where(g => g.Slug == slug).ExecuteUpdateAsync(s => s.SetProperty(g => g.IsPublished, published), ct) > 0;

    // =====================================================================================================
    // shared upserts
    // =====================================================================================================

    private async Task<ImportResultDto> UpsertGrammarAsync(string json, ContentSource source, bool allowOverwriteBundled, CancellationToken ct)
    {
        JsonElement el;
        GrammarFile meta;
        try { el = JsonSerializer.Deserialize<JsonElement>(json); meta = ContentJson.Parse<GrammarFile>(json); }
        catch (Exception ex) when (ex is JsonException or ContentException or NotSupportedException) { return Fail("grammar", "?", ex.Message); }
        var problems = ContentValidator.Grammar(el);
        if (problems.Count > 0) return new ImportResultDto("grammar", meta.Slug ?? "?", 0, 0, problems);

        var row = await db.GrammarTopics.SingleOrDefaultAsync(g => g.Slug == meta.Slug, ct);
        if (row is not null && row.Source == ContentSource.Bundled && !allowOverwriteBundled)
            return Fail("grammar", meta.Slug, $"'{meta.Slug}' is a built-in topic. Use a different slug.");
        var isNew = row is null;
        row ??= db.GrammarTopics.Add(new GrammarTopic { Slug = meta.Slug }).Entity;
        var body = JsonSerializer.Serialize(el);
        var hash = ContentJson.Hash(body);
        var changed = isNew || row.ContentHash != hash || row.Source != source || !row.IsPublished;
        (row.Title, row.HindiTitle, row.Category, row.Level, row.Order, row.Summary) = (Trunc(meta.Title, 150)!, Trunc(meta.HindiTitle, 150)!, meta.Category, meta.Level, meta.Order, Trunc(meta.Summary, 500)!);
        (row.BodyJson, row.ContentHash, row.Source, row.IsPublished) = (body, hash, source, true);
        if (changed) row.UpdatedAt = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
        return new ImportResultDto("grammar", meta.Slug, isNew ? 1 : 0, !isNew && changed ? 1 : 0, []);
    }

    private async Task<ImportResultDto> UpsertLessonAsync(string json, ContentSource source, bool allowOverwriteBundled,
        Dictionary<string, (int CourseId, int Order)> placement, CancellationToken ct)
    {
        JsonElement el;
        LessonFile meta;
        try { el = JsonSerializer.Deserialize<JsonElement>(json); meta = ContentJson.Parse<LessonFile>(json); }
        catch (Exception ex) when (ex is JsonException or ContentException or NotSupportedException) { return Fail("lesson", "?", ex.Message); }
        var problems = ContentValidator.Lesson(el);
        if (meta.Kind == "grammar" && meta.GrammarTopic is { } gt && !await db.GrammarTopics.AnyAsync(g => g.Slug == gt, ct))
            problems.Add($"grammar topic '{gt}' does not exist");
        if (problems.Count > 0) return new ImportResultDto("lesson", meta.Slug ?? "?", 0, 0, problems);

        var row = await db.Lessons.SingleOrDefaultAsync(l => l.Slug == meta.Slug, ct);
        if (row is not null && row.Source == ContentSource.Bundled && !allowOverwriteBundled)
            return Fail("lesson", meta.Slug, $"'{meta.Slug}' is a built-in lesson. Use a different slug.");
        var isNew = row is null;
        row ??= db.Lessons.Add(new Lesson { Slug = meta.Slug }).Entity;
        var body = JsonSerializer.Serialize(el);
        var hash = ContentJson.Hash(body);
        var changed = isNew || row.ContentHash != hash || row.Source != source || !row.IsPublished;
        (row.Title, row.HindiTitle, row.Kind, row.GrammarTopicSlug, row.Minutes) = (Trunc(meta.Title, 150)!, Trunc(meta.HindiTitle, 150)!, meta.Kind, meta.Kind == "grammar" ? meta.GrammarTopic : null, meta.Minutes);
        (row.BodyJson, row.ContentHash, row.Source, row.IsPublished) = (body, hash, source, true);
        if (placement.TryGetValue(meta.Slug, out var p)) (row.CourseId, row.Order) = (p.CourseId, p.Order);
        else if (source == ContentSource.Bundled) (row.CourseId, row.Order) = (null, 0);
        if (changed) row.UpdatedAt = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
        return new ImportResultDto("lesson", meta.Slug, isNew ? 1 : 0, !isNew && changed ? 1 : 0, []);
    }

    private static DictionaryEntry FromFile(DictionaryFileEntry e, ContentSource source, int rank)
    {
        var hindis = new[] { e.Hindi }.Concat(e.HindiAlt ?? []).Where(h => !string.IsNullOrWhiteSpace(h)).Select(h => h.Trim()).Distinct().ToList();
        var extra = new { forms = e.Forms ?? [], idioms = e.Idioms ?? [], phrases = e.Phrases ?? [], related = e.Related ?? [] };
        return new DictionaryEntry
        {
            Headword = e.Word.Trim(), HeadwordKey = e.Word.Trim().ToLowerInvariant(), Sense = e.Sense ?? 1,
            PartOfSpeech = e.Pos, Ipa = Trunc(e.Ipa, 100), Respelling = Trunc(e.Respelling, 100), HindiMeaning = Trunc(e.Hindi.Trim(), 300),
            Definition = Trunc(e.Definition, 1000), HindiExplanation = Trunc(e.HindiExplanation, 1000), Level = e.Level,
            FormalNote = Trunc(e.Formal, 300), InformalNote = Trunc(e.Informal, 300),
            ExtraJson = JsonSerializer.Serialize(extra, ContentJson.Options), Source = source, Rank = rank,
            Translations = hindis.Select((h, i) => new DictionaryTranslation { Hindi = Trunc(h, 300)!, HindiKey = Trunc(HindiText.Key(h), 300)!, Order = i }).ToList(),
            Examples = e.Examples.Select((x, i) => new ExampleSentence { English = Trunc(x.En, 500)!, Hindi = Trunc(x.Hi, 500), Order = i }).ToList(),
            Synonyms = (e.Synonyms ?? []).Distinct().Select(w => new Synonym { Word = Trunc(w, 120)! }).ToList(),
            Antonyms = (e.Antonyms ?? []).Distinct().Select(w => new Antonym { Word = Trunc(w, 120)! }).ToList(),
        };
    }

    private async Task LogImportAsync(string kind, string name, string? text, ImportResultDto r, Guid? by, string? note, CancellationToken ct)
    {
        db.ContentImports.Add(new ContentImport
        {
            Kind = kind, Name = Trunc(name, 200)!, Hash = text is null ? "" : ContentJson.Hash(text), Added = r.Added, Updated = r.Updated,
            ByUserId = by, Note = Trunc(note ?? (r.Problems.Count > 0 ? string.Join(" | ", r.Problems) : null), 1000),
        });
        await db.SaveChangesAsync(ct);
    }

    private static ImportResultDto Fail(string kind, string name, string problem) => new(kind, name, 0, 0, [problem]);

    private static string? Trunc(string? s, int n) => s is null ? null : s.Length > n ? s[..n] : s;
}

/// <summary>Minimal RFC 4180 CSV reader (quoted fields, doubled quotes, CRLF/LF).</summary>
public static class Csv
{
    public static List<List<string>> Parse(string text)
    {
        var rows = new List<List<string>>();
        var row = new List<string>();
        var field = new StringBuilder();
        var quoted = false;
        for (var i = 0; i < text.Length; i++)
        {
            var c = text[i];
            if (quoted)
            {
                if (c == '"' && i + 1 < text.Length && text[i + 1] == '"') { field.Append('"'); i++; }
                else if (c == '"') quoted = false;
                else field.Append(c);
                continue;
            }
            switch (c)
            {
                case '"': quoted = true; break;
                case ',': row.Add(field.ToString()); field.Clear(); break;
                case '\r': break;
                case '\n': row.Add(field.ToString()); field.Clear(); rows.Add(row); row = []; break;
                default: field.Append(c); break;
            }
        }
        if (field.Length > 0 || row.Count > 0) { row.Add(field.ToString()); rows.Add(row); }
        return rows;
    }
}
