using System.Text.Json;
using EnglishLearning.Application;
using EnglishLearning.Application.Learning;
using EnglishLearning.Application.Practice;
using EnglishLearning.Application.Speaking;
using EnglishLearning.Domain.Entities;
using EnglishLearning.Domain.Enums;
using EnglishLearning.Infrastructure.Data;
using EnglishLearning.Infrastructure.Practice;
using EnglishLearning.Infrastructure.Services;
using EnglishLearning.Infrastructure.Speaking;
using Microsoft.EntityFrameworkCore;

namespace EnglishLearning.Infrastructure.Phase7;

/// <summary>
/// English Fluency Assessment (spec §17): grammar, vocabulary, reading, listening (auto-graded by the server),
/// writing (measured from length and grammar check) and speaking (measured only when actually spoken).
/// The level shown is the portal's estimate — never an official CEFR certificate.
/// </summary>
public class FluencyService(AppDbContext db, QuizService quizzes, ListeningService listening, GrammarService grammar, ActivityService activity)
{
    public const string Type = "fluency";
    public const string Disclaimer = "This is a practice estimate from this portal, not an official CEFR certificate or exam result.";
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { Converters = { new System.Text.Json.Serialization.JsonStringEnumConverter() } };
    private static readonly string[] Skills = ["grammar", "vocabulary", "reading", "listening", "writing", "speaking"];

    public async Task<FluencyTestDto> BuildAsync(Guid userId, CefrLevel? level, CancellationToken ct)
    {
        var lv = level ?? await quizzes.UserLevelAsync(userId, ct);
        var seed = Random.Shared.Next();
        async Task<List<QuestionDto>> Pick(QuizService.Pick p) => (await quizzes.LoadAsync(await quizzes.PickAsync(p, ct), ct)).Select(q => QuestionBank.ToDto(q, null)).ToList();

        var grammarQs = await Pick(new([QuestionType.Mcq, QuestionType.TrueFalse], lv, 0, null, 8, seed, TopicPrefix: "grammar/"));
        var vocabQs = await Pick(new([QuestionType.Mcq], lv, 0, null, 8, seed + 1, Topics: ["vocabulary"]));

        // Reading: one passage near the level with all its questions (auto-graded ones only).
        var passages = await db.ReadingPassages.AsNoTracking().Where(p => p.IsActive).ToListAsync(ct);
        var passage = passages.OrderBy(p => Math.Abs((int)p.Level - (int)lv)).ThenBy(_ => Random.Shared.Next()).FirstOrDefault();
        var readingQs = passage is null ? [] : (await db.PracticeQuestions.AsNoTracking().Include(q => q.Options)
            .Where(q => q.PassageId == passage.Id && q.IsActive && q.Type != QuestionType.QuestionAnswer).OrderBy(q => q.Key).ToListAsync(ct)).Select(q => QuestionBank.ToDto(q, passage.Slug)).ToList();

        // Listening: one exercise near the level.
        var exercises = await db.ListeningExercises.AsNoTracking().Where(x => x.IsActive).Select(x => new { x.Slug, x.Level }).ToListAsync(ct);
        var ex = exercises.OrderBy(x => Math.Abs((int)x.Level - (int)lv)).ThenBy(_ => Random.Shared.Next()).FirstOrDefault();
        var listen = ex is null ? null : await listening.GetAsync(ex.Slug, ct);
        if (listen is not null) listen = listen with { Questions = listen.Questions.Where(q => q.Type != QuestionType.QuestionAnswer).ToList() };

        var writing = await Pick(new([QuestionType.Writing], lv, 0, null, 1, seed + 2, AutoOnly: false));
        var speaking = await Pick(new([QuestionType.Speaking], lv, 0, null, 1, seed + 3, AutoOnly: false));

        var sections = new List<FluencySectionDto>
        {
            new("grammar", "Grammar", grammarQs, null, null),
            new("vocabulary", "Vocabulary", vocabQs, null, null),
        };
        if (passage is not null && readingQs.Count > 0) sections.Add(new("reading", "Reading", readingQs, QuizService.ToDto(passage), null));
        if (listen is not null && listen.Questions.Count > 0) sections.Add(new("listening", "Listening", listen.Questions, null, listen));
        if (writing.Count > 0) sections.Add(new("writing", "Writing", writing, null, null));
        if (speaking.Count > 0) sections.Add(new("speaking", "Speaking", speaking, null, null));
        return new FluencyTestDto(lv, sections);
    }

    private record Breakdown(CefrLevel AssessedAt, CefrLevel Estimated, List<SkillScoreDto> Skills);

    public async Task<FluencyResultDto> SubmitAsync(Guid userId, FluencySubmitRequest req, CancellationToken ct)
    {
        var level = req.Level!.Value;
        var answers = req.Answers.GroupBy(a => a.QuestionKey).Select(g => g.Last()).ToList();
        var keys = answers.Select(a => a.QuestionKey).ToList();
        var questions = (await db.PracticeQuestions.AsNoTracking().Include(q => q.Options).Where(q => keys.Contains(q.Key)).ToListAsync(ct)).ToDictionary(q => q.Key);

        var tallies = Skills.ToDictionary(s => s, _ => (correct: 0, total: 0));
        int? writingScore = null, speakingScore = null;
        string writingBasis = "not taken", speakingBasis = "not taken";
        var weakGrammarTopics = new List<string>();
        foreach (var a in answers)
        {
            if (!questions.TryGetValue(a.QuestionKey, out var q)) continue;
            var skill = SkillOf(q);
            if (skill is "writing" or "speaking")
            {
                var text = a.Response ?? "";
                var words = WordDiff.Words(text).Count;
                if (skill == "speaking" && a.Mode != "voice") { speakingBasis = "not assessed — the answer was typed, not spoken"; continue; }
                var check = await grammar.CheckAsync(text, skill == "speaking", ct);
                var per100 = words == 0 ? 100 : 100.0 * check.Issues.Count / words;
                var target = skill == "writing" ? Math.Max(30, QuestionDataJson.Parse(q.DataJson).MinWords ?? 50) : 40;
                var score = words == 0 ? 0 : (int)Math.Round(Math.Clamp(100 - per100 * 8, 0, 100) * Math.Min(1.0, (double)words / target));
                var basis = $"measured: {words} words, {check.Issues.Count} grammar point(s) ({check.Source} checker)";
                if (skill == "writing") (writingScore, writingBasis) = (score, basis);
                else
                {
                    var wpm = a.DurationMs is > 2000 ? (int)Math.Round(words / (a.DurationMs.Value / 60000.0)) : (int?)null;
                    (speakingScore, speakingBasis) = (score, basis + (wpm is null ? "" : $", {wpm} words per minute"));
                }
                continue;
            }
            var accept = q.AcceptJson is null ? [] : JsonSerializer.Deserialize<List<string>>(q.AcceptJson) ?? [];
            var ok = Grading.Grade(q.Type, q.Answer, accept, q.DataJson, QuestionDataJson.AutoGrade(q.DataJson), a.Response) == true;
            var t = tallies[skill];
            tallies[skill] = (t.correct + (ok ? 1 : 0), t.total + 1);
            if (!ok && q.TopicKey.StartsWith("grammar/")) weakGrammarTopics.Add(q.TopicKey[8..]);
        }

        var skills = new List<SkillScoreDto>();
        foreach (var s in new[] { "grammar", "vocabulary", "reading", "listening" })
        {
            var (c, n) = tallies[s];
            skills.Add(new SkillScoreDto(s, n == 0 ? null : (int)Math.Round(100.0 * c / n), n == 0 ? "not taken" : $"{c} of {n} correct", c, n));
        }
        skills.Add(new SkillScoreDto("writing", writingScore, writingBasis, 0, 0));
        skills.Add(new SkillScoreDto("speaking", speakingScore, speakingBasis, 0, 0));
        var scored = skills.Where(s => s.Score is not null).ToList();
        var overall = scored.Count == 0 ? 0 : (int)Math.Round(scored.Average(s => s.Score!.Value));
        var estimate = (CefrLevel)Math.Clamp((int)level + (overall >= 85 ? 1 : overall >= 65 ? 0 : overall >= 45 ? -1 : -2), 0, (int)CefrLevel.C2);

        var previous = await db.AssessmentResults.AsNoTracking().Where(r => r.UserId == userId && r.AssessmentType == Type).OrderByDescending(r => r.CreatedAt).FirstOrDefaultAsync(ct);
        var result = new AssessmentResult
        {
            UserId = userId, AssessmentType = Type, Score = overall, MaxScore = 100, RecommendedLevel = estimate,
            BreakdownJson = JsonSerializer.Serialize(new Breakdown(level, estimate, skills), Json),
        };
        db.AssessmentResults.Add(result);
        // 20 XP at most once a week.
        var weekAgo = DateTime.UtcNow.AddDays(-7);
        if (!await db.UserActivity.AnyAsync(x => x.UserId == userId && x.ActivityType == "assessment.fluency" && x.RecordedAt >= weekAgo, ct))
            await activity.RecordAsync(userId, Guid.NewGuid(), "assessment.fluency", Type, XpRules.For("assessment.fluency"), DateTime.UtcNow, ct);
        await db.SaveChangesAsync(ct);
        return ToDto(result, previous, weakGrammarTopics) with
        {
            RecommendedLessons = await Content.LessonRecommender.NextAsync(db, userId, estimate, 3, "at your estimated level", ct),
        };
    }

    public async Task<IReadOnlyList<FluencyResultDto>> HistoryAsync(Guid userId, CancellationToken ct)
    {
        var rows = await db.AssessmentResults.AsNoTracking().Where(r => r.UserId == userId && r.AssessmentType == Type).OrderByDescending(r => r.CreatedAt).Take(20).ToListAsync(ct);
        return rows.Select((r, i) => ToDto(r, rows.ElementAtOrDefault(i + 1), [])).ToList();
    }

    private static string SkillOf(PracticeQuestion q) => q.Type switch
    {
        QuestionType.Writing => "writing",
        QuestionType.Speaking => "speaking",
        _ when q.PassageId is not null => "reading",
        _ when q.ListeningId is not null => "listening",
        _ when q.TopicKey == "vocabulary" => "vocabulary",
        _ => "grammar",
    };

    private static readonly Dictionary<string, (string Title, string Link)> Next = new()
    {
        ["grammar"] = ("Practise grammar in the Grammar Academy", "/grammar"),
        ["vocabulary"] = ("Build vocabulary: dictionary, word games and revision", "/games/vocabulary-challenge"),
        ["reading"] = ("Read a passage at your level", "/reading-writing"),
        ["listening"] = ("Train your ear in the Listening Academy", "/listening"),
        ["writing"] = ("Write a paragraph and check your grammar", "/reading-writing"),
        ["speaking"] = ("Talk with the tutor or try a role-play", "/speak"),
    };

    private static FluencyResultDto ToDto(AssessmentResult r, AssessmentResult? previous, List<string> weakGrammarTopics)
    {
        var b = JsonSerializer.Deserialize<Breakdown>(r.BreakdownJson, Json)!;
        var strong = b.Skills.Where(s => s.Score >= 75).Select(s => s.Skill).ToList();
        var weak = b.Skills.Where(s => s.Score is < 60).Select(s => s.Skill).ToList();
        var suggestions = weak.Select(s => new RecommendationDto(s, Next[s].Title, $"{b.Skills.First(x => x.Skill == s).Score}% in {s}", Next[s].Link)).ToList();
        foreach (var t in weakGrammarTopics.Distinct().Take(3)) suggestions.Add(new RecommendationDto("grammar", $"Revise grammar: {t.Replace('-', ' ')}", "you missed a question on this", $"/grammar/{t}"));
        if (b.Skills.First(s => s.Skill == "speaking").Score is null) suggestions.Add(new RecommendationDto("speaking", "Speak your answer next time to get a speaking score", "the speaking part needs your voice", "/speak"));
        FluencyComparisonDto? prev = previous is null ? null : JsonSerializer.Deserialize<Breakdown>(previous.BreakdownJson, Json) is { } pb
            ? new FluencyComparisonDto(previous.CreatedAt, previous.Score, pb.Skills.ToDictionary(s => s.Skill, s => s.Score)) : null;
        return new FluencyResultDto(r.Id, r.CreatedAt, b.AssessedAt, r.Score, b.Estimated, b.Skills, strong, weak, suggestions, prev, Disclaimer);
    }
}
