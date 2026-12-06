namespace EnglishLearning.Domain.Entities;

/// <summary>A learner's enrolment in a 7/15/30/90-day challenge programme (table "LearningGoals").</summary>
public class UserChallenge
{
    public long Id { get; set; }
    public Guid UserId { get; set; }
    public AppUser? User { get; set; }
    public string ProgramSlug { get; set; } = "";
    public DateOnly StartedOn { get; set; }
    public DateOnly? CompletedOn { get; set; }
    public bool Abandoned { get; set; }
    /// <summary>Days already rewarded with XP (comma-separated), so a day is never rewarded twice.</summary>
    public string RewardedDays { get; set; } = "";
}
