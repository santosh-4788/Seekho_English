using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using EnglishLearning.Application;
using EnglishLearning.Application.Learning;
using EnglishLearning.Domain.Entities;
using EnglishLearning.Domain.Enums;
using EnglishLearning.Infrastructure.Data;
using EnglishLearning.Infrastructure.Practice;
using EnglishLearning.Infrastructure.Services;
using Microsoft.EntityFrameworkCore;

namespace EnglishLearning.Infrastructure.Phase7;

/// <summary>
/// Gamification (spec §16, §27): 7/15/30/90-day programmes whose days complete automatically from real activity,
/// weekly and monthly challenges, personal milestones, the opt-in leaderboard and completion certificates.
/// </summary>
public class ChallengeService(AppDbContext db, ActivityService activity, QuizService quizzes)
{
    public record TaskDef(string Kind, string Arg, string Title, string Link);
    public record DayDef(string Theme, TaskDef[] Tasks);
    public record ProgramDef(string Slug, int Days, string Title, string HindiTitle, string Description);

    public static readonly ProgramDef[] Programs =
    [
        new("challenge-7", 7, "7-day kick-start", "7 दिन की शुरुआत", "One skill a day — words, grammar, sentences, reading, listening, speaking — and a final check."),
        new("challenge-15", 15, "15-day booster", "15 दिन का बूस्टर", "Two weeks to strengthen every skill, ending with role-play and an assessment."),
        new("challenge-30", 30, "30-day English challenge", "30 दिन की अंग्रेज़ी चुनौती", "Basic vocabulary → grammar → sentence formation → reading → listening → speaking → real-life conversations → final assessment."),
        new("challenge-90", 90, "90-day journey", "90 दिन का सफ़र", "Work through the curriculum lesson by lesson with weekly reviews and a final assessment."),
    ];

    // ---------------------------------------------------------------- task helpers
    private static TaskDef Words(int n) => new("words", n.ToString(), $"Save {n} new words to your notebook", "/dictionary");
    private static TaskDef Daily(string section, string title) => new("daily", section, $"Daily practice: {title}", $"/daily#{section}");
    private static TaskDef Grammar(string slug, string title) => new("grammar", slug, $"Grammar: {title} — pass the test", $"/grammar/{slug}");
    private static TaskDef Lesson(string slug, string title) => new("lesson", slug, $"Lesson: {title}", $"/learn/{slug}");
    private static TaskDef Game(string slug, string title) => new("game", slug, $"Play {title}", $"/games/{slug}");
    private static readonly TaskDef Reading = new("reading", "", "Read a passage and answer the questions", "/reading-writing");
    private static readonly TaskDef Listening = new("listening", "", "Finish a listening exercise", "/listening");
    private static readonly TaskDef Speaking = new("speaking", "", "Have a conversation with the tutor (3+ replies)", "/speak");
    private static readonly TaskDef Roleplay = new("roleplay", "", "Complete a role-play (3+ replies)", "/speak");
    private static readonly TaskDef Pronunciation = new("pronunciation", "5", "Practise 5 pronunciation items", "/speak/pronunciation");
    private static readonly TaskDef Assessment = new("assessment", "", "Take the fluency assessment", "/assessment");

    public async Task<IReadOnlyList<DayDef>> DaysAsync(string slug, CancellationToken ct) => slug switch
    {
        "challenge-7" =>
        [
            new("Vocabulary", [Words(5), Daily("vocabulary", "vocabulary")]),
            new("Grammar", [Grammar("present-tenses", "Present tenses")]),
            new("Sentence formation", [Game("sentence-formation", "Sentence Formation"), Daily("correction", "sentence corrections")]),
            new("Reading", [Reading]),
            new("Listening", [Listening, Pronunciation]),
            new("Speaking", [Speaking]),
            new("Final assessment", [Assessment]),
        ],
        "challenge-15" =>
        [
            new("Vocabulary", [Words(5), Daily("vocabulary", "vocabulary")]),
            new("Vocabulary", [Game("vocabulary-challenge", "Vocabulary Challenge"), Words(5)]),
            new("Grammar: present", [Grammar("present-tenses", "Present tenses")]),
            new("Grammar: past", [Grammar("past-tenses", "Past tenses")]),
            new("Grammar: future", [Grammar("future-tenses", "Future tenses")]),
            new("Sentence formation", [Game("sentence-formation", "Sentence Formation")]),
            new("Sentence formation", [Game("sentence-rearrangement", "Sentence Rearrangement"), Daily("correction", "sentence corrections")]),
            new("Reading", [Reading]),
            new("Reading", [Reading, Daily("fill", "fill in the blanks")]),
            new("Listening", [Listening]),
            new("Listening", [Listening, Game("listening-guess", "Listening Guess")]),
            new("Speaking", [Speaking, Pronunciation]),
            new("Speaking", [Speaking]),
            new("Real-life conversation", [Roleplay]),
            new("Final assessment", [Assessment]),
        ],
        "challenge-30" => Thirty(),
        _ => await NinetyAsync(ct),
    };

    private static List<DayDef> Thirty()
    {
        var d = new List<DayDef>();
        for (var i = 0; i < 5; i++) d.Add(new("Basic vocabulary", i % 2 == 0 ? [Words(5), Daily("vocabulary", "vocabulary")] : [Game(i == 1 ? "memory-cards" : "word-scramble", i == 1 ? "Memory Cards" : "Word Scramble"), Words(5)]));
        foreach (var (slug, title) in new[] { ("nouns", "Nouns"), ("verbs", "Verbs"), ("present-tenses", "Present tenses"), ("past-tenses", "Past tenses"), ("future-tenses", "Future tenses") })
            d.Add(new("Grammar", [Grammar(slug, title)]));
        d.Add(new("Sentence formation", [Lesson("sentence-formation", "Sentence formation")]));
        d.Add(new("Sentence formation", [Game("sentence-formation", "Sentence Formation")]));
        d.Add(new("Sentence formation", [Lesson("question-formation", "Question formation"), Daily("correction", "sentence corrections")]));
        d.Add(new("Sentence formation", [Game("sentence-rearrangement", "Sentence Rearrangement")]));
        for (var i = 0; i < 4; i++) d.Add(new("Reading", i == 0 ? [Lesson("reading-comprehension", "Reading comprehension")] : [Reading]));
        for (var i = 0; i < 4; i++) d.Add(new("Listening", i == 3 ? [Listening, Game("listening-guess", "Listening Guess")] : [Listening]));
        for (var i = 0; i < 4; i++) d.Add(new("Speaking", i % 2 == 0 ? [Speaking] : [Speaking, Pronunciation]));
        for (var i = 0; i < 3; i++) d.Add(new("Real-life conversations", [Roleplay]));
        d.Add(new("Final assessment", [Assessment]));
        return d;   // 30 days
    }

    private async Task<List<DayDef>> NinetyAsync(CancellationToken ct)
    {
        var lessons = await db.Lessons.AsNoTracking().Where(l => l.IsPublished && l.CourseId != null)
            .OrderBy(l => l.Course!.Level!.Order).ThenBy(l => l.Course!.Order).ThenBy(l => l.Order).Select(l => new { l.Slug, l.Title }).ToListAsync(ct);
        var d = new List<DayDef>();
        var li = 0;
        TaskDef[] extras = [Reading, Listening, Speaking, Game("daily-english-challenge", "the Daily English Challenge")];
        for (var day = 1; day <= 89; day++)
        {
            if (day % 7 == 0) d.Add(new("Weekly review", [Daily("grammar", "grammar"), Game("daily-english-challenge", "the Daily English Challenge")]));
            else if (li < lessons.Count) { var l = lessons[li++]; d.Add(new("Curriculum", [Lesson(l.Slug, l.Title)])); }
            else d.Add(new("Practice", [extras[day % extras.Length]]));
        }
        d.Add(new("Final assessment", [Assessment]));
        return d;
    }

    // ---------------------------------------------------------------- overview & programme detail
    public async Task<GamificationDto> OverviewAsync(Guid userId, CancellationToken ct)
    {
        var today = await quizzes.TodayAsync(userId, ct);
        var programs = new List<ProgramSummaryDto>();
        foreach (var p in Programs) programs.Add((await ProgramAsync(userId, p.Slug, ct))!.Summary);
        return new GamificationDto(programs, await PeriodAsync(userId, today, weekly: true, ct), await PeriodAsync(userId, today, weekly: false, ct), await MilestonesAsync(userId, ct));
    }

    public async Task<ProgramDto?> ProgramAsync(Guid userId, string slug, CancellationToken ct)
    {
        var def = Programs.FirstOrDefault(p => p.Slug == slug);
        if (def is null) return null;
        var days = await DaysAsync(slug, ct);
        var today = await quizzes.TodayAsync(userId, ct);
        var enrol = await db.LearningGoals.Where(c => c.UserId == userId && c.ProgramSlug == slug && !c.Abandoned).OrderByDescending(c => c.Id).FirstOrDefaultAsync(ct);
        if (enrol is null)
            return new ProgramDto(new ProgramSummaryDto(def.Slug, def.Days, def.Title, def.HindiTitle, def.Description, false, null, 0, null),
                days.Select((d, i) => new ChallengeDayDto(i + 1, d.Theme, today.AddDays(i), false, false, d.Tasks.Select(t => new ChallengeTaskDto(t.Kind, t.Title, t.Link, false)).ToList())).ToList());

        var acts = await db.UserActivity.AsNoTracking().Where(a => a.UserId == userId && a.LocalDate >= enrol.StartedOn).Select(a => new { a.ActivityType, a.Reference, a.LocalDate }).ToListAsync(ct);
        var roleplays = (await db.ConversationScenarios.AsNoTracking().Where(s => s.Kind != "tutor").Select(s => s.Slug).ToListAsync(ct)).ToHashSet();
        var assessments = await db.AssessmentResults.AsNoTracking().Where(r => r.UserId == userId && r.AssessmentType == FluencyService.Type).Select(r => r.CreatedAt).ToListAsync(ct);

        bool Done(TaskDef t, DateOnly from)
        {
            var a = acts.Where(x => x.LocalDate >= from).ToList();
            return t.Kind switch
            {
                "lesson" => acts.Any(x => x.ActivityType == "lesson.complete" && x.Reference == $"lesson/{t.Arg}"),
                "grammar" => acts.Any(x => x.ActivityType == "lesson.complete" && x.Reference == $"grammar/{t.Arg}"),
                "daily" => a.Any(x => x.ActivityType == "quiz.complete" && x.Reference is { } r && r.StartsWith("daily/") && r.EndsWith($"/{t.Arg}")),
                "words" => a.Count(x => x.ActivityType == "vocabulary.add") >= int.Parse(t.Arg),
                "game" => a.Any(x => x.ActivityType == "game.play" && x.Reference == t.Arg),
                "reading" => a.Any(x => x.ActivityType == "quiz.complete" && x.Reference is { } r && (r.StartsWith("reading/") || r.StartsWith("quiz/topic/reading"))),
                "listening" => a.Any(x => x.ActivityType == "quiz.complete" && x.Reference is { } r && r.StartsWith("listening/")),
                "speaking" => a.Any(x => x.ActivityType == "speaking.session"),
                "roleplay" => a.Any(x => x.ActivityType == "speaking.session" && x.Reference is { } r && roleplays.Contains(r)),
                "pronunciation" => a.Count(x => x.ActivityType == "pronunciation.practice") >= int.Parse(t.Arg),
                "assessment" => assessments.Any(c => DateOnly.FromDateTime(c) >= from.AddDays(-1)),
                _ => false,
            };
        }

        var rewarded = enrol.RewardedDays.Split(',', StringSplitOptions.RemoveEmptyEntries).Select(int.Parse).ToHashSet();
        var dayDtos = new List<ChallengeDayDto>();
        for (var i = 0; i < days.Count; i++)
        {
            var unlock = enrol.StartedOn.AddDays(i);
            var unlocked = unlock <= today;
            var tasks = days[i].Tasks.Select(t => new ChallengeTaskDto(t.Kind, t.Title, t.Link, unlocked && Done(t, unlock))).ToList();
            var done = unlocked && tasks.All(t => t.Done);
            dayDtos.Add(new ChallengeDayDto(i + 1, days[i].Theme, unlock, unlocked, done, tasks));
            if (done && rewarded.Add(i + 1))
                await activity.RecordAsync(userId, Guid.NewGuid(), "challenge.day", $"{slug}/day-{i + 1}", XpRules.For("challenge.day"), DateTime.UtcNow, ct);
        }
        enrol.RewardedDays = string.Join(',', rewarded.Order());
        var daysDone = dayDtos.Count(d => d.Done);
        if (daysDone == days.Count && enrol.CompletedOn is null)
        {
            enrol.CompletedOn = today;
            var key = $"program-{def.Days}";
            if (!await db.UserAchievements.AnyAsync(a => a.UserId == userId && a.AchievementKey == key, ct)) db.UserAchievements.Add(new UserAchievement { UserId = userId, AchievementKey = key });
        }
        await db.SaveChangesAsync(ct);
        return new ProgramDto(new ProgramSummaryDto(def.Slug, def.Days, def.Title, def.HindiTitle, def.Description, true, enrol.StartedOn, daysDone, enrol.CompletedOn), dayDtos);
    }

    public async Task<string?> EnrolAsync(Guid userId, string slug, CancellationToken ct)
    {
        if (Programs.All(p => p.Slug != slug)) return "Unknown challenge.";
        if (await db.LearningGoals.AnyAsync(c => c.UserId == userId && c.ProgramSlug == slug && !c.Abandoned && c.CompletedOn == null, ct)) return "You have already started this challenge.";
        db.LearningGoals.Add(new UserChallenge { UserId = userId, ProgramSlug = slug, StartedOn = await quizzes.TodayAsync(userId, ct) });
        await db.SaveChangesAsync(ct);
        return null;
    }

    public async Task<bool> LeaveAsync(Guid userId, string slug, CancellationToken ct) =>
        await db.LearningGoals.Where(c => c.UserId == userId && c.ProgramSlug == slug && !c.Abandoned && c.CompletedOn == null).ExecuteUpdateAsync(s => s.SetProperty(c => c.Abandoned, true), ct) > 0;

    // ---------------------------------------------------------------- weekly / monthly challenges
    private record PeriodTemplate(string Key, string Title, int Target);
    private static readonly PeriodTemplate[] WeeklyTemplates =
    [
        new("xp", "Earn 300 XP this week", 300), new("daily-sections", "Finish 15 daily practice sections", 15), new("games", "Play 10 games", 10),
        new("speaking", "Have 3 speaking sessions", 3), new("lessons", "Complete 5 lessons or grammar topics", 5), new("words", "Save 20 new words", 20), new("active-days", "Learn on 5 different days", 5),
    ];
    private static readonly PeriodTemplate[] MonthlyTemplates =
    [
        new("active-days", "Learn on 20 days this month", 20), new("lessons", "Complete 15 lessons or grammar topics", 15), new("words", "Save 60 new words", 60),
        new("xp", "Earn 1,500 XP this month", 1500), new("quizzes", "Finish 25 quizzes or practice sections", 25),
    ];

    private async Task<List<PeriodChallengeDto>> PeriodAsync(Guid userId, DateOnly today, bool weekly, CancellationToken ct)
    {
        var from = weekly ? today.AddDays(-(((int)today.DayOfWeek + 6) % 7)) : new DateOnly(today.Year, today.Month, 1);
        var to = weekly ? from.AddDays(6) : from.AddMonths(1).AddDays(-1);
        var acts = await db.UserActivity.AsNoTracking().Where(a => a.UserId == userId && a.LocalDate >= from && a.LocalDate <= to).Select(a => new { a.ActivityType, a.Reference, a.XpEarned, a.LocalDate }).ToListAsync(ct);
        int Value(string key) => key switch
        {
            "xp" => acts.Sum(a => a.XpEarned),
            "daily-sections" => acts.Count(a => a.ActivityType == "quiz.complete" && a.Reference?.StartsWith("daily/") == true),
            "games" => acts.Count(a => a.ActivityType == "game.play"),
            "speaking" => acts.Count(a => a.ActivityType == "speaking.session"),
            "lessons" => acts.Count(a => a.ActivityType == "lesson.complete" && a.Reference is { } r && (r.StartsWith("lesson/") || r.StartsWith("grammar/"))),
            "words" => acts.Count(a => a.ActivityType == "vocabulary.add"),
            "active-days" => acts.Select(a => a.LocalDate).Distinct().Count(),
            "quizzes" => acts.Count(a => a.ActivityType == "quiz.complete"),
            _ => 0,
        };
        var templates = weekly ? WeeklyTemplates : MonthlyTemplates;
        var rng = new Random(QuizService.Seed($"{userId}|{(weekly ? "w" : "m")}|{from}"));
        return templates.OrderBy(_ => rng.Next()).Take(weekly ? 3 : 2)
            .Select(t => { var v = Value(t.Key); return new PeriodChallengeDto(t.Key, t.Title, weekly ? "week" : "month", t.Target, Math.Min(v, t.Target), v >= t.Target, to.ToString("yyyy-MM-dd")); }).ToList();
    }

    // ---------------------------------------------------------------- milestones
    private async Task<List<MilestoneDto>> MilestonesAsync(Guid userId, CancellationToken ct)
    {
        var xp = await db.UserActivity.Where(a => a.UserId == userId).SumAsync(a => (int?)a.XpEarned, ct) ?? 0;
        var streak = await db.DailyStreaks.AsNoTracking().Where(s => s.UserId == userId).Select(s => s.LongestStreak).SingleOrDefaultAsync(ct);
        var words = await db.UserVocabulary.CountAsync(v => v.UserId == userId && v.DeletedAt == null, ct);
        var lessons = await db.UserProgress.CountAsync(p => p.UserId == userId && p.Status == ProgressStatus.Completed && p.ContentKey.StartsWith("lesson/"), ct);
        var quizCount = await db.QuizAttempts.CountAsync(q => q.UserId == userId, ct);
        var speaking = await db.SpeakingSessions.CountAsync(s => s.UserId == userId && s.EndedAt != null, ct);
        var games = await db.GameScores.CountAsync(s => s.UserId == userId, ct);
        var list = new List<MilestoneDto>();
        void Add(string key, string title, string emoji, int value, params int[] targets)
        {
            foreach (var t in targets) list.Add(new MilestoneDto($"{key}-{t}", string.Format(CultureInfo.InvariantCulture, title, t), emoji, t, value, value >= t));
        }
        Add("xp", "{0:N0} XP", "⭐", xp, 100, 500, 1000, 5000, 10000);
        Add("streak", "{0}-day streak", "🔥", streak, 7, 30, 100);
        Add("words", "{0} words saved", "📒", words, 25, 100, 300);
        Add("lessons", "{0} lessons completed", "🎓", lessons, 10, 30, 67);
        Add("quizzes", "{0} quizzes", "📝", quizCount, 10, 50, 200);
        Add("speaking", "{0} conversations", "🗣️", speaking, 5, 25);
        Add("games", "{0} games played", "🎮", games, 10, 100);
        return list;
    }

    // ---------------------------------------------------------------- leaderboard (opt-in, never children)
    public async Task<LeaderboardDto> LeaderboardAsync(Guid userId, string period, CancellationToken ct)
    {
        var today = await quizzes.TodayAsync(userId, ct);
        var from = period == "month" ? new DateOnly(today.Year, today.Month, 1) : today.AddDays(-(((int)today.DayOfWeek + 6) % 7));
        var childIds = await ChildIdsAsync(ct);
        var me = await db.UserProfiles.AsNoTracking().SingleAsync(p => p.UserId == userId, ct);
        var optedIn = await db.UserProfiles.AsNoTracking().Where(p => p.LeaderboardOptIn && !p.User!.IsDisabled).Select(p => new { p.UserId, p.User!.DisplayName }).ToListAsync(ct);
        optedIn = optedIn.Where(x => !childIds.Contains(x.UserId)).ToList();
        var ids = optedIn.Select(x => x.UserId).Append(userId).ToList();
        var xp = await db.UserActivity.AsNoTracking().Where(a => ids.Contains(a.UserId) && a.LocalDate >= from).GroupBy(a => a.UserId).Select(g => new { g.Key, Xp = g.Sum(a => a.XpEarned) }).ToDictionaryAsync(x => x.Key, x => x.Xp, ct);
        var rows = optedIn.Select(x => (x.DisplayName, Xp: xp.GetValueOrDefault(x.UserId), IsMe: x.UserId == userId)).OrderByDescending(x => x.Xp).ThenBy(x => x.DisplayName)
            .Select((x, i) => new LeaderboardRowDto(i + 1, x.DisplayName, x.Xp, x.IsMe)).ToList();
        return new LeaderboardDto(period == "month" ? "month" : "week", me.LeaderboardOptIn, !childIds.Contains(userId), xp.GetValueOrDefault(userId), rows);
    }

    public async Task<string?> SetOptInAsync(Guid userId, bool optIn, CancellationToken ct)
    {
        if (optIn && (await ChildIdsAsync(ct)).Contains(userId)) return "Leaderboards are not available for child accounts.";
        await db.UserProfiles.Where(p => p.UserId == userId).ExecuteUpdateAsync(s => s.SetProperty(p => p.LeaderboardOptIn, optIn), ct);
        return null;
    }

    private async Task<HashSet<Guid>> ChildIdsAsync(CancellationToken ct)
    {
        var childRole = await db.Roles.AsNoTracking().Where(r => r.Name == Roles.Child).Select(r => r.Id).SingleOrDefaultAsync(ct);
        return (await db.UserRoles.AsNoTracking().Where(ur => ur.RoleId == childRole).Select(ur => ur.UserId).ToListAsync(ct)).ToHashSet();
    }

    // ---------------------------------------------------------------- certificates (completion only — never CEFR)
    public async Task<IReadOnlyList<CertificateDto>> CertificatesAsync(Guid userId, CancellationToken ct)
    {
        var name = await db.Users.AsNoTracking().Where(u => u.Id == userId).Select(u => u.DisplayName).SingleAsync(ct);
        var done = await db.UserProgress.AsNoTracking().Where(p => p.UserId == userId && p.Status == ProgressStatus.Completed && p.ContentKey.StartsWith("lesson/"))
            .ToDictionaryAsync(p => p.ContentKey[7..], p => p.CompletedAt ?? p.UpdatedAt, ct);
        var levels = await db.LearningLevels.AsNoTracking().OrderBy(l => l.Order).Select(l => new { l.Slug, l.Title, Lessons = l.Courses.SelectMany(c => c.Lessons.Where(x => x.IsPublished).Select(x => x.Slug)).ToList() }).ToListAsync(ct);
        var list = new List<CertificateDto>();
        foreach (var l in levels.Where(l => l.Lessons.Count > 0 && l.Lessons.All(done.ContainsKey)))
            list.Add(new CertificateDto($"level-{l.Slug}", $"{l.Title} level completed", $"for completing all {l.Lessons.Count} lessons of the {l.Title} level", DateOnly.FromDateTime(l.Lessons.Max(s => done[s])), Code(userId, $"level-{l.Slug}"), name));
        foreach (var c in await db.LearningGoals.AsNoTracking().Where(c => c.UserId == userId && c.CompletedOn != null).ToListAsync(ct))
            if (Programs.FirstOrDefault(p => p.Slug == c.ProgramSlug) is { } p)
                list.Add(new CertificateDto($"{p.Slug}-{c.Id}", $"{p.Title} completed", $"for completing every day of the {p.Title}", c.CompletedOn!.Value, Code(userId, $"{p.Slug}-{c.Id}"), name));
        return list.OrderByDescending(c => c.EarnedOn).ToList();
    }

    private static string Code(Guid userId, string key) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes($"{userId}|{key}")))[..10];
}
