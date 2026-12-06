using System.Text.Json;
using EnglishLearning.Application;
using EnglishLearning.Application.Learning;
using EnglishLearning.Application.Speaking;
using EnglishLearning.Domain.Entities;
using EnglishLearning.Domain.Enums;
using EnglishLearning.Infrastructure.Data;
using EnglishLearning.Infrastructure.Services;
using Microsoft.EntityFrameworkCore;

namespace EnglishLearning.Infrastructure.Speaking;

/// <summary>
/// Personal English Tutor and Real-Life Conversation Simulator. With a local Ollama model the tutor converses
/// freely; without it a basic tutor follows the scenario's questions and gives grammar feedback from the
/// grammar checker. The engine used is stored on every session and shown to the learner.
/// </summary>
public class TutorService(AppDbContext db, OllamaClient ollama, GrammarService grammar, ActivityService activity)
{
    public const int MaxLearnerTurns = 60;
    public const int HistoryMessages = 16;
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { Converters = { new System.Text.Json.Serialization.JsonStringEnumConverter() } };

    public record ScenarioBody(string Slug, string Kind, string Category, string Title, string HindiTitle, CefrLevel Level, string Audience,
        string Description, string HindiDescription, string AiRole, string LearnerRole, string Goal, string Opening, List<string> FollowUps,
        List<EnHiDto> UsefulPhrases, List<WordHiDto> Vocabulary, List<string> EvaluationFocus);

    public static ScenarioBody Body(ConversationScenario s) => JsonSerializer.Deserialize<ScenarioBody>(s.BodyJson, Json)!;
    public static ScenarioDto ToDto(ScenarioBody b) => new(b.Slug, b.Kind, b.Category, b.Title, b.HindiTitle, b.Level, b.Audience, b.Description, b.HindiDescription,
        b.LearnerRole, b.Goal, b.UsefulPhrases, b.Vocabulary, b.EvaluationFocus);

    // ---------------------------------------------------------------- scenarios
    public async Task<IReadOnlyList<ScenarioSummaryDto>> ScenariosAsync(bool isChild, CancellationToken ct)
    {
        var rows = await db.ConversationScenarios.AsNoTracking().Where(s => s.IsActive && (!isChild || s.Audience != "adults")).OrderBy(s => s.Kind).ThenBy(s => s.Level).ToListAsync(ct);
        return rows.Select(r => { var b = Body(r); return new ScenarioSummaryDto(b.Slug, b.Kind, b.Category, b.Title, b.HindiTitle, b.Level, b.Audience, b.Description, b.HindiDescription); }).ToList();
    }

    // ---------------------------------------------------------------- sessions
    public async Task<(SpeakingSessionDto? Session, string? Error)> StartAsync(Guid userId, bool isChild, string slug, CancellationToken ct)
    {
        var row = await db.ConversationScenarios.AsNoTracking().SingleOrDefaultAsync(s => s.Slug == slug && s.IsActive, ct);
        if (row is null || (isChild && row.Audience == "adults")) return (null, "This conversation is not available.");
        var b = Body(row);
        var engine = await ollama.AvailableAsync(ct) ? $"ai:{ollama.Model}" : "basic";
        var session = new SpeakingSession { UserId = userId, ScenarioSlug = slug, Kind = b.Kind, Engine = engine };
        session.Messages.Add(new SpeakingMessage { Role = "tutor", Text = b.Opening });
        if (engine == "basic" && b.FollowUps.Count > 0)
        {
            // The basic tutor asks its first question straight away so the learner always has something to answer.
            session.Messages.Add(new SpeakingMessage { Role = "tutor", Text = b.FollowUps[0], CreatedAt = DateTime.UtcNow.AddMilliseconds(1) });
            session.FollowUpIndex = 1;
        }
        db.SpeakingSessions.Add(session);
        await db.SaveChangesAsync(ct);
        return (await GetAsync(userId, session.Id, ct), null);
    }

    public async Task<SpeakingSessionDto?> GetAsync(Guid userId, Guid id, CancellationToken ct)
    {
        var s = await db.SpeakingSessions.AsNoTracking().Include(x => x.Messages).SingleOrDefaultAsync(x => x.Id == id && x.UserId == userId, ct);
        if (s is null) return null;
        var scenario = await db.ConversationScenarios.AsNoTracking().SingleOrDefaultAsync(x => x.Slug == s.ScenarioSlug, ct);
        var assessment = await db.SpeakingAssessments.AsNoTracking().SingleOrDefaultAsync(a => a.SessionId == id, ct);
        return new SpeakingSessionDto(s.Id, scenario is null ? MissingScenario(s.ScenarioSlug) : ToDto(Body(scenario)), s.Engine, s.StartedAt, s.EndedAt,
            s.Messages.OrderBy(m => m.Id).Select(ToDto).ToList(), assessment is null ? null : ToDto(assessment));
    }

    public async Task<IReadOnlyList<SpeakingSessionSummaryDto>> HistoryAsync(Guid userId, CancellationToken ct)
    {
        var rows = await db.SpeakingSessions.AsNoTracking().Where(s => s.UserId == userId).OrderByDescending(s => s.StartedAt).Take(100).ToListAsync(ct);
        var slugs = rows.Select(r => r.ScenarioSlug).Distinct().ToList();
        var titles = await db.ConversationScenarios.AsNoTracking().Where(s => slugs.Contains(s.Slug)).ToDictionaryAsync(s => s.Slug, s => s.Title, ct);
        return rows.Select(r => new SpeakingSessionSummaryDto(r.Id, r.ScenarioSlug, titles.GetValueOrDefault(r.ScenarioSlug, r.ScenarioSlug), r.Kind, r.Engine, r.StartedAt, r.EndedAt, r.LearnerTurns)).ToList();
    }

    public async Task<bool> DeleteAsync(Guid userId, Guid? id, CancellationToken ct) =>
        await db.SpeakingSessions.Where(s => s.UserId == userId && (id == null || s.Id == id)).ExecuteDeleteAsync(ct) > 0;

    /// <summary>One learner turn: feedback on what they said, then the tutor's next line.</summary>
    public async Task<(ReplyResponseDto? Reply, string? Error)> ReplyAsync(Guid userId, bool isChild, Guid id, ReplyRequest req, CancellationToken ct)
    {
        var s = await db.SpeakingSessions.Include(x => x.Messages).SingleOrDefaultAsync(x => x.Id == id && x.UserId == userId, ct);
        if (s is null) return (null, "not found");
        if (s.EndedAt is not null) return (null, "This conversation has ended. Start a new one to keep practising.");
        if (s.LearnerTurns >= MaxLearnerTurns) return (null, $"A conversation can have up to {MaxLearnerTurns} replies. End this one to see your feedback.");
        var scenarioRow = await db.ConversationScenarios.AsNoTracking().SingleAsync(x => x.Slug == s.ScenarioSlug, ct);
        var scenario = Body(scenarioRow);
        var text = req.Text.Trim();
        var fromSpeech = req.InputMode == "voice";
        var check = await grammar.CheckAsync(text, fromSpeech, ct);

        string? notice = null;
        MessageFeedbackDto feedback;
        string tutorText;
        var ai = s.Engine.StartsWith("ai:") ? await AiTurnAsync(s, scenario, isChild, text, check, ct) : null;
        if (ai is not null)
        {
            (feedback, tutorText) = ai.Value;
        }
        else
        {
            if (s.Engine.StartsWith("ai:")) notice = "The AI tutor did not respond, so the basic tutor answered this turn.";
            (feedback, tutorText) = BasicTurn(s, scenario, text, check);
        }

        var learner = new SpeakingMessage { Role = "learner", Text = text, InputMode = req.InputMode ?? "text", DurationMs = req.DurationMs, FeedbackJson = JsonSerializer.Serialize(feedback, Json) };
        var tutor = new SpeakingMessage { Role = "tutor", Text = tutorText, CreatedAt = DateTime.UtcNow.AddMilliseconds(1) };
        s.Messages.Add(learner);
        s.Messages.Add(tutor);
        s.LearnerTurns++;
        s.LastActivityAt = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
        return (new ReplyResponseDto(ToDto(learner), ToDto(tutor), s.Engine, notice), null);
    }

    // ---------------------------------------------------------------- AI tutor (Ollama)
    private static readonly object TurnSchema = new
    {
        type = "object",
        properties = new
        {
            reply = new { type = "string" },
            correction = new
            {
                type = "object",
                properties = new { needed = new { type = "boolean" }, corrected = new { type = "string" }, explanation = new { type = "string" }, explanationHindi = new { type = "string" } },
                required = new[] { "needed", "corrected", "explanation", "explanationHindi" },
            },
            alternatives = new { type = "array", items = new { type = "string" } },
            vocabulary = new { type = "array", items = new { type = "object", properties = new { word = new { type = "string" }, meaning = new { type = "string" } }, required = new[] { "word", "meaning" } } },
        },
        required = new[] { "reply", "correction", "alternatives", "vocabulary" },
    };

    private string SystemPrompt(ScenarioBody b, bool isChild) => $"""
        You are part of an English-learning app for Indian learners whose first language is usually Hindi.
        {(b.Kind == "roleplay" ? $"ROLE-PLAY. Stay in character as: {b.AiRole}\nThe learner plays: {b.LearnerRole}" : $"You are a friendly, patient English tutor. {b.AiRole}")}
        Topic: {b.Title}. Learner's goal: {b.Goal}. Learner level: about {b.Level} (CEFR) — use language at or slightly above this level.
        For every learner message:
        1. "correction": check grammar, word choice and naturalness. If anything should change, set needed=true, give the corrected
           sentence, a one-sentence English explanation, and the same explanation in simple Hindi written in Devanagari script.
           If it is already correct and natural, set needed=false and leave the other correction fields empty.
           A grammar checker's findings are given below the learner's message; use them, but you decide what is really wrong.
        2. "alternatives": up to 2 more natural ways a native speaker might say the same thing (empty if not useful).
        3. "vocabulary": up to 2 useful words or phrases for this situation with a short meaning (empty if not useful).
        4. "reply": continue the conversation naturally in 1–3 short sentences{(b.Kind == "roleplay" ? ", in character" : "")}, and end with a question
           so the learner keeps speaking. If you corrected something, you may start with brief encouragement such as "Good try!".
        Keep the conversation on the topic. Never ask for personal data such as phone numbers, addresses, passwords or bank details.
        {(isChild ? "The learner is a child: use very simple, kind language, keep every topic child-safe, and if the child raises anything unsafe or upsetting, gently suggest talking to a parent or teacher and return to the lesson." : "")}
        Answer only with JSON matching the schema.
        """;

    private async Task<(MessageFeedbackDto, string)?> AiTurnAsync(SpeakingSession s, ScenarioBody b, bool isChild, string text, GrammarCheckDto check, CancellationToken ct)
    {
        var messages = new List<OllamaClient.Message> { new("system", SystemPrompt(b, isChild)) };
        foreach (var m in s.Messages.OrderBy(m => m.Id).TakeLast(HistoryMessages))
            messages.Add(new(m.Role == "tutor" ? "assistant" : "user", m.Text));
        var hints = check.Issues.Count == 0 ? "none" : string.Join("; ", check.Issues.Select(i => $"{i.Message} (suggestion: {i.Replacements.FirstOrDefault() ?? "-"})"));
        messages.Add(new("user", $"{text}\n\n[Grammar checker findings: {hints}]"));
        if (await ollama.ChatJsonAsync(messages, TurnSchema, ct) is not { } r) return null;
        try
        {
            var reply = r.GetProperty("reply").GetString()?.Trim();
            if (string.IsNullOrWhiteSpace(reply)) return null;
            var c = r.GetProperty("correction");
            var needed = c.TryGetProperty("needed", out var n) && n.ValueKind == JsonValueKind.True;
            var corrected = needed ? Str(c, "corrected") : null;
            if (corrected is not null && Normalise(corrected) == Normalise(text)) { needed = false; corrected = null; }
            var feedback = new MessageFeedbackDto(corrected, needed ? Str(c, "explanation") : null, needed ? Str(c, "explanationHindi") : null,
                Strings(r, "alternatives").Take(2).ToList(),
                r.TryGetProperty("vocabulary", out var v) && v.ValueKind == JsonValueKind.Array
                    ? v.EnumerateArray().Select(x => new VocabularyTipDto(Str(x, "word") ?? "", Str(x, "meaning") ?? "")).Where(x => x.Word.Length > 0).Take(2).ToList() : [],
                check.Issues, check.Source);
            return (feedback, Trunc(reply, 2000));
        }
        catch (Exception ex) when (ex is KeyNotFoundException or InvalidOperationException) { return null; }
    }

    // ---------------------------------------------------------------- basic tutor (no AI)
    private static readonly string[] Praise = ["Nice answer!", "Well said.", "Good answer.", "Great, thank you.", "That's clear."];

    private static (MessageFeedbackDto, string) BasicTurn(SpeakingSession s, ScenarioBody b, string text, GrammarCheckDto check)
    {
        var hasIssues = check.Issues.Count > 0;
        var corrected = hasIssues && Normalise(check.Corrected) != Normalise(text) ? check.Corrected : null;
        var explanation = hasIssues ? string.Join(" ", check.Issues.Select(i => i.Message).Distinct().Take(3)) : null;
        var hindi = hasIssues && check.Issues.Any(i => i.MessageHindi is not null) ? string.Join(" ", check.Issues.Where(i => i.MessageHindi is not null).Select(i => i.MessageHindi).Distinct().Take(3)) : null;

        // A vocabulary tip the learner hasn't used yet in this conversation.
        var said = string.Join(" ", s.Messages.Where(m => m.Role == "learner").Select(m => m.Text).Append(text)).ToLowerInvariant();
        var tip = b.Vocabulary.FirstOrDefault(v => !said.Contains(v.Word.ToLowerInvariant()));
        var words = WordDiff.Words(text).Count;
        var phrase = words < 5 ? b.UsefulPhrases.ElementAtOrDefault(s.LearnerTurns % Math.Max(1, b.UsefulPhrases.Count)) : null;

        var feedback = new MessageFeedbackDto(corrected, explanation, hindi,
            phrase is null ? [] : [phrase.En],
            tip is null ? [] : [new VocabularyTipDto(tip.Word, tip.Hi)], check.Issues, check.Source);

        var opener = corrected is not null ? $"Good try! A better way to say it: “{corrected}”" : Praise[s.LearnerTurns % Praise.Length];
        string next;
        if (s.FollowUpIndex < b.FollowUps.Count) next = b.FollowUps[s.FollowUpIndex++];
        else next = "That was the last question in this practice. You can keep talking, or tap “End and get feedback” to see how you did.";
        if (words < 4 && s.FollowUpIndex <= b.FollowUps.Count) next = $"Try to answer in a full sentence. {next}";
        return (feedback, $"{opener} {next}");
    }

    // ---------------------------------------------------------------- end + assessment
    private static readonly object EvalSchema = new
    {
        type = "object",
        properties = new
        {
            grammar = new { type = "integer", minimum = 1, maximum = 5 }, sentenceStructure = new { type = "integer", minimum = 1, maximum = 5 },
            vocabulary = new { type = "integer", minimum = 1, maximum = 5 }, relevance = new { type = "integer", minimum = 1, maximum = 5 },
            strengths = new { type = "array", items = new { type = "string" } }, improvements = new { type = "array", items = new { type = "string" } },
            summary = new { type = "string" }, summaryHindi = new { type = "string" },
        },
        required = new[] { "grammar", "sentenceStructure", "vocabulary", "relevance", "strengths", "improvements", "summary", "summaryHindi" },
    };

    public async Task<SpeakingSessionDto?> EndAsync(Guid userId, Guid id, CancellationToken ct)
    {
        var s = await db.SpeakingSessions.Include(x => x.Messages).SingleOrDefaultAsync(x => x.Id == id && x.UserId == userId, ct);
        if (s is null) return null;
        if (s.EndedAt is null)
        {
            s.EndedAt = DateTime.UtcNow;
            var metrics = Measure(s);
            AiEvaluationDto? evaluation = null;
            if (s.Engine.StartsWith("ai:") && metrics.LearnerTurns > 0 && await ollama.AvailableAsync(ct))
            {
                var scenario = Body(await db.ConversationScenarios.AsNoTracking().SingleAsync(x => x.Slug == s.ScenarioSlug, ct));
                var transcript = string.Join("\n", s.Messages.OrderBy(m => m.Id).Select(m => $"{(m.Role == "tutor" ? "Tutor" : "Learner")}: {m.Text}"));
                var prompt = $"""
                    Evaluate the LEARNER's English in this practice conversation ("{scenario.Title}", learner level about {scenario.Level}).
                    Focus points: {string.Join("; ", scenario.EvaluationFocus)}.
                    Rate 1–5 (5 = excellent for this level): grammar, sentenceStructure, vocabulary, relevance (did the answers fit the questions).
                    Give 2–3 specific strengths and 2–3 specific improvements quoting the learner's words, a two-sentence summary,
                    and the summary again in simple Hindi (Devanagari). Answer only with JSON.
                    Transcript:
                    {transcript}
                    """;
                if (await ollama.ChatJsonAsync([new("user", prompt)], EvalSchema, ct) is { } r)
                {
                    try
                    {
                        int R(string k) => Math.Clamp(r.GetProperty(k).GetInt32(), 1, 5);
                        evaluation = new AiEvaluationDto(R("grammar"), R("sentenceStructure"), R("vocabulary"), R("relevance"),
                            Strings(r, "strengths").Take(3).ToList(), Strings(r, "improvements").Take(3).ToList(), Str(r, "summary") ?? "", Str(r, "summaryHindi"));
                    }
                    catch (Exception ex) when (ex is KeyNotFoundException or InvalidOperationException or FormatException) { evaluation = null; }
                }
            }
            db.SpeakingAssessments.Add(new SpeakingAssessment
            {
                SessionId = s.Id, UserId = userId, Source = evaluation is null ? "measured" : "ai",
                MetricsJson = JsonSerializer.Serialize(metrics, Json), FeedbackJson = evaluation is null ? null : JsonSerializer.Serialize(evaluation, Json),
            });
            if (metrics.LearnerTurns >= 3)
                await activity.RecordAsync(userId, s.Id, "speaking.session", s.ScenarioSlug, XpRules.For("speaking.session"), DateTime.UtcNow, ct);
            await db.SaveChangesAsync(ct);
        }
        return await GetAsync(userId, id, ct);
    }

    /// <summary>Indicators that can honestly be measured from the transcript (no invented scores).</summary>
    public static SpeakingMetricsDto Measure(SpeakingSession s)
    {
        var learner = s.Messages.Where(m => m.Role == "learner").ToList();
        var words = learner.SelectMany(m => WordDiff.Words(m.Text)).ToList();
        var feedback = learner.Select(m => m.FeedbackJson is null ? null : JsonSerializer.Deserialize<MessageFeedbackDto>(m.FeedbackJson, Json)).Where(f => f is not null).ToList();
        var issues = feedback.SelectMany(f => f!.Issues).ToList();
        var voiced = learner.Where(m => m.InputMode == "voice" && m.DurationMs is > 1000).ToList();
        int? wpm = voiced.Count == 0 ? null : (int)Math.Round(voiced.Sum(m => WordDiff.Words(m.Text).Count) / (voiced.Sum(m => m.DurationMs!.Value) / 60000.0));
        return new SpeakingMetricsDto(
            learner.Count, words.Count, learner.Count == 0 ? 0 : Math.Round((double)words.Count / learner.Count, 1),
            words.Count == 0 ? 0 : (int)Math.Round(100.0 * words.Distinct().Count() / words.Count), issues.Count,
            words.Count == 0 ? 0 : Math.Round(100.0 * issues.Count / words.Count, 1),
            learner.Sum(m => Fluency.FillerCount(m.Text)), wpm,
            issues.GroupBy(i => i.Message).OrderByDescending(g => g.Count()).Take(3).Select(g => g.Key).ToList());
    }

    // ---------------------------------------------------------------- helpers
    private static SpeakingMessageDto ToDto(SpeakingMessage m) => new(m.Id, m.Role, m.Text, m.InputMode, m.CreatedAt,
        m.FeedbackJson is null ? null : JsonSerializer.Deserialize<MessageFeedbackDto>(m.FeedbackJson, Json));
    private static SpeakingAssessmentDto ToDto(SpeakingAssessment a) => new(a.Source, JsonSerializer.Deserialize<SpeakingMetricsDto>(a.MetricsJson, Json)!,
        a.FeedbackJson is null ? null : JsonSerializer.Deserialize<AiEvaluationDto>(a.FeedbackJson, Json), a.CreatedAt);
    private static ScenarioDto MissingScenario(string slug) => new(slug, "tutor", "general", slug, slug, CefrLevel.A1, "all", "", "", "", "", [], [], []);
    private static string? Str(JsonElement e, string name) => e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String && !string.IsNullOrWhiteSpace(v.GetString()) ? Trunc(v.GetString()!.Trim(), 1000) : null;
    private static IEnumerable<string> Strings(JsonElement e, string name) =>
        e.TryGetProperty(name, out var a) && a.ValueKind == JsonValueKind.Array ? a.EnumerateArray().Where(x => x.ValueKind == JsonValueKind.String).Select(x => Trunc(x.GetString()!.Trim(), 300)).Where(x => x.Length > 0) : [];
    private static string Normalise(string s) => string.Join(" ", WordDiff.Words(s));
    private static string Trunc(string s, int n) => s.Length > n ? s[..n] : s;
}
