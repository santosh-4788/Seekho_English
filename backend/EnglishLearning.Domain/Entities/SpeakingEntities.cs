using EnglishLearning.Domain.Enums;

namespace EnglishLearning.Domain.Entities;

// ---------------------------------------------------------------------------------------------------------------
// Phase 4: speaking tutor, role-play simulator, pronunciation trainer, listening academy.
// Audio is never stored: recordings are transcribed in memory and discarded.
// ---------------------------------------------------------------------------------------------------------------

public class ConversationScenario
{
    public int Id { get; set; }
    public string Slug { get; set; } = "";
    /// <summary>tutor | roleplay</summary>
    public string Kind { get; set; } = "tutor";
    public string Category { get; set; } = "";
    public string Title { get; set; } = "";
    public string HindiTitle { get; set; } = "";
    public CefrLevel Level { get; set; }
    /// <summary>all | adults | kids</summary>
    public string Audience { get; set; } = "all";
    /// <summary>The full scenario document (roles, opening, follow-ups, phrases, vocabulary, evaluation focus).</summary>
    public string BodyJson { get; set; } = "{}";
    public bool IsActive { get; set; } = true;
}

public class SpeakingSession
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid UserId { get; set; }
    public AppUser? User { get; set; }
    public string ScenarioSlug { get; set; } = "";
    public string Kind { get; set; } = "tutor";
    /// <summary>"ai:&lt;model&gt;" or "basic" — which tutor engine ran this session.</summary>
    public string Engine { get; set; } = "basic";
    /// <summary>Position in the scenario's follow-up questions (basic tutor).</summary>
    public int FollowUpIndex { get; set; }
    public int LearnerTurns { get; set; }
    public DateTime StartedAt { get; set; } = DateTime.UtcNow;
    public DateTime LastActivityAt { get; set; } = DateTime.UtcNow;
    public DateTime? EndedAt { get; set; }
    public List<SpeakingMessage> Messages { get; set; } = [];
}

public class SpeakingMessage
{
    public long Id { get; set; }
    public Guid SessionId { get; set; }
    public SpeakingSession? Session { get; set; }
    /// <summary>tutor | learner</summary>
    public string Role { get; set; } = "";
    public string Text { get; set; } = "";
    /// <summary>voice | text (learner messages)</summary>
    public string? InputMode { get; set; }
    /// <summary>Length of the spoken reply, for speaking-rate (words per minute).</summary>
    public int? DurationMs { get; set; }
    /// <summary>JSON feedback on a learner message: correction, grammar issues, alternatives, vocabulary.</summary>
    public string? FeedbackJson { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class SpeakingAssessment
{
    public long Id { get; set; }
    public Guid SessionId { get; set; }
    public SpeakingSession? Session { get; set; }
    public Guid UserId { get; set; }
    /// <summary>measured (computed from the transcript) or ai (measured + the local model's estimate).</summary>
    public string Source { get; set; } = "measured";
    public string MetricsJson { get; set; } = "{}";
    public string? FeedbackJson { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class ListeningExercise
{
    public int Id { get; set; }
    public string Slug { get; set; } = "";
    public string Title { get; set; } = "";
    public string Category { get; set; } = "";
    public CefrLevel Level { get; set; }
    /// <summary>JSON array of {speaker, text}.</summary>
    public string LinesJson { get; set; } = "[]";
    public string? HindiSummary { get; set; }
    public bool IsActive { get; set; } = true;
}

/// <summary>One pronunciation try: what was expected vs what the recogniser heard (word-level comparison only).</summary>
public class PronunciationAttempt
{
    public long Id { get; set; }
    public Guid UserId { get; set; }
    public AppUser? User { get; set; }
    public string Expected { get; set; } = "";
    public string Recognised { get; set; } = "";
    public int ExpectedWords { get; set; }
    public int MatchedWords { get; set; }
    /// <summary>vosk | browser | typed — which recogniser produced the text.</summary>
    public string Engine { get; set; } = "";
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
