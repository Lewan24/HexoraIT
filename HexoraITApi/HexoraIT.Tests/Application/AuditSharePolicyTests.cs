using System.Net;
using FluentAssertions;
using HexoraITApi.Application.AuditRepository;
using HexoraITApi.Domain.Entities;
using Microsoft.Extensions.Options;

namespace HexoraIT.Tests.Application;

public sealed class AuditSharePolicyTests
{
    [Theory]
    [InlineData("javascript:alert(1)")]
    [InlineData("data:text/html,test")]
    [InlineData("//example.invalid/denied")]
    [InlineData("https://example.invalid.evil.test/denied")]
    [InlineData("https://example.invalid@evil.test/denied")]
    [InlineData("https://example.invalid/share")]
    [InlineData("https://example.invalid/denied?secret=value")]
    [InlineData("https://example.invalid/denied%2fother")]
    public void RedirectRejectsUnapprovedDestinations(string target)
    {
        var policy = new AuditSharePolicy(Options.Create(new AuditShareOptions
        {
            RedirectHosts = ["example.invalid"], RedirectPaths = ["/denied"],
        }));
        policy.Redirect(target).Should().BeNull();
        policy.Redirect("https://example.invalid/denied").Should().Be("https://example.invalid/denied");
        policy.Redirect("/denied").Should().Be("/denied");
    }

    [Fact]
    public void AllowlistHonorsIpv4Ipv6AndMappedAddresses()
    {
        AuditSharePolicy.TryNormalizeIps(["198.51.100.27/24", "2001:db8::8/64"], out var ranges).Should().BeTrue();
        ranges.Should().BeEquivalentTo(["198.51.100.0/24", "2001:db8::/64"]);
        var link = new AuditShareLink { AllowedIps = ranges };
        AuditSharePolicy.Allows(link, "198.51.100.26").Should().BeTrue();
        AuditSharePolicy.Allows(link, IPAddress.Parse("::ffff:198.51.100.27").MapToIPv4().ToString()).Should().BeTrue();
        AuditSharePolicy.Allows(link, "2001:db8::cafe").Should().BeTrue();
        AuditSharePolicy.Allows(link, "2001:db8:0:1::cafe").Should().BeFalse();
        AuditSharePolicy.Allows(link, "203.0.113.1").Should().BeFalse();
        AuditSharePolicy.Allows(link, "").Should().BeFalse();
    }
}
