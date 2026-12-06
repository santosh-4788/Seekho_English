namespace EnglishLearning.Domain.Entities;

// ---------------------------------------------------------------------------------------------------------------
// Phase 6: news from free RSS feeds, writing submissions.
// ---------------------------------------------------------------------------------------------------------------

/// <summary>An RSS/Atom feed an admin has chosen (admins must check each publisher's terms before enabling).</summary>
public class NewsFeed
{
    public int Id { get; set; }
    public string Url { get; set; } = "";
    public string SourceName { get; set; } = "";
    /// <summary>india | world | business | stock-market | technology | science | sports | education | environment | general-knowledge</summary>
    public string Category { get; set; } = "";
    public bool IsEnabled { get; set; }
    public string? Note { get; set; }
    public DateTime? LastFetchedAt { get; set; }
    public string? LastError { get; set; }
}

/// <summary>
/// A headline from a feed: title, a short excerpt, the date and a link to the original — never the full article.
/// Simple-English and Hindi explanations exist only when the local AI wrote them (and are labelled as such).
/// </summary>
public class NewsArticle
{
    public int Id { get; set; }
    public int FeedId { get; set; }
    public NewsFeed? Feed { get; set; }
    public string Category { get; set; } = "";
    public string Title { get; set; } = "";
    public string Link { get; set; } = "";
    public string Source { get; set; } = "";
    public DateTime PublishedAt { get; set; }
    /// <summary>The feed's own short description, tags removed, at most 400 characters.</summary>
    public string? Snippet { get; set; }
    /// <summary>JSON: dictionary words found in the headline/snippet (word, Hindi, example).</summary>
    public string? VocabularyJson { get; set; }
    public string? SimpleEnglish { get; set; }
    public string? HindiExplanation { get; set; }
    public string? AiModel { get; set; }
    public DateTime FetchedAt { get; set; } = DateTime.UtcNow;
}

/// <summary>A learner's own writing with its grammar check (private to the learner; deletable).</summary>
public class WritingSubmission
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid UserId { get; set; }
    public AppUser? User { get; set; }
    public string? TaskKey { get; set; }
    public string Category { get; set; } = "free";
    public string Text { get; set; } = "";
    public int Words { get; set; }
    public int GrammarIssues { get; set; }
    public string GrammarSource { get; set; } = "basic";
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
