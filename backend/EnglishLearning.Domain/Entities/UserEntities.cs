using EnglishLearning.Domain.Enums;

namespace EnglishLearning.Domain.Entities;

public class UserProfile
{
    public Guid UserId { get; set; }
    public AppUser? User { get; set; }
    public LearnerType LearnerType { get; set; }
    public ExplanationLanguage ExplanationLanguage { get; set; } = ExplanationLanguage.Hindi;
    public CefrLevel CurrentLevel { get; set; } = CefrLevel.PreA1;
    public AgeGroup AgeGroup { get; set; }
    public int DailyGoalXp { get; set; } = 30;
    /// <summary>IANA time zone, used to decide which calendar day an activity belongs to (streaks).</summary>
    public string TimeZone { get; set; } = "Asia/Kolkata";
    public ThemePreference Theme { get; set; }
    public bool OnboardingCompleted { get; set; }
    /// <summary>Phase 7: shows this learner on the optional leaderboard. Off by default; never allowed for child accounts.</summary>
    public bool LeaderboardOptIn { get; set; }
    /// <summary>File name inside the private avatar store; never a public path.</summary>
    public string? AvatarFile { get; set; }
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}

/// <summary>A refresh-token session. Only the SHA-256 hash of the token is stored.</summary>
public class UserSession
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid UserId { get; set; }
    public AppUser? User { get; set; }
    public string TokenHash { get; set; } = "";
    /// <summary>All rotations of one login share a family; reuse of a rotated token revokes the whole family.</summary>
    public Guid FamilyId { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime LastUsedAt { get; set; } = DateTime.UtcNow;
    public DateTime ExpiresAt { get; set; }
    public DateTime? RevokedAt { get; set; }
    public string? RevokedReason { get; set; }
    public Guid? ReplacedBySessionId { get; set; }
    public string? UserAgent { get; set; }
    public string? IpAddress { get; set; }

    public bool IsActive(DateTime now) => RevokedAt is null && ExpiresAt > now;
}

public class ParentChildLink
{
    public Guid ParentUserId { get; set; }
    public AppUser? Parent { get; set; }
    public Guid ChildUserId { get; set; }
    public AppUser? Child { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class DailyStreak
{
    public Guid UserId { get; set; }
    public AppUser? User { get; set; }
    public int CurrentStreak { get; set; }
    public int LongestStreak { get; set; }
    /// <summary>Last local calendar day (in the user's time zone) with any learning activity.</summary>
    public DateOnly? LastActiveDate { get; set; }
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}

/// <summary>Append-only learning event. Source of truth for XP, daily goal and streak.</summary>
public class UserActivity
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public AppUser? User { get; set; }
    /// <summary>e.g. vocabulary.add, assessment.placement, lesson.complete, quiz.complete</summary>
    public string ActivityType { get; set; } = "";
    public string? Reference { get; set; }
    public int XpEarned { get; set; }
    /// <summary>When it happened on the device (clamped by the server to [now-30d, now]).</summary>
    public DateTime OccurredAt { get; set; }
    /// <summary>Server-assigned receipt time.</summary>
    public DateTime RecordedAt { get; set; } = DateTime.UtcNow;
    /// <summary>Calendar day in the user's time zone at OccurredAt.</summary>
    public DateOnly LocalDate { get; set; }
}

public class UserVocabulary
{
    /// <summary>Client-generated id so offline-created items are stable before sync.</summary>
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public AppUser? User { get; set; }
    public string Term { get; set; } = "";
    public string? HindiMeaning { get; set; }
    public string? EnglishMeaning { get; set; }
    public string? Example { get; set; }
    public string? Notes { get; set; }
    public string Collection { get; set; } = "Daily English";
    public string Kind { get; set; } = "word"; // word | phrase | sentence
    public bool IsFavourite { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    /// <summary>Device time of the last applied edit; used for last-writer-wins on conflicts.</summary>
    public DateTime LastClientModifiedAt { get; set; }
    public DateTime? DeletedAt { get; set; }
    public int Version { get; set; } = 1;
    /// <summary>Per-user monotonically increasing change number; clients pull everything above their cursor.</summary>
    public long ChangeSeq { get; set; }
}

public class UserProgress
{
    public long Id { get; set; }
    public Guid UserId { get; set; }
    public AppUser? User { get; set; }
    /// <summary>Stable content key, e.g. "grammar/nouns".</summary>
    public string ContentKey { get; set; } = "";
    public ProgressStatus Status { get; set; }
    public int? BestScorePercent { get; set; }
    public DateTime? CompletedAt { get; set; }
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public long ChangeSeq { get; set; }
}

public class QuizAttempt
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public AppUser? User { get; set; }
    public string QuizKey { get; set; } = "";
    public string TopicKey { get; set; } = "";
    public int Score { get; set; }
    public int MaxScore { get; set; }
    /// <summary>Phase 3: daily, weekly, level, topic, random, mistakes, custom, practice, revision (null for lesson quizzes).</summary>
    public string? Mode { get; set; }
    public string? Title { get; set; }
    public int? DurationSeconds { get; set; }
    /// <summary>How many of the answers the learner rated themselves (writing, speaking, open answers, overrides).</summary>
    public int SelfCheckedCount { get; set; }
    public List<QuizResponse> Responses { get; set; } = [];
    public DateTime CompletedAt { get; set; }
    public DateTime RecordedAt { get; set; } = DateTime.UtcNow;
    public long ChangeSeq { get; set; }
}

public class AssessmentResult
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid UserId { get; set; }
    public AppUser? User { get; set; }
    public string AssessmentType { get; set; } = "placement";
    public int Score { get; set; }
    public int MaxScore { get; set; }
    public CefrLevel RecommendedLevel { get; set; }
    /// <summary>JSON: per-level correct/total breakdown.</summary>
    public string BreakdownJson { get; set; } = "{}";
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

/// <summary>Idempotency ledger for offline sync: one row per client operation id.</summary>
public class SyncOperation
{
    public Guid UserId { get; set; }
    public Guid OperationId { get; set; }
    public string OperationType { get; set; } = "";
    public string Outcome { get; set; } = "";
    public DateTime ProcessedAt { get; set; } = DateTime.UtcNow;
}

/// <summary>Per-user counter backing ChangeSeq.</summary>
public class UserSyncState
{
    public Guid UserId { get; set; }
    public long LastChangeSeq { get; set; }
}

public class SystemSetting
{
    public string Key { get; set; } = "";
    public string Value { get; set; } = "";
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}

public class AuditLog
{
    public long Id { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    /// <summary>The account the event is about (null for unknown-user login failures).</summary>
    public Guid? UserId { get; set; }
    /// <summary>The account that performed the action (differs from UserId for admin actions).</summary>
    public Guid? ActorUserId { get; set; }
    public string Action { get; set; } = "";
    public string? Detail { get; set; }
    public string? IpAddress { get; set; }
    public string? UserAgent { get; set; }
    public bool Success { get; set; } = true;
}

public class PasswordResetRequest
{
    public long Id { get; set; }
    public Guid UserId { get; set; }
    public AppUser? User { get; set; }
    public DateTime RequestedAt { get; set; } = DateTime.UtcNow;
    public DateTime? ResolvedAt { get; set; }
    public Guid? ResolvedByUserId { get; set; }
}
