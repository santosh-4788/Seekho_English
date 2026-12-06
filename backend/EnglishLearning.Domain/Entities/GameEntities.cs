namespace EnglishLearning.Domain.Entities;

// ---------------------------------------------------------------------------------------------------------------
// Phase 5: games, kids activities, achievements.
// ---------------------------------------------------------------------------------------------------------------

/// <summary>Game catalogue (seeded from code at start-up; admins can switch games off).</summary>
public class LearningGame
{
    public string Slug { get; set; } = "";
    public int Number { get; set; }
    public string Title { get; set; } = "";
    public string HindiTitle { get; set; } = "";
    /// <summary>all | kids</summary>
    public string Audience { get; set; } = "all";
    public int MaxLevel { get; set; } = 5;
    public bool IsActive { get; set; } = true;
}

/// <summary>One finished round of a game or kids activity (synced from devices; the server checks the numbers).</summary>
public class GameScore
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public AppUser? User { get; set; }
    public string GameSlug { get; set; } = "";
    public int Level { get; set; }
    public int Score { get; set; }
    public int MaxScore { get; set; }
    public int Correct { get; set; }
    public int Total { get; set; }
    /// <summary>0–3, computed by the server from correct/total.</summary>
    public int Stars { get; set; }
    public int? DurationSeconds { get; set; }
    /// <summary>Kids theme or story played (optional).</summary>
    public string? Context { get; set; }
    public DateTime PlayedAt { get; set; }
    /// <summary>Calendar day in the learner's time zone (daily missions, streaks).</summary>
    public DateOnly LocalDate { get; set; }
    public DateTime RecordedAt { get; set; } = DateTime.UtcNow;
}

public class UserAchievement
{
    public Guid UserId { get; set; }
    public AppUser? User { get; set; }
    public string AchievementKey { get; set; } = "";
    public DateTime EarnedAt { get; set; } = DateTime.UtcNow;
}
