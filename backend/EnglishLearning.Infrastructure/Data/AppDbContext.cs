using EnglishLearning.Domain.Entities;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;

namespace EnglishLearning.Infrastructure.Data;

public class AppDbContext(DbContextOptions<AppDbContext> options) : IdentityDbContext<AppUser, AppRole, Guid>(options)
{
    public DbSet<UserProfile> UserProfiles => Set<UserProfile>();
    public DbSet<UserSession> UserSessions => Set<UserSession>();
    public DbSet<ParentChildLink> ParentChildAccounts => Set<ParentChildLink>();
    public DbSet<DailyStreak> DailyStreaks => Set<DailyStreak>();
    public DbSet<UserActivity> UserActivity => Set<UserActivity>();
    public DbSet<UserVocabulary> UserVocabulary => Set<UserVocabulary>();
    public DbSet<UserProgress> UserProgress => Set<UserProgress>();
    public DbSet<QuizAttempt> QuizAttempts => Set<QuizAttempt>();
    public DbSet<AssessmentResult> AssessmentResults => Set<AssessmentResult>();
    public DbSet<SyncOperation> SyncOperations => Set<SyncOperation>();
    public DbSet<UserSyncState> UserSyncStates => Set<UserSyncState>();
    public DbSet<SystemSetting> SystemSettings => Set<SystemSetting>();
    public DbSet<AuditLog> AuditLogs => Set<AuditLog>();
    public DbSet<PasswordResetRequest> PasswordResetRequests => Set<PasswordResetRequest>();
    public DbSet<LearningLevel> LearningLevels => Set<LearningLevel>();
    public DbSet<Course> Courses => Set<Course>();
    public DbSet<Lesson> Lessons => Set<Lesson>();
    public DbSet<GrammarTopic> GrammarTopics => Set<GrammarTopic>();
    public DbSet<DictionaryEntry> DictionaryEntries => Set<DictionaryEntry>();
    public DbSet<DictionaryTranslation> DictionaryTranslations => Set<DictionaryTranslation>();
    public DbSet<ExampleSentence> ExampleSentences => Set<ExampleSentence>();
    public DbSet<Synonym> Synonyms => Set<Synonym>();
    public DbSet<Antonym> Antonyms => Set<Antonym>();
    public DbSet<UserFavourite> UserFavourites => Set<UserFavourite>();
    public DbSet<DictionaryLookup> DictionaryLookups => Set<DictionaryLookup>();
    public DbSet<ContentImport> ContentImports => Set<ContentImport>();
    public DbSet<PracticeQuestion> PracticeQuestions => Set<PracticeQuestion>();
    public DbSet<QuestionOption> QuestionOptions => Set<QuestionOption>();
    public DbSet<ReadingPassage> ReadingPassages => Set<ReadingPassage>();
    public DbSet<QuizResponse> QuizResponses => Set<QuizResponse>();
    public DbSet<DailyPractice> DailyPractice => Set<DailyPractice>();
    public DbSet<RevisionItem> RevisionSchedule => Set<RevisionItem>();
    public DbSet<ConversationScenario> ConversationScenarios => Set<ConversationScenario>();
    public DbSet<SpeakingSession> SpeakingSessions => Set<SpeakingSession>();
    public DbSet<SpeakingMessage> SpeakingMessages => Set<SpeakingMessage>();
    public DbSet<SpeakingAssessment> SpeakingAssessments => Set<SpeakingAssessment>();
    public DbSet<ListeningExercise> ListeningExercises => Set<ListeningExercise>();
    public DbSet<PronunciationAttempt> PronunciationAttempts => Set<PronunciationAttempt>();
    public DbSet<LearningGame> LearningGames => Set<LearningGame>();
    public DbSet<GameScore> GameScores => Set<GameScore>();
    public DbSet<UserAchievement> UserAchievements => Set<UserAchievement>();
    public DbSet<NewsFeed> NewsFeeds => Set<NewsFeed>();
    public DbSet<NewsArticle> NewsArticles => Set<NewsArticle>();
    public DbSet<WritingSubmission> WritingSubmissions => Set<WritingSubmission>();
    public DbSet<UserChallenge> LearningGoals => Set<UserChallenge>();
    public DbSet<JourneyProgress> JourneyProgress => Set<JourneyProgress>();
    public DbSet<JourneyAttempt> JourneyAttempts => Set<JourneyAttempt>();
    public DbSet<JourneyLevelOverride> JourneyLevelOverrides => Set<JourneyLevelOverride>();

    protected override void OnModelCreating(ModelBuilder b)
    {
        base.OnModelCreating(b);

        // Identity tables get the names the design doc uses.
        b.Entity<AppUser>().ToTable("Users");
        b.Entity<AppRole>().ToTable("Roles");
        b.Entity<Microsoft.AspNetCore.Identity.IdentityUserRole<Guid>>().ToTable("UserRoles");
        b.Entity<Microsoft.AspNetCore.Identity.IdentityUserClaim<Guid>>().ToTable("UserClaims");
        b.Entity<Microsoft.AspNetCore.Identity.IdentityUserLogin<Guid>>().ToTable("UserLogins");
        b.Entity<Microsoft.AspNetCore.Identity.IdentityUserToken<Guid>>().ToTable("UserTokens");
        b.Entity<Microsoft.AspNetCore.Identity.IdentityRoleClaim<Guid>>().ToTable("RoleClaims");

        b.Entity<AppUser>(e =>
        {
            e.Property(x => x.DisplayName).HasMaxLength(64).IsRequired();
            e.HasOne(x => x.Profile).WithOne(p => p.User).HasForeignKey<UserProfile>(p => p.UserId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.Streak).WithOne(s => s.User).HasForeignKey<DailyStreak>(s => s.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<UserProfile>(e =>
        {
            e.HasKey(x => x.UserId);
            e.Property(x => x.TimeZone).HasMaxLength(64);
            e.Property(x => x.AvatarFile).HasMaxLength(100);
            e.ToTable(t => t.HasCheckConstraint("CK_UserProfiles_DailyGoal", "DailyGoalXp BETWEEN 10 AND 500"));
        });

        b.Entity<UserSession>(e =>
        {
            e.HasIndex(x => x.TokenHash).IsUnique();
            e.HasIndex(x => new { x.UserId, x.RevokedAt });
            e.HasIndex(x => x.FamilyId);
            e.Property(x => x.TokenHash).HasMaxLength(64);
            e.Property(x => x.UserAgent).HasMaxLength(256);
            e.Property(x => x.IpAddress).HasMaxLength(64);
            e.Property(x => x.RevokedReason).HasMaxLength(64);
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<ParentChildLink>(e =>
        {
            e.HasKey(x => new { x.ParentUserId, x.ChildUserId });
            e.HasIndex(x => x.ChildUserId);
            e.HasOne(x => x.Parent).WithMany().HasForeignKey(x => x.ParentUserId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.Child).WithMany().HasForeignKey(x => x.ChildUserId).OnDelete(DeleteBehavior.Cascade);
            e.ToTable(t => t.HasCheckConstraint("CK_ParentChild_NotSelf", "ParentUserId <> ChildUserId"));
        });

        b.Entity<DailyStreak>(e => e.HasKey(x => x.UserId));

        b.Entity<UserActivity>(e =>
        {
            e.HasIndex(x => new { x.UserId, x.LocalDate });
            e.HasIndex(x => new { x.UserId, x.RecordedAt });
            e.Property(x => x.ActivityType).HasMaxLength(40).IsRequired();
            e.Property(x => x.Reference).HasMaxLength(128);
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<UserVocabulary>(e =>
        {
            e.HasIndex(x => new { x.UserId, x.ChangeSeq });
            e.HasIndex(x => new { x.UserId, x.Collection });
            e.Property(x => x.Term).HasMaxLength(200).IsRequired();
            e.Property(x => x.HindiMeaning).HasMaxLength(500);
            e.Property(x => x.EnglishMeaning).HasMaxLength(500);
            e.Property(x => x.Example).HasMaxLength(500);
            e.Property(x => x.Notes).HasMaxLength(1000);
            e.Property(x => x.Collection).HasMaxLength(60);
            e.Property(x => x.Kind).HasMaxLength(10);
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            e.ToTable(t => t.HasCheckConstraint("CK_UserVocabulary_Kind", "Kind IN ('word','phrase','sentence')"));
        });

        b.Entity<UserProgress>(e =>
        {
            e.HasIndex(x => new { x.UserId, x.ContentKey }).IsUnique();
            e.HasIndex(x => new { x.UserId, x.ChangeSeq });
            e.Property(x => x.ContentKey).HasMaxLength(128).IsRequired();
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<QuizAttempt>(e =>
        {
            e.HasIndex(x => new { x.UserId, x.ChangeSeq });
            e.HasIndex(x => new { x.UserId, x.TopicKey });
            e.Property(x => x.QuizKey).HasMaxLength(128).IsRequired();
            e.Property(x => x.TopicKey).HasMaxLength(128).IsRequired();
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            e.ToTable(t => t.HasCheckConstraint("CK_QuizAttempts_Score", "Score >= 0 AND MaxScore > 0 AND Score <= MaxScore"));
        });

        b.Entity<AssessmentResult>(e =>
        {
            e.HasIndex(x => new { x.UserId, x.CreatedAt });
            e.Property(x => x.AssessmentType).HasMaxLength(40);
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<SyncOperation>(e =>
        {
            e.HasKey(x => new { x.UserId, x.OperationId });
            e.Property(x => x.OperationType).HasMaxLength(40);
            e.Property(x => x.Outcome).HasMaxLength(20);
            e.HasOne<AppUser>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<UserSyncState>(e =>
        {
            e.HasKey(x => x.UserId);
            e.HasOne<AppUser>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<SystemSetting>(e => { e.HasKey(x => x.Key); e.Property(x => x.Key).HasMaxLength(64); e.Property(x => x.Value).HasMaxLength(1000); });

        b.Entity<AuditLog>(e =>
        {
            e.HasIndex(x => x.CreatedAt);
            e.HasIndex(x => new { x.UserId, x.Action });
            e.Property(x => x.Action).HasMaxLength(40).IsRequired();
            e.Property(x => x.Detail).HasMaxLength(500);
            e.Property(x => x.IpAddress).HasMaxLength(64);
            e.Property(x => x.UserAgent).HasMaxLength(256);
            // Audit rows outlive the accounts they mention.
            e.HasOne<AppUser>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.SetNull);
        });

        b.Entity<PasswordResetRequest>(e =>
        {
            e.HasIndex(x => new { x.UserId, x.ResolvedAt });
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });
        // ---------------- learning content ----------------
        b.Entity<LearningLevel>(e =>
        {
            e.HasIndex(x => x.Slug).IsUnique();
            e.Property(x => x.Slug).HasMaxLength(64).IsRequired();
            e.Property(x => x.Title).HasMaxLength(100);
            e.Property(x => x.HindiTitle).HasMaxLength(100);
            e.Property(x => x.Description).HasMaxLength(500);
            e.Property(x => x.HindiDescription).HasMaxLength(500);
        });
        b.Entity<Course>(e =>
        {
            e.HasIndex(x => x.Slug).IsUnique();
            e.Property(x => x.Slug).HasMaxLength(64).IsRequired();
            e.Property(x => x.Title).HasMaxLength(100);
            e.Property(x => x.HindiTitle).HasMaxLength(100);
            e.HasOne(x => x.Level).WithMany(l => l.Courses).HasForeignKey(x => x.LevelId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<Lesson>(e =>
        {
            e.HasIndex(x => x.Slug).IsUnique();
            e.HasIndex(x => new { x.CourseId, x.Order });
            e.Property(x => x.Slug).HasMaxLength(64).IsRequired();
            e.Property(x => x.Title).HasMaxLength(150);
            e.Property(x => x.HindiTitle).HasMaxLength(150);
            e.Property(x => x.Kind).HasMaxLength(10);
            e.Property(x => x.GrammarTopicSlug).HasMaxLength(64);
            e.Property(x => x.ContentHash).HasMaxLength(16);
            e.HasOne(x => x.Course).WithMany(c => c.Lessons).HasForeignKey(x => x.CourseId).OnDelete(DeleteBehavior.SetNull);
            e.ToTable(t => t.HasCheckConstraint("CK_Lessons_Kind", "Kind IN ('lesson','grammar')"));
        });
        b.Entity<GrammarTopic>(e =>
        {
            e.HasIndex(x => x.Slug).IsUnique();
            e.Property(x => x.Slug).HasMaxLength(64).IsRequired();
            e.Property(x => x.Title).HasMaxLength(150);
            e.Property(x => x.HindiTitle).HasMaxLength(150);
            e.Property(x => x.Category).HasMaxLength(32);
            e.Property(x => x.Summary).HasMaxLength(500);
            e.Property(x => x.ContentHash).HasMaxLength(16);
        });
        b.Entity<DictionaryEntry>(e =>
        {
            e.HasIndex(x => new { x.HeadwordKey, x.Rank });
            e.HasIndex(x => x.Source);
            e.Property(x => x.Headword).HasMaxLength(120).IsRequired();
            e.Property(x => x.HeadwordKey).HasMaxLength(120).IsRequired();
            e.Property(x => x.PartOfSpeech).HasMaxLength(20);
            e.Property(x => x.Ipa).HasMaxLength(100);
            e.Property(x => x.Respelling).HasMaxLength(100);
            e.Property(x => x.HindiMeaning).HasMaxLength(300);
            e.Property(x => x.Definition).HasMaxLength(1000);
            e.Property(x => x.HindiExplanation).HasMaxLength(1000);
            e.Property(x => x.FormalNote).HasMaxLength(300);
            e.Property(x => x.InformalNote).HasMaxLength(300);
            e.HasMany(x => x.Translations).WithOne().HasForeignKey(x => x.EntryId).OnDelete(DeleteBehavior.Cascade);
            e.HasMany(x => x.Examples).WithOne().HasForeignKey(x => x.EntryId).OnDelete(DeleteBehavior.Cascade);
            e.HasMany(x => x.Synonyms).WithOne().HasForeignKey(x => x.EntryId).OnDelete(DeleteBehavior.Cascade);
            e.HasMany(x => x.Antonyms).WithOne().HasForeignKey(x => x.EntryId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<DictionaryTranslation>(e =>
        {
            e.HasIndex(x => x.HindiKey);
            e.Property(x => x.Hindi).HasMaxLength(300).IsRequired();
            e.Property(x => x.HindiKey).HasMaxLength(300).IsRequired();
        });
        b.Entity<ExampleSentence>(e => { e.Property(x => x.English).HasMaxLength(500).IsRequired(); e.Property(x => x.Hindi).HasMaxLength(500); });
        b.Entity<Synonym>(e => e.Property(x => x.Word).HasMaxLength(120).IsRequired());
        b.Entity<Antonym>(e => e.Property(x => x.Word).HasMaxLength(120).IsRequired());

        b.Entity<UserFavourite>(e =>
        {
            e.HasKey(x => new { x.UserId, x.ItemType, x.ItemKey });
            e.HasIndex(x => new { x.UserId, x.ChangeSeq });
            e.Property(x => x.ItemType).HasMaxLength(10);
            e.Property(x => x.ItemKey).HasMaxLength(120);
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            e.ToTable(t => t.HasCheckConstraint("CK_UserFavourites_Type", "ItemType IN ('word','grammar','lesson')"));
        });
        b.Entity<DictionaryLookup>(e =>
        {
            e.HasIndex(x => new { x.UserId, x.ViewedAt });
            e.Property(x => x.Headword).HasMaxLength(120).IsRequired();
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });
        // ---------------- Phase 3: practice, quizzes, revision ----------------
        b.Entity<PracticeQuestion>(e =>
        {
            e.HasIndex(x => x.Key).IsUnique();
            e.HasIndex(x => new { x.IsActive, x.Type, x.Level });
            e.HasIndex(x => x.TopicKey);
            e.Property(x => x.Key).HasMaxLength(80).IsRequired();
            e.Property(x => x.Type).HasConversion<string>().HasMaxLength(20);
            e.Property(x => x.Difficulty).HasConversion<string>().HasMaxLength(10);
            e.Property(x => x.TopicKey).HasMaxLength(100).IsRequired();
            e.Property(x => x.Prompt).HasMaxLength(2000).IsRequired();
            e.Property(x => x.PromptHindi).HasMaxLength(1000);
            e.Property(x => x.Answer).HasMaxLength(4000).IsRequired();
            e.Property(x => x.AcceptJson).HasMaxLength(4000);
            e.Property(x => x.DataJson).HasMaxLength(4000);
            e.Property(x => x.Explanation).HasMaxLength(2000);
            e.Property(x => x.ExplanationHindi).HasMaxLength(2000);
            e.HasOne(x => x.Passage).WithMany().HasForeignKey(x => x.PassageId).OnDelete(DeleteBehavior.SetNull);
            e.HasMany(x => x.Options).WithOne().HasForeignKey(x => x.QuestionId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<QuestionOption>(e => e.Property(x => x.Text).HasMaxLength(500).IsRequired());
        b.Entity<ReadingPassage>(e =>
        {
            e.HasIndex(x => x.Slug).IsUnique();
            e.Property(x => x.Slug).HasMaxLength(64).IsRequired();
            e.Property(x => x.Title).HasMaxLength(200);
            e.Property(x => x.Text).HasMaxLength(8000).IsRequired();
            e.Property(x => x.HindiSummary).HasMaxLength(2000);
        });
        b.Entity<QuizResponse>(e =>
        {
            e.HasIndex(x => new { x.UserId, x.TopicKey, x.AnsweredAt });
            e.HasIndex(x => new { x.UserId, x.QuestionKey });
            e.Property(x => x.QuestionKey).HasMaxLength(80).IsRequired();
            e.Property(x => x.TopicKey).HasMaxLength(100).IsRequired();
            e.Property(x => x.Type).HasConversion<string>().HasMaxLength(20);
            e.Property(x => x.Response).HasMaxLength(4000);
            e.HasOne(x => x.Attempt).WithMany(a => a.Responses).HasForeignKey(x => x.AttemptId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<AppUser>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<QuizAttempt>(e =>
        {
            e.Property(x => x.Mode).HasMaxLength(20);
            e.Property(x => x.Title).HasMaxLength(150);
            e.HasIndex(x => new { x.UserId, x.QuizKey });
        });
        b.Entity<DailyPractice>(e =>
        {
            e.HasIndex(x => new { x.UserId, x.LocalDate }).IsUnique();
            e.Property(x => x.Difficulty).HasConversion<string>().HasMaxLength(10);
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<RevisionItem>(e =>
        {
            e.ToTable("RevisionSchedule", t => t.HasCheckConstraint("CK_RevisionSchedule_Type", "ItemType IN ('question','word')"));
            e.HasKey(x => new { x.UserId, x.ItemType, x.ItemKey });
            e.HasIndex(x => new { x.UserId, x.DueDate });
            e.Property(x => x.ItemType).HasMaxLength(10);
            e.Property(x => x.ItemKey).HasMaxLength(80);
            e.Property(x => x.TopicKey).HasMaxLength(100);
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        // ---------------- Phase 4: speaking & listening ----------------
        b.Entity<ConversationScenario>(e =>
        {
            e.HasIndex(x => x.Slug).IsUnique();
            e.Property(x => x.Slug).HasMaxLength(64).IsRequired();
            e.Property(x => x.Kind).HasMaxLength(10);
            e.Property(x => x.Category).HasMaxLength(32);
            e.Property(x => x.Title).HasMaxLength(150);
            e.Property(x => x.HindiTitle).HasMaxLength(150);
            e.Property(x => x.Audience).HasMaxLength(10);
        });
        b.Entity<SpeakingSession>(e =>
        {
            e.HasIndex(x => new { x.UserId, x.StartedAt });
            e.Property(x => x.ScenarioSlug).HasMaxLength(64);
            e.Property(x => x.Kind).HasMaxLength(10);
            e.Property(x => x.Engine).HasMaxLength(100);
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            e.HasMany(x => x.Messages).WithOne(m => m.Session).HasForeignKey(m => m.SessionId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<SpeakingMessage>(e =>
        {
            e.HasIndex(x => new { x.SessionId, x.Id });
            e.Property(x => x.Role).HasMaxLength(10);
            e.Property(x => x.Text).HasMaxLength(4000).IsRequired();
            e.Property(x => x.InputMode).HasMaxLength(10);
            e.Property(x => x.FeedbackJson).HasMaxLength(8000);
            e.ToTable(t => t.HasCheckConstraint("CK_SpeakingMessages_Role", "Role IN ('tutor','learner')"));
        });
        b.Entity<SpeakingAssessment>(e =>
        {
            e.HasIndex(x => x.SessionId).IsUnique();
            e.Property(x => x.Source).HasMaxLength(10);
            e.Property(x => x.MetricsJson).HasMaxLength(4000);
            e.Property(x => x.FeedbackJson).HasMaxLength(8000);
            e.HasOne(x => x.Session).WithMany().HasForeignKey(x => x.SessionId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<ListeningExercise>(e =>
        {
            e.HasIndex(x => x.Slug).IsUnique();
            e.Property(x => x.Slug).HasMaxLength(64).IsRequired();
            e.Property(x => x.Title).HasMaxLength(200);
            e.Property(x => x.Category).HasMaxLength(20);
            e.Property(x => x.LinesJson).HasMaxLength(12000);
            e.Property(x => x.HindiSummary).HasMaxLength(2000);
        });
        b.Entity<PracticeQuestion>(e => e.HasOne(x => x.Listening).WithMany().HasForeignKey(x => x.ListeningId).OnDelete(DeleteBehavior.SetNull));
        b.Entity<PronunciationAttempt>(e =>
        {
            e.HasIndex(x => new { x.UserId, x.CreatedAt });
            e.Property(x => x.Expected).HasMaxLength(300).IsRequired();
            e.Property(x => x.Recognised).HasMaxLength(1000);
            e.Property(x => x.Engine).HasMaxLength(10);
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        // ---------------- Phase 5: games & kids ----------------
        b.Entity<LearningGame>(e =>
        {
            e.HasKey(x => x.Slug);
            e.Property(x => x.Slug).HasMaxLength(40);
            e.Property(x => x.Title).HasMaxLength(100);
            e.Property(x => x.HindiTitle).HasMaxLength(100);
            e.Property(x => x.Audience).HasMaxLength(10);
        });
        b.Entity<GameScore>(e =>
        {
            e.HasIndex(x => new { x.UserId, x.GameSlug, x.Level });
            e.HasIndex(x => new { x.UserId, x.LocalDate });
            e.Property(x => x.GameSlug).HasMaxLength(40).IsRequired();
            e.Property(x => x.Context).HasMaxLength(64);
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            e.ToTable(t => t.HasCheckConstraint("CK_GameScores_Range", "Score >= 0 AND Score <= MaxScore AND Correct >= 0 AND Correct <= Total AND Stars BETWEEN 0 AND 3"));
        });
        b.Entity<UserAchievement>(e =>
        {
            e.HasKey(x => new { x.UserId, x.AchievementKey });
            e.Property(x => x.AchievementKey).HasMaxLength(40);
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        // ---------------- Phase 6: news, writing ----------------
        b.Entity<NewsFeed>(e =>
        {
            e.HasIndex(x => x.Url).IsUnique();
            e.Property(x => x.Url).HasMaxLength(500).IsRequired();
            e.Property(x => x.SourceName).HasMaxLength(100);
            e.Property(x => x.Category).HasMaxLength(30);
            e.Property(x => x.Note).HasMaxLength(500);
            e.Property(x => x.LastError).HasMaxLength(500);
        });
        b.Entity<NewsArticle>(e =>
        {
            e.HasIndex(x => x.Link).IsUnique();
            e.HasIndex(x => new { x.Category, x.PublishedAt });
            e.Property(x => x.Category).HasMaxLength(30);
            e.Property(x => x.Title).HasMaxLength(400).IsRequired();
            e.Property(x => x.Link).HasMaxLength(1000).IsRequired();
            e.Property(x => x.Source).HasMaxLength(100);
            e.Property(x => x.Snippet).HasMaxLength(600);
            e.Property(x => x.VocabularyJson).HasMaxLength(4000);
            e.Property(x => x.SimpleEnglish).HasMaxLength(2000);
            e.Property(x => x.HindiExplanation).HasMaxLength(3000);
            e.Property(x => x.AiModel).HasMaxLength(100);
            e.HasOne(x => x.Feed).WithMany().HasForeignKey(x => x.FeedId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<WritingSubmission>(e =>
        {
            e.HasIndex(x => new { x.UserId, x.CreatedAt });
            e.Property(x => x.TaskKey).HasMaxLength(80);
            e.Property(x => x.Category).HasMaxLength(30);
            e.Property(x => x.Text).HasMaxLength(8000).IsRequired();
            e.Property(x => x.GrammarSource).HasMaxLength(20);
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        // ---------------- My Learning Journey ----------------
        b.Entity<JourneyProgress>(e =>
        {
            e.HasIndex(x => new { x.UserId, x.SessionId }).IsUnique();
            e.Property(x => x.SessionId).HasMaxLength(8).IsRequired();
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<JourneyAttempt>(e =>
        {
            e.HasIndex(x => new { x.UserId, x.SessionId });
            e.Property(x => x.SessionId).HasMaxLength(8).IsRequired();
            e.Property(x => x.WrongJson).HasMaxLength(20000);
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<JourneyLevelOverride>(e => { e.HasKey(x => x.Level); e.Property(x => x.Level).ValueGeneratedNever(); e.Property(x => x.Json).HasMaxLength(2_000_000); });

        // ---------------- Phase 7: challenge programmes ----------------
        b.Entity<UserChallenge>(e =>
        {
            e.ToTable("LearningGoals");
            e.HasIndex(x => new { x.UserId, x.ProgramSlug });
            e.Property(x => x.ProgramSlug).HasMaxLength(40).IsRequired();
            e.Property(x => x.RewardedDays).HasMaxLength(400);
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<ContentImport>(e =>
        {
            e.HasIndex(x => new { x.Kind, x.ImportedAt });
            e.Property(x => x.Kind).HasMaxLength(32);
            e.Property(x => x.Name).HasMaxLength(200);
            e.Property(x => x.Hash).HasMaxLength(64);
            e.Property(x => x.Note).HasMaxLength(1000);
        });
    }

    protected override void ConfigureConventions(ModelConfigurationBuilder c)
    {
        // SQLite has no native DateTime: store UTC ISO strings and read back as UTC kind.
        c.Properties<DateTime>().HaveConversion<UtcDateTimeConverter>();
        c.Properties<DateTime?>().HaveConversion<NullableUtcDateTimeConverter>();
    }

    private sealed class UtcDateTimeConverter() : ValueConverter<DateTime, DateTime>(
        v => v.Kind == DateTimeKind.Utc ? v : v.ToUniversalTime(),
        v => DateTime.SpecifyKind(v, DateTimeKind.Utc));

    private sealed class NullableUtcDateTimeConverter() : ValueConverter<DateTime?, DateTime?>(
        v => v == null ? v : (v.Value.Kind == DateTimeKind.Utc ? v : v.Value.ToUniversalTime()),
        v => v == null ? v : DateTime.SpecifyKind(v.Value, DateTimeKind.Utc));
}
