using System.Reflection;
using System.Text.Json;
using System.Text.Json.Serialization;
using EnglishLearning.Domain.Enums;

namespace EnglishLearning.Application.Learning;

/// <summary>
/// The initial placement check. Content lives in learning-content/assessment/placement.json and is
/// embedded into this assembly at build time. Answers are never sent to the client before submission.
/// </summary>
public sealed class PlacementTest
{
    private sealed record Question(string Id, CefrLevel Level, string Prompt, string? HindiHint, string[] Options, int Answer, string Explanation);
    private sealed record Document(string Id, int PassMark, List<Question> Questions);

    private readonly Document _doc;

    public PlacementTest(Stream json)
    {
        var options = new JsonSerializerOptions { PropertyNameCaseInsensitive = true };
        options.Converters.Add(new JsonStringEnumConverter());
        _doc = JsonSerializer.Deserialize<Document>(json, options) ?? throw new InvalidOperationException("Placement test JSON is empty.");
        foreach (var q in _doc.Questions)
            if (q.Answer < 0 || q.Answer >= q.Options.Length)
                throw new InvalidOperationException($"Placement question {q.Id} has an invalid answer index.");
    }

    public static PlacementTest LoadEmbedded()
    {
        var asm = typeof(PlacementTest).Assembly;
        var name = asm.GetManifestResourceNames().Single(n => n.EndsWith("placement.json", StringComparison.OrdinalIgnoreCase));
        using var s = asm.GetManifestResourceStream(name)!;
        return new PlacementTest(s);
    }

    public string Id => _doc.Id;

    public IReadOnlyList<PlacementQuestionDto> Questions() =>
        _doc.Questions.Select(q => new PlacementQuestionDto(q.Id, q.Level, q.Prompt, q.HindiHint, q.Options)).ToList();

    public PlacementResultDto Score(IReadOnlyDictionary<string, int> answers)
    {
        var review = new List<PlacementAnswerReview>();
        var breakdown = new List<PlacementLevelBreakdown>();
        foreach (var group in _doc.Questions.GroupBy(q => q.Level).OrderBy(g => g.Key))
        {
            int correct = 0;
            foreach (var q in group)
            {
                var chosen = answers.TryGetValue(q.Id, out var c) ? c : -1;
                if (chosen == q.Answer) correct++;
                review.Add(new PlacementAnswerReview(q.Id, q.Prompt, chosen, q.Answer, q.Explanation));
            }
            breakdown.Add(new PlacementLevelBreakdown(group.Key, correct, group.Count()));
        }

        // Recommended level = the level after the last consecutively passed band (capped at C1).
        var recommended = CefrLevel.PreA1;
        foreach (var band in breakdown)
        {
            if (band.Correct < Math.Min(_doc.PassMark, band.Total)) break;
            recommended = (CefrLevel)Math.Min((int)band.Level + 1, (int)CefrLevel.C1);
        }

        return new PlacementResultDto(breakdown.Sum(b => b.Correct), breakdown.Sum(b => b.Total), recommended, breakdown, review);
    }
}
