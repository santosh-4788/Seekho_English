using System.ComponentModel.DataAnnotations;
using System.Text.Json;
using EnglishLearning.Domain.Enums;

namespace EnglishLearning.Application;

// ---------- Auth ----------
public record LoginRequest(
    [Required, StringLength(64)] string UserName,
    [Required, StringLength(128)] string Password);

public record RegisterRequest(
    [Required, StringLength(32, MinimumLength = 3), RegularExpression("^[a-zA-Z0-9._-]+$")] string UserName,
    [Required, StringLength(64, MinimumLength = 1)] string DisplayName,
    [EmailAddress, StringLength(256)] string? Email,
    [Required, StringLength(128, MinimumLength = 8)] string Password);

public record ChangePasswordRequest(
    [Required, StringLength(128)] string CurrentPassword,
    [Required, StringLength(128, MinimumLength = 8)] string NewPassword);

public record ForgotPasswordRequest([Required, StringLength(256)] string UserNameOrEmail);

public record AuthResponse(string AccessToken, DateTime AccessTokenExpiresAt, CurrentUserDto User);

public record CurrentUserDto(
    Guid Id, string UserName, string DisplayName, string? Email, string[] Roles,
    bool MustChangePassword, bool HasAvatar, ProfileDto Profile);

// ---------- Profile ----------
public record ProfileDto(
    LearnerType LearnerType, ExplanationLanguage ExplanationLanguage, CefrLevel CurrentLevel,
    AgeGroup AgeGroup, int DailyGoalXp, string TimeZone, ThemePreference Theme, bool OnboardingCompleted);

public record UpdateProfileRequest(
    [StringLength(64, MinimumLength = 1)] string? DisplayName,
    [EmailAddress, StringLength(256)] string? Email,
    LearnerType? LearnerType,
    ExplanationLanguage? ExplanationLanguage,
    CefrLevel? CurrentLevel,
    AgeGroup? AgeGroup,
    [Range(10, 500)] int? DailyGoalXp,
    [StringLength(64)] string? TimeZone,
    ThemePreference? Theme,
    bool? OnboardingCompleted);

public record SessionDto(Guid Id, DateTime CreatedAt, DateTime LastUsedAt, DateTime ExpiresAt, string? UserAgent, string? IpAddress, bool IsCurrent);
public record LoginHistoryDto(DateTime At, bool Success, string Action, string? IpAddress, string? UserAgent);

// ---------- Admin ----------
public record AdminUserDto(
    Guid Id, string UserName, string DisplayName, string? Email, string[] Roles, bool IsDisabled,
    bool MustChangePassword, bool IsLockedOut, DateTime CreatedAt, DateTime? LastLoginAt,
    CefrLevel Level, int TotalXp, int CurrentStreak, Guid[] ChildIds, Guid[] ParentIds);

public record AdminCreateUserRequest(
    [Required, StringLength(32, MinimumLength = 3), RegularExpression("^[a-zA-Z0-9._-]+$")] string UserName,
    [Required, StringLength(64, MinimumLength = 1)] string DisplayName,
    [EmailAddress, StringLength(256)] string? Email,
    [Required] string Role,
    [Required, StringLength(128, MinimumLength = 8)] string TemporaryPassword,
    AgeGroup? AgeGroup);

public record AdminUpdateUserRequest(
    [StringLength(64, MinimumLength = 1)] string? DisplayName,
    [EmailAddress, StringLength(256)] string? Email,
    string? Role,
    AgeGroup? AgeGroup);

public record AdminResetPasswordRequest([Required, StringLength(128, MinimumLength = 8)] string TemporaryPassword);
public record SetDisabledRequest(bool Disabled);
public record LinkParentRequest([Required] Guid ParentUserId, [Required] Guid ChildUserId);
public record ResetRequestDto(long Id, Guid UserId, string UserName, string DisplayName, DateTime RequestedAt);
public record AuditLogDto(long Id, DateTime CreatedAt, Guid? UserId, string? UserName, Guid? ActorUserId, string? ActorUserName, string Action, string? Detail, string? IpAddress, bool Success);
public record SystemSettingsDto(bool PublicRegistrationEnabled, int MaxUsers);
public record PagedResult<T>(IReadOnlyList<T> Items, int Total, int Page, int PageSize);

// ---------- Dashboard ----------
public record DailyXpPoint(DateOnly Date, int Xp);
public record TopicScore(string TopicKey, int Attempts, double AveragePercent);
public record ActivityDto(Guid Id, string ActivityType, string? Reference, int XpEarned, DateTime OccurredAt);

public record DashboardDto(
    string DisplayName, CefrLevel Level, int TotalXp, int TodayXp, int DailyGoalXp,
    int CurrentStreak, int LongestStreak, DateOnly? LastActiveDate,
    int CompletedLessons, int VocabularyCount, int FavouriteCount,
    int QuizzesTaken, double? QuizAveragePercent,
    IReadOnlyList<DailyXpPoint> Last14Days, IReadOnlyList<TopicScore> WeakTopics,
    IReadOnlyList<ActivityDto> RecentActivity, PlacementSummaryDto? LatestPlacement,
    int RevisionDue = 0, int DailyPracticeDone = 0, int DailyPracticeTotal = 0,
    int SpeakingSessions = 0, int ReadingDone = 0, int WritingDone = 0, int? GrammarAccuracy = null, int AchievementsEarned = 0,
    IReadOnlyList<RecommendationDto>? RecommendedLessons = null,
    Learning.JourneyDashboardDto? Journey = null);

public record PlacementSummaryDto(int Score, int MaxScore, CefrLevel RecommendedLevel, DateTime TakenAt);

// ---------- Placement assessment ----------
public record PlacementQuestionDto(string Id, CefrLevel Level, string Prompt, string? HindiHint, string[] Options);
public record PlacementSubmitRequest([Required] Dictionary<string, int> Answers);
public record PlacementLevelBreakdown(CefrLevel Level, int Correct, int Total);
public record PlacementAnswerReview(string Id, string Prompt, int Chosen, int Correct, string Explanation);
public record PlacementResultDto(
    int Score, int MaxScore, CefrLevel RecommendedLevel,
    IReadOnlyList<PlacementLevelBreakdown> Breakdown, IReadOnlyList<PlacementAnswerReview> Review);

// ---------- Sync ----------
/// <summary>One offline change. OperationId makes it idempotent: replays are acknowledged, not re-applied.</summary>
public record SyncOperationDto(
    [Required] Guid OperationId,
    [Required, StringLength(40)] string Type,
    [Required] DateTime ClientTime,
    JsonElement Payload);

public record SyncPushRequest([Required, MaxLength(200)] List<SyncOperationDto> Operations);

public record SyncOperationResult(Guid OperationId, string Outcome, string? Message);
public record SyncPushResponse(IReadOnlyList<SyncOperationResult> Results, long ServerSeq, DateTime ServerTime);

public record VocabularyDto(
    Guid Id, string Term, string? HindiMeaning, string? EnglishMeaning, string? Example, string? Notes,
    string Collection, string Kind, bool IsFavourite, DateTime CreatedAt, DateTime UpdatedAt,
    bool Deleted, int Version, long ChangeSeq);

public record ProgressDto(string ContentKey, ProgressStatus Status, int? BestScorePercent, DateTime? CompletedAt, long ChangeSeq);
public record QuizAttemptDto(Guid Id, string QuizKey, string TopicKey, int Score, int MaxScore, DateTime CompletedAt, long ChangeSeq);

public record SyncPullResponse(
    long ServerSeq, DateTime ServerTime, bool HasMore,
    IReadOnlyList<VocabularyDto> Vocabulary, IReadOnlyList<ProgressDto> Progress, IReadOnlyList<QuizAttemptDto> QuizAttempts,
    IReadOnlyList<FavouriteDto> Favourites);

// ---------- Parent ----------
public record ChildSummaryDto(Guid Id, string DisplayName, AgeGroup AgeGroup, DashboardDto Dashboard);
