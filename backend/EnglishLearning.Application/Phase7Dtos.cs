using System.ComponentModel.DataAnnotations;
using EnglishLearning.Domain.Enums;

namespace EnglishLearning.Application;

// ---------- Fluency assessment ----------
public record FluencySectionDto(string Skill, string Title, IReadOnlyList<QuestionDto> Questions, PassageDto? Passage, ListeningExerciseDto? Listening);
public record FluencyTestDto(CefrLevel Level, IReadOnlyList<FluencySectionDto> Sections);
public record FluencyAnswer([Required, StringLength(80)] string QuestionKey, [StringLength(8000)] string? Response, [Range(0, 300000)] int? DurationMs, [RegularExpression("^(voice|text)$")] string? Mode);
public record FluencySubmitRequest([Required] CefrLevel? Level, [Required, MaxLength(80)] List<FluencyAnswer> Answers);
public record SkillScoreDto(string Skill, int? Score, string Basis, int Correct, int Total);
public record FluencyResultDto(Guid Id, DateTime TakenAt, CefrLevel AssessedAt, int Overall, CefrLevel EstimatedLevel, IReadOnlyList<SkillScoreDto> Skills,
    IReadOnlyList<string> Strong, IReadOnlyList<string> Weak, IReadOnlyList<RecommendationDto> Suggestions, FluencyComparisonDto? Previous, string Disclaimer,
    IReadOnlyList<RecommendationDto>? RecommendedLessons = null);
public record FluencyComparisonDto(DateTime TakenAt, int Overall, IReadOnlyDictionary<string, int?> Skills);

// ---------- Challenge programmes, weekly/monthly challenges, milestones ----------
public record ChallengeTaskDto(string Kind, string Title, string Link, bool Done);
public record ChallengeDayDto(int Day, string Theme, DateOnly UnlocksOn, bool Unlocked, bool Done, IReadOnlyList<ChallengeTaskDto> Tasks);
public record ProgramSummaryDto(string Slug, int Days, string Title, string HindiTitle, string Description, bool Enrolled, DateOnly? StartedOn, int DaysDone, DateOnly? CompletedOn);
public record ProgramDto(ProgramSummaryDto Summary, IReadOnlyList<ChallengeDayDto> Days);
public record PeriodChallengeDto(string Key, string Title, string Period, int Target, int Progress, bool Done, string Ends);
public record MilestoneDto(string Key, string Title, string Emoji, int Target, int Value, bool Reached);
public record GamificationDto(IReadOnlyList<ProgramSummaryDto> Programs, IReadOnlyList<PeriodChallengeDto> Weekly, IReadOnlyList<PeriodChallengeDto> Monthly, IReadOnlyList<MilestoneDto> Milestones);
public record LeaderboardRowDto(int Rank, string DisplayName, int Xp, bool IsMe);
public record LeaderboardDto(string Period, bool OptedIn, bool CanOptIn, int MyXp, IReadOnlyList<LeaderboardRowDto> Rows);
public record LeaderboardOptInRequest([Required] bool? OptIn);
public record CertificateDto(string Key, string Title, string Description, DateOnly EarnedOn, string Code, string Name);

// ---------- Reports ----------
public record SkillAccuracyDto(string Skill, int Answered, int Percent);
public record ReportDto(string Period, DateOnly From, DateOnly To, int Xp, int PreviousXp, int ActiveDays, int Minutes, int LessonsCompleted, int QuizzesTaken,
    int AccuracyPercent, int? PreviousAccuracyPercent, IReadOnlyList<SkillAccuracyDto> Skills, int WordsSaved, int SpeakingSessions, int WritingPieces,
    int ReadingDone, int ListeningDone, int GamesPlayed, int DailyPracticeDays, IReadOnlyList<AchievementDto> AchievementsEarned, IReadOnlyList<DailyXpPoint> Daily);
public record AdminUserStatsDto(Guid Id, string DisplayName, string Role, DateTime? LastActive, int XpThisWeek, int TotalXp, int Streak, int Lessons, int Quizzes,
    int? Accuracy, int SpeakingSessions, int Games, int Words);
