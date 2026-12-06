using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using EnglishLearning.Domain.Enums;

namespace EnglishLearning.Application.Practice;

/// <summary>
/// Answer checking. MUST behave exactly like frontend/src/features/learn/answers.ts (shared test vectors in
/// learning-content/tools/grading-vectors.json are run by both test suites), because the device grades instantly
/// for feedback and the server re-grades when the attempt syncs.
/// </summary>
public static partial class Grading
{
    public static readonly QuestionType[] SelfChecked = [QuestionType.TranslateEnHi, QuestionType.Writing, QuestionType.Speaking];

    /// <summary>QuestionAnswer is self-checked unless the question says it can be auto-graded (lesson practice items).</summary>
    public static bool IsSelfChecked(QuestionType t, bool autoGrade) =>
        SelfChecked.Contains(t) || (t == QuestionType.QuestionAnswer && !autoGrade);

    public static string Normalise(string s)
    {
        var t = s.Normalize(NormalizationForm.FormC)
            .Replace('‘', '\'').Replace('’', '\'').Replace('“', '"').Replace('”', '"')
            .ToLower(CultureInfo.InvariantCulture);
        t = Spaces().Replace(t, " ");
        t = AroundPunct().Replace(t, "$1 ");
        t = EdgeQuotes().Replace(t.Trim(), "").Trim();   // quotes around the whole answer don't matter
        t = TrailingPunct().Replace(t, "");               // nor does final punctuation
        return t.Trim();
    }

    public static bool TextMatches(string input, string answer, IEnumerable<string>? accept)
    {
        var n = Normalise(input);
        if (n.Length == 0) return false;
        return new[] { answer }.Concat(accept ?? []).Any(a => Normalise(a) == n);
    }

    /// <summary>Grades an auto-checked response. Returns null for self-checked types.</summary>
    public static bool? Grade(QuestionType type, string answer, IReadOnlyList<string> accept, string? dataJson, bool autoGrade, string? response)
    {
        if (IsSelfChecked(type, autoGrade)) return null;
        response ??= "";
        switch (type)
        {
            case QuestionType.Mcq:
            case QuestionType.TrueFalse:
                return response.Trim().Equals(answer, StringComparison.OrdinalIgnoreCase);
            case QuestionType.FindMistake:
                return int.TryParse(response.Trim(), out var i) && QuestionDataJson.Mistake(dataJson) == i;
            case QuestionType.Match:
                try
                {
                    var order = JsonSerializer.Deserialize<int[]>(response) ?? [];
                    var n = QuestionDataJson.Pairs(dataJson).Count;
                    return order.Length == n && order.Select((v, idx) => v == idx).All(x => x);
                }
                catch (JsonException) { return false; }
            default:
                return TextMatches(response, answer, accept);
        }
    }

    [GeneratedRegex(@"\s+")] private static partial Regex Spaces();
    [GeneratedRegex(@"\s*([,;:!?.])\s*")] private static partial Regex AroundPunct();
    [GeneratedRegex(@"[.!?。।\s]+$")] private static partial Regex TrailingPunct();
    [GeneratedRegex("^[\"']|[\"']$")] private static partial Regex EdgeQuotes();
}

/// <summary>Helpers for the type-specific DataJson of a question.</summary>
public static class QuestionDataJson
{
    public record QuestionData(List<string[]>? Pairs, List<string>? Segments, int? Mistake, List<string>? Checklist, int? MinWords, bool? AutoGrade);

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    public static QuestionData Parse(string? json) =>
        string.IsNullOrEmpty(json) ? new(null, null, null, null, null, null) : JsonSerializer.Deserialize<QuestionData>(json, Json) ?? new(null, null, null, null, null, null);
    public static IReadOnlyList<string[]> Pairs(string? json) => Parse(json).Pairs ?? [];
    public static int? Mistake(string? json) => Parse(json).Mistake;
    public static bool AutoGrade(string? json) => Parse(json).AutoGrade == true;
    public static string Serialize(QuestionData d) => JsonSerializer.Serialize(d, Json);
}

/// <summary>SM-2 spaced repetition (SuperMemo 2): quality 0–5; below 3 restarts the item tomorrow.</summary>
public static class Sm2
{
    public record State(double Ease, int IntervalDays, int Repetitions, int Lapses, DateOnly DueDate);

    public static State New(DateOnly today) => new(2.5, 0, 0, 0, today);

    public static State Review(State s, int quality, DateOnly today)
    {
        quality = Math.Clamp(quality, 0, 5);
        var ease = Math.Max(1.3, s.Ease + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02)));
        if (quality < 3) return new State(ease, 1, 0, s.Lapses + 1, today.AddDays(1));
        var reps = s.Repetitions + 1;
        var interval = reps switch { 1 => 1, 2 => 6, _ => (int)Math.Round(Math.Max(1, s.IntervalDays) * ease) };
        interval = Math.Min(interval, 365);
        return new State(ease, interval, reps, s.Lapses, today.AddDays(interval));
    }
}
