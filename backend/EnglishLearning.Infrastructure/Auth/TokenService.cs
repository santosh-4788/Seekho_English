using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using EnglishLearning.Domain.Entities;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;

namespace EnglishLearning.Infrastructure.Auth;

public class JwtOptions
{
    public const string Section = "Jwt";
    public string Issuer { get; set; } = "english-learning-api";
    public string Audience { get; set; } = "english-learning-web";
    /// <summary>HMAC-SHA256 key, at least 32 bytes. Supplied via environment/user-secrets, never committed.</summary>
    public string SigningKey { get; set; } = "";
    public int AccessTokenMinutes { get; set; } = 15;
    public int RefreshTokenDays { get; set; } = 30;
}

public class RefreshCookieOptions
{
    public const string Section = "RefreshCookie";
    public string Name { get; set; } = "el_rt";
    /// <summary>"None" when the frontend (github.io) and API are on different sites; "Lax"/"Strict" when they share a registrable domain.</summary>
    public string SameSite { get; set; } = "None";
    public string Path { get; set; } = "/api/auth";
    public string? Domain { get; set; }
}

public static class AppClaims
{
    public const string SecurityStamp = "sst";
    public const string MustChangePassword = "mcp";
    public const string Role = "role";
}

public class TokenService(IOptions<JwtOptions> options)
{
    private readonly JwtOptions _o = options.Value;

    public (string Token, DateTime ExpiresAt) CreateAccessToken(AppUser user, IEnumerable<string> roles)
    {
        var now = DateTime.UtcNow;
        var expires = now.AddMinutes(_o.AccessTokenMinutes);
        var claims = new List<Claim>
        {
            new(JwtRegisteredClaimNames.Sub, user.Id.ToString()),
            new(JwtRegisteredClaimNames.UniqueName, user.UserName ?? ""),
            new(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString("N")),
            new(AppClaims.SecurityStamp, user.SecurityStamp ?? ""),
            new(AppClaims.MustChangePassword, user.MustChangePassword ? "1" : "0"),
        };
        claims.AddRange(roles.Select(r => new Claim(AppClaims.Role, r)));

        var creds = new SigningCredentials(SigningKey(_o), SecurityAlgorithms.HmacSha256);
        var jwt = new JwtSecurityToken(_o.Issuer, _o.Audience, claims, now, expires, creds);
        return (new JwtSecurityTokenHandler().WriteToken(jwt), expires);
    }

    public static SymmetricSecurityKey SigningKey(JwtOptions o)
    {
        var bytes = Encoding.UTF8.GetBytes(o.SigningKey);
        if (bytes.Length < 32)
            throw new InvalidOperationException("Jwt:SigningKey must be at least 32 bytes. Set it via environment variable Jwt__SigningKey.");
        return new SymmetricSecurityKey(bytes);
    }

    /// <summary>256-bit random refresh token; only its hash is persisted.</summary>
    public static string NewRefreshToken() => Base64UrlEncoder.Encode(RandomNumberGenerator.GetBytes(32));

    public static string Hash(string token) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));
}
