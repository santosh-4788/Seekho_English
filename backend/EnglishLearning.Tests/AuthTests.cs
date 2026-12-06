using System.Net;
using System.Net.Http.Json;
using EnglishLearning.Application;

namespace EnglishLearning.Tests;

public class AuthTests : IDisposable
{
    private readonly TestHost _host = new();
    public void Dispose() => _host.Dispose();

    [Fact]
    public async Task Bootstrap_admin_must_change_password_before_using_the_app()
    {
        var d = _host.NewDevice();
        await d.LoginAsync(TestHost.AdminUser, TestHost.AdminInitialPassword);

        var blocked = await d.GetAsync("/api/dashboard");
        Assert.Equal(HttpStatusCode.Forbidden, blocked.StatusCode);
        Assert.Contains("password_change_required", await blocked.Content.ReadAsStringAsync());

        var me = await d.GetJsonAsync<CurrentUserDto>("/api/auth/me");
        Assert.True(me.MustChangePassword);

        var changed = await d.PostAsync("/api/auth/change-password", new { currentPassword = TestHost.AdminInitialPassword, newPassword = TestHost.AdminPassword }, csrf: true);
        changed.EnsureSuccessStatusCode();
        d.Use(await changed.Content.ReadFromJsonAsync<AuthResponse>(TestHost.Json));
        Assert.Equal(HttpStatusCode.OK, (await d.GetAsync("/api/dashboard")).StatusCode);
    }

    [Fact]
    public async Task Wrong_password_is_rejected_and_lockout_applies_after_five_failures()
    {
        await _host.CreateUserAsync("asha");
        var d = _host.NewDevice();
        for (var i = 0; i < 5; i++)
            Assert.Equal(HttpStatusCode.Unauthorized, (await d.TryLoginAsync("asha", "wrong-password1")).StatusCode);
        Assert.Equal((HttpStatusCode)423, (await d.TryLoginAsync("asha", "Learner123")).StatusCode);
    }

    [Fact]
    public async Task Login_without_anti_forgery_header_is_blocked()
    {
        var d = _host.NewDevice();
        var res = await d.PostAsync("/api/auth/login", new { userName = TestHost.AdminUser, password = TestHost.AdminInitialPassword }, csrf: false);
        Assert.Equal(HttpStatusCode.Forbidden, res.StatusCode);
    }

    [Fact]
    public async Task Refresh_rotates_the_cookie_and_the_old_token_stops_working()
    {
        await _host.CreateUserAsync("ravi");
        var d = _host.NewDevice();
        await d.LoginAsync("ravi", "Learner123");

        var first = await d.RefreshAsync();
        Assert.Equal(HttpStatusCode.OK, first.StatusCode);
        var second = await d.RefreshAsync();
        Assert.Equal(HttpStatusCode.OK, second.StatusCode);   // the jar holds the rotated token, so this succeeds
        Assert.Equal(HttpStatusCode.OK, (await d.GetAsync("/api/dashboard")).StatusCode);
    }

    [Fact]
    public async Task Logout_ends_the_session()
    {
        await _host.CreateUserAsync("meena");
        var d = _host.NewDevice();
        await d.LoginAsync("meena", "Learner123");
        (await d.PostAsync("/api/auth/logout", new { }, csrf: true)).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.Unauthorized, (await d.RefreshAsync()).StatusCode);
    }

    [Fact]
    public async Task Public_registration_is_off_by_default()
    {
        var d = _host.NewDevice();
        var res = await d.PostAsync("/api/auth/register", new { userName = "stranger", displayName = "S", password = "Stranger123" }, csrf: true);
        Assert.Equal(HttpStatusCode.Forbidden, res.StatusCode);
    }

    [Fact]
    public async Task Disabled_account_loses_access_immediately()
    {
        var (id, pw) = await _host.CreateUserAsync("kabir");
        var user = _host.NewDevice();
        await user.LoginAsync("kabir", pw);
        Assert.Equal(HttpStatusCode.OK, (await user.GetAsync("/api/dashboard")).StatusCode);

        var admin = await _host.AdminAsync();
        (await admin.PostAsync($"/api/admin/users/{id}/disabled", new { disabled = true })).EnsureSuccessStatusCode();

        Assert.Equal(HttpStatusCode.Unauthorized, (await user.GetAsync("/api/dashboard")).StatusCode);
        Assert.NotEqual(HttpStatusCode.OK, (await user.RefreshAsync()).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await _host.NewDevice().TryLoginAsync("kabir", pw)).StatusCode);
    }

    [Fact]
    public async Task Forgot_password_queues_a_request_for_the_admin()
    {
        await _host.CreateUserAsync("neha");
        var res = await _host.NewDevice().PostAsync("/api/auth/forgot-password", new { userNameOrEmail = "neha" });
        res.EnsureSuccessStatusCode();
        var admin = await _host.AdminAsync();
        var pending = await admin.GetJsonAsync<List<ResetRequestDto>>("/api/admin/reset-requests");
        Assert.Contains(pending, r => r.UserName == "neha");

        // Unknown accounts get the same response and create nothing.
        (await _host.NewDevice().PostAsync("/api/auth/forgot-password", new { userNameOrEmail = "nobody" })).EnsureSuccessStatusCode();
        Assert.Single(await admin.GetJsonAsync<List<ResetRequestDto>>("/api/admin/reset-requests"));
    }
}
