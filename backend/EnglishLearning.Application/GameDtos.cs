using EnglishLearning.Domain.Enums;

namespace EnglishLearning.Application;

public record GameLevelProgressDto(int Level, int BestScore, int BestStars, int Plays);
public record GameInfoDto(string Slug, int Number, string Title, string HindiTitle, string Description, string Engine, string Audience, int MaxLevel,
    int UnlockedLevel, int Plays, IReadOnlyList<GameLevelProgressDto> Levels);
public record AchievementDto(string Key, string Emoji, string Title, string HindiTitle, string Description, DateTime? EarnedAt);
public record GameHistoryItemDto(Guid Id, string Game, string Title, int Level, int Score, int Stars, int Correct, int Total, int? DurationSeconds, DateTime PlayedAt);
public record GamesOverviewDto(IReadOnlyList<GameInfoDto> Games, IReadOnlyList<AchievementDto> Achievements, IReadOnlyList<GameHistoryItemDto> Recent, int TotalPlays);

public record GameWordDto(string Word, string? Hindi, string? Definition, string? Example, IReadOnlyList<string> Synonyms, IReadOnlyList<string> Antonyms, string? PartOfSpeech);
public record GamePictureDto(string Word, string Emoji, string Hindi, string Sentence, string Theme);
public record KidStoryPageDto(string Emoji, string Text, string Hindi);
public record KidStoryQuestionDto(string Question, IReadOnlyList<string> Options, int Answer);
public record KidStoryDto(string Slug, string Title, string HindiTitle, string Ages, string Emoji, IReadOnlyList<KidStoryPageDto> Pages, IReadOnlyList<KidStoryQuestionDto> Questions);
/// <summary>Content for one round of a game; the device builds the round from it.</summary>
public record GameDataDto(string Game, int Level, CefrLevel From, CefrLevel To, int Seed,
    IReadOnlyList<GameWordDto> Words, IReadOnlyList<QuestionDto> Questions, IReadOnlyList<GamePictureDto> Pictures, IReadOnlyList<KidStoryDto> Stories);

// ---------- Kids Zone ----------
public record KidMascotLineDto(string En, string Hi);
public record KidMascotDto(string Name, string HindiName, string Kind, IReadOnlyList<KidMascotLineDto> Greetings, IReadOnlyList<KidMascotLineDto> Praise, IReadOnlyList<KidMascotLineDto> Encourage);
public record KidThemeItemDto(string Word, string Emoji, string Hindi, string Sentence, string? Color = null, string? Shape = null);
public record KidThemeDto(string Slug, string Title, string HindiTitle, string Emoji, string Ages, IReadOnlyList<KidThemeItemDto> Items, bool PictureGames = true);
public record KidStickerDto(string Slug, string Emoji, string Name, int Stars);
public record KidsContentDto(KidMascotDto Mascot, IReadOnlyList<KidThemeDto> Themes, IReadOnlyList<KidStoryDto> Stories, IReadOnlyList<KidStickerDto> Stickers);
public record KidMissionDto(string Key, string Title, string HindiTitle, string Emoji, string Link, int Target, int Progress, bool Done);
public record KidsTodayDto(string Date, int TotalStars, int TodayStars, IReadOnlyList<KidMissionDto> Missions, IReadOnlyList<string> UnlockedStickers,
    IReadOnlyList<string> LearnedThemes, IReadOnlyList<string> FinishedStories);

// ---------- Parent report ----------
public record ReportGameDto(string Game, string Title, int Plays, int BestStars, DateTime LastPlayed);
public record ChildReportDto(Guid ChildId, string DisplayName, int TotalStars, IReadOnlyList<int> StarsLast7Days, int MinutesLast7Days,
    int MissionDaysLast14, IReadOnlyList<ReportGameDto> Games, IReadOnlyList<AchievementDto> Achievements, IReadOnlyList<string> LearnedThemes,
    IReadOnlyList<string> FinishedStories, int QuizzesLast7Days, int LessonsCompleted, IReadOnlyList<ActivityDto> Recent);
