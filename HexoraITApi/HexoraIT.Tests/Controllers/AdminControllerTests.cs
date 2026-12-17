using FluentAssertions;
using HexoraITApi.Application;
using HexoraITApi.Domain.Dtos;
using HexoraITApi.Domain.Entities;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging.Abstractions;

namespace HexoraIT.Tests.Controllers;

public sealed class AdminControllerTests : IDisposable
{
    private readonly TestFixture _fixture = new();

    [Fact]
    public async Task EditPendingAccount_ReplacesConfirmationOnlyIfDeliverySucceeds()
    {
        var (user, _) = _fixture.SeedUserWithOrg();
        user.EmailConfirmed = false;
        var original = user.Email;
        var old = new AccountActionToken { UserId = user.Id, Purpose = "confirm_email", TokenHash = [2] };
        _fixture.Db.AccountActionTokens.Add(old);
        await _fixture.Db.SaveChangesAsync();
        var sender = new Fakes.FakeEmailSender { Succeeds = false };
        var service = new AdminUserService(_fixture.Db, new Pbkdf2PasswordHasher(),
            new SecurityAuditLogger(NullLoggerFactory.Instance, new HttpContextAccessor()), _fixture.IdProvider, sender,
            Microsoft.Extensions.Options.Options.Create(new HexoraITApi.Domain.AppSettings { PublicUrl = "https://example.test" }));
        var change = new AdminUpdateUserDto("corrected@test.local", "Name");
        (await service.UpdateUserAsync(user.Id, change)).StatusCode.Should().Be(503);
        user.Email.Should().Be(original);
        old.UsedAt.Should().BeNull();
        sender.Succeeds = true;
        (await service.UpdateUserAsync(user.Id, change)).StatusCode.Should().Be(200);
        old.UsedAt.Should().NotBeNull();
        user.EmailConfirmed.Should().BeFalse();
        sender.Messages.Last().Recipient.Should().Be(change.Email);
        _fixture.Db.AccountActionTokens.Count(t => t.UserId == user.Id && t.UsedAt == null).Should().Be(1);
    }

    [Fact]
    public async Task EditUser_PreservesRoleAndInvalidatesSessionsAndLinksOnlyWhenEmailChanges()
    {
        var (user, _) = _fixture.SeedUserWithOrg();
        var stamp = user.SecurityStamp;
        var role = user.SystemRole;
        var action = new AccountActionToken { UserId = user.Id, Purpose = "reset_password", TokenHash = [1] };
        _fixture.Db.AccountActionTokens.Add(action);
        _fixture.Db.Users.Add(new User { Email = "taken@test.local" });
        await _fixture.Db.SaveChangesAsync();
        var service = Service(new Pbkdf2PasswordHasher());
        (await service.UpdateUserAsync(user.Id, new("TAKEN@test.local", "Conflict"))).StatusCode.Should().Be(409);
        (await service.UpdateUserAsync(user.Id, new(user.Email, "  "))).StatusCode.Should().Be(400);
        (await service.UpdateUserAsync(user.Id, new(user.Email, " New name "))).StatusCode.Should().Be(200);
        user.DisplayName.Should().Be("New name");
        user.SecurityStamp.Should().Be(stamp);
        action.UsedAt.Should().BeNull();
        (await service.UpdateUserAsync(user.Id, new("New@Test.local", "New name"))).StatusCode.Should().Be(200);
        user.Email.Should().Be("new@test.local");
        user.SystemRole.Should().Be(role);
        user.SecurityStamp.Should().NotBe(stamp);
        action.UsedAt.Should().NotBeNull();
    }

    [Fact]
    public async Task SecuritySensitiveAccountChanges_RotateSecurityStamp()
    {
        var hasher = new Pbkdf2PasswordHasher();
        var (hash, salt) = hasher.Hash("initial-password");
        var user = new User
        {
            Email = "managed-user@test.local",
            DisplayName = "Managed User",
            PasswordHash = hash,
            PasswordSalt = salt
        };
        _fixture.Db.Users.Add(user);
        await _fixture.Db.SaveChangesAsync();

        var service = new AdminUserService(_fixture.Db, hasher,
            new SecurityAuditLogger(NullLoggerFactory.Instance, new HttpContextAccessor()), _fixture.IdProvider);
        var initialStamp = user.SecurityStamp;

        (await service.SetBlockedAsync(user.Id, true)).StatusCode.Should().Be(StatusCodes.Status204NoContent);
        var blockedStamp = user.SecurityStamp;
        blockedStamp.Should().NotBe(initialStamp);

        (await service.SetRoleAsync(user.Id, new UpdateUserRoleDto(nameof(SystemRole.Admin))))
            .StatusCode.Should().Be(StatusCodes.Status204NoContent);
        var roleStamp = user.SecurityStamp;
        roleStamp.Should().NotBe(blockedStamp);

        (await service.ResetPasswordAsync(user.Id, new AdminResetPasswordDto("replacement-password")))
            .StatusCode.Should().Be(StatusCodes.Status204NoContent);
        user.SecurityStamp.Should().NotBe(roleStamp);
    }

    [Fact]
    public async Task LastAdministrator_CannotBeBlockedOrDemoted()
    {
        var admin = new User { Email = "last-admin@test.local", DisplayName = "Admin", PasswordHash = [1], PasswordSalt = [1], SystemRole = SystemRole.Admin };
        _fixture.Db.Users.AddRange(admin,
            new User { Email = "blocked@test.local", DisplayName = "Blocked", PasswordHash = [1], PasswordSalt = [1], SystemRole = SystemRole.Admin, IsBlocked = true },
            new User { Email = "inactive@test.local", DisplayName = "Inactive", PasswordHash = [1], PasswordSalt = [1], SystemRole = SystemRole.Admin, IsActive = false });
        await _fixture.Db.SaveChangesAsync();
        var service = Service(new Pbkdf2PasswordHasher());

        (await service.SetBlockedAsync(admin.Id, true)).StatusCode.Should().Be(StatusCodes.Status400BadRequest);
        (await service.SetRoleAsync(admin.Id, new(nameof(SystemRole.User)))).StatusCode.Should().Be(StatusCodes.Status400BadRequest);
        admin.IsBlocked.Should().BeFalse();
        admin.SystemRole.Should().Be(SystemRole.Admin);
    }

    [Fact]
    public async Task CreateUser_RejectsShortPasswordClientRoleAndDuplicateEmail()
    {
        var service = Service(new Pbkdf2PasswordHasher());
        (await service.CreateUserAsync(new("user@test.local", "User", "too-short", nameof(SystemRole.User)))).StatusCode.Should().Be(StatusCodes.Status400BadRequest);
        (await service.CreateUserAsync(new("client@test.local", "Client", "valid-password-123", nameof(SystemRole.Client)))).StatusCode.Should().Be(StatusCodes.Status400BadRequest);
        (await service.CreateUserAsync(new("user@test.local", "User", "valid-password-123", nameof(SystemRole.User)))).StatusCode.Should().Be(StatusCodes.Status200OK);
        (await service.CreateUserAsync(new("USER@test.local", "Other", "valid-password-123", nameof(SystemRole.User)))).StatusCode.Should().Be(StatusCodes.Status400BadRequest);
    }

    [Fact]
    public async Task GetUsers_ConvertsSystemRoleAfterDatabaseQuery()
    {
        _fixture.Db.Users.Add(new User
        {
            Email = "listed-admin@test.local",
            DisplayName = "Listed Admin",
            PasswordHash = [1],
            PasswordSalt = [1],
            SystemRole = SystemRole.Admin
        });
        await _fixture.Db.SaveChangesAsync();

        var result = await Service(new Pbkdf2PasswordHasher()).GetUsersAsync(null);

        result.StatusCode.Should().Be(StatusCodes.Status200OK);
        result.Value.Should().BeOfType<List<AdminUserDto>>().Subject
            .Should().ContainSingle(user => user.SystemRole == nameof(SystemRole.Admin));
    }

    private AdminUserService Service(IPasswordHasher hasher) => new(
        _fixture.Db, hasher,
        new SecurityAuditLogger(NullLoggerFactory.Instance, new HttpContextAccessor()), _fixture.IdProvider);

    public void Dispose() => _fixture.Dispose();
}
