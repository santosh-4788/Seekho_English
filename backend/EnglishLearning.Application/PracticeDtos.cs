using System.ComponentModel.DataAnnotations;
using EnglishLearning.Domain.Enums;

namespace EnglishLearning.Application;

/// <summary>A question as sent to the app, answers included (the app grades instantly; the server re-grades on sync).</summary>
public record QuestionDto(
    string Key, QuestionType Type, string Topic, CefrLevel Level, Difficulty Difficulty, string Prompt, string? PromptHindi,
    IReadOnlyList<string> Options, string Answer, IReadOnlyList<string> Accept, IReadOnlyList<string[]> Pairs,
    IReadOnlyList<string> Segments, int? Mistake, IReadOnlyList<string> Checklist, int? MinWords, bool AutoGrade,
    string? Explanation, string? ExplanationHindi, string? Passage);

public record PassageDto(string Slug, string Title, CefrLevel Level, string Text, string? HindiSummary);

public record QuizSetDto(string QuizKey, string Mode, string Title, int? TimeLimitSeconds, bool InstantFeedback,
    IReadOnlyList<QuestionDto> Questions, IReadOnlyList<PassageDto> Passages);

public record BuildQuizRequest(
    [Required, RegularExpression("^(daily|weekly|level|topic|random|mistakes|custom)$")] string Mode,
    CefrLevel? Level, [StringLength(100)] string? Topic, List<QuestionType>? Types,
    [Range(5, 50)] int? Count, [Range(0, 90)] int? TimeLimitMinutes, List<string>? Exclude);

public record TopicInfoDto(string Key, string Title, string Group, int Questions);

// ---------- results / history ----------
public record QuizHistoryItemDto(Guid Id, string QuizKey, string? Mode, string? Title, int Score, int MaxScore, int SelfChecked, int? DurationSeconds, DateTime CompletedAt);
public record QuizResponseReviewDto(string QuestionKey, QuestionType Type, string Prompt, string? Response, string Answer, IReadOnlyList<string> Options,
    bool IsCorrect, bool SelfAssessed, string? Explanation, string? ExplanationHindi);
public record QuizReviewDto(QuizHistoryItemDto Attempt, IReadOnlyList<QuizResponseReviewDto> Responses);
public record TopicStatDto(string Topic, string Title, int Answered, int Correct, int Percent);
public record TypeStatDto(QuestionType Type, int Answered, int Correct, int Percent);
public record WeekStatDto(string Week, int Answered, int Percent);
public record QuizStatsDto(int Attempts, int Answered, int Correct, IReadOnlyList<TopicStatDto> Topics, IReadOnlyList<TypeStatDto> Types, IReadOnlyList<WeekStatDto> Weeks);

// ---------- daily practice ----------
public record DailySectionDto(string Key, string Title, string HindiTitle, string QuizKey, IReadOnlyList<QuestionDto> Questions,
    PassageDto? Passage, bool Completed, int? Score, int? MaxScore);
public record DailyPracticeDto(string Date, Difficulty Difficulty, CefrLevel Level, IReadOnlyList<DailySectionDto> Sections);
public record DailyDayDto(string Date, int Completed, int Total);
public record SetDifficultyRequest([Required] Difficulty? Difficulty);

// ---------- revision ----------
public record RevisionWordDto(Guid Id, string Term, string? HindiMeaning, string? EnglishMeaning, string? Example);
public record RevisionItemDto(string ItemType, string ItemKey, string? Topic, DateOnly DueDate, int Repetitions, int Lapses, QuestionDto? Question, RevisionWordDto? Word);
public record RecommendationDto(string Kind, string Title, string Reason, string Link);
public record RevisionSummaryDto(string Today, int DueToday, int Scheduled, IReadOnlyList<int> Next14Days,
    IReadOnlyList<RevisionItemDto> Due, IReadOnlyList<TopicStatDto> WeakTopics, IReadOnlyList<RecommendationDto> Recommendations,
    IReadOnlyList<PassageDto> Passages);

// ---------- admin ----------
public record AdminQuestionDto(string Key, QuestionType Type, string Topic, CefrLevel Level, Difficulty Difficulty, string Prompt,
    string Source, bool IsActive, int Answered, int Percent);
public record ActiveRequest([Required] bool? Active);
