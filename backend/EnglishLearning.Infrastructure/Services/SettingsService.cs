using EnglishLearning.Application;
using EnglishLearning.Domain.Entities;
using EnglishLearning.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;

namespace EnglishLearning.Infrastructure.Services;

public class SettingsService(AppDbContext db)
{
    public const string PublicRegistrationKey = "auth.publicRegistrationEnabled";
    public const string MaxUsersKey = "auth.maxUsers";
    public const int DefaultMaxUsers = 10;

    public async Task<SystemSettingsDto> GetAsync(CancellationToken ct = default)
    {
        var all = await db.SystemSettings.AsNoTracking().ToDictionaryAsync(s => s.Key, s => s.Value, ct);
        return new SystemSettingsDto(
            all.TryGetValue(PublicRegistrationKey, out var r) && r == "true",
            all.TryGetValue(MaxUsersKey, out var m) && int.TryParse(m, out var mu) ? mu : DefaultMaxUsers);
    }

    public async Task SaveAsync(SystemSettingsDto s, CancellationToken ct = default)
    {
        await Upsert(PublicRegistrationKey, s.PublicRegistrationEnabled ? "true" : "false", ct);
        await Upsert(MaxUsersKey, s.MaxUsers.ToString(), ct);
    }

    private async Task Upsert(string key, string value, CancellationToken ct)
    {
        var row = await db.SystemSettings.FindAsync([key], ct);
        if (row is null) db.SystemSettings.Add(new SystemSetting { Key = key, Value = value });
        else { row.Value = value; row.UpdatedAt = DateTime.UtcNow; }
    }

    /// <summary>Counts enabled accounts against the configured cap.</summary>
    public async Task<bool> HasCapacityAsync(CancellationToken ct = default)
    {
        var max = (await GetAsync(ct)).MaxUsers;
        return await db.Users.CountAsync(u => !u.IsDisabled, ct) < max;
    }
}
