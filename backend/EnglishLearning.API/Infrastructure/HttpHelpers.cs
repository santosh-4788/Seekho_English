using System.Security.Claims;
using EnglishLearning.Domain.Enums;
using EnglishLearning.Infrastructure.Auth;
using EnglishLearning.Infrastructure.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;

namespace EnglishLearning.API.Infrastructure;

public static class UserExtensions
{
    public static Guid Id(this ClaimsPrincipal user) =>
        Guid.TryParse(user.FindFirstValue("sub"), out var id) ? id : throw new UnauthorizedAccessException();

    public static bool IsSuperAdmin(this ClaimsPrincipal user) => user.IsInRole(Roles.SuperAdmin);

    public static ClientInfo Client(this HttpContext http) =>
        new(http.Connection.RemoteIpAddress?.ToString(), http.Request.Headers.UserAgent.ToString());

    public static ObjectResult Problem(this ControllerBase c, int status, string? detail) =>
        c.Problem(detail: detail, statusCode: status, title: status switch
        {
            400 => "Invalid request", 401 => "Not signed in", 403 => "Not allowed", 404 => "Not found",
            409 => "Conflict", 423 => "Locked", _ => "Error",
        });
}

/// <summary>Endpoints a user may call while they are still required to change an admin-issued password.</summary>
[AttributeUsage(AttributeTargets.Method | AttributeTargets.Class)]
public sealed class AllowWhilePasswordChangeRequiredAttribute : Attribute;

/// <summary>Blocks everything else for accounts with a temporary password, enforced on the server.</summary>
public sealed class PasswordChangeRequiredFilter : IAsyncAuthorizationFilter
{
    public Task OnAuthorizationAsync(AuthorizationFilterContext ctx)
    {
        var user = ctx.HttpContext.User;
        if (user.Identity?.IsAuthenticated == true && user.FindFirstValue(AppClaims.MustChangePassword) == "1" &&
            !ctx.ActionDescriptor.EndpointMetadata.OfType<AllowWhilePasswordChangeRequiredAttribute>().Any())
        {
            ctx.Result = new ObjectResult(new ProblemDetails
            {
                Status = 403, Title = "Password change required",
                Detail = "Please change your temporary password to continue.", Type = "password_change_required",
            }) { StatusCode = 403 };
        }
        return Task.CompletedTask;
    }
}

/// <summary>
/// CSRF defence for the endpoints that act on the refresh-token cookie. A custom header cannot be sent
/// cross-origin without passing the CORS preflight, and the Origin (when present) must be an allowed one.
/// </summary>
[AttributeUsage(AttributeTargets.Method)]
public sealed class RequireCsrfHeaderAttribute : Attribute, IAuthorizationFilter
{
    public const string HeaderName = "X-Requested-With";
    public const string HeaderValue = "EnglishLearningPortal";

    public void OnAuthorization(AuthorizationFilterContext ctx)
    {
        var req = ctx.HttpContext.Request;
        var allowed = ctx.HttpContext.RequestServices.GetRequiredService<IConfiguration>().GetSection("Cors:AllowedOrigins").Get<string[]>() ?? [];
        var origin = req.Headers.Origin.ToString();
        var headerOk = req.Headers[HeaderName] == HeaderValue;
        var originOk = string.IsNullOrEmpty(origin) || allowed.Contains(origin, StringComparer.OrdinalIgnoreCase);
        if (!headerOk || !originOk)
            ctx.Result = new ObjectResult(new ProblemDetails { Status = 403, Title = "Request blocked", Detail = "Missing or invalid anti-forgery header." }) { StatusCode = 403 };
    }
}
