using System.Net;
using System.Text.Json;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using FluentAssertions;
using HexoraITApi.Application;
using HexoraITApi.Domain.Dtos;
using HexoraITApi.Domain.Entities;
using HexoraITApi.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace HexoraIT.Tests.Integration;

public class RackPatchCordTests
{
    [Fact]
    public async Task TransferKeepsPanelAndDeviceCablesAndChecksBothRacks()
    {
        using var factory = new SecurityWebApplicationFactory();
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await db.Database.EnsureCreatedAsync();
        var org = new Organization { Name = "Equipment" };
        var owner = new User { Email = "owner@asset.test" };
        var reader = new User { Email = "reader@asset.test" };
        var outsider = new User { Email = "other@asset.test" };
        var asset = new Asset { OrganizationId = org.Id, Name = "Switch", Type = AssetType.Switch };
        var rack = new Asset { OrganizationId = org.Id, Name = "Rack", Type = AssetType.Rack, RackUnits = 12 };

        var ports = Enumerable.Repeat(new DevicePort("", false), 24).ToList();
        ports[0] = new DevicePort("Manual", true);
        var panel = new RackPanel(Guid.NewGuid(), "Panel", 1, 1, ports);
        var spare = panel with { Id = Guid.NewGuid(), FirstUnit = 4 };
        rack.Panels = [panel, spare];
        asset.Ports = ports;
        var other = new Asset { OrganizationId = org.Id, Name = "Second", Type = AssetType.Switch, Ports = ports };
        AssetRelation Mount(Asset a, int u) => new() { OrganizationId = org.Id, SourceId = rack.Id, TargetId = a.Id,
            Kind = "rackMount", FirstUnit = u, Height = 1, Face = "both" };
        var first = Mount(asset, 2);
        var second = Mount(other, 3);
        var remote = new Asset { OrganizationId = org.Id, Name = "Rack B", Type = AssetType.Rack, RackUnits = 12, RackSet = "Row", RackPosition = 2 };
        var server = new Asset { OrganizationId = org.Id, Name = "NAS", Type = AssetType.Server, Ports = ports };
        rack.RackSet = "Row";
        db.AddRange(other, first, second, remote, server);
        db.AddRange(org, owner, reader, outsider, asset, rack);
        db.UserOrganizations.Add(new() { UserId = owner.Id, OrganizationId = org.Id, Role = OrgRole.Owner });
        db.UserOrganizations.Add(new() { UserId = reader.Id, OrganizationId = org.Id, Role = OrgRole.ReadOnly });
        await db.SaveChangesAsync();
        using var client = factory.CreateClient();
        var jwt = scope.ServiceProvider.GetRequiredService<IJwtTokenService>();
        void Login(User u) => client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer",
            jwt.CreateToken(u.Id, u.Email, u.SystemRole, u.SecurityStamp));

        var move = $"/api/assets/{rack.Id}/relations/{first.Id}/position";
        var toRemote = new MountPosition(5, 1, remote.Id);
        var hierarchy = $"/api/assets/hierarchy?organizationId={org.Id}";
        Login(outsider);
        (await client.GetAsync(hierarchy)).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        Login(reader);
        (await client.GetFromJsonAsync<List<AssetHierarchyLink>>(hierarchy)).Should().BeEquivalentTo(
            new[] { new AssetHierarchyLink(rack.Id, asset.Id, "rackMount"), new AssetHierarchyLink(rack.Id, other.Id, "rackMount") });
        (await client.PutAsJsonAsync(move, toRemote)).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        Login(owner);
        var url = $"/api/assets/{asset.Id}/wiring";
        var legacy = $"/api/assets/{rack.Id}/relations/{first.Id}/patch-cord?disconnect=false";
        (await client.PutAsJsonAsync(legacy, new PatchCord(panel.Id, 3, 10, 1))).EnsureSuccessStatusCode();
        (await client.PutAsJsonAsync(url, new NetworkCable(server.Id, null, 2, asset.Id, 9, 3))).EnsureSuccessStatusCode();
        var hardware = $"/api/assets/{rack.Id}/hardware";
        var tray = new RackPanel(Guid.NewGuid(), "Cable manager", 6, 1, [], Organizer: true);
        HardwareInput WithTray(RackPanel p) => new(1, false, [], [panel, spare, p]);
        (await client.PutAsJsonAsync(hardware, WithTray(tray with { Height = 2 }))).StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await client.PutAsJsonAsync(hardware, WithTray(tray with { FirstUnit = 2 }))).StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await client.PutAsJsonAsync(hardware, WithTray(tray))).EnsureSuccessStatusCode();
        var rackInfo = await client.GetFromJsonAsync<JsonElement>($"/api/assets/{rack.Id}");
        var trayId = rackInfo.GetProperty("panels")[2].GetProperty("id").GetGuid();
        var route = new CableRoute(new NetworkCable(rack.Id, panel.Id, 3, asset.Id, 10, 1), rack.Id, trayId);
        Login(reader);
        (await client.PutAsJsonAsync(url + "/route", route)).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        Login(owner);
        (await client.PutAsJsonAsync(url + "/route", route with { OrganizerId = panel.Id })).StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await client.PutAsJsonAsync(url + "/route", route)).EnsureSuccessStatusCode();
        (await client.PutAsJsonAsync(move, toRemote)).EnsureSuccessStatusCode();
        var graph = (await client.GetFromJsonAsync<WiringDto>(url))!;
        graph.Mounts.Single(m => m.Id == first.Id).SourceId.Should().Be(remote.Id);
        graph.Cables.Single(c => c.PanelId == panel.Id).SourceId.Should().Be(rack.Id);
        var movePanel = $"/api/assets/{rack.Id}/relations/{panel.Id}/position";
        (await client.PutAsJsonAsync(movePanel, toRemote with { Panel = true })).StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await client.PutAsJsonAsync(movePanel, new MountPosition(6, 1, remote.Id, true))).EnsureSuccessStatusCode();
        graph = (await client.GetFromJsonAsync<WiringDto>(url))!;
        graph.Cables.Should().HaveCount(2);
        var cord = graph.Cables.Single(c => c.PanelId == panel.Id);
        cord.Should().Be(new NetworkCable(remote.Id, panel.Id, 3, asset.Id, 10, 1, cord.Id, trayId));
        (await client.PutAsJsonAsync(url + "/route", new CableRoute(cord, null, null))).EnsureSuccessStatusCode();
        (await client.GetFromJsonAsync<WiringDto>(url))!.Cables.Single(c => c.Id == cord.Id).OrganizerId.Should().BeNull();
        (await client.PutAsJsonAsync(url, cord)).EnsureSuccessStatusCode();
    }

    [Fact]
    public async Task DirectConnectionsRespectPermissionsAndSharePortReservations()
    {
        using var factory = new SecurityWebApplicationFactory();
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await db.Database.EnsureCreatedAsync();
        var org = new Organization { Name = "Equipment" };
        var owner = new User { Email = "owner@asset.test" };
        var reader = new User { Email = "reader@asset.test" };
        var outsider = new User { Email = "other@asset.test" };
        var asset = new Asset { OrganizationId = org.Id, Name = "Switch", Type = AssetType.Switch };
        var rack = new Asset { OrganizationId = org.Id, Name = "Rack", Type = AssetType.Rack, RackUnits = 12 };

        var ports = Enumerable.Repeat(new DevicePort("", false), 24).ToList();
        ports[0] = new DevicePort("Manual", true);
        var panel = new RackPanel(Guid.NewGuid(), "Panel", 1, 1, ports);
        var spare = panel with { Id = Guid.NewGuid(), FirstUnit = 4 };
        rack.Panels = [panel, spare];
        asset.Ports = ports;
        var other = new Asset { OrganizationId = org.Id, Name = "Second", Type = AssetType.Switch, Ports = ports };
        AssetRelation Mount(Asset a, int u) => new() { OrganizationId = org.Id, SourceId = rack.Id, TargetId = a.Id,
            Kind = "rackMount", FirstUnit = u, Height = 1, Face = "both" };
        var first = Mount(asset, 2);
        var second = Mount(other, 3);
        var remote = new Asset { OrganizationId = org.Id, Name = "Rack B", Type = AssetType.Rack, RackUnits = 12, Panels = [panel], RackSet = "Row", RackPosition = 2 };
        var server = new Asset { OrganizationId = org.Id, Name = "NAS", Type = AssetType.Server, Ports = ports };
        db.AddRange(other, first, second, remote, server);
        db.AddRange(org, owner, reader, outsider, asset, rack);
        db.UserOrganizations.Add(new() { UserId = owner.Id, OrganizationId = org.Id, Role = OrgRole.Owner });
        db.UserOrganizations.Add(new() { UserId = reader.Id, OrganizationId = org.Id, Role = OrgRole.ReadOnly });
        await db.SaveChangesAsync();
        using var client = factory.CreateClient();
        var jwt = scope.ServiceProvider.GetRequiredService<IJwtTokenService>();
        void Login(User u) => client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer",
            jwt.CreateToken(u.Id, u.Email, u.SystemRole, u.SecurityStamp));

        var url = $"/api/assets/{asset.Id}/wiring";
        var wire = new NetworkCable(server.Id, null, 2, asset.Id, 9, 3);
        Login(outsider);
        (await client.GetAsync(url)).StatusCode.Should().Be(HttpStatusCode.NotFound);
        Login(reader);
        (await client.PutAsJsonAsync(url, wire)).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        Login(owner);
        (await client.PutAsJsonAsync(url, wire with { SourcePort = 25 })).StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await client.PutAsJsonAsync(url, wire)).EnsureSuccessStatusCode();
        (await client.PutAsJsonAsync(url, wire with { SwitchPort = 8 })).StatusCode.Should().Be(HttpStatusCode.Conflict);
        var legacy = $"/api/assets/{rack.Id}/relations/{first.Id}/patch-cord?disconnect=false";
        (await client.PutAsJsonAsync(legacy, new PatchCord(panel.Id, 3, 9, 1))).StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await client.PutAsJsonAsync(legacy, new PatchCord(panel.Id, 3, 10, 1))).EnsureSuccessStatusCode();
        var cross = new NetworkCable(remote.Id, panel.Id, 3, asset.Id, 10, 4);
        (await client.PutAsJsonAsync(url, cross)).StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await client.PutAsJsonAsync(url, cross with { SwitchPort = 11 })).EnsureSuccessStatusCode();
        var graph = await client.GetFromJsonAsync<WiringDto>(url);
        graph!.Cables.Should().HaveCount(2);
        var hardware = $"/api/assets/{server.Id}/hardware";
        var resize = new HardwareInput(1, false, [], [], true);
        (await client.PutAsJsonAsync(hardware, resize)).StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await client.PutAsJsonAsync(hardware, resize with { Ports = [new("A", false), new("NIC", false)] })).EnsureSuccessStatusCode();
        var info = await client.GetFromJsonAsync<JsonElement>($"/api/assets/{server.Id}");
        info.GetProperty("ports")[1].GetProperty("connected").GetBoolean().Should().BeTrue();
        (await client.PutAsJsonAsync(url, graph.Cables.Single(c => c.PanelId != null))).EnsureSuccessStatusCode();
        (await client.PutAsJsonAsync($"/api/assets/{rack.Id}/disconnect-ports",
            new DisconnectPortsInput(null, first.Id, 1, 4, 2))).EnsureSuccessStatusCode();
        (await client.GetFromJsonAsync<WiringDto>(url))!.Cables.Should().BeEmpty();
        var stored = await db.Assets.IgnoreQueryFilters().AsNoTracking().SingleAsync(a => a.Id == server.Id);
        stored.Ports[1].Should().Be(new DevicePort("NIC", false));
    }

    [Fact]
    public async Task DisconnectAllOnlyClearsTheSelectedPanelOrSwitch()
    {
        using var factory = new SecurityWebApplicationFactory();
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await db.Database.EnsureCreatedAsync();
        var org = new Organization { Name = "Equipment" };
        var owner = new User { Email = "owner@asset.test" };
        var reader = new User { Email = "reader@asset.test" };
        var outsider = new User { Email = "other@asset.test" };
        var asset = new Asset { OrganizationId = org.Id, Name = "Switch", Type = AssetType.Switch };
        var rack = new Asset { OrganizationId = org.Id, Name = "Rack", Type = AssetType.Rack, RackUnits = 12 };

        var ports = Enumerable.Repeat(new DevicePort("", false), 24).ToList();
        ports[0] = new DevicePort("Manual", true);
        var panel = new RackPanel(Guid.NewGuid(), "Panel", 1, 1, ports);
        var spare = panel with { Id = Guid.NewGuid(), FirstUnit = 4 };
        rack.Panels = [panel, spare];
        asset.Ports = ports;
        var other = new Asset { OrganizationId = org.Id, Name = "Second", Type = AssetType.Switch, Ports = ports };
        AssetRelation Mount(Asset a, int u) => new() { OrganizationId = org.Id, SourceId = rack.Id, TargetId = a.Id,
            Kind = "rackMount", FirstUnit = u, Height = 1, Face = "both" };
        var first = Mount(asset, 2);
        var second = Mount(other, 3);
        db.AddRange(other, first, second);
        db.AddRange(org, owner, reader, outsider, asset, rack);
        db.UserOrganizations.Add(new() { UserId = owner.Id, OrganizationId = org.Id, Role = OrgRole.Owner });
        db.UserOrganizations.Add(new() { UserId = reader.Id, OrganizationId = org.Id, Role = OrgRole.ReadOnly });
        await db.SaveChangesAsync();
        using var client = factory.CreateClient();
        var jwt = scope.ServiceProvider.GetRequiredService<IJwtTokenService>();
        void Login(User u) => client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer",
            jwt.CreateToken(u.Id, u.Email, u.SystemRole, u.SecurityStamp));

        var path = $"/api/assets/{rack.Id}";
        var bulk = path + "/disconnect-ports";
        async Task Connect(AssetRelation mount, RackPanel source, int n)
        {
            (await client.PutAsJsonAsync($"{path}/relations/{mount.Id}/patch-cord?disconnect=false",
                new PatchCord(source.Id, n, n, 0))).EnsureSuccessStatusCode();
        }
        Login(owner);
        await Connect(first, panel, 2);
        await Connect(second, panel, 3);
        await Connect(first, spare, 4);
        await Connect(second, spare, 5);
        var input = new DisconnectPortsInput(panel.Id, null, 4, null, 2);
        Login(reader);
        (await client.PutAsJsonAsync(bulk, input)).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        Login(owner);
        (await client.PutAsJsonAsync(bulk, input with { RackVersion = 3 })).StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await client.PutAsJsonAsync(bulk, input with { CableCount = 1 })).StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await client.PutAsJsonAsync(bulk, input)).EnsureSuccessStatusCode();
        db.ChangeTracker.Clear();
        async Task<Asset> Read(Asset item) => await db.Assets.IgnoreQueryFilters().AsNoTracking().SingleAsync(a => a.Id == item.Id);
        var cleared = (await Read(rack)).Panels.Single(p => p.Id == panel.Id);
        cleared.Ports.Should().OnlyContain(p => !p.Connected);
        cleared.Ports[0].Description.Should().Be("Manual");
        (await Read(other)).Ports[2].Connected.Should().BeFalse();
        (await Read(asset)).Ports[0].Connected.Should().BeTrue();
        var switchInput = new DisconnectPortsInput(null, first.Id, 5, 3, 1);
        (await client.PutAsJsonAsync(bulk, switchInput)).EnsureSuccessStatusCode();
        (await Read(asset)).Ports.Should().OnlyContain(p => !p.Connected);
        (await Read(asset)).Ports[0].Description.Should().Be("Manual");
        var remaining = (await Read(rack)).Panels.Single(p => p.Id == spare.Id);
        remaining.Ports[3].Connected.Should().BeFalse();
        remaining.Ports[4].Connected.Should().BeTrue();
        var rows = await client.GetFromJsonAsync<List<AssetRelationDto>>(path + "/relations");
        rows!.SelectMany(r => r.PatchCords!).Should().Equal(new PatchCord(spare.Id, 5, 5, 0));
    }

    [Fact]
    public async Task PatchCordsReserveBothPortsAndFollowMounts()
    {
        using var factory = new SecurityWebApplicationFactory();
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await db.Database.EnsureCreatedAsync();
        var org = new Organization { Name = "Equipment" };
        var owner = new User { Email = "owner@asset.test" };
        var reader = new User { Email = "reader@asset.test" };
        var outsider = new User { Email = "other@asset.test" };
        var asset = new Asset { OrganizationId = org.Id, Name = "Switch", Type = AssetType.Switch };
        var rack = new Asset { OrganizationId = org.Id, Name = "Rack", Type = AssetType.Rack, RackUnits = 12 };

        var ports = Enumerable.Repeat(new DevicePort("", false), 24).ToList();
        var panel = new RackPanel(Guid.NewGuid(), "Panel", 1, 1, ports);
        rack.Panels = [panel];
        asset.Ports = ports;
        var other = new Asset { OrganizationId = org.Id, Name = "Second", Type = AssetType.Switch, Ports = ports };
        AssetRelation Mount(Asset a, int u) => new() { OrganizationId = org.Id, SourceId = rack.Id, TargetId = a.Id,
            Kind = "rackMount", FirstUnit = u, Height = 1, Face = "both" };
        var first = Mount(asset, 2);
        var second = Mount(other, 3);
        db.AddRange(other, first, second);
        db.AddRange(org, owner, reader, outsider, asset, rack);
        db.UserOrganizations.Add(new() { UserId = owner.Id, OrganizationId = org.Id, Role = OrgRole.Owner });
        db.UserOrganizations.Add(new() { UserId = reader.Id, OrganizationId = org.Id, Role = OrgRole.ReadOnly });
        await db.SaveChangesAsync();
        using var client = factory.CreateClient();
        var jwt = scope.ServiceProvider.GetRequiredService<IJwtTokenService>();
        void Login(User u) => client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer",
            jwt.CreateToken(u.Id, u.Email, u.SystemRole, u.SecurityStamp));

        var path = $"/api/assets/{rack.Id}/relations";
        var url = $"{path}/{first.Id}/patch-cord?disconnect=false";
        var cord = new PatchCord(panel.Id, 12, 24, 2);
        Login(outsider);
        (await client.PutAsJsonAsync(url, cord)).StatusCode.Should().Be(HttpStatusCode.NotFound);
        Login(reader);
        (await client.PutAsJsonAsync(url, cord)).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        Login(owner);
        foreach (var invalid in new[] { cord with { PanelId = Guid.NewGuid() }, cord with { PanelPort = 0 },
            cord with { SwitchPort = 25 }, cord with { Color = 8 } })
            (await client.PutAsJsonAsync(url, invalid)).StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await client.PutAsJsonAsync(url, cord)).EnsureSuccessStatusCode();
        (await client.PutAsJsonAsync(url, cord with { PanelPort = 11 })).StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await client.PutAsJsonAsync($"{path}/{second.Id}/patch-cord?disconnect=false", cord)).StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await client.PutAsJsonAsync($"{path}/{first.Id}/position", new MountPosition(5, 2))).EnsureSuccessStatusCode();
        var rows = await client.GetFromJsonAsync<List<AssetRelationDto>>(path);
        rows!.Single(row => row.Id == first.Id).PatchCords.Should().Equal(cord);
        async Task CheckPorts(bool connected, string note)
        {
            db.ChangeTracker.Clear();
            var storedSwitch = await db.Assets.IgnoreQueryFilters().SingleAsync(a => a.Id == asset.Id);
            var storedRack = await db.Assets.IgnoreQueryFilters().SingleAsync(a => a.Id == rack.Id);
            storedSwitch.Ports[23].Should().Be(new DevicePort(note, connected));
            storedRack.Panels.Single().Ports[11].Should().Be(new DevicePort(note, connected));
        }
        await CheckPorts(true, "");
        var reduce = new HardwareInput(1, false, [], [], true);
        foreach (var device in new[] { rack, asset })
            (await client.PutAsJsonAsync($"/api/assets/{device.Id}/hardware", reduce)).StatusCode.Should().Be(HttpStatusCode.Conflict);
        var switchUrl = $"/api/assets/{asset.Id}/hardware";
        var rackUrl = $"/api/assets/{rack.Id}/hardware";
        var described = Enumerable.Repeat(new DevicePort("Office", false), 24).ToList();
        var switchInput = new HardwareInput(1, false, described, [], PortsPerRow: 12, PortsPerSection: 8);
        var rackInput = new HardwareInput(1, false, [], [panel with { Ports = described, PortsPerSection = 5 }]);
        (await client.PutAsJsonAsync(switchUrl, switchInput with { PortsPerSection = 257 })).StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await client.PutAsJsonAsync(switchUrl, switchInput)).EnsureSuccessStatusCode();
        (await client.PutAsJsonAsync(rackUrl, rackInput)).EnsureSuccessStatusCode();
        await CheckPorts(true, "Office");
        (await client.GetFromJsonAsync<JsonElement>($"/api/assets/{asset.Id}")).GetProperty("portsPerSection").GetInt32().Should().Be(8);
        (await client.GetFromJsonAsync<JsonElement>($"/api/assets/{rack.Id}")).GetProperty("panels")[0].GetProperty("portsPerSection").GetInt32().Should().Be(5);
        (await client.PutAsJsonAsync($"{path}/{first.Id}/patch-cord?disconnect=true", cord)).EnsureSuccessStatusCode();
        await CheckPorts(false, "Office");
        (await client.PutAsJsonAsync(switchUrl, switchInput with { Version = 2 })).StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await client.PutAsJsonAsync(url, cord)).EnsureSuccessStatusCode();
        (await client.DeleteAsync($"{path}/{first.Id}")).EnsureSuccessStatusCode();
        await CheckPorts(false, "Office");
        (await client.PutAsJsonAsync(rackUrl, reduce with { Version = 5 })).EnsureSuccessStatusCode();
    }
}
