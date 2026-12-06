using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using EnglishLearning.Application;
using EnglishLearning.Application.Content;
using EnglishLearning.Application.Practice;
using EnglishLearning.Domain.Entities;
using EnglishLearning.Domain.Enums;
using EnglishLearning.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;

namespace EnglishLearning.Infrastructure.Practice;

/// <summary>
/// Builds the question bank: authored question files and reading passages, plus questions derived from the Grammar
/// Academy, lesson quizzes/practice and the curated dictionary. Keys are stable, so re-imports update in place.
/// </summary>
public class QuestionBank(AppDbContext db)
{
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);

    public async Task<(int Added, int Updated, List<string> Problems)> ImportBundledAsync(IReadOnlyList<BundledContent.File> files, CancellationToken ct)
    {
        var problems = new List<string>();
        var grammarSlugs = (await db.GrammarTopics.AsNoTracking().Select(g => g.Slug).ToListAsync(ct)).ToHashSet();
        var lessonSlugs = (await db.Lessons.AsNoTracking().Select(l => l.Slug).ToListAsync(ct)).ToHashSet();
        bool TopicExists(string t) => (t.StartsWith("grammar/") && grammarSlugs.Contains(t[8..])) || (t.StartsWith("lesson/") && lessonSlugs.Contains(t[7..]));

        var items = new List<(QuestionItem Q, string? Passage)>();

        // ---- reading passages ----
        var passageIds = new Dictionary<string, int>();
        foreach (var f in files.Where(f => f.Name == "content/reading/passages.json"))
        {
            var d = ContentJson.Parse<PassagesFile>(f.Text);
            foreach (var p in d.Passages)
            {
                var row = await db.ReadingPassages.SingleOrDefaultAsync(x => x.Slug == p.Slug, ct) ?? db.ReadingPassages.Add(new ReadingPassage { Slug = p.Slug }).Entity;
                (row.Title, row.Level, row.Text, row.HindiSummary, row.Source, row.IsActive) = (p.Title, p.Level, p.Text, p.HindiSummary, ContentSource.Bundled, true);
                await db.SaveChangesAsync(ct);
                passageIds[p.Slug] = row.Id;
                foreach (var q in p.Questions)
                    items.Add((q with { Topic = q.Topic ?? "reading", Level = p.Level, Difficulty = q.Difficulty ?? DifficultyFor(p.Level) }, p.Slug));
            }
        }

        // ---- listening exercises (Phase 4) ----
        var listeningIds = new Dictionary<string, int>();
        var listeningSeen = new HashSet<string>();
        foreach (var f in files.Where(f => f.Name == "content/listening/exercises.json"))
        {
            var d = ContentJson.Parse<ListeningFile>(f.Text);
            foreach (var x in d.Exercises)
            {
                var row = await db.ListeningExercises.SingleOrDefaultAsync(e => e.Slug == x.Slug, ct) ?? db.ListeningExercises.Add(new ListeningExercise { Slug = x.Slug }).Entity;
                (row.Title, row.Category, row.Level, row.HindiSummary, row.IsActive) = (x.Title, x.Category, x.Level, x.HindiSummary, true);
                row.LinesJson = JsonSerializer.Serialize(x.Lines, Web);
                await db.SaveChangesAsync(ct);
                listeningIds[x.Slug] = row.Id;
                listeningSeen.Add(x.Slug);
                foreach (var q in x.Questions)
                    items.Add((q with { Topic = q.Topic ?? "listening", Level = x.Level, Difficulty = q.Difficulty ?? DifficultyFor(x.Level) }, "listening:" + x.Slug));
            }
        }
        await db.ListeningExercises.Where(e => !listeningSeen.Contains(e.Slug)).ExecuteUpdateAsync(s => s.SetProperty(e => e.IsActive, false), ct);

        // ---- authored question files ----
        foreach (var f in files.Where(f => f.Name.StartsWith("content/questions/", StringComparison.Ordinal)))
        {
            try { items.AddRange(ContentJson.Parse<QuestionFile>(f.Text).Questions.Select(q => (q, (string?)null))); }
            catch (Exception ex) when (ex is JsonException or ContentException) { problems.Add($"{f.Name}: {ex.Message}"); }
        }

        // ---- derived from grammar, lessons, dictionary ----
        items.AddRange((await DeriveAsync(ct)).Select(q => (q, (string?)null)));

        // ---- validate + upsert ----
        var existing = await db.PracticeQuestions.Include(q => q.Options).Where(q => q.Source == ContentSource.Bundled).ToDictionaryAsync(q => q.Key, ct);
        var adminKeys = (await db.PracticeQuestions.AsNoTracking().Where(q => q.Source != ContentSource.Bundled).Select(q => q.Key).ToListAsync(ct)).ToHashSet();
        var seen = new HashSet<string>();
        int added = 0, updated = 0;
        foreach (var (q, passage) in items)
        {
            var errs = QuestionValidator.Validate(q, TopicExists, passage is not null);
            if (!seen.Add(q.Key)) errs.Add("duplicate key");
            if (adminKeys.Contains(q.Key)) errs.Add("key is used by an uploaded question");
            if (errs.Count > 0) { problems.Add($"question {q.Key}: {string.Join("; ", errs)}"); continue; }

            int? listeningId = passage is not null && passage.StartsWith("listening:") ? listeningIds[passage[10..]] : null;
            int? passageId = passage is null || listeningId is not null ? null : passageIds[passage];
            if (!existing.TryGetValue(q.Key, out var row)) { row = new PracticeQuestion { Key = q.Key }; db.PracticeQuestions.Add(row); added++; }
            else
            {
                var probe = new PracticeQuestion { Key = q.Key };
                Apply(probe, q, ContentSource.Bundled, passageId, listeningId);
                if (Fingerprint(probe) == Fingerprint(row)) continue;   // unchanged: leave the row alone
                updated++;
            }
            Apply(row, q, ContentSource.Bundled, passageId, listeningId);
        }
        foreach (var gone in existing.Values.Where(r => !seen.Contains(r.Key))) gone.IsActive = false;
        await db.SaveChangesAsync(ct);
        db.ChangeTracker.Clear();
        return (added, updated, problems);
    }

    /// <summary>Copies an authored question onto a database row (options replaced).</summary>
    public static void Apply(PracticeQuestion row, QuestionItem q, ContentSource source, int? passageId, int? listeningId = null)
    {
        row.ListeningId = listeningId;
        row.Type = q.Type;
        row.TopicKey = q.Topic ?? "reading";
        row.Level = q.Level ?? CefrLevel.A1;
        row.Difficulty = q.Difficulty ?? Difficulty.Medium;
        row.Prompt = q.Prompt.Trim();
        row.PromptHindi = string.IsNullOrWhiteSpace(q.PromptHindi) ? null : q.PromptHindi.Trim();
        row.Answer = q.AnswerText.Trim();
        row.AcceptJson = q.Accept is { Count: > 0 } ? JsonSerializer.Serialize(q.Accept) : null;
        var data = new QuestionDataJson.QuestionData(q.Pairs, q.Segments, q.Mistake, q.Checklist, q.MinWords, q.AutoGrade);
        row.DataJson = data == new QuestionDataJson.QuestionData(null, null, null, null, null, null) ? null : QuestionDataJson.Serialize(data);
        row.Explanation = q.Explanation;
        row.ExplanationHindi = q.ExplanationHindi;
        row.PassageId = passageId;
        row.Source = source;
        row.IsActive = true;
        row.UpdatedAt = DateTime.UtcNow;
        var answerIndex = int.TryParse(row.Answer, out var ai) ? ai : -1;
        row.Options.Clear();
        if (q.Options is { } opts)
            row.Options.AddRange(opts.Select((o, i) => new QuestionOption { Text = o.Trim(), Order = i, IsCorrect = q.Type == QuestionType.Mcq && i == answerIndex }));
    }

    private static string Fingerprint(PracticeQuestion q) => string.Join("\u0001", q.Type, q.TopicKey, q.Level, q.Difficulty, q.Prompt, q.PromptHindi,
        q.Answer, q.AcceptJson, q.DataJson, q.Explanation, q.ExplanationHindi, q.PassageId, q.ListeningId, q.IsActive,
        string.Join("\u0002", q.Options.OrderBy(o => o.Order).Select(o => $"{o.Text}|{o.IsCorrect}")));

    private record ListeningFile(List<ListeningItem> Exercises);
    private record ListeningItem(string Slug, string Title, string Category, CefrLevel Level, string? HindiSummary, List<ListeningLineDto> Lines, List<QuestionItem> Questions);

    public static QuestionDto ToDto(PracticeQuestion q, string? passageSlug)
    {
        var d = QuestionDataJson.Parse(q.DataJson);
        return new QuestionDto(q.Key, q.Type, q.TopicKey, q.Level, q.Difficulty, q.Prompt, q.PromptHindi,
            q.Options.OrderBy(o => o.Order).Select(o => o.Text).ToList(), q.Answer,
            q.AcceptJson is null ? [] : JsonSerializer.Deserialize<List<string>>(q.AcceptJson) ?? [],
            d.Pairs ?? [], d.Segments ?? [], d.Mistake, d.Checklist ?? [], d.MinWords, d.AutoGrade == true,
            q.Explanation, q.ExplanationHindi, passageSlug);
    }

    public static Difficulty DifficultyFor(CefrLevel l) => l <= CefrLevel.A2 ? Difficulty.Easy : l <= CefrLevel.B1 ? Difficulty.Medium : Difficulty.Hard;

    // =====================================================================================================
    // Derived questions
    // =====================================================================================================

    private async Task<List<QuestionItem>> DeriveAsync(CancellationToken ct)
    {
        var list = new List<QuestionItem>();

        foreach (var g in await db.GrammarTopics.AsNoTracking().Where(g => g.Source == ContentSource.Bundled && g.IsPublished).ToListAsync(ct))
        {
            var ex = JsonSerializer.Deserialize<JsonElement>(g.BodyJson).GetProperty("exercises");
            var topic = $"grammar/{g.Slug}";
            foreach (var m in Arr(ex, "mcq"))
                list.Add(new QuestionItem(Key("g", g.Slug, Str(m, "id")), QuestionType.Mcq, topic, g.Level, Difficulty.Medium, Str(m, "question")!, null,
                    m.GetProperty("answer"), Strings(m, "options"), null, null, null, null, null, null, Str(m, "explanation"), Str(m, "explanationHindi")));
            foreach (var f in Arr(ex, "fillBlank"))
            {
                var hint = Str(f, "hint");
                list.Add(new QuestionItem(Key("g", g.Slug, Str(f, "id")), QuestionType.FillBlank, topic, g.Level, Difficulty.Medium, Str(f, "sentence")!, hint is null ? null : $"Hint: {hint}",
                    f.GetProperty("answer"), null, Strings(f, "accept"), null, null, null, null, null, Str(f, "explanation"), null));
            }
            foreach (var c in Arr(ex, "correction"))
                list.Add(new QuestionItem(Key("g", g.Slug, Str(c, "id")), QuestionType.Correction, topic, g.Level, Difficulty.Medium, Str(c, "incorrect")!, null,
                    c.GetProperty("correct"), null, Strings(c, "accept"), null, null, null, null, null, Str(c, "explanation"), null));
        }

        var lessons = await db.Lessons.AsNoTracking().Include(l => l.Course).ThenInclude(c => c!.Level)
            .Where(l => l.Source == ContentSource.Bundled && l.IsPublished && l.Kind == "lesson" && l.CourseId != null).ToListAsync(ct);
        foreach (var l in lessons)
        {
            var body = JsonSerializer.Deserialize<JsonElement>(l.BodyJson);
            var level = l.Course!.Level!.Cefr;
            var topic = $"lesson/{l.Slug}";
            foreach (var m in Arr(body, "quiz"))
                list.Add(new QuestionItem(Key("l", l.Slug, Str(m, "id")), QuestionType.Mcq, topic, level, DifficultyFor(level), Str(m, "question")!, null,
                    m.GetProperty("answer"), Strings(m, "options"), null, null, null, null, null, null, Str(m, "explanation"), Str(m, "explanationHindi")));
            foreach (var p in Arr(body, "practice"))
            {
                var prompt = Str(p, "prompt")!;
                var answer = Str(p, "answer")!;
                var type = HindiText.IsHindi(answer) ? QuestionType.TranslateEnHi
                    : Str(p, "type") == "translate" && HindiText.IsHindi(prompt) ? QuestionType.TranslateHiEn
                    : prompt.Split("___").Length == 2 ? QuestionType.FillBlank
                    : QuestionType.QuestionAnswer;
                list.Add(new QuestionItem(Key("l", l.Slug, Str(p, "id")), type, topic, level, DifficultyFor(level), prompt, null,
                    p.GetProperty("answer"), null, Strings(p, "accept"), null, null, null, null, null, Str(p, "explanation"), null,
                    AutoGrade: type == QuestionType.QuestionAnswer ? true : null));
            }
        }

        // Dictionary: meaning (English → Hindi) and reverse (Hindi → English) questions with same-part-of-speech distractors.
        var entries = await db.DictionaryEntries.AsNoTracking().Where(e => e.Source == ContentSource.Bundled && e.Sense == 1 && e.HindiMeaning != null)
            .OrderBy(e => e.HeadwordKey).Select(e => new { e.Headword, e.PartOfSpeech, e.HindiMeaning, e.Definition, e.Level }).ToListAsync(ct);
        foreach (var e in entries)
        {
            var slug = Slugify(e.Headword);
            if (slug.Length == 0) continue;
            var level = e.Level ?? CefrLevel.A2;
            var others = entries.Where(o => o.Headword != e.Headword && o.HindiMeaning != e.HindiMeaning)
                .OrderBy(o => o.PartOfSpeech == e.PartOfSpeech ? 0 : 1).ThenBy(o => Mix(e.Headword + o.Headword))
                .DistinctBy(o => o.HindiMeaning).Take(3).ToList();
            if (others.Count < 3) continue;
            var explanation = $"{e.Headword} ({e.PartOfSpeech}) = {e.HindiMeaning}." + (e.Definition is null ? "" : $" {e.Definition}.");
            var meanings = Shuffle(others.Select(o => o.HindiMeaning!).Append(e.HindiMeaning!).ToList(), e.Headword);
            list.Add(new QuestionItem($"v-{slug}", QuestionType.Mcq, "vocabulary", level, DifficultyFor(level), $"What does “{e.Headword}” mean?", null,
                Num(meanings.IndexOf(e.HindiMeaning!)), meanings, null, null, null, null, null, null, explanation, null));
            var words = Shuffle(others.Select(o => o.Headword).Append(e.Headword).ToList(), e.Headword + "#r");
            list.Add(new QuestionItem($"vr-{slug}", QuestionType.Mcq, "vocabulary", level, DifficultyFor(level), $"Which English word means “{e.HindiMeaning}”?", null,
                Num(words.IndexOf(e.Headword)), words, null, null, null, null, null, null, explanation, null));
        }
        return list;
    }

    private static string Key(string prefix, string slug, string? id)
    {
        var k = $"{prefix}-{slug}-{id ?? "x"}";
        return k.Length <= 80 ? k : k[..80];
    }
    private static IEnumerable<JsonElement> Arr(JsonElement el, string name) =>
        el.TryGetProperty(name, out var a) && a.ValueKind == JsonValueKind.Array ? a.EnumerateArray() : [];
    private static string? Str(JsonElement el, string name) => ContentValidator.Str(el, name);
    private static List<string>? Strings(JsonElement el, string name) =>
        el.TryGetProperty(name, out var a) && a.ValueKind == JsonValueKind.Array ? a.EnumerateArray().Select(x => x.GetString() ?? "").ToList() : null;
    private static JsonElement Num(int n) => JsonSerializer.SerializeToElement(n);
    private static string Slugify(string s) => new string(s.ToLowerInvariant().Select(c => char.IsAsciiLetterOrDigit(c) ? c : '-').ToArray()).Trim('-');
    private static int Mix(string s) => BitConverter.ToInt32(SHA256.HashData(Encoding.UTF8.GetBytes(s)), 0);
    private static List<string> Shuffle(List<string> xs, string seed) => xs.OrderBy(x => Mix(seed + "|" + x)).ToList();
}
