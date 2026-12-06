using EnglishLearning.Domain.Enums;

namespace EnglishLearning.Domain.Entities;

// ---------------------------------------------------------------------------------------------------------------
// Phase 3: question bank, quiz responses, daily practice and spaced-repetition revision.
// ---------------------------------------------------------------------------------------------------------------

/// <summary>One question in the bank. Key is stable forever (responses and revision refer to it).</summary>
public class PracticeQuestion
{
    public int Id { get; set; }
    public string Key { get; set; } = "";
    public QuestionType Type { get; set; }
    /// <summary>grammar/&lt;slug&gt;, lesson/&lt;slug&gt;, vocabulary, translation, conversation, reading, listening, writing, speaking…</summary>
    public string TopicKey { get; set; } = "";
    public CefrLevel Level { get; set; }
    public Difficulty Difficulty { get; set; }
    public string Prompt { get; set; } = "";
    public string? PromptHindi { get; set; }
    /// <summary>Correct answer: option index (mcq), "true"/"false", the expected text, or the corrected segment (findMistake).</summary>
    public string Answer { get; set; } = "";
    /// <summary>JSON array of other accepted answers (typed types).</summary>
    public string? AcceptJson { get; set; }
    /// <summary>JSON for type-specific data: pairs (match), segments + mistake (findMistake), checklist, minWords, autoGrade.</summary>
    public string? DataJson { get; set; }
    public string? Explanation { get; set; }
    public string? ExplanationHindi { get; set; }
    public int? PassageId { get; set; }
    public ReadingPassage? Passage { get; set; }
    /// <summary>Phase 4: comprehension question of a listening exercise.</summary>
    public int? ListeningId { get; set; }
    public ListeningExercise? Listening { get; set; }
    public ContentSource Source { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public List<QuestionOption> Options { get; set; } = [];
}

public class QuestionOption
{
    public long Id { get; set; }
    public int QuestionId { get; set; }
    public string Text { get; set; } = "";
    public bool IsCorrect { get; set; }
    public int Order { get; set; }
}

public class ReadingPassage
{
    public int Id { get; set; }
    public string Slug { get; set; } = "";
    public string Title { get; set; } = "";
    public CefrLevel Level { get; set; }
    public string Text { get; set; } = "";
    public string? HindiSummary { get; set; }
    public ContentSource Source { get; set; }
    public bool IsActive { get; set; } = true;
}

/// <summary>Each answer inside a quiz attempt; the basis of weak-topic analysis and revision.</summary>
public class QuizResponse
{
    public long Id { get; set; }
    public Guid AttemptId { get; set; }
    public QuizAttempt? Attempt { get; set; }
    public Guid UserId { get; set; }
    public string QuestionKey { get; set; } = "";
    public string TopicKey { get; set; } = "";
    public QuestionType Type { get; set; }
    public string? Response { get; set; }
    /// <summary>Graded result. For self-checked types it is the learner's own rating.</summary>
    public bool IsCorrect { get; set; }
    /// <summary>True when the learner rated the answer themselves (writing, speaking, open answers, "count mine as correct").</summary>
    public bool SelfAssessed { get; set; }
    public DateTime AnsweredAt { get; set; } = DateTime.UtcNow;
}

/// <summary>Today's practice plan for a user (one row per local date), so every device shows the same set.</summary>
public class DailyPractice
{
    public long Id { get; set; }
    public Guid UserId { get; set; }
    public AppUser? User { get; set; }
    public DateOnly LocalDate { get; set; }
    public Difficulty Difficulty { get; set; }
    /// <summary>JSON: sections with their question keys (and passage slug for reading).</summary>
    public string PlanJson { get; set; } = "{}";
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}

/// <summary>SM-2 spaced-repetition state per item (a missed question or a notebook word).</summary>
public class RevisionItem
{
    public Guid UserId { get; set; }
    public AppUser? User { get; set; }
    /// <summary>question | word</summary>
    public string ItemType { get; set; } = "";
    /// <summary>Question key, or the vocabulary item id.</summary>
    public string ItemKey { get; set; } = "";
    public string? TopicKey { get; set; }
    public double Ease { get; set; } = 2.5;
    public int IntervalDays { get; set; }
    public int Repetitions { get; set; }
    public int Lapses { get; set; }
    public DateOnly DueDate { get; set; }
    public int? LastQuality { get; set; }
    public DateTime? LastReviewedAt { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
