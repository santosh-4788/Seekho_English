using System.Text.Json;
using EnglishLearning.Application.Content;
using EnglishLearning.Domain.Enums;

namespace EnglishLearning.Application.Practice;

// ---------- file formats (learning-content/questions/*.json, reading/passages.json) ----------
public record QuestionFile(string Set, List<QuestionItem> Questions);
public record PassagesFile(List<PassageItem> Passages);
public record PassageItem(string Slug, string Title, CefrLevel Level, string Text, string? HindiSummary, List<QuestionItem> Questions);

/// <summary>A question as authored (JSON file, CSV row or derived from lessons/grammar), before storage.</summary>
public record QuestionItem(
    string Key, QuestionType Type, string? Topic, CefrLevel? Level, Difficulty? Difficulty, string Prompt, string? PromptHindi,
    JsonElement? Answer, List<string>? Options, List<string>? Accept, List<string[]>? Pairs, List<string>? Segments,
    int? Mistake, List<string>? Checklist, int? MinWords, string? Explanation, string? ExplanationHindi, bool? AutoGrade = null)
{
    /// <summary>The answer as stored: option index for mcq, "true"/"false", or text.</summary>
    public string AnswerText => Answer is not { } a ? "" : a.ValueKind switch
    {
        JsonValueKind.Number => a.GetRawText(),
        JsonValueKind.String => a.GetString() ?? "",
        JsonValueKind.True => "true",
        JsonValueKind.False => "false",
        _ => a.GetRawText(),
    };
}

/// <summary>Same rules as learning-content/tools/validate.mjs, for anything entering the bank (files, CSV, Excel).</summary>
public static class QuestionValidator
{
    public static readonly string[] GeneralTopics = ["vocabulary", "sentence-formation", "translation", "conversation", "reading", "listening", "writing", "speaking"];

    public static List<string> Validate(QuestionItem q, Func<string, bool> topicExists, bool inPassage = false)
    {
        var e = new List<string>();
        if (string.IsNullOrWhiteSpace(q.Key) || q.Key.Length > 80 || !System.Text.RegularExpressions.Regex.IsMatch(q.Key, "^[a-z0-9][a-z0-9-]*$")) e.Add("key must be a lowercase slug (a-z, 0-9, -) up to 80 characters");
        var topic = q.Topic ?? (inPassage ? "reading" : null);
        if (topic is null || !(GeneralTopics.Contains(topic) || topicExists(topic))) e.Add($"topic '{topic}' is not valid");
        if (!inPassage && (q.Level is null || q.Difficulty is null)) e.Add("level and difficulty are required");
        if (string.IsNullOrWhiteSpace(q.Prompt)) e.Add("prompt is required");
        if (q.Prompt?.Length > 2000) e.Add("prompt is too long");
        var answer = q.AnswerText;
        switch (q.Type)
        {
            case QuestionType.Mcq:
                if (q.Options is not { Count: >= 2 and <= 5 } || q.Options.Any(string.IsNullOrWhiteSpace) || q.Options.Select(o => o.Trim()).Distinct().Count() != q.Options.Count)
                    e.Add("mcq needs 2–5 different options");
                if (!int.TryParse(answer, out var a) || a < 0 || a >= (q.Options?.Count ?? 0)) e.Add("mcq answer must be the index of an option");
                break;
            case QuestionType.TrueFalse:
                if (answer is not ("true" or "false")) e.Add("answer must be true or false");
                break;
            case QuestionType.Match:
                if (q.Pairs is not { Count: >= 3 and <= 6 } || q.Pairs.Any(p => p.Length != 2 || p.Any(string.IsNullOrWhiteSpace))) e.Add("match needs 3–6 pairs");
                else if (q.Pairs.Select(p => p[0]).Distinct().Count() != q.Pairs.Count || q.Pairs.Select(p => p[1]).Distinct().Count() != q.Pairs.Count) e.Add("match items must be unique");
                break;
            case QuestionType.FindMistake:
                if (q.Segments is not { Count: >= 3 } || q.Segments.Any(string.IsNullOrWhiteSpace)) e.Add("findMistake needs at least 3 segments");
                else if (q.Mistake is not { } m || m < 0 || m >= q.Segments.Count) e.Add("mistake must be a segment index");
                else if (string.IsNullOrWhiteSpace(answer) || answer == q.Segments[m]) e.Add("answer must be the corrected segment");
                break;
            case QuestionType.FillBlank:
                if (q.Prompt?.Split("___").Length != 2) e.Add("fillBlank prompt needs exactly one ___");
                if (string.IsNullOrWhiteSpace(answer)) e.Add("answer is required");
                break;
            case QuestionType.Rearrange:
                var words = answer.Split(' ', StringSplitOptions.RemoveEmptyEntries).Length;
                if (words is < 3 or > 16) e.Add("rearrange answer must have 3–16 words");
                break;
            case QuestionType.TranslateHiEn:
                if (!HindiText.IsHindi(q.Prompt ?? "") || string.IsNullOrWhiteSpace(answer)) e.Add("translateHiEn needs a Hindi prompt and an English answer");
                break;
            case QuestionType.TranslateEnHi:
                if (!HindiText.IsHindi(answer)) e.Add("translateEnHi needs a Hindi model answer");
                break;
            default:
                if (string.IsNullOrWhiteSpace(answer)) e.Add("answer is required");
                break;
        }
        if (answer.Length > 4000) e.Add("answer is too long");
        if (inPassage && q.Type is not (QuestionType.Mcq or QuestionType.TrueFalse or QuestionType.QuestionAnswer)) e.Add("passage questions must be mcq, trueFalse or questionAnswer");
        return e;
    }
}
