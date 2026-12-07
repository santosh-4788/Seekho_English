namespace EnglishLearning.Domain.Entities;

// My Learning Journey (Level → Chapter → Session). Content is bundled JSON (learning-content/journey);
// these tables hold each learner's progress, their test attempts and an admin's edits to a level.

/// <summary>One learner's progress in one journey session.</summary>
public class JourneyProgress
{
    public long Id { get; set; }
    public Guid UserId { get; set; }
    public AppUser? User { get; set; }
    /// <summary>Session id from the content, e.g. "s001".</summary>
    public string SessionId { get; set; } = "";
    public DateTime? LearnedAt { get; set; }
    public DateTime? PracticeDoneAt { get; set; }
    public int? PracticeCorrect { get; set; }
    public int? PracticeTotal { get; set; }
    public int? BestScore { get; set; }
    public int? LastScore { get; set; }
    public int Attempts { get; set; }
    /// <summary>When the test was first passed — the session is completed from then on.</summary>
    public DateTime? PassedAt { get; set; }
    public bool Bookmarked { get; set; }
    public bool MarkedRevision { get; set; }
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}

/// <summary>One graded session test.</summary>
public class JourneyAttempt
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public AppUser? User { get; set; }
    public string SessionId { get; set; } = "";
    public int Score { get; set; }
    public int MaxScore { get; set; }
    public int Percent { get; set; }
    public bool Passed { get; set; }
    public DateTime At { get; set; } = DateTime.UtcNow;
    /// <summary>Wrong answers as JSON: [{ id, question, picked, answer }].</summary>
    public string WrongJson { get; set; } = "[]";
}

/// <summary>An admin's edited copy of one level's content (replaces the bundled level until removed).</summary>
public class JourneyLevelOverride
{
    public int Level { get; set; }
    public string Json { get; set; } = "";
    public DateTime SavedAt { get; set; } = DateTime.UtcNow;
    public Guid SavedBy { get; set; }
}
