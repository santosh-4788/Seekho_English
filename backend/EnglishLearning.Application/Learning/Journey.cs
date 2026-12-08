using System.Reflection;
using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace EnglishLearning.Application.Learning;

// ---------------------------------------------------------------- DTOs (same JSON as the GitHub version's in-browser server)
public record JourneyCardDto(string Id, int Number, string Title, string HindiTitle, string Kind, int? Minutes, bool Ready, string Status,
    int? BestScore, int Attempts, bool Bookmarked, bool MarkedRevision, int Level, string ChapterId);
public record JourneyChapterDto(string Id, string Title, string HindiTitle, IReadOnlyList<JourneyCardDto> Sessions);
public record JourneyLevelDto(int Level, string Slug, string Title, string HindiTitle, string Cefr, string Description, string HindiDescription,
    IReadOnlyList<JourneyChapterDto> Chapters, int Completed, int Total, int Ready);
public record JourneyScoreDto(string Id, int Number, string Title, int Percent, bool Passed, DateTime At);
public record JourneyOverviewDto(int PassMark, bool RequirePractice, bool UnlockAll, IReadOnlyList<JourneyLevelDto> Levels, JourneyCardDto? Current,
    int Completed, int TotalReady, int TotalAll, int Percent, int Pending, int Locked, IReadOnlyList<JourneyScoreDto> RecentScores);
public record JourneyWrongDto(string Id, string Question, string? Picked, string Answer);
public record JourneyAttemptDto(string Id, string SessionId, int Score, int Max, int Percent, bool Passed, DateTime At, IReadOnlyList<JourneyWrongDto> Wrong);
public record JourneyProgressDto(DateTime? LearnedAt, DateTime? PracticeDoneAt, int? PracticeCorrect, int? PracticeTotal, int? BestScore, DateTime? PassedAt, IReadOnlyList<JourneyAttemptDto> Attempts);
public record JourneyLevelRefDto(int Level, string Title, string HindiTitle);
public record JourneyChapterRefDto(string Id, string Title, string HindiTitle);
public record JourneySessionViewDto(JsonNode Session, JourneyCardDto Card, JourneyProgressDto Progress, int PassMark, bool RequirePractice,
    JourneyLevelRefDto Level, JourneyChapterRefDto Chapter, JourneyCardDto? Prev, JourneyCardDto? Next, JourneyRecapDto? Recap = null);
/// <summary>What the previous session taught (its summary), shown as a recap before the lesson.</summary>
public record JourneyRecapDto(int Number, string Title, JsonNode Points);
public record JourneyResultItemDto(string Id, int? Picked, bool Correct);
public record JourneyAttemptResultDto(JourneyAttemptDto Attempt, bool Passed, bool Completed, int PassMark, IReadOnlyList<JourneyResultItemDto> Results, JourneyCardDto? Next);
public record JourneySettingsDto(int PassMark, bool RequirePractice, bool UnlockAll);
public record JourneyCurrentDto(int Number, string Title);
public record JourneyUserProgressDto(Guid UserId, string DisplayName, string Role, int Completed, JourneyCurrentDto? Current, DateTime? LastAt, int? AverageBest, int Attempts);
public record JourneyDashboardDto(JourneyCardDto? Current, string? LevelTitle, string? ChapterTitle, int Completed, int TotalReady, int TotalAll, int Percent, int? LastScore);
public record JourneyLevelInfoDto(int Level, string Title, int Sessions, int Ready, string Source);

public record JourneyPracticeRequest(int? Correct, int? Total);
public record JourneyFlagsRequest(bool? Bookmarked, bool? MarkedRevision);
public record JourneyAttemptRequest(List<int?>? Answers);
public record JourneySettingsRequest(int? PassMark, bool? RequirePractice, bool? UnlockAll);

/// <summary>A refused journey request: HTTP status, message and (for content edits) the list of problems.</summary>
public class JourneyException(int status, string message, IReadOnlyList<string>? problems = null) : Exception(message)
{
    public int Status { get; } = status;
    public IReadOnlyList<string>? Problems { get; } = problems;
}

// ---------------------------------------------------------------- content
public record JourneyOutlineSession(string Id, int Number, string Title, string HindiTitle, string? Kind);
public record JourneyOutlineChapter(string Id, string Title, string HindiTitle, IReadOnlyList<JourneyOutlineSession> Sessions);
public record JourneyOutlineLevel(int Level, string Slug, string Title, string HindiTitle, string Cefr, string Description, string HindiDescription, IReadOnlyList<JourneyOutlineChapter> Chapters);
public record JourneyEntry(JourneyOutlineSession Session, JsonObject? Full, JourneyOutlineLevel Level, JourneyOutlineChapter Chapter);
public record JourneyContentSet(int PassMark, IReadOnlyList<JourneyOutlineLevel> Levels, IReadOnlyList<JourneyEntry> Entries)
{
    public JourneyEntry? Find(string id) => Entries.FirstOrDefault(e => e.Session.Id == id);
}

/// <summary>Loads learning-content/journey (embedded) and checks session content. Port of frontend/src/local/journey.ts.</summary>
public static partial class JourneyContent
{
    [GeneratedRegex(@"^s\d{3}$")] private static partial Regex SessionIdRx();
    private static readonly Lazy<(JsonObject Outline, IReadOnlyList<JsonObject> Levels)> Bundled = new(LoadBundled);

    private static (JsonObject, IReadOnlyList<JsonObject>) LoadBundled()
    {
        var asm = typeof(JourneyContent).Assembly;
        var names = asm.GetManifestResourceNames().Where(n => n.StartsWith("journey/", StringComparison.Ordinal)).OrderBy(n => n, StringComparer.Ordinal).ToList();
        JsonObject outline = new();
        var levels = new List<JsonObject>();
        foreach (var n in names)
        {
            var node = JsonNode.Parse(Read(asm, n))!.AsObject();
            if (n == "journey/outline.json") outline = node;
            else if (n.StartsWith("journey/level-", StringComparison.Ordinal)) levels.Add(node);
        }
        return (outline, levels);
    }

    private static string Read(Assembly asm, string name)
    {
        using var s = asm.GetManifestResourceStream(name)!;
        using var r = new StreamReader(s, Encoding.UTF8);
        return r.ReadToEnd();
    }

    /// <summary>Outline + bundled levels, with admin-edited levels (level number → JSON) replacing bundled ones.</summary>
    public static JourneyContentSet Build(IReadOnlyDictionary<int, string> overrides)
    {
        var (outline, bundled) = Bundled.Value;
        var full = new Dictionary<string, JsonObject>();
        void AddLevel(JsonObject lv)
        {
            foreach (var c in lv["chapters"]?.AsArray() ?? [])
                foreach (var s in c?["sessions"]?.AsArray() ?? [])
                    if (s is JsonObject so && SessionProblems(so).Count == 0) full[so["id"]!.GetValue<string>()] = so;
        }
        foreach (var lv in bundled) AddLevel(lv);
        var edited = new Dictionary<int, JsonObject>();
        foreach (var (n, json) in overrides)
        {
            try
            {
                if (JsonNode.Parse(json) is JsonObject lv && LevelProblems(lv).Count == 0) { AddLevel(lv); edited[n] = lv; }
            }
            catch (System.Text.Json.JsonException) { /* an unreadable override is ignored */ }
        }

        var levels = new List<JourneyOutlineLevel>();
        foreach (var l in outline["levels"]!.AsArray())
        {
            var lo = l!.AsObject();
            var n = lo["level"]!.GetValue<int>();
            var src = edited.TryGetValue(n, out var e) ? e : lo;
            string Text(string k) => (src[k] as JsonValue)?.GetValue<string>() ?? lo[k]?.GetValue<string>() ?? "";
            levels.Add(new JourneyOutlineLevel(n, lo["slug"]!.GetValue<string>(), Text("title"), Text("hindiTitle"), Text("cefr"), Text("description"), Text("hindiDescription"),
                src["chapters"]!.AsArray().Select(c => new JourneyOutlineChapter(c!["id"]!.GetValue<string>(), c["title"]!.GetValue<string>(), c["hindiTitle"]?.GetValue<string>() ?? "",
                    c["sessions"]!.AsArray().Select(s => new JourneyOutlineSession(s!["id"]!.GetValue<string>(), s["number"]!.GetValue<int>(), s["title"]!.GetValue<string>(),
                        s["hindiTitle"]?.GetValue<string>() ?? "", s["kind"]?.GetValue<string>())).ToList())).ToList()));
        }
        var entries = levels.SelectMany(l => l.Chapters.SelectMany(c => c.Sessions.Select(s => new JourneyEntry(s, full.GetValueOrDefault(s.Id), l, c))))
            .OrderBy(e => e.Session.Number).ToList();
        return new JourneyContentSet(outline["passMark"]?.GetValue<int>() ?? 80, levels, entries);
    }

    private static bool IsEnHi(JsonNode? x) => x is JsonObject o && o["en"] is JsonValue a && a.TryGetValue<string>(out _) && o["hi"] is JsonValue b && b.TryGetValue<string>(out _);
    private static string? Str(JsonNode? x) => x is JsonValue v && v.TryGetValue<string>(out var s) ? s : null;
    private static int? Int(JsonNode? x) => x is JsonValue v && v.TryGetValue<int>(out var i) ? i : null;

    public static bool IsMcq(JsonNode? q) =>
        q is JsonObject o && Str(o["id"]) is not null && Str(o["question"]) is not null && o["options"] is JsonArray opts && opts.Count >= 2
        && opts.All(x => Str(x) is not null) && Int(o["answer"]) is { } a && a >= 0 && a < opts.Count && Str(o["explanation"]) is not null;

    /// <summary>Problems with one session's content (empty = usable).</summary>
    public static IReadOnlyList<string> SessionProblems(JsonObject s)
    {
        var p = new List<string>();
        var id = Str(s["id"]);
        var where = $"Session {id ?? "?"}";
        if (id is null || !SessionIdRx().IsMatch(id)) p.Add($"{where}: id must look like s001.");
        if (Int(s["number"]) is not { } n || n < 1) p.Add($"{where}: number must be a whole number from 1.");
        if (string.IsNullOrWhiteSpace(Str(s["title"]))) p.Add($"{where}: title is missing.");
        if (Str(s["hindiTitle"]) is null) p.Add($"{where}: hindiTitle is missing.");
        var kind = Str(s["kind"]) ?? "session";
        if (kind is not ("session" or "assessment")) p.Add($"{where}: kind must be \"session\" or \"assessment\".");
        if (s["test"] is not JsonArray test || test.Count < 3) p.Add($"{where}: the test needs at least 3 questions.");
        else for (var i = 0; i < test.Count; i++) if (!IsMcq(test[i])) p.Add($"{where}: test question {i + 1} is incomplete or its answer number is outside the options.");
        var ids = new HashSet<string>();
        foreach (var k in new[] { "fill", "mcq", "build", "translate", "test" })
            foreach (var x in s[k] as JsonArray ?? [])
            {
                if (Str(x?["id"]) is not { } xid) { p.Add($"{where}: an item in {k} has no id."); continue; }
                if (!ids.Add(xid)) p.Add($"{where}: id \"{xid}\" is used twice.");
            }
        if (kind == "session")
        {
            if (!IsEnHi(s["explanation"])) p.Add($"{where}: explanation (en + hi) is missing.");
            foreach (var f in s["fill"] as JsonArray ?? [])
                if (Str(f?["sentence"]) is not { } sentence || sentence.Split("___").Length != 2 || Str(f!["answer"]) is null) p.Add($"{where}: fill \"{Str(f?["id"])}\" needs one ___ and an answer.");
            static string Bag(IEnumerable<string> xs) => string.Join(' ', xs.Select(w => w.ToLowerInvariant()).OrderBy(w => w, StringComparer.Ordinal));
            foreach (var b in s["build"] as JsonArray ?? [])
                if (b?["words"] is not JsonArray words || Str(b["answer"]) is not { } ans || words.Any(w => Str(w) is null)
                    || Bag(words.Select(w => Str(w)!)) != Bag(ans.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries)))
                    p.Add($"{where}: build \"{Str(b?["id"])}\" words must be exactly the words of the answer.");
            foreach (var x in s["translate"] as JsonArray ?? [])
                if (Str(x?["hi"]) is null || Str(x?["answer"]) is null) p.Add($"{where}: translate \"{Str(x?["id"])}\" needs hi and answer.");
            foreach (var q in s["mcq"] as JsonArray ?? [])
                if (!IsMcq(q)) p.Add($"{where}: practice question \"{Str(q?["id"])}\" is incomplete.");
        }
        return p;
    }

    /// <summary>Problems with a whole level document (checked before an admin's edit is saved).</summary>
    public static IReadOnlyList<string> LevelProblems(JsonObject l)
    {
        var p = new List<string>();
        if (Int(l["level"]) is not { } n || n < 1) p.Add("level must be a whole number from 1.");
        if (l["chapters"] is not JsonArray chapters || chapters.Count == 0) { p.Add("chapters must be a non-empty list."); return p; }
        foreach (var c in chapters)
        {
            if (c is not JsonObject co || Str(co["id"]) is null || Str(co["title"]) is null || co["sessions"] is not JsonArray sessions) { p.Add($"Chapter {Str(c?["id"]) ?? "?"}: id, title and sessions are required."); continue; }
            foreach (var s in sessions) p.AddRange(s is JsonObject so ? SessionProblems(so) : ["A session is not an object."]);
        }
        return p;
    }

    /// <summary>An admin's level document: stub sessions (no test yet) are allowed; written ones are checked in full.</summary>
    public static IReadOnlyList<string> EditableLevelProblems(JsonObject doc, int level)
    {
        if (Int(doc["level"]) != level) return [$"The document's \"level\" must be {level}."];
        var written = doc.DeepClone().AsObject();
        var p = new List<string>();
        foreach (var c in written["chapters"] as JsonArray ?? [])
        {
            if (c?["sessions"] is not JsonArray sessions) continue;
            foreach (var s in sessions) if (Str(s?["id"]) is not { } id || !SessionIdRx().IsMatch(id)) p.Add($"Chapter {Str(c["id"])}: every session needs an id like s001.");
            var keep = sessions.Where(s => s?["test"] is JsonArray).Select(s => s!.DeepClone()).ToList();
            sessions.Clear();
            foreach (var s in keep) sessions.Add(s);
        }
        return [.. LevelProblems(written), .. p];
    }
}
