using FluentAssertions;
using HexoraITApi.Application;
using HexoraITApi.Domain.Dtos;
using HexoraITApi.Domain.Entities;
using Microsoft.AspNetCore.Http;

namespace HexoraIT.Tests.Controllers;

public class OrganizationsControllerTests : IDisposable
{
    private readonly TestFixture _fx = new();

    private OrganizationService Service()
        => new(_fx.Db, _fx.Mapper, _fx.UserContext);


    [Fact]
    public async Task GetAll_ReturnsUsersOrganizations()
    {
        _fx.SeedUserWithOrg();

        var sut = Service();

        var result = await sut.GetAllAsync(null);
        result.Value.As<List<OrganizationSummaryDto>>()
            .Should()
            .ContainSingle(organization => organization.Role == nameof(OrgRole.Owner));
    }


    [Fact]
    public async Task Create_CreatesOrganizationAndOwnerMembership()
    {
        var (user, _) = _fx.SeedUserWithOrg();

        var sut = Service();

        var result = await sut.CreateAsync(
            new CreateOrganizationDto(
                "New Org",
                "#fff",
                "NO",
                "Description"));

        result.StatusCode.Should().Be(StatusCodes.Status201Created);

        var organizations = await sut.GetAllAsync(null);
        organizations.Value.As<List<OrganizationSummaryDto>>()
            .Should()
            .ContainSingle(o => o.Name == "New Org");
    }


    [Fact]
    public async Task Update_AsOwner_ChangesOrganization()
    {
        var (_, org) = _fx.SeedUserWithOrg();

        var sut = Service();

        var result = await sut.UpdateAsync(
            org.Id,
            new UpdateOrganizationDto(
                "Updated",
                "#111",
                "UP",
                "Changed"));

        result.StatusCode.Should().Be(StatusCodes.Status204NoContent);

        var fetched = await sut.GetByIdAsync(org.Id);
        fetched.Value!.As<OrganizationDto>().Name.Should()
            .Be("Updated");
    }


    [Fact]
    public async Task Delete_AsOwner_SoftDeletesOrganization()
    {
        var (_, org) = _fx.SeedUserWithOrg();

        var sut = Service();

        var result = await sut.DeleteAsync(org.Id);

        result.StatusCode.Should().Be(StatusCodes.Status204NoContent);

        var deleted = await sut.GetDeletedAsync(null);
        deleted.Value.As<List<OrganizationSummaryDto>>()
            .Should()
            .ContainSingle(o => o.Id == org.Id);
    }


    [Fact]
    public async Task MemberCandidates_ExcludeUnavailableAccountsAndMembers()
    {
        var (_, org) = _fx.SeedUserWithOrg();
        var available = new User { Email = "staff@test.local", DisplayName = "Staff" };
        var blocked = new User { Email = "blocked@test.local", IsBlocked = true };
        _fx.Db.Users.AddRange(available, blocked,
            new User { Email = "inactive@test.local", IsActive = false },
            new User { Email = "unconfirmed@test.local", EmailConfirmed = false },
            new User { Email = "client@test.local", SystemRole = SystemRole.Client });
        await _fx.Db.SaveChangesAsync();
        var sut = Service();
        var result = await sut.GetMemberCandidatesAsync(org.Id, null);
        result.Value.Should().BeOfType<List<MemberCandidateDto>>().Which.Should().ContainSingle()
            .Which.Should().Be(new MemberCandidateDto(available.Id, available.Email, available.DisplayName));
        (await sut.InviteMemberAsync(org.Id, new(blocked.Email, OrgRole.Member))).StatusCode.Should().Be(400);
        (await sut.InviteMemberAsync(org.Id, new(available.Email, OrgRole.Member))).StatusCode.Should().Be(200);
        (await sut.GetMemberCandidatesAsync(org.Id, null)).Value.Should().BeOfType<List<MemberCandidateDto>>().Which.Should().BeEmpty();
    }

    [Fact]
    public async Task MemberCandidates_RequireMembershipManagement()
    {
        var (_, org) = _fx.SeedUserWithOrg(OrgRole.Member);
        (await Service().GetMemberCandidatesAsync(org.Id, null)).StatusCode.Should().Be(403);
    }

    [Fact]
    public async Task InviteMember_AddsExistingUser()
    {
        var (_, org) = _fx.SeedUserWithOrg();

        var invited = new User
        {
            Email = "invite@test.local",
            DisplayName = "Invited",
            PasswordHash = [1],
            PasswordSalt = [1]
        };

        _fx.Db.Users.Add(invited);
        await _fx.Db.SaveChangesAsync();

        var sut = Service();

        var result = await sut.InviteMemberAsync(
            org.Id,
            new InviteMemberDto(
                invited.Email,
                OrgRole.Admin));

        result.StatusCode.Should().Be(StatusCodes.Status200OK);

        var membership = _fx.Db.UserOrganizations
            .FirstOrDefault(x =>
                x.OrganizationId == org.Id &&
                x.UserId == invited.Id);

        membership.Should()
            .NotBeNull();

        membership!.Role.Should()
            .Be(OrgRole.Admin);
    }


    [Fact]
    public async Task InviteMember_OwnerRole_ReturnsBadRequest()
    {
        var (_, org) = _fx.SeedUserWithOrg();

        var sut = Service();

        var result = await sut.InviteMemberAsync(
            org.Id,
            new InviteMemberDto(
                "someone@test.local",
                OrgRole.Owner));

        result.StatusCode.Should().Be(StatusCodes.Status400BadRequest);
    }


    [Fact]
    public async Task RemoveMember_RemovesNonOwnerMember()
    {
        var (_, org) = _fx.SeedUserWithOrg();

        var member = new User
        {
            Email = "member@test.local",
            DisplayName = "Member",
            PasswordHash = [1],
            PasswordSalt = [1]
        };

        _fx.Db.Users.Add(member);

        _fx.Db.UserOrganizations.Add(
            new UserOrganization
            {
                UserId = member.Id,
                OrganizationId = org.Id,
                Role = OrgRole.Member
            });

        await _fx.Db.SaveChangesAsync();

        var sut = Service();

        var result = await sut.RemoveMemberAsync(
            org.Id,
            member.Id);

        result.StatusCode.Should().Be(StatusCodes.Status204NoContent);

        _fx.Db.UserOrganizations
            .Any(x =>
                x.UserId == member.Id &&
                x.OrganizationId == org.Id)
            .Should()
            .BeFalse();
    }


    [Fact]
    public async Task Restore_DeletedOrganization_RestoresIt()
    {
        var (_, org) = _fx.SeedUserWithOrg();

        var sut = Service();

        await sut.DeleteAsync(org.Id);

        var result = await sut.RestoreAsync(org.Id);

        result.StatusCode.Should().Be(StatusCodes.Status204NoContent);

        var fetched = await sut.GetByIdAsync(org.Id);
        fetched.Value.Should()
            .NotBeNull();
    }


    public void Dispose()
        => _fx.Dispose();
}
