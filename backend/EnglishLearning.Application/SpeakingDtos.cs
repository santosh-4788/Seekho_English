using System.ComponentModel.DataAnnotations;
using EnglishLearning.Application.Speaking;
using EnglishLearning.Domain.Enums;

namespace EnglishLearning.Application;

/// <summary>Which optional self-hosted services are configured and reachable right now.</summary>
public record SpeechCapabilitiesDto(bool AiTutor, string? AiModel, string GrammarChecker, bool ServerRecognition, bool ServerVoice, bool BrowserRecognitionAllowed);

public record EnHiDto(string En, string Hi);
public record WordHiDto(string Word, string Hi);
public record ScenarioSummaryDto(string Slug, string Kind, string Category, string Title, string HindiTitle, CefrLevel Level, string Audience, string Description, string HindiDescription);
public record ScenarioDto(string Slug, string Kind, string Category, string Title, string HindiTitle, CefrLevel Level, string Audience, string Description, string HindiDescription,
    string LearnerRole, string Goal, IReadOnlyList<EnHiDto> UsefulPhrases, IReadOnlyList<WordHiDto> Vocabulary, IReadOnlyList<string> EvaluationFocus);

public record GrammarCheckRequest([Required, StringLength(2000, MinimumLength = 1)] string Text, bool FromSpeech = false);
public record GrammarCheckDto(string Source, IReadOnlyList<GrammarIssue> Issues, string Corrected);

public record VocabularyTipDto(string Word, string Meaning);
public record MessageFeedbackDto(
    string? Corrected, string? Explanation, string? ExplanationHindi, IReadOnlyList<string> Alternatives,
    IReadOnlyList<VocabularyTipDto> Vocabulary, IReadOnlyList<GrammarIssue> Issues, string GrammarSource);
public record SpeakingMessageDto(long Id, string Role, string Text, string? InputMode, DateTime CreatedAt, MessageFeedbackDto? Feedback);

public record SpeakingMetricsDto(int LearnerTurns, int Words, double AverageWordsPerTurn, int VocabularyVarietyPercent, int GrammarIssues,
    double IssuesPer100Words, int FillerWords, int? WordsPerMinute, IReadOnlyList<string> CommonIssues);
public record AiEvaluationDto(int Grammar, int SentenceStructure, int Vocabulary, int Relevance, IReadOnlyList<string> Strengths,
    IReadOnlyList<string> Improvements, string Summary, string? SummaryHindi);
public record SpeakingAssessmentDto(string Source, SpeakingMetricsDto Metrics, AiEvaluationDto? Ai, DateTime CreatedAt);

public record SpeakingSessionDto(Guid Id, ScenarioDto Scenario, string Engine, DateTime StartedAt, DateTime? EndedAt,
    IReadOnlyList<SpeakingMessageDto> Messages, SpeakingAssessmentDto? Assessment);
public record SpeakingSessionSummaryDto(Guid Id, string ScenarioSlug, string Title, string Kind, string Engine, DateTime StartedAt, DateTime? EndedAt, int LearnerTurns);

public record StartSessionRequest([Required, StringLength(64)] string Scenario);
public record ReplyRequest([Required, StringLength(1000, MinimumLength = 1)] string Text, [RegularExpression("^(voice|text)$")] string? InputMode, [Range(0, 120000)] int? DurationMs);
public record ReplyResponseDto(SpeakingMessageDto Learner, SpeakingMessageDto Tutor, string Engine, string? Notice);

public record RecognisedWordDto(string Word, double Conf, double Start, double End);
public record TranscriptionDto(string Text, IReadOnlyList<RecognisedWordDto> Words, double Seconds, string Engine);

public record PronunciationItemDto(string Text, string? Ipa, string? Hint, string? HindiHint);
public record PronunciationSetDto(string Slug, string Title, string HindiTitle, CefrLevel Level, string Focus, string Tip, string TipHindi, IReadOnlyList<PronunciationItemDto> Items);
public record PronunciationCheckRequest([Required, StringLength(300, MinimumLength = 1)] string Expected, [Required, StringLength(1000)] string Recognised,
    [Required, RegularExpression("^(vosk|browser|typed)$")] string Engine, List<RecognisedWordDto>? Words);
public record PronunciationResultDto(IReadOnlyList<WordDiff.Token> Tokens, int ExpectedWords, int MatchedWords, int AccuracyPercent,
    IReadOnlyList<string> UnsureWords, GrammarCheckDto? Grammar, string Note);
public record PronunciationHistoryDto(string Expected, string Recognised, int AccuracyPercent, string Engine, DateTime CreatedAt);

public record ListeningLineDto(string Speaker, string Text);
public record ListeningSummaryDto(string Slug, string Title, string Category, CefrLevel Level, int Questions);
public record ListeningExerciseDto(string Slug, string Title, string Category, CefrLevel Level, string? HindiSummary,
    IReadOnlyList<ListeningLineDto> Lines, IReadOnlyList<QuestionDto> Questions, string QuizKey);
