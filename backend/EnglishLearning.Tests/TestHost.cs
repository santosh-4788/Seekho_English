using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using EnglishLearning.Application;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;

namespace EnglishLearning.Tests;

/// <summary>Runs the real API against a throw-away SQLite file.</summary>
public sealed class TestHost(Action<IWebHostBuilder>? configure = null) : WebApplicationFactory<Program>
{
    public const string AdminUser = "root";
    public const string AdminInitialPassword = "Initial123";
    public const string AdminPassword = "RootPass123";
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "el-tests-" + Guid.NewGuid().ToString("N"));

    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { Converters = { new JsonStringEnumConverter() } };

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.UseSetting("ConnectionStrings:Default", $"Data Source={Path.Combine(_dir, "test.db")};Pooling=False");
        builder.UseSetting("Jwt:SigningKey", "test-signing-key-test-signing-key-0123456789");
        builder.UseSetting("Cors:AllowedOrigins:0", "https://example.github.io");
        builder.UseSetting("Bootstrap:SuperAdminUserName", AdminUser);
        builder.UseSetting("Bootstrap:SuperAdminPassword", AdminInitialPassword);
        builder.UseSetting("Storage:AvatarPath", Path.Combine(_dir, "avatars"));
        builder.UseSetting("Https:Redirect", "false");
        builder.UseSetting("News:AutoRefresh", "false");
        configure?.Invoke(builder);
    }

    /// <summary>A separate "device": its own cookie jar and its own in-memory access token.</summary>
    public Device NewDevice() => new(CreateClient(new WebApplicationFactoryClientOptions
    {
        BaseAddress = new Uri("https://localhost"), HandleCookies = true, AllowAutoRedirect = false,
    }));

    private bool _adminReady;
    public async Task<Device> AdminAsync()
    {
        var d = NewDevice();
        if (!_adminReady)
        {
            await d.LoginAsync(AdminUser, AdminInitialPassword);
            (await d.PostAsync("/api/auth/change-password", new { currentPassword = AdminInitialPassword, newPassword = AdminPassword }, csrf: true)).EnsureSuccessStatusCode();
            _adminReady = true;
            d = NewDevice();
        }
        await d.LoginAsync(AdminUser, AdminPassword);
        return d;
    }

    /// <summary>Admin creates an account; the user then sets their own password.</summary>
    public async Task<(Guid Id, string Password)> CreateUserAsync(string userName, string role = "Adult")
    {
        var admin = await AdminAsync();
        var res = await admin.PostAsync("/api/admin/users", new { userName, displayName = userName, role, temporaryPassword = "Temp12345" });
        res.EnsureSuccessStatusCode();
        var id = (await res.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
        var d = NewDevice();
        await d.LoginAsync(userName, "Temp12345");
        (await d.PostAsync("/api/auth/change-password", new { currentPassword = "Temp12345", newPassword = "Learner123" }, csrf: true)).EnsureSuccessStatusCode();
        return (id, "Learner123");
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        try { Directory.Delete(_dir, true); } catch { /* best effort */ }
    }
}

public sealed class Device(HttpClient http)
{
    public HttpClient Http { get; } = http;
    public string? AccessToken { get; private set; }

    public async Task<HttpResponseMessage> TryLoginAsync(string user, string password)
    {
        var res = await PostAsync("/api/auth/login", new { userName = user, password }, csrf: true);
        if (res.IsSuccessStatusCode) Use(await res.Content.ReadFromJsonAsync<AuthResponse>(TestHost.Json));
        return res;
    }

    public async Task LoginAsync(string user, string password)
    {
        var res = await TryLoginAsync(user, password);
        Assert.True(res.IsSuccessStatusCode, $"login failed: {res.StatusCode} {await res.Content.ReadAsStringAsync()}");
    }

    public async Task<HttpResponseMessage> RefreshAsync()
    {
        var res = await PostAsync("/api/auth/refresh", new { }, csrf: true);
        if (res.IsSuccessStatusCode) Use(await res.Content.ReadFromJsonAsync<AuthResponse>(TestHost.Json));
        return res;
    }

    public void Use(AuthResponse? auth)
    {
        AccessToken = auth?.AccessToken;
        Http.DefaultRequestHeaders.Authorization = AccessToken is null ? null : new AuthenticationHeaderValue("Bearer", AccessToken);
    }

    public Task<HttpResponseMessage> PostAsync(string url, object body, bool csrf = false)
    {
        var req = new HttpRequestMessage(HttpMethod.Post, url) { Content = JsonContent.Create(body, options: TestHost.Json) };
        if (csrf) req.Headers.Add("X-Requested-With", "EnglishLearningPortal");
        return Http.SendAsync(req);
    }

    public Task<HttpResponseMessage> PutAsync(string url, object body) => Http.PutAsJsonAsync(url, body, TestHost.Json);
    public Task<HttpResponseMessage> GetAsync(string url) => Http.GetAsync(url);

    public async Task<T> GetJsonAsync<T>(string url)
    {
        var res = await Http.GetAsync(url);
        Assert.True(res.IsSuccessStatusCode, $"GET {url}: {res.StatusCode} {await res.Content.ReadAsStringAsync()}");
        return (await res.Content.ReadFromJsonAsync<T>(TestHost.Json))!;
    }

    public async Task<SyncPushResponse> PushAsync(params object[] ops)
    {
        var res = await PostAsync("/api/sync/push", new { operations = ops });
        Assert.True(res.IsSuccessStatusCode, $"push: {res.StatusCode} {await res.Content.ReadAsStringAsync()}");
        return (await res.Content.ReadFromJsonAsync<SyncPushResponse>(TestHost.Json))!;
    }

    public static object VocabUpsert(Guid id, string term, int baseVersion, DateTime clientTime, Guid? opId = null, string? hindi = null, bool fav = false) => new
    {
        operationId = opId ?? Guid.NewGuid(), type = "vocab.upsert", clientTime,
        payload = new { id, term, hindiMeaning = hindi, collection = "Daily English", kind = "word", isFavourite = fav, baseVersion },
    };
}
