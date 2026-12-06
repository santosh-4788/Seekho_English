using System.Net;
using EnglishLearning.Application;

namespace EnglishLearning.Tests;

public class AdminTests : IDisposable
{
    private readonly TestHost _host = new();
    public void Dispose() => _host.Dispose();

    [Fact]
    public async Task Learners_cannot_reach_admin_endpoints()
    {
        await _host.CreateUserAsync("learner");
        var d = _host.NewDevice();
        await d.LoginAsync("learner", "Learner123");
        Assert.Equal(HttpStatusCode.Forbidden, (await d.GetAsync("/api/admin/users")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await _host.NewDevice().GetAsync("/api/admin/users")).StatusCode);
    }

    [Fact]
    public async Task Admin_cannot_create_super_admin_but_super_admin_can()
    {
        await _host.CreateUserAsync("helper", "Admin");
        var helper = _host.NewDevice();
        await helper.LoginAsync("helper", "Learner123");
        var res = await helper.PostAsync("/api/admin/users", new { userName = "boss2", displayName = "Boss", role = "SuperAdmin", temporaryPassword = "Temp12345" });
        Assert.Equal(HttpStatusCode.Forbidden, res.StatusCode);

        var root = await _host.AdminAsync();
        var ok = await root.PostAsync("/api/admin/users", new { userName = "boss2", displayName = "Boss", role = "SuperAdmin", temporaryPassword = "Temp12345" });
        Assert.Equal(HttpStatusCode.OK, ok.StatusCode);
    }

    [Fact]
    public async Task Reset_password_forces_change_and_signs_out_other_devices()
    {
        var (id, pw) = await _host.CreateUserAsync("pooja");
        var phone = _host.NewDevice();
        await phone.LoginAsync("pooja", pw);

        var admin = await _host.AdminAsync();
        (await admin.PostAsync($"/api/admin/users/{id}/reset-password", new { temporaryPassword = "Reset12345" })).EnsureSuccessStatusCode();

        Assert.Equal(HttpStatusCode.Unauthorized, (await phone.RefreshAsync()).StatusCode);
        var laptop = _host.NewDevice();
        await laptop.LoginAsync("pooja", "Reset12345");
        Assert.True((await laptop.GetJsonAsync<CurrentUserDto>("/api/auth/me")).MustChangePassword);
    }

    [Fact]
    public async Task Child_accounts_never_store_email_and_parent_sees_only_linked_children()
    {
        var admin = await _host.AdminAsync();
        (await admin.PostAsync("/api/admin/users", new { userName = "kid1", displayName = "Kid", email = "kid@example.com", role = "Child", temporaryPassword = "Temp12345", ageGroup = "Age4To7" })).EnsureSuccessStatusCode();
        var (parentId, _) = await _host.CreateUserAsync("mom", "Parent");
        await _host.CreateUserAsync("otherkid", "Child");

        var users = await admin.GetJsonAsync<List<AdminUserDto>>("/api/admin/users");
        var kid = users.Single(u => u.UserName == "kid1");
        Assert.Null(kid.Email);

        (await admin.PostAsync("/api/admin/parent-links", new { parentUserId = parentId, childUserId = kid.Id })).EnsureSuccessStatusCode();
        var mom = _host.NewDevice();
        await mom.LoginAsync("mom", "Learner123");
        var children = await mom.GetJsonAsync<List<ChildSummaryDto>>("/api/parent/children");
        Assert.Equal("Kid", Assert.Single(children).DisplayName);
    }

    [Fact]
    public async Task Max_users_cap_is_enforced()
    {
        var admin = await _host.AdminAsync();
        (await admin.PutAsync("/api/admin/settings", new { publicRegistrationEnabled = false, maxUsers = 2 })).EnsureSuccessStatusCode();
        await _host.CreateUserAsync("second");
        var res = await admin.PostAsync("/api/admin/users", new { userName = "third", displayName = "T", role = "Adult", temporaryPassword = "Temp12345" });
        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
    }
}
