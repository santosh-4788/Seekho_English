using System.Security.Claims;
using System.Text.Json.Serialization;
using System.Threading.RateLimiting;
using EnglishLearning.API.Infrastructure;
using EnglishLearning.Domain.Entities;
using EnglishLearning.Infrastructure;
using EnglishLearning.Infrastructure.Auth;
using EnglishLearning.Infrastructure.Data;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;

var builder = WebApplication.CreateBuilder(args);

// Running as a Windows service or systemd unit is a no-op when launched from a console.
builder.Host.UseWindowsService();
builder.Host.UseSystemd();

builder.Services.AddInfrastructure(builder.Configuration, builder.Environment.ContentRootPath);
builder.Services.AddMemoryCache();
builder.Services.AddProblemDetails();

builder.Services.AddControllers(o => o.Filters.Add<PasswordChangeRequiredFilter>())
    .AddJsonOptions(o => o.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter()));

// ---------- Authentication: short-lived JWT access tokens (kept in memory by the SPA) ----------
var jwt = builder.Configuration.GetSection(JwtOptions.Section).Get<JwtOptions>() ?? new JwtOptions();
var signingKey = TokenService.SigningKey(jwt);   // throws at startup if the key is missing/too short
if (!builder.Environment.IsDevelopment() && jwt.SigningKey.StartsWith("development-only", StringComparison.Ordinal))
    throw new InvalidOperationException("The development JWT signing key must not be used outside Development. Set Jwt__SigningKey.");
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer(o =>
{
    o.MapInboundClaims = false;
    o.TokenValidationParameters = new TokenValidationParameters
    {
        ValidIssuer = jwt.Issuer,
        ValidAudience = jwt.Audience,
        IssuerSigningKey = signingKey,
        ValidateIssuerSigningKey = true,
        ClockSkew = TimeSpan.FromSeconds(30),
        NameClaimType = "unique_name",
        RoleClaimType = "role",
    };
    o.Events = new JwtBearerEvents
    {
        // Reject tokens of disabled users or tokens issued before a password reset / role change.
        OnTokenValidated = async ctx =>
        {
            var sub = ctx.Principal?.FindFirstValue("sub");
            var stamp = ctx.Principal?.FindFirstValue(AppClaims.SecurityStamp);
            if (!Guid.TryParse(sub, out var userId)) { ctx.Fail("invalid subject"); return; }
            var sp = ctx.HttpContext.RequestServices;
            if (!await sp.GetRequiredService<UserSecurityCache>().IsValidAsync(sp.GetRequiredService<AppDbContext>(), userId, stamp, ctx.HttpContext.RequestAborted))
                ctx.Fail("session no longer valid");
        },
    };
});
builder.Services.AddAuthorization(o =>
{
    // Secure by default: every endpoint needs a signed-in user unless it opts out with [AllowAnonymous].
    o.FallbackPolicy = new AuthorizationPolicyBuilder().RequireAuthenticatedUser().Build();
});

// ---------- CORS: only the GitHub Pages origin and explicit dev origins, never "*" ----------
var allowedOrigins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? [];
if (allowedOrigins.Any(o => o.Contains('*'))) throw new InvalidOperationException("Wildcard CORS origins are not allowed.");
builder.Services.AddCors(o => o.AddDefaultPolicy(p => p
    .WithOrigins(allowedOrigins)
    .AllowCredentials()
    .WithHeaders("Authorization", "Content-Type", RequireCsrfHeaderAttribute.HeaderName)
    .WithMethods("GET", "POST", "PUT", "DELETE")
    .SetPreflightMaxAge(TimeSpan.FromHours(1))));

// ---------- Rate limiting ----------
builder.Services.AddRateLimiter(o =>
{
    o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    o.AddPolicy("auth", ctx => RateLimitPartition.GetFixedWindowLimiter(
        ctx.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 20, Window = TimeSpan.FromMinutes(1) }));
    // Speech recognition, voices and the AI tutor are heavy on a small home server: limit per user.
    o.AddPolicy("speech", ctx => RateLimitPartition.GetFixedWindowLimiter(
        ctx.User.FindFirstValue("sub") ?? ctx.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 30, Window = TimeSpan.FromMinutes(1) }));
    o.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(ctx => RateLimitPartition.GetFixedWindowLimiter(
        ctx.User.FindFirstValue("sub") ?? ctx.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 600, Window = TimeSpan.FromMinutes(1) }));
});

// ---------- Reverse proxy / tunnel support ----------
builder.Services.Configure<ForwardedHeadersOptions>(o =>
{
    o.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    // Loopback proxies (IIS, nginx, Caddy, cloudflared on the same machine) are trusted by default.
    foreach (var ip in builder.Configuration.GetSection("ForwardedHeaders:KnownProxies").Get<string[]>() ?? [])
        o.KnownProxies.Add(System.Net.IPAddress.Parse(ip));
});

var app = builder.Build();

// ---------- CLI maintenance commands ----------
if (args.Length > 0 && args[0] is "backup" or "migrate" or "import-content" or "import-freedict" or "create-user" or "reset-password")
{
    await DbInitializer.InitializeAsync(app.Services);
    if (args[0] == "import-content")
    {
        using var scope = app.Services.CreateScope();
        var r = await scope.ServiceProvider.GetRequiredService<EnglishLearning.Infrastructure.Content.ContentImporter>().ImportBundledAsync(force: true);
        Console.WriteLine($"Content imported: {r!.Added} added, {r.Updated} updated.");
        foreach (var p in r.Problems) Console.WriteLine($"  problem: {p}");
    }
    else if (args[0] == "import-freedict")
    {
        if (args.Length < 2 || !File.Exists(args[1])) { Console.Error.WriteLine("Usage: import-freedict <path to eng-hin.tei>"); Environment.ExitCode = 2; return; }
        using var scope = app.Services.CreateScope();
        await using var file = File.OpenRead(args[1]);
        var r = await scope.ServiceProvider.GetRequiredService<EnglishLearning.Infrastructure.Content.ContentImporter>().ImportFreeDictAsync(Path.GetFileName(args[1]), file, null, CancellationToken.None);
        Console.WriteLine($"FreeDict imported: {r.Added} entries.");
        foreach (var p in r.Problems) Console.WriteLine($"  note: {p}");
    }
    else if (args[0] == "backup")
    {
        using var scope = app.Services.CreateScope();
        var dir = args.Length > 1 ? args[1] : Path.Combine(app.Environment.ContentRootPath, "App_Data", "backups");
        var file = await DbInitializer.BackupAsync(scope.ServiceProvider.GetRequiredService<AppDbContext>(), dir);
        Console.WriteLine($"Backup written: {file}");
    }
    else if (args[0] == "create-user")
    {
        // Server-side account creation (needs access to the server, not the admin password). Learner roles only:
        // administrator accounts are still created only by a Super Admin in the app.
        if (args.Length < 5) { Console.Error.WriteLine("Usage: create-user <username> <display name> <Adult|Student|Parent|Child> <temporary password>"); Environment.ExitCode = 2; return; }
        using var scope = app.Services.CreateScope();
        var admin = scope.ServiceProvider.GetRequiredService<EnglishLearning.Infrastructure.Services.AdminService>();
        var (outcome, id) = await admin.CreateAsync(new EnglishLearning.Application.AdminCreateUserRequest(args[1], args[2], null, args[3], args[4], null), Guid.Empty, false,
            new EnglishLearning.Infrastructure.Services.ClientInfo("server console", "create-user"), CancellationToken.None);
        if (id is null) { Console.Error.WriteLine($"Not created: {outcome.Error}"); Environment.ExitCode = 1; return; }
        Console.WriteLine($"Created {args[1]} ({args[3]}). They must choose a new password at first sign-in.");
    }
    else if (args[0] == "reset-password")
    {
        // Server-side recovery, e.g. when the only administrator is locked out. Sets a temporary password that must be
        // changed at the next sign-in and signs the account out everywhere. Requires access to the server itself.
        if (args.Length < 3) { Console.Error.WriteLine("Usage: reset-password <username> <temporary password>"); Environment.ExitCode = 2; return; }
        using var scope = app.Services.CreateScope();
        var users = scope.ServiceProvider.GetRequiredService<Microsoft.AspNetCore.Identity.UserManager<AppUser>>();
        var user = await users.FindByNameAsync(args[1]);
        if (user is null) { Console.Error.WriteLine($"No user named {args[1]}."); Environment.ExitCode = 1; return; }
        var admin = scope.ServiceProvider.GetRequiredService<EnglishLearning.Infrastructure.Services.AdminService>();
        var outcome = await admin.ResetPasswordAsync(user.Id, args[2], Guid.Empty, true, new EnglishLearning.Infrastructure.Services.ClientInfo("server console", "reset-password"), CancellationToken.None);
        if (outcome.Error is not null) { Console.Error.WriteLine($"Not reset: {outcome.Error}"); Environment.ExitCode = 1; return; }
        Console.WriteLine($"Password reset for {args[1]}. They must choose a new password at next sign-in.");
    }
    else Console.WriteLine("Database is up to date.");
    return;
}

await DbInitializer.InitializeAsync(app.Services);

app.UseForwardedHeaders();
app.UseExceptionHandler();
if (!app.Environment.IsDevelopment())
{
    app.UseHsts();
    if (app.Configuration.GetValue("Https:Redirect", true)) app.UseHttpsRedirection();
}

app.Use(async (ctx, next) =>
{
    var h = ctx.Response.Headers;
    h.XContentTypeOptions = "nosniff";
    h.XFrameOptions = "DENY";
    h["Referrer-Policy"] = "no-referrer";
    h.ContentSecurityPolicy = "default-src 'none'; frame-ancestors 'none'";
    if (ctx.Request.Path.StartsWithSegments("/api")) h.CacheControl = "no-store";
    await next();
});

// Chrome's Private Network Access: a public site (e.g. github.io) may call an API on this machine or the home network
// only if the preflight answers "Access-Control-Allow-Private-Network: true". Granted only to allowed origins.
app.Use(async (ctx, next) =>
{
    if (HttpMethods.IsOptions(ctx.Request.Method) && ctx.Request.Headers["Access-Control-Request-Private-Network"] == "true"
        && allowedOrigins.Contains(ctx.Request.Headers.Origin.ToString(), StringComparer.OrdinalIgnoreCase))
        ctx.Response.OnStarting(() => { ctx.Response.Headers["Access-Control-Allow-Private-Network"] = "true"; return Task.CompletedTask; });
    await next();
});
app.UseCors();
app.UseAuthentication();
app.UseRateLimiter();
app.UseAuthorization();

app.MapGet("/health", async (AppDbContext db) =>
        await db.Database.CanConnectAsync() ? Results.Ok(new { status = "ok", time = DateTime.UtcNow }) : Results.StatusCode(503))
    .AllowAnonymous();
app.MapControllers();

app.Run();

public partial class Program;
