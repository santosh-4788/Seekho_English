using Microsoft.AspNetCore.Identity;

namespace EnglishLearning.Domain.Entities;

/// <summary>Account. Identity owns password hashing, lockout and security stamps.</summary>
public class AppUser : IdentityUser<Guid>
{
    public string DisplayName { get; set; } = "";
    public bool IsDisabled { get; set; }
    /// <summary>Set when an admin creates the account or resets the password.</summary>
    public bool MustChangePassword { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? LastLoginAt { get; set; }

    public UserProfile? Profile { get; set; }
    public DailyStreak? Streak { get; set; }
}

public class AppRole : IdentityRole<Guid>
{
    public AppRole() { }
    public AppRole(string name) : base(name) { }
}
