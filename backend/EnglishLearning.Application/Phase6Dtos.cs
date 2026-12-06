using System.ComponentModel.DataAnnotations;

namespace EnglishLearning.Application;

// ---------- News ----------
public record NewsVocabularyDto(string Word, string? Hindi, string? Example);
public record NewsListItemDto(int Id, string Category, string Title, string Source, DateTime PublishedAt, string? Snippet, bool HasExplanation, int AgeDays);
public record NewsArticleDto(int Id, string Category, string Title, string Link, string Source, DateTime PublishedAt, string? Snippet,
    string? SimpleEnglish, string? HindiExplanation, string? AiModel, IReadOnlyList<NewsVocabularyDto> Vocabulary, IReadOnlyList<QuestionDto> Quiz, string QuizKey, int AgeDays);
public record NewsFeedDto(int Id, string Url, string SourceName, string Category, bool IsEnabled, string? Note, DateTime? LastFetchedAt, string? LastError, int Articles);
public record NewsFeedRequest([Required, StringLength(500), Url] string Url, [Required, StringLength(100)] string SourceName,
    [Required, RegularExpression("^(india|world|business|stock-market|technology|science|sports|education|environment|general-knowledge)$")] string Category,
    bool IsEnabled, [StringLength(500)] string? Note);
public record NewsRefreshResultDto(int Feeds, int Added, int Explained, IReadOnlyList<string> Errors);

// ---------- Translation ----------
public record TranslateRequest([Required, StringLength(500, MinimumLength = 1)] string Text, [RegularExpression("^(auto|hi-en|en-hi)$")] string? Direction);
public record PhrasebookMatchDto(string Source, string Target, int Similarity);
public record WordMeaningDto(string Word, string Meaning, string? PartOfSpeech);
public record TranslationDto(string Direction, string Input, string? Translation, string? Natural, IReadOnlyList<string> Alternatives,
    string? Tense, string? TenseHint, string Structure, string? Grammar, IReadOnlyList<WordMeaningDto> Words, IReadOnlyList<PhrasebookMatchDto> Phrasebook,
    string Source, string Note);

// ---------- Writing ----------
public record WritingSubmitRequest([StringLength(80)] string? TaskKey, [Required, RegularExpression("^[a-z-]{1,30}$")] string Category, [Required, StringLength(8000, MinimumLength = 1)] string Text);
public record WritingSubmissionDto(Guid Id, string? TaskKey, string Category, string Text, int Words, int GrammarIssues, string GrammarSource, DateTime CreatedAt);
public record WritingResultDto(WritingSubmissionDto Submission, GrammarCheckDto Grammar);
