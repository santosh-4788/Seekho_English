using EnglishLearning.Application.Learning;
using EnglishLearning.Domain.Entities;
using EnglishLearning.Infrastructure.Auth;
using EnglishLearning.Infrastructure.Content;
using EnglishLearning.Infrastructure.Data;
using EnglishLearning.Infrastructure.Services;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace EnglishLearning.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddInfrastructure(this IServiceCollection services, IConfiguration config, string contentRoot)
    {
        // Relative database paths are resolved against the app folder, not the process working directory
        // (a Windows service starts in System32).
        var csb = new Microsoft.Data.Sqlite.SqliteConnectionStringBuilder(config.GetConnectionString("Default") ?? "Data Source=App_Data/englishlearning.db");
        if (csb.DataSource != ":memory:" && !Path.IsPathRooted(csb.DataSource))
            csb.DataSource = Path.GetFullPath(Path.Combine(contentRoot, csb.DataSource));
        csb.ForeignKeys = true;
        services.AddDbContext<AppDbContext>(o => o.UseSqlite(csb.ToString()));

        services.AddIdentityCore<AppUser>(o =>
            {
                o.User.RequireUniqueEmail = false;          // children have no email
                o.User.AllowedUserNameCharacters = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789._-";
                o.Password.RequiredLength = 8;
                o.Password.RequireDigit = true;
                o.Password.RequireLowercase = true;
                o.Password.RequireUppercase = false;
                o.Password.RequireNonAlphanumeric = false;
                o.Lockout.AllowedForNewUsers = true;
                o.Lockout.MaxFailedAccessAttempts = 5;
                o.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(10);
            })
            .AddRoles<AppRole>()
            .AddEntityFrameworkStores<AppDbContext>()
            .AddDefaultTokenProviders();

        services.Configure<JwtOptions>(config.GetSection(JwtOptions.Section));
        services.Configure<RefreshCookieOptions>(config.GetSection(RefreshCookieOptions.Section));

        services.AddMemoryCache();
        services.AddSingleton<UserSecurityCache>();
        services.AddScoped<TokenService>();
        services.AddScoped<AuditService>();
        services.AddScoped<SettingsService>();
        services.AddScoped<UserMapper>();
        services.AddScoped<AuthService>();
        services.AddScoped<ActivityService>();
        services.AddScoped<SyncService>();
        services.AddScoped<DashboardService>();
        services.AddScoped<JourneyService>();
        services.AddScoped<AdminService>();
        services.AddScoped<Practice.QuestionBank>();
        services.AddScoped<Practice.RevisionService>();
        services.AddScoped<Practice.QuizService>();
        services.AddScoped<Practice.DailyPracticeService>();
        services.AddScoped<Practice.QuestionImporter>();

        // Phase 4: optional self-hosted speech & AI services (each switched off when its URL is empty).
        services.Configure<Speaking.SpeechOptions>(config.GetSection(Speaking.SpeechOptions.Section));
        services.AddHttpClient(Speaking.OllamaClient.HttpClientName, c => c.Timeout = TimeSpan.FromMinutes(5));
        services.AddHttpClient(Speaking.GrammarService.HttpClientName, c => c.Timeout = TimeSpan.FromSeconds(30));
        services.AddHttpClient(Speaking.PiperClient.HttpClientName, c => c.Timeout = TimeSpan.FromSeconds(90));
        services.AddSingleton<Speaking.OllamaClient>();
        services.AddSingleton<Speaking.GrammarService>();
        services.AddSingleton<Speaking.VoskClient>();
        services.AddSingleton<Speaking.PiperClient>();
        services.AddSingleton<Speaking.SpeechCapabilities>();
        services.AddScoped<Speaking.TutorService>();
        services.AddScoped<Speaking.PronunciationService>();
        services.AddScoped<Speaking.ListeningService>();
        services.AddScoped<Games.GamesService>();

        // Phase 6: news (free RSS chosen by the admin), translation helper, writing academy.
        services.AddHttpClient(Phase6.NewsService.HttpClientName, c => { c.Timeout = TimeSpan.FromSeconds(30); c.MaxResponseContentBufferSize = 5_000_000; c.DefaultRequestHeaders.UserAgent.ParseAdd("SeekhoEnglish-NewsReader/1.0"); })
            .ConfigurePrimaryHttpMessageHandler(Phase6.NewsService.CreatePublicOnlyHandler);   // SSRF guard: public addresses only, after DNS
        services.AddScoped<Phase6.NewsService>();
        services.AddScoped<Phase6.TranslationService>();
        services.AddScoped<Phase6.WritingService>();
        services.AddHostedService<Phase6.NewsRefresher>();

        // Phase 7: fluency assessment, gamification, reports.
        services.AddScoped<Phase7.FluencyService>();
        services.AddScoped<Phase7.ChallengeService>();
        services.AddScoped<Phase7.ReportService>();
        services.AddScoped<ContentImporter>();
        services.AddScoped<ContentService>();
        services.AddScoped<DictionaryService>();
        services.AddSingleton(PlacementTest.LoadEmbedded());

        var avatarRoot = config["Storage:AvatarPath"] ?? Path.Combine(contentRoot, "App_Data", "avatars");
        services.AddSingleton(new AvatarStore(Path.GetFullPath(avatarRoot)));
        return services;
    }
}
