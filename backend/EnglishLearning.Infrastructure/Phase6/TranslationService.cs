using System.Text.Json;
using System.Text.RegularExpressions;
using EnglishLearning.Application;
using EnglishLearning.Application.Content;
using EnglishLearning.Application.Speaking;
using EnglishLearning.Domain.Enums;
using EnglishLearning.Infrastructure.Data;
using EnglishLearning.Infrastructure.Speaking;
using Microsoft.EntityFrameworkCore;

namespace EnglishLearning.Infrastructure.Phase6;

/// <summary>
/// Hindi ↔ English translation helper (spec §25). Always available: a phrasebook of every English–Hindi sentence pair
/// in the portal's content (exact and similar matches), dictionary meanings for each word, tense detection and
/// sentence-structure notes. Full free-text translation needs the local AI (Ollama) and is always marked approximate.
/// </summary>
public partial class TranslationService(AppDbContext db, OllamaClient ollama)
{
    public record Pair(string En, string Hi);
    private static IReadOnlyList<Pair>? _corpus;

    /// <summary>All English–Hindi sentence pairs found in the bundled content.</summary>
    public static IReadOnlyList<Pair> Corpus() => _corpus ??= BuildCorpus();

    private static List<Pair> BuildCorpus()
    {
        var pairs = new List<Pair>();
        void Walk(JsonElement el)
        {
            switch (el.ValueKind)
            {
                case JsonValueKind.Object:
                    string? en = Str(el, "en"), hi = Str(el, "hi");
                    if (en is not null && hi is not null && HindiText.IsHindi(hi) && !HindiText.IsHindi(en) && en.Length <= 200) pairs.Add(new(en.Trim(), hi.Trim()));
                    // translateHiEn questions: Hindi prompt → English answer
                    if (Str(el, "type") == "translateHiEn" && Str(el, "prompt") is { } p && Str(el, "answer") is { } a) pairs.Add(new(a.Trim(), p.Trim()));
                    foreach (var prop in el.EnumerateObject()) Walk(prop.Value);
                    break;
                case JsonValueKind.Array:
                    foreach (var x in el.EnumerateArray()) Walk(x);
                    break;
            }
        }
        foreach (var f in BundledContent.Load())
        {
            try { Walk(JsonSerializer.Deserialize<JsonElement>(f.Text)); } catch (JsonException) { }
        }
        return pairs.GroupBy(p => Norm(p.En) + "|" + HindiText.Key(p.Hi)).Select(g => g.First()).ToList();
    }

    public async Task<TranslationDto> TranslateAsync(string text, string? direction, CancellationToken ct)
    {
        text = text.Trim();
        var dir = direction is "hi-en" or "en-hi" ? direction : HindiText.IsHindi(text) ? "hi-en" : "en-hi";
        var fromHindi = dir == "hi-en";

        // Phrasebook: exact, then similar (token overlap) matches.
        var key = fromHindi ? HindiText.Key(text) : Norm(text);
        var inputTokens = Tokens(key);
        var matches = Corpus()
            .Select(p => (p, src: fromHindi ? HindiText.Key(p.Hi) : Norm(p.En)))
            .Select(x => (x.p, sim: x.src == key ? 100 : Similarity(inputTokens, Tokens(x.src))))
            .Where(x => x.sim >= 45).OrderByDescending(x => x.sim).Take(4)
            .Select(x => new PhrasebookMatchDto(fromHindi ? x.p.Hi : x.p.En, fromHindi ? x.p.En : x.p.Hi, x.sim)).ToList();

        var words = await WordMeaningsAsync(text, fromHindi, ct);
        var (tense, hint) = fromHindi ? HindiTense(text) : EnglishTense(text);
        var structure = fromHindi
            ? "Hindi usually puts the verb at the end (Subject + Object + Verb: “मैं चाय पीता हूँ”). English puts the verb after the subject (Subject + Verb + Object: “I drink tea”)."
            : "English: Subject + Verb + Object (“She reads books”). Hindi usually puts the verb last (“वह किताबें पढ़ती है”).";

        string? translation = null, natural = null, grammar = null;
        IReadOnlyList<string> alternatives = [];
        var source = "phrasebook";
        if (matches.FirstOrDefault(m => m.Similarity == 100) is { } exact) translation = exact.Target;

        if (await ollama.AvailableAsync(ct))
        {
            var prompt = $"""
                Translate for an Indian learner of English. Direction: {(fromHindi ? "Hindi to English" : "English to Hindi")}.
                Text: {text}
                Return JSON: "translation" (faithful), "natural" (how people would naturally say it), "alternatives" (up to 2 other correct versions),
                "tense" (name of the English tense used, e.g. "present continuous"), "grammar" (2–3 short sentences explaining the key grammar,
                in simple English with a short Hindi note in Devanagari). Do not add information that is not in the text.
                """;
            if (await ollama.ChatJsonAsync([new("user", prompt)], AiSchema, ct) is { } r)
            {
                try
                {
                    translation = Str(r, "translation") ?? translation;
                    natural = Str(r, "natural");
                    alternatives = r.TryGetProperty("alternatives", out var al) && al.ValueKind == JsonValueKind.Array
                        ? al.EnumerateArray().Select(x => x.GetString() ?? "").Where(x => x.Length > 0).Take(2).ToList() : [];
                    grammar = Str(r, "grammar");
                    tense = Str(r, "tense") ?? tense;
                    source = "ai";
                }
                catch (InvalidOperationException) { }
            }
        }

        var note = source switch
        {
            "ai" => $"Translated by the local AI model ({ollama.Model}). Machine translations are approximate — check them against the word meanings below.",
            _ when translation is not null => "Exact match from the portal's own sentence collection.",
            _ => "Full sentence translation needs the AI service, which isn't set up on this server. Below are similar sentences from the portal's collection, the meaning of each word and the tense — use them to build your translation.",
        };
        return new TranslationDto(dir, text, translation, natural, alternatives, tense, hint, structure, grammar, words, matches, source, note);
    }

    private static readonly object AiSchema = new
    {
        type = "object",
        properties = new
        {
            translation = new { type = "string" }, natural = new { type = "string" },
            alternatives = new { type = "array", items = new { type = "string" } }, tense = new { type = "string" }, grammar = new { type = "string" },
        },
        required = new[] { "translation", "natural", "alternatives", "tense", "grammar" },
    };

    private async Task<List<WordMeaningDto>> WordMeaningsAsync(string text, bool fromHindi, CancellationToken ct)
    {
        var result = new List<WordMeaningDto>();
        if (fromHindi)
        {
            var tokens = HindiText.Key(text).Split(' ', StringSplitOptions.RemoveEmptyEntries).Where(t => t.Length > 1 && !HindiStop.Contains(t)).Distinct().Take(12).ToList();
            foreach (var t in tokens)
            {
                var hit = await db.DictionaryTranslations.AsNoTracking().Where(x => x.HindiKey == t)
                    .Join(db.DictionaryEntries, x => x.EntryId, e => e.Id, (x, e) => new { e.Headword, e.PartOfSpeech, e.Rank }).OrderBy(x => x.Rank).FirstOrDefaultAsync(ct);
                if (hit is not null) result.Add(new WordMeaningDto(t, hit.Headword, hit.PartOfSpeech));
            }
        }
        else
        {
            var tokens = Regex.Matches(text.ToLowerInvariant(), "[a-z']+").Select(m => m.Value).Where(t => t.Length > 2 && !EnglishStop.Contains(t)).Distinct().Take(12).ToList();
            var rows = await db.DictionaryEntries.AsNoTracking().Where(e => tokens.Contains(e.HeadwordKey) && e.HindiMeaning != null)
                .Select(e => new { e.HeadwordKey, e.HindiMeaning, e.PartOfSpeech, e.Rank }).ToListAsync(ct);
            foreach (var t in tokens)
                if (rows.Where(r => r.HeadwordKey == t).OrderBy(r => r.Rank).FirstOrDefault() is { } r) result.Add(new WordMeaningDto(t, r.HindiMeaning!, r.PartOfSpeech));
        }
        return result;
    }

    /// <summary>Tense clues in Hindi verb endings.</summary>
    public static (string?, string?) HindiTense(string s)
    {
        var t = HindiText.Key(s);
        if (Regex.IsMatch(t, "रहा था|रही थी|रहे थे")) return ("past continuous", "रहा था → was/were + verb-ing");
        if (Regex.IsMatch(t, "रहा हूं|रहा है|रही है|रहे हैं|रही हूं|रहे हो")) return ("present continuous", "रहा है → am/is/are + verb-ing");
        if (Regex.IsMatch(t, "चुका है|चुकी है|चुके हैं|चुका हूं|चुकी हूं")) return ("present perfect", "चुका है → has/have + past participle (V3)");
        if (Regex.IsMatch(t, "चुका था|चुकी थी|चुके थे")) return ("past perfect", "चुका था → had + past participle (V3)");
        if (Regex.IsMatch(t, "(ता|ती|ते) (था|थी|थे)")) return ("past habit", "करता था → used to + verb / past simple");
        if (Regex.IsMatch(t, "(ता|ती|ते) (हूं|है|हैं|हो)")) return ("present simple", "करता है → verb / verb + s");
        if (Regex.IsMatch(t, "(गा|गी|गे)(\\s|$|।)")) return ("future simple", "करेगा → will + verb");
        if (Regex.IsMatch(t, "(था|थी|थे)(\\s|$)")) return ("past (to be)", "था → was / were");
        if (Regex.IsMatch(t, "(हूं|है|हैं)(\\s|$)")) return ("present (to be)", "है → am / is / are");
        return (null, null);
    }

    /// <summary>Tense clues from English auxiliaries.</summary>
    public static (string?, string?) EnglishTense(string s)
    {
        var t = " " + Norm(s) + " ";
        (string, string)? r =
            Regex.IsMatch(t, @" (will|shall) have been \w+ing ") ? ("future perfect continuous", "होता रहेगा") :
            Regex.IsMatch(t, @" (will|shall) have \w+ ") ? ("future perfect", "चुका होगा") :
            Regex.IsMatch(t, @" (will|shall) be \w+ing ") ? ("future continuous", "रहा होगा") :
            Regex.IsMatch(t, @" (have|has) been \w+ing ") ? ("present perfect continuous", "से … रहा है") :
            Regex.IsMatch(t, @" had been \w+ing ") ? ("past perfect continuous", "से … रहा था") :
            Regex.IsMatch(t, @" (have|has|'ve|'s) (\w+ed|been|done|gone|seen|eaten|written|taken|given|made|got) ") ? ("present perfect", "चुका है") :
            Regex.IsMatch(t, @" had \w+ ") ? ("past perfect", "चुका था") :
            Regex.IsMatch(t, @" (am|is|are|'m|'re) \w+ing ") ? ("present continuous", "रहा है") :
            Regex.IsMatch(t, @" (was|were) \w+ing ") ? ("past continuous", "रहा था") :
            Regex.IsMatch(t, @" (will|shall|'ll) \w+ ") ? ("future simple", "करेगा") :
            Regex.IsMatch(t, @" (did|was|were|went|ate|came|saw|\w+ed) ") ? ("past simple", "किया / था") :
            Regex.IsMatch(t, @" (am|is|are|do|does|\w+s) ") ? ("present simple", "करता है / है") : null;
        return r is { } x ? (x.Item1, $"Hindi clue: {x.Item2}") : (null, null);
    }

    private static readonly HashSet<string> EnglishStop = ["the", "and", "you", "are", "was", "were", "for", "with", "this", "that", "have", "has", "had", "will", "your", "our", "their", "his", "her", "its", "but", "not", "can", "all", "from", "they", "she", "him", "them"];
    private static readonly HashSet<string> HindiStop = ["है", "हैं", "हूं", "था", "थी", "थे", "को", "का", "की", "के", "में", "से", "पर", "और", "भी", "तो", "ने", "यह", "वह", "मैं", "हम", "तुम", "आप", "एक", "नहीं"];

    private static string Norm(string s) => Regex.Replace(s.ToLowerInvariant().Replace('’', '\''), @"[^a-z0-9' ]+", " ").Trim() is var t ? Regex.Replace(t, @"\s+", " ") : "";
    private static HashSet<string> Tokens(string s) => s.Split(' ', StringSplitOptions.RemoveEmptyEntries).ToHashSet();
    private static int Similarity(HashSet<string> a, HashSet<string> b) => a.Count == 0 || b.Count == 0 ? 0 : (int)Math.Round(100.0 * a.Intersect(b).Count() / a.Union(b).Count());
    private static string? Str(JsonElement e, string n) => e.ValueKind == JsonValueKind.Object && e.TryGetProperty(n, out var v) && v.ValueKind == JsonValueKind.String && !string.IsNullOrWhiteSpace(v.GetString()) ? v.GetString() : null;
}

/// <summary>Writing Academy: learners' own writing with grammar feedback, private and deletable.</summary>
public class WritingService(AppDbContext db, GrammarService grammar)
{
    public async Task<WritingResultDto> SubmitAsync(Guid userId, WritingSubmitRequest req, CancellationToken ct)
    {
        var check = await grammar.CheckAsync(req.Text, false, ct);
        var s = new Domain.Entities.WritingSubmission
        {
            UserId = userId, TaskKey = req.TaskKey, Category = req.Category, Text = req.Text.Trim(),
            Words = WordDiff.Words(req.Text).Count, GrammarIssues = check.Issues.Count, GrammarSource = check.Source,
        };
        db.WritingSubmissions.Add(s);
        await db.SaveChangesAsync(ct);
        return new WritingResultDto(ToDto(s), check);
    }

    public async Task<IReadOnlyList<WritingSubmissionDto>> HistoryAsync(Guid userId, CancellationToken ct) =>
        (await db.WritingSubmissions.AsNoTracking().Where(w => w.UserId == userId).OrderByDescending(w => w.CreatedAt).Take(100).ToListAsync(ct)).Select(ToDto).ToList();

    public async Task<bool> DeleteAsync(Guid userId, Guid id, CancellationToken ct) =>
        await db.WritingSubmissions.Where(w => w.UserId == userId && w.Id == id).ExecuteDeleteAsync(ct) > 0;

    private static WritingSubmissionDto ToDto(Domain.Entities.WritingSubmission w) => new(w.Id, w.TaskKey, w.Category, w.Text, w.Words, w.GrammarIssues, w.GrammarSource, w.CreatedAt);
}
