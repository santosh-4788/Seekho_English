using EnglishLearning.Domain.Enums;

namespace EnglishLearning.Domain.Entities;

// ---------------------------------------------------------------------------------------------------------------
// Learning content. Bundled content is authored as JSON in /learning-content and imported at start-up; admins can
// add packs in the same format. Lesson and grammar bodies are stored as the validated JSON document (BodyJson):
// they are always read and replaced as a whole, never queried field-by-field, so splitting them into dozens of
// tables would add joins without any benefit. Dictionary data IS normalised because it is searched.
// ---------------------------------------------------------------------------------------------------------------

public class LearningLevel
{
    public int Id { get; set; }
    public string Slug { get; set; } = "";
    public string Title { get; set; } = "";
    public string HindiTitle { get; set; } = "";
    public CefrLevel Cefr { get; set; }
    public int Order { get; set; }
    public string Description { get; set; } = "";
    public string HindiDescription { get; set; } = "";
    public List<Course> Courses { get; set; } = [];
}

public class Course
{
    public int Id { get; set; }
    public int LevelId { get; set; }
    public LearningLevel? Level { get; set; }
    public string Slug { get; set; } = "";
    public string Title { get; set; } = "";
    public string HindiTitle { get; set; } = "";
    public int Order { get; set; }
    public List<Lesson> Lessons { get; set; } = [];
}

public class Lesson
{
    public int Id { get; set; }
    public int? CourseId { get; set; }
    public Course? Course { get; set; }
    public string Slug { get; set; } = "";
    public string Title { get; set; } = "";
    public string HindiTitle { get; set; } = "";
    /// <summary>"lesson" (self-contained) or "grammar" (built on a Grammar Academy topic).</summary>
    public string Kind { get; set; } = "lesson";
    public string? GrammarTopicSlug { get; set; }
    public int Minutes { get; set; }
    public int Order { get; set; }
    public string BodyJson { get; set; } = "{}";
    /// <summary>SHA-256 of BodyJson (first 16 hex chars); lets devices know when their offline copy is out of date.</summary>
    public string ContentHash { get; set; } = "";
    public bool IsPublished { get; set; } = true;
    public ContentSource Source { get; set; }
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}

public class GrammarTopic
{
    public int Id { get; set; }
    public string Slug { get; set; } = "";
    public string Title { get; set; } = "";
    public string HindiTitle { get; set; } = "";
    public string Category { get; set; } = "";
    public CefrLevel Level { get; set; }
    public int Order { get; set; }
    public string Summary { get; set; } = "";
    public string BodyJson { get; set; } = "{}";
    public string ContentHash { get; set; } = "";
    public bool IsPublished { get; set; } = true;
    public ContentSource Source { get; set; }
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}

public class DictionaryEntry
{
    public int Id { get; set; }
    public string Headword { get; set; } = "";
    /// <summary>Lower-cased headword used for search.</summary>
    public string HeadwordKey { get; set; } = "";
    public int Sense { get; set; } = 1;
    public string? PartOfSpeech { get; set; }
    public string? Ipa { get; set; }
    public string? Respelling { get; set; }
    public string? HindiMeaning { get; set; }
    public string? Definition { get; set; }
    public string? HindiExplanation { get; set; }
    public CefrLevel? Level { get; set; }
    public string? FormalNote { get; set; }
    public string? InformalNote { get; set; }
    /// <summary>JSON: word forms, idioms, common phrases, related words (display-only).</summary>
    public string? ExtraJson { get; set; }
    public ContentSource Source { get; set; }
    /// <summary>Lower ranks first in search: curated entries before bulk-imported ones.</summary>
    public int Rank { get; set; }
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public List<DictionaryTranslation> Translations { get; set; } = [];
    public List<ExampleSentence> Examples { get; set; } = [];
    public List<Synonym> Synonyms { get; set; } = [];
    public List<Antonym> Antonyms { get; set; } = [];
}

/// <summary>Hindi meanings of an entry; HindiKey is normalised (nukta/chandrabindu folded) for Hindi→English search.</summary>
public class DictionaryTranslation
{
    public long Id { get; set; }
    public int EntryId { get; set; }
    public string Hindi { get; set; } = "";
    public string HindiKey { get; set; } = "";
    public int Order { get; set; }
}

public class ExampleSentence
{
    public long Id { get; set; }
    public int EntryId { get; set; }
    public string English { get; set; } = "";
    public string? Hindi { get; set; }
    public int Order { get; set; }
}

public class Synonym { public long Id { get; set; } public int EntryId { get; set; } public string Word { get; set; } = ""; }
public class Antonym { public long Id { get; set; } public int EntryId { get; set; } public string Word { get; set; } = ""; }

/// <summary>Bookmarked dictionary words, grammar topics and lessons. Synced across devices like vocabulary.</summary>
public class UserFavourite
{
    public Guid UserId { get; set; }
    public AppUser? User { get; set; }
    /// <summary>word | grammar | lesson</summary>
    public string ItemType { get; set; } = "";
    public string ItemKey { get; set; } = "";
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? DeletedAt { get; set; }
    public DateTime LastClientModifiedAt { get; set; }
    public long ChangeSeq { get; set; }
}

/// <summary>Words the user opened in the dictionary (their own search history; they can clear it).</summary>
public class DictionaryLookup
{
    public long Id { get; set; }
    public Guid UserId { get; set; }
    public AppUser? User { get; set; }
    /// <summary>Stored by headword, not entry id, so history survives dictionary re-imports.</summary>
    public string Headword { get; set; } = "";
    public DateTime ViewedAt { get; set; } = DateTime.UtcNow;
}

/// <summary>Log of content imports (bundled, uploaded packs, CSV, FreeDict) including licence notes.</summary>
public class ContentImport
{
    public long Id { get; set; }
    public string Kind { get; set; } = "";
    public string Name { get; set; } = "";
    public string Hash { get; set; } = "";
    public int Added { get; set; }
    public int Updated { get; set; }
    public string? Note { get; set; }
    public Guid? ByUserId { get; set; }
    public DateTime ImportedAt { get; set; } = DateTime.UtcNow;
}
