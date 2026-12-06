using System.Globalization;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using EnglishLearning.Domain.Enums;

namespace EnglishLearning.Application.Content;

// ---------- shapes of the files in /learning-content (see learning-content/README.md) ----------

public record CurriculumFile(string Id, List<CurriculumLevelFile> Levels);
public record CurriculumLevelFile(string Slug, string Title, string HindiTitle, CefrLevel Cefr, int Order, string Description, string HindiDescription, List<CurriculumCourseFile> Courses);
public record CurriculumCourseFile(string Slug, string Title, string HindiTitle, int Order, List<string> Lessons);

/// <summary>Metadata read from a lesson file; the full document is stored as the lesson body.</summary>
public record LessonFile(string Slug, string Kind, string? GrammarTopic, string Title, string HindiTitle, int Minutes,
    string? Course = null, int? Order = null);

public record GrammarFile(string Slug, string Title, string HindiTitle, string Category, CefrLevel Level, int Order, string Summary);

public record DictionaryFile(string Source, List<DictionaryFileEntry> Entries);
public record DictionaryFileEntry(
    string Word, int? Sense, string Pos, string? Ipa, string? Respelling, string Hindi, List<string>? HindiAlt,
    string Definition, string HindiExplanation, CefrLevel Level, List<EnHi> Examples,
    List<string>? Synonyms, List<string>? Antonyms, List<string>? Related,
    List<WordForm>? Forms, List<Idiom>? Idioms, List<EnHi>? Phrases, string? Formal, string? Informal);
public record EnHi(string En, string? Hi);
public record WordForm(string Label, string Form);
public record Idiom(string En, string Meaning, string? Hi);

public static class ContentJson
{
    public static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() },
        AllowTrailingCommas = false,
        ReadCommentHandling = JsonCommentHandling.Disallow,
    };

    public static T Parse<T>(string json) => JsonSerializer.Deserialize<T>(json, Options) ?? throw new ContentException("empty document");

    /// <summary>Short content hash (16 hex chars) used to detect changes and stale offline copies.</summary>
    public static string Hash(string text) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(text)))[..16].ToLowerInvariant();
}

public class ContentException(string message) : Exception(message);

/// <summary>Learning content compiled into this assembly (from /learning-content).</summary>
public static class BundledContent
{
    public record File(string Name, string Text);

    public static IReadOnlyList<File> Load()
    {
        var asm = typeof(BundledContent).Assembly;
        return asm.GetManifestResourceNames()
            .Where(n => n.StartsWith("content/", StringComparison.Ordinal))
            .OrderBy(n => n, StringComparer.Ordinal)
            .Select(n => new File(n, Read(asm, n)))
            .ToList();
    }

    /// <summary>One hash over every bundled file: unchanged hash = nothing to import.</summary>
    public static string HashOf(IEnumerable<File> files) =>
        ContentJson.Hash(string.Join("\n", files.Select(f => f.Name + "\n" + ContentJson.Hash(f.Text))));

    private static string Read(Assembly asm, string name)
    {
        using var s = asm.GetManifestResourceStream(name)!;
        using var r = new StreamReader(s, Encoding.UTF8);
        return r.ReadToEnd();
    }
}

/// <summary>Hindi search normalisation: ज़ → ज, ँ → ं, Unicode NFC, spaces collapsed, danda removed.</summary>
public static partial class HindiText
{
    public static bool IsHindi(string s) => s.Any(c => c is >= 'ऀ' and <= 'ॿ');

    public static string Key(string s)
    {
        var d = s.Normalize(NormalizationForm.FormD);   // splits precomposed nukta letters (क़ → क + ़)
        var sb = new StringBuilder(d.Length);
        foreach (var c in d)
        {
            if (c == '़') continue;                 // nukta
            sb.Append(c == 'ँ' ? 'ं' : c);     // chandrabindu → anusvara
        }
        var t = sb.ToString().Normalize(NormalizationForm.FormC).Replace('।', ' ').Trim().ToLower(CultureInfo.InvariantCulture);
        return Spaces().Replace(t, " ");
    }

    [GeneratedRegex(@"\s+")] private static partial Regex Spaces();
}

/// <summary>
/// Structural checks for content documents before they reach the database (admin uploads and bundled files).
/// Mirrors learning-content/tools/validate.mjs for everything the app relies on to render and score.
/// </summary>
public static partial class ContentValidator
{
    private static readonly string[] Categories = ["parts-of-speech", "tenses", "verbs", "sentences", "transformation", "usage"];
    private static readonly string[] PracticeTypes = ["translate", "answer", "fill", "rewrite"];
    public static readonly string[] PartsOfSpeech = ["noun", "verb", "adjective", "adverb", "pronoun", "preposition", "conjunction", "interjection", "determiner", "phrase"];

    [GeneratedRegex("^[a-z0-9][a-z0-9-]{0,63}$")] public static partial Regex Slug();

    public static List<string> Grammar(JsonElement g)
    {
        var e = new List<string>();
        RequireSlug(g, "slug", e);
        foreach (var f in new[] { "title", "hindiTitle", "summary", "definition", "hindiExplanation" }) RequireString(g, f, e);
        if (!Categories.Contains(Str(g, "category"))) e.Add("category is not valid");
        if (!Enum.TryParse<CefrLevel>(Str(g, "level"), out _)) e.Add("level is not valid");
        if (!g.TryGetProperty("order", out var o) || o.ValueKind != JsonValueKind.Number) e.Add("order is required");
        RequireArray(g, "rules", 1, e);
        if (!g.TryGetProperty("exercises", out var ex) || ex.ValueKind != JsonValueKind.Object) { e.Add("exercises missing"); return e; }
        Mcqs(ex, "mcq", 1, e);
        if (RequireArray(ex, "fillBlank", 0, e))
            foreach (var q in ex.GetProperty("fillBlank").EnumerateArray())
            {
                if (Str(q, "sentence")?.Split("___").Length != 2) e.Add("fillBlank: sentence needs exactly one ___");
                if (string.IsNullOrWhiteSpace(Str(q, "answer"))) e.Add("fillBlank: answer missing");
            }
        if (RequireArray(ex, "correction", 0, e))
            foreach (var q in ex.GetProperty("correction").EnumerateArray())
                if (string.IsNullOrWhiteSpace(Str(q, "correct")) || string.IsNullOrWhiteSpace(Str(q, "incorrect"))) e.Add("correction: correct/incorrect missing");
        return e;
    }

    public static List<string> Lesson(JsonElement l)
    {
        var e = new List<string>();
        RequireSlug(l, "slug", e);
        RequireString(l, "title", e); RequireString(l, "hindiTitle", e);
        if (!l.TryGetProperty("minutes", out var m) || m.ValueKind != JsonValueKind.Number || m.GetInt32() is < 1 or > 60) e.Add("minutes must be 1-60");
        var kind = Str(l, "kind");
        if (kind == "grammar") { RequireSlug(l, "grammarTopic", e); return e; }
        if (kind != "lesson") { e.Add("kind must be lesson or grammar"); return e; }
        RequireArray(l, "sections", 1, e);
        if (RequireArray(l, "practice", 1, e))
            foreach (var p in l.GetProperty("practice").EnumerateArray())
            {
                if (!PracticeTypes.Contains(Str(p, "type"))) e.Add("practice: type is not valid");
                if (string.IsNullOrWhiteSpace(Str(p, "prompt")) || string.IsNullOrWhiteSpace(Str(p, "answer"))) e.Add("practice: prompt/answer missing");
            }
        Mcqs(l, "quiz", 1, e);
        return e;
    }

    private static void Mcqs(JsonElement parent, string name, int min, List<string> e)
    {
        if (!RequireArray(parent, name, min, e)) return;
        foreach (var q in parent.GetProperty(name).EnumerateArray())
        {
            var n = q.TryGetProperty("options", out var opts) && opts.ValueKind == JsonValueKind.Array ? opts.GetArrayLength() : 0;
            if (n < 2) e.Add($"{name}: each question needs at least 2 options");
            if (!q.TryGetProperty("answer", out var a) || a.ValueKind != JsonValueKind.Number || a.GetInt32() < 0 || a.GetInt32() >= n)
                e.Add($"{name}: answer must be the index of an option");
            if (string.IsNullOrWhiteSpace(Str(q, "question"))) e.Add($"{name}: question text missing");
        }
    }

    public static string? Str(JsonElement el, string name) =>
        el.ValueKind == JsonValueKind.Object && el.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;

    private static void RequireString(JsonElement el, string name, List<string> e)
    {
        if (string.IsNullOrWhiteSpace(Str(el, name))) e.Add($"{name} is required");
    }

    private static void RequireSlug(JsonElement el, string name, List<string> e)
    {
        if (Str(el, name) is not { } s || !Slug().IsMatch(s)) e.Add($"{name} must be a lowercase slug (a-z, 0-9, -)");
    }

    private static bool RequireArray(JsonElement el, string name, int min, List<string> e)
    {
        if (el.TryGetProperty(name, out var a) && a.ValueKind == JsonValueKind.Array && a.GetArrayLength() >= min) return true;
        e.Add(min > 0 ? $"{name} needs at least {min} item(s)" : $"{name} must be a list");
        return false;
    }
}
