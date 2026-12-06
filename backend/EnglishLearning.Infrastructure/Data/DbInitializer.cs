using EnglishLearning.Domain.Entities;
using EnglishLearning.Domain.Enums;
using EnglishLearning.Infrastructure.Content;
using Microsoft.AspNetCore.Identity;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace EnglishLearning.Infrastructure.Data;

public static class DbInitializer
{
    /// <summary>Applies migrations, enables WAL, seeds roles and (once) the first Super Admin.</summary>
    public static async Task InitializeAsync(IServiceProvider services, CancellationToken ct = default)
    {
        using var scope = services.CreateScope();
        var sp = scope.ServiceProvider;
        var db = sp.GetRequiredService<AppDbContext>();
        var log = sp.GetRequiredService<ILoggerFactory>().CreateLogger("DbInitializer");
        var config = sp.GetRequiredService<IConfiguration>();

        if (db.Database.IsSqlite())
        {
            var path = new SqliteConnectionStringBuilder(db.Database.GetConnectionString()).DataSource;
            if (!string.IsNullOrEmpty(path) && path != ":memory:" && Path.GetDirectoryName(Path.GetFullPath(path)) is { } dir)
                Directory.CreateDirectory(dir);
        }

        await db.Database.MigrateAsync(ct);

        if (db.Database.IsSqlite())
        {
            // WAL lets readers proceed while a write is in progress; it is persisted in the database file.
            await db.Database.ExecuteSqlRawAsync("PRAGMA journal_mode=WAL;", ct);
            await db.Database.ExecuteSqlRawAsync("PRAGMA synchronous=NORMAL;", ct);
        }

        // Learning content shipped with this version (skipped quickly when unchanged since the last start).
        await sp.GetRequiredService<ContentImporter>().ImportBundledAsync(force: false, ct: ct);
        await sp.GetRequiredService<Games.GamesService>().SeedCatalogAsync(ct);
        await sp.GetRequiredService<Phase6.NewsService>().SeedSuggestionsAsync(ct);

        var roleManager = sp.GetRequiredService<RoleManager<AppRole>>();
        foreach (var role in Roles.All)
            if (!await roleManager.RoleExistsAsync(role))
                await roleManager.CreateAsync(new AppRole(role));

        var userManager = sp.GetRequiredService<UserManager<AppUser>>();
        if (await db.Users.AnyAsync(ct)) return;

        var userName = config["Bootstrap:SuperAdminUserName"];
        var password = config["Bootstrap:SuperAdminPassword"];
        if (string.IsNullOrWhiteSpace(userName) || string.IsNullOrWhiteSpace(password))
        {
            log.LogWarning("No accounts exist. Set Bootstrap__SuperAdminUserName and Bootstrap__SuperAdminPassword and restart to create the first Super Admin.");
            return;
        }

        var admin = new AppUser { UserName = userName, DisplayName = config["Bootstrap:SuperAdminDisplayName"] ?? "Administrator", MustChangePassword = true };
        var result = await userManager.CreateAsync(admin, password);
        if (!result.Succeeded)
        {
            log.LogError("Could not create the bootstrap Super Admin: {Errors}", string.Join(" ", result.Errors.Select(e => e.Description)));
            return;
        }
        await userManager.AddToRoleAsync(admin, Roles.SuperAdmin);
        db.UserProfiles.Add(new UserProfile { UserId = admin.Id, LearnerType = LearnerType.WorkingProfessional });
        db.DailyStreaks.Add(new DailyStreak { UserId = admin.Id });
        db.AuditLogs.Add(new AuditLog { Action = "user.bootstrap", UserId = admin.Id, ActorUserId = admin.Id, Detail = "first Super Admin created from configuration" });
        await db.SaveChangesAsync(ct);
        log.LogWarning("Created bootstrap Super Admin '{User}'. They must change the password at first sign-in; remove the Bootstrap__ variables now.", userName);
    }

    /// <summary>Consistent online backup using SQLite's VACUUM INTO (safe while the API is running).</summary>
    public static async Task<string> BackupAsync(AppDbContext db, string directory, CancellationToken ct = default)
    {
        Directory.CreateDirectory(directory);
        var file = Path.GetFullPath(Path.Combine(directory, $"englishlearning-{DateTime.UtcNow:yyyyMMdd-HHmmss}.db"));
        await db.Database.ExecuteSqlRawAsync("VACUUM INTO {0}", [file], ct);
        return file;
    }
}
