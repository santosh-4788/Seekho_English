using System.ComponentModel.DataAnnotations;
using System.Text.Json;
using EnglishLearning.Domain.Enums;

namespace EnglishLearning.Application;

// ---------- Curriculum ----------
public record LessonSummaryDto(string Slug, string Title, string HindiTitle, string Kind, string? GrammarTopic, int Minutes, string Hash);
public record CourseDto(string Slug, string Title, string HindiTitle, int Order, IReadOnlyList<LessonSummaryDto> Lessons);
public record LevelDto(string Slug, string Title, string HindiTitle, CefrLevel Cefr, int Order, string Description, string HindiDescription, IReadOnlyList<CourseDto> Courses);
public record CurriculumDto(IReadOnlyList<LevelDto> Levels);

public record LessonDto(
    string Slug, string Title, string HindiTitle, string Kind, string? GrammarTopic, int Minutes, string Hash,
    string? LevelSlug, string? LevelTitle, string? CourseSlug, string? CourseTitle, string? PreviousSlug, string? NextSlug,
    JsonElement Body, GrammarTopicDto? Grammar);

// ---------- Grammar Academy ----------
public record GrammarSummaryDto(string Slug, string Title, string HindiTitle, string Category, CefrLevel Level, int Order, string Summary, string Hash);
public record GrammarTopicDto(string Slug, string Title, string HindiTitle, string Category, CefrLevel Level, int Order, string Summary, string Hash, JsonElement Body);

// ---------- Dictionary ----------
public record DictionaryHitDto(string Headword, string? PartOfSpeech, string? HindiMeaning, CefrLevel? Level, bool Curated);
public record DictionarySearchDto(string Direction, string Query, IReadOnlyList<DictionaryHitDto> Results);
public record ExampleDto(string En, string? Hi);
public record DictionaryEntryDto(
    int Id, string Headword, int Sense, string? PartOfSpeech, string? Ipa, string? Respelling, string? HindiMeaning,
    IReadOnlyList<string> HindiAlt, string? Definition, string? HindiExplanation, CefrLevel? Level, string? Formal, string? Informal,
    IReadOnlyList<ExampleDto> Examples, IReadOnlyList<string> Synonyms, IReadOnlyList<string> Antonyms, JsonElement? Extra,
    string Source, bool Curated);
public record DictionaryWordDto(string Headword, IReadOnlyList<DictionaryEntryDto> Entries);
public record DictionaryHistoryItemDto(string Headword, DateTime ViewedAt);
public record WordOfTheDayDto(string Date, DictionaryEntryDto Entry);
public record ChallengeQuestionDto(string Headword, string Prompt, IReadOnlyList<string> Options, int Answer, string Explanation);
public record DailyChallengeDto(string Date, string QuizKey, IReadOnlyList<ChallengeQuestionDto> Questions);
public record DictionarySourceDto(string Name, int Entries, string Licence, string? Note);

// ---------- Favourites (synced) ----------
public record FavouriteDto(string ItemType, string ItemKey, DateTime CreatedAt, bool Deleted, long ChangeSeq);

// ---------- Admin: content ----------
public record ContentImportDto(long Id, string Kind, string Name, int Added, int Updated, string? Note, DateTime ImportedAt);
public record ContentStatusDto(
    int Levels, int Courses, int Lessons, int HiddenLessons, int GrammarTopics, int HiddenGrammarTopics,
    IReadOnlyList<DictionarySourceDto> Dictionary, IReadOnlyList<ContentImportDto> RecentImports,
    IReadOnlyList<AdminContentItemDto> LessonItems, IReadOnlyList<AdminContentItemDto> GrammarItems);
public record AdminContentItemDto(string Slug, string Title, string Source, bool IsPublished, string? Group);
public record ImportResultDto(string Kind, string Name, int Added, int Updated, IReadOnlyList<string> Problems);
public record PublishRequest([Required] bool? Published);
