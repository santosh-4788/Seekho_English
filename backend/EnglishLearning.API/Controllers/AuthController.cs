using EnglishLearning.API.Infrastructure;
using EnglishLearning.Application;
using EnglishLearning.Domain.Entities;
using EnglishLearning.Infrastructure.Auth;
using EnglishLearning.Infrastructure.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.Options;

namespace EnglishLearning.API.Controllers;

[ApiController]
[Route("api/auth")]
public class AuthController(AuthService auth, SettingsService settings, UserManager<AppUser> users, UserMapper mapper, IOptions<RefreshCookieOptions> cookieOptions) : ControllerBase
{
    private readonly RefreshCookieOptions _cookie = cookieOptions.Value;

    [HttpPost("login"), AllowAnonymous, EnableRateLimiting("auth"), RequireCsrfHeader]
    public async Task<ActionResult<AuthResponse>> Login(LoginRequest req, CancellationToken ct) =>
        Respond(await auth.LoginAsync(req, HttpContext.Client(), ct));

    [HttpPost("refresh"), AllowAnonymous, EnableRateLimiting("auth"), RequireCsrfHeader]
    public async Task<ActionResult<AuthResponse>> Refresh(CancellationToken ct)
    {
        var outcome = await auth.RefreshAsync(Request.Cookies[_cookie.Name], HttpContext.Client(), ct);
        if (!outcome.Ok) ClearCookie();
        return Respond(outcome);
    }

    [HttpPost("logout"), AllowAnonymous, RequireCsrfHeader]
    public async Task<IActionResult> Logout(CancellationToken ct)
    {
        await auth.LogoutAsync(Request.Cookies[_cookie.Name], HttpContext.Client(), ct);
        ClearCookie();
        return NoContent();
    }

    [HttpGet("registration"), AllowAnonymous]
    public async Task<IActionResult> RegistrationStatus(CancellationToken ct) =>
        Ok(new { enabled = (await settings.GetAsync(ct)).PublicRegistrationEnabled });

    [HttpPost("register"), AllowAnonymous, EnableRateLimiting("auth"), RequireCsrfHeader]
    public async Task<ActionResult<AuthResponse>> Register(RegisterRequest req, CancellationToken ct) =>
        Respond(await auth.RegisterAsync(req, HttpContext.Client(), ct));

    [HttpPost("forgot-password"), AllowAnonymous, EnableRateLimiting("auth")]
    public async Task<IActionResult> ForgotPassword(ForgotPasswordRequest req, CancellationToken ct)
    {
        await auth.ForgotPasswordAsync(req, HttpContext.Client(), ct);
        return Ok(new { message = "If the account exists, your administrator has been notified and will set a temporary password for you." });
    }

    [HttpPost("change-password"), Authorize, AllowWhilePasswordChangeRequired, EnableRateLimiting("auth"), RequireCsrfHeader]
    public async Task<ActionResult<AuthResponse>> ChangePassword(ChangePasswordRequest req, CancellationToken ct) =>
        Respond(await auth.ChangePasswordAsync(User.Id(), req, Request.Cookies[_cookie.Name], HttpContext.Client(), ct));

    [HttpGet("me"), Authorize, AllowWhilePasswordChangeRequired]
    public async Task<ActionResult<CurrentUserDto>> Me(CancellationToken ct)
    {
        var user = await users.FindByIdAsync(User.Id().ToString());
        if (user is null) return NotFound();
        return await mapper.CurrentUserAsync(user, await users.GetRolesAsync(user), ct);
    }

    private ActionResult<AuthResponse> Respond(AuthOutcome outcome)
    {
        if (!outcome.Ok) return this.Problem(outcome.Status, outcome.Error);
        Response.Cookies.Append(_cookie.Name, outcome.RefreshToken!, CookieOptions(outcome.RefreshExpiresAt));
        return outcome.Response!;
    }

    private void ClearCookie() => Response.Cookies.Delete(_cookie.Name, CookieOptions(null));

    private CookieOptions CookieOptions(DateTime? expires) => new()
    {
        HttpOnly = true,
        Secure = true,   // required for SameSite=None; browsers also accept Secure cookies on http://localhost
        SameSite = Enum.TryParse<SameSiteMode>(_cookie.SameSite, true, out var s) ? s : SameSiteMode.None,
        Path = _cookie.Path,
        Domain = string.IsNullOrWhiteSpace(_cookie.Domain) ? null : _cookie.Domain,
        Expires = expires,
        IsEssential = true,
    };
}
