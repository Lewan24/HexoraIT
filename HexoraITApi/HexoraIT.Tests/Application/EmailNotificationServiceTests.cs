using System.Text;
using System.Net;
using System.Net.Sockets;
using MailKit.Security;
using Microsoft.Extensions.Logging.Abstractions;
using FluentAssertions;
using HexoraIT.Tests.Fakes;
using HexoraITApi.Application;
using HexoraITApi.Domain.Dtos;
using HexoraITApi.Domain.Entities;
using Microsoft.AspNetCore.Http;

namespace HexoraIT.Tests.Application;

public sealed class EmailNotificationServiceTests : IDisposable
{
    private readonly TestFixture fixture = new();
    private readonly FakeEmailSender email = new();

    [Fact]
    public async Task Organization_InheritsChangingGlobalRulesExceptForExplicitSelections()
    {
        var (_, org) = fixture.SeedUserWithOrg();
        var service = new EmailSettingsService(fixture.Db, new FakeSecretProtector(), email, fixture.UserContext);
        var notifications = new NotificationService(fixture.Db, email);
        var policy = new NotificationPolicy { ExpiryWarningDays = 12 };
        fixture.Db.NotificationPolicies.Add(policy);
        fixture.Db.GlobalEmailSettings.Add(new() { Enabled = true });
        await fixture.Db.SaveChangesAsync();
        async Task<OrganizationNotificationSettingsDto> Read() =>
            (OrganizationNotificationSettingsDto)(await service.GetOrganizationAsync(org.Id)).Value!;

        var initial = await Read();
        initial.Rules.Should().BeEmpty();
        initial.InheritExpiryDays.Should().BeTrue();
        initial.ClientReminderDays.Should().BeNull();
        initial.DefaultClientReminderDays.Should().Be(2);
        initial.ExpiryWarningDays.Should().Be(12);
        (await service.UpdateOrganizationAsync(org.Id, new(Rules: new() { ["incident_created"] = "off" }, ClientReminderDays: 1)))
            .StatusCode.Should().Be(204);
        policy.RulesJson = """{"incident_created":"owners","task_created":"owners"}""";
        policy.ExpiryWarningDays = 21;
        policy.ClientReminderDays = 3;
        await fixture.Db.SaveChangesAsync();
        var changed = await Read();
        changed.Rules.Should().ContainSingle().Which.Key.Should().Be("incident_created");
        changed.ExpiryWarningDays.Should().Be(21);
        changed.ClientReminderDays.Should().Be(1);
        changed.DefaultClientReminderDays.Should().Be(3);
        (await notifications.NotifyAsync(org.Id, "incident_created", "Test", "Body")).Should().BeFalse();
        (await notifications.NotifyAsync(org.Id, "task_created", "Test", "Body")).Should().BeTrue();

        await service.UpdateOrganizationAsync(org.Id, new(Rules: new(), ExpiryWarningDays: 7, InheritExpiryDays: false));
        (await Read()).ExpiryWarningDays.Should().Be(7);
        (await notifications.NotifyAsync(org.Id, "incident_created", "Test", "Body")).Should().BeTrue();
        await service.UpdateOrganizationAsync(org.Id, new());
        var reset = await Read();
        reset.Rules.Should().BeEmpty();
        reset.ExpiryWarningDays.Should().Be(21);
        reset.ClientReminderDays.Should().BeNull();
    }

    [Fact]
    public async Task Organization_LegacyFlagsOnlyOverrideSpecifiedEvents()
    {
        var (_, org) = fixture.SeedUserWithOrg();
        var service = new EmailSettingsService(fixture.Db, new FakeSecretProtector(), email, fixture.UserContext);
        await service.UpdateOrganizationAsync(org.Id, new(IncidentCreated: false));
        var saved = (OrganizationNotificationSettingsDto)(await service.GetOrganizationAsync(org.Id)).Value!;
        saved.Rules.Should().BeEquivalentTo(new Dictionary<string, string> { ["incident_created"] = "off" });
    }

    [Fact]
    public async Task Gmail_PreservesFirstRejectionAndRemovesAppPasswordSpacing()
    {
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(8));
        var ct = timeout.Token;
        using var client = new MailKit.Net.Smtp.SmtpClient();
        var connect = client.ConnectAsync("127.0.0.1", ((IPEndPoint)listener.LocalEndpoint).Port, SecureSocketOptions.None, ct);
        using var peer = await listener.AcceptTcpClientAsync(ct);
        using var reader = new StreamReader(peer.GetStream());
        using var writer = new StreamWriter(peer.GetStream()) { NewLine = "\r\n", AutoFlush = true };
        await writer.WriteLineAsync("220 localhost ready");
        (await reader.ReadLineAsync(ct)).Should().StartWith("EHLO ");
        await writer.WriteLineAsync("250-localhost\r\n250 AUTH LOGIN PLAIN XOAUTH2");
        await connect;
        var auth = SmtpEmailSender.AuthenticateGmailAsync(client, "test", "abcd efgh ijkl mnop", ct);
        var encoded = Convert.ToBase64String(Encoding.UTF8.GetBytes("\0test\0abcdefghijklmnop"));
        (await reader.ReadLineAsync(ct)).Should().Be("AUTH PLAIN " + encoded);
        await writer.WriteLineAsync("535 5.7.8 Authentication rejected");
        var error = await Record.ExceptionAsync(() => auth);
        error!.GetBaseException().Should().BeOfType<MailKit.Net.Smtp.SmtpCommandException>()
            .Which.StatusCode.Should().Be((MailKit.Net.Smtp.SmtpStatusCode)535);
    }

    [Theory]
    [InlineData("smtp.gmail.com", 587)]
    [InlineData("relay", 465)]
    [InlineData("relay", 25)]
    public async Task GlobalSettings_KeepTlsPreferenceSeparateFromRequiredTransport(string host, int port)
    {
        var service = new EmailSettingsService(fixture.Db, new FakeSecretProtector(), email, fixture.UserContext);
        await service.UpdateGlobalAsync(new(true, host, port, false, "user", "secret", "from@test.local", "HexoraIT"));
        var saved = (GlobalEmailSettingsDto)(await service.GetGlobalAsync()).Value!;
        saved.UseTls.Should().BeFalse();
    }

    [Theory]
    [InlineData("smtp.gmail.com", 587, true, SecureSocketOptions.StartTls)]
    [InlineData("SMTP.GMAIL.COM", 587, false, SecureSocketOptions.StartTls)]
    [InlineData("smtp.gmail.com", 465, true, SecureSocketOptions.SslOnConnect)]
    [InlineData("relay", 25, false, SecureSocketOptions.None)]
    [InlineData("relay", 2525, true, SecureSocketOptions.StartTls)]
    public void Smtp_UsesExpectedTransport(string host, int port, bool tls, SecureSocketOptions expected) =>
        SmtpEmailSender.SecurityMode(host, port, tls).Should().Be(expected);

    [Theory]
    [InlineData(false, EmailDeliveryResult.ConnectionFailed)]
    [InlineData(true, EmailDeliveryResult.TlsFailed)]
    public async Task Smtp_HandlesClosedConnectionAndMissingStartTls(bool sendGreeting, EmailDeliveryResult expected)
    {
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        fixture.Db.GlobalEmailSettings.Add(new() { Enabled = true, Host = "127.0.0.1",
            Port = ((IPEndPoint)listener.LocalEndpoint).Port, UseTls = true, FromAddress = "from@test.local" });
        await fixture.Db.SaveChangesAsync();
        var sender = new SmtpEmailSender(fixture.Db, new FakeSecretProtector(), NullLogger<SmtpEmailSender>.Instance);
        var result = sender.DeliverAsync("to@test.local", "Test", "Body", timeout.Token);
        using (var peer = await listener.AcceptTcpClientAsync(timeout.Token))
        {
            if (sendGreeting)
            {
                var stream = peer.GetStream();
                using var reader = new StreamReader(stream);
                await stream.WriteAsync("220 localhost ready\r\n"u8.ToArray());
                (await reader.ReadLineAsync(timeout.Token)).Should().StartWith("EHLO ");
                await stream.WriteAsync("250 localhost\r\n"u8.ToArray());
                (await result).Should().Be(expected);
            }
        }
        (await result).Should().Be(expected);
    }

    [Theory]
    [InlineData(false, EmailDeliveryResult.Sent)]
    [InlineData(true, EmailDeliveryResult.AuthenticationFailed)]
    public async Task Smtp_HandlesLoginRejectionAndAcceptedMessage(bool rejectLogin, EmailDeliveryResult expected)
    {
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        var protector = new FakeSecretProtector();
        fixture.Db.GlobalEmailSettings.Add(new() { Enabled = true, Host = "127.0.0.1",
            Port = ((IPEndPoint)listener.LocalEndpoint).Port, UseTls = false, FromAddress = "from@test.local",
            Username = "test", EncryptedPassword = protector.Protect("local") });
        await fixture.Db.SaveChangesAsync();
        var sender = new SmtpEmailSender(fixture.Db, protector, NullLogger<SmtpEmailSender>.Instance);
        var result = sender.DeliverAsync("to@test.local", "Test", "Body", timeout.Token);
        using var peer = await listener.AcceptTcpClientAsync(timeout.Token);
        using var reader = new StreamReader(peer.GetStream());
        using var writer = new StreamWriter(peer.GetStream()) { NewLine = "\r\n", AutoFlush = true };
        async Task Expect(string command) => (await reader.ReadLineAsync(timeout.Token)).Should().StartWith(command);
        await writer.WriteLineAsync("220 localhost ready");
        await Expect("EHLO ");
        await writer.WriteLineAsync("250-localhost\r\n250 AUTH PLAIN");
        await Expect("AUTH PLAIN");
        if (rejectLogin)
            await writer.WriteLineAsync("535 Authentication failed");
        else
        {
            await writer.WriteLineAsync("235 Authenticated");
            await Expect("MAIL FROM:<from@test.local>");
            await writer.WriteLineAsync("250 OK");
            await Expect("RCPT TO:<to@test.local>");
            await writer.WriteLineAsync("250 OK");
            await Expect("DATA");
            await writer.WriteLineAsync("354 Start mail input");
            while (await reader.ReadLineAsync(timeout.Token) is { } line && line != ".") { }
            await writer.WriteLineAsync("250 Accepted");
            await Expect("QUIT");
            await writer.WriteLineAsync("221 Bye");
        }
        (await result).Should().Be(expected);
    }

    [Theory]
    [InlineData(" smtp://smtp.gmail.com:587/ ", "smtp.gmail.com")]
    [InlineData("smtp.gmail.com:587", "smtp.gmail.com")]
    [InlineData("smtp.gmail.com", "smtp.gmail.com")]
    [InlineData("mail", "mail")]
    [InlineData("[::1]", "::1")]
    [InlineData("smtp.gmail.com:465", null)]
    [InlineData("user@smtp.gmail.com", null)]
    [InlineData("https://smtp.gmail.com", null)]
    [InlineData("smtp.gmail.com/path", null)]
    public async Task GlobalSettings_ValidateAndNormalizeHost(string input, string? expected)
    {
        var service = new EmailSettingsService(fixture.Db, new FakeSecretProtector(), email, fixture.UserContext);
        var result = await service.UpdateGlobalAsync(new(true, input, 587, true, "user", null, "from@test.local", "HexoraIT"));
        result.StatusCode.Should().Be(expected is null ? 400 : 200);
        if (expected is null) fixture.Db.GlobalEmailSettings.Should().BeEmpty();
        else fixture.Db.GlobalEmailSettings.Single().Host.Should().Be(expected);
    }

    [Theory]
    [InlineData(System.Net.Sockets.SocketError.HostNotFound, true)]
    [InlineData(System.Net.Sockets.SocketError.TryAgain, true)]
    [InlineData(System.Net.Sockets.SocketError.ConnectionRefused, false)]
    public void Smtp_DistinguishesDnsFromConnectionFailures(System.Net.Sockets.SocketError code, bool expected)
    {
        var error = new System.Net.Mail.SmtpException("Failure sending mail.", new System.Net.Sockets.SocketException((int)code));
        SmtpEmailSender.IsDnsFailure(error).Should().Be(expected);
    }

    [Fact]
    public async Task GlobalSettings_DoesNotExposePasswordAndCanClearIt()
    {
        var service = new EmailSettingsService(fixture.Db, new FakeSecretProtector(), email, fixture.UserContext);
        var saved = await service.UpdateGlobalAsync(new(true, "smtp.test", 587, true, "user", "secret", "from@test.local", "HexoraIT"));
        var returned = (GlobalEmailSettingsDto)saved.Value!;

        returned.HasPassword.Should().BeTrue();
        returned.Should().NotBeEquivalentTo(new { Password = "secret" });
        fixture.Db.GlobalEmailSettings.Single().EncryptedPassword.Should().NotBeEquivalentTo(Encoding.UTF8.GetBytes("secret"));

        await service.UpdateGlobalAsync(new(false, "smtp.test", 587, true, "user", "", "from@test.local", "HexoraIT"));
        fixture.Db.GlobalEmailSettings.Single().EncryptedPassword.Should().BeNull();
    }

    [Fact]
    public async Task OrganizationSettings_RequireAdminOrOwner()
    {
        var (_, organization) = fixture.SeedUserWithOrg(OrgRole.Member);
        var service = new EmailSettingsService(fixture.Db, new FakeSecretProtector(), email, fixture.UserContext);

        var result = await service.UpdateOrganizationAsync(organization.Id, new(true, true, true, true, true, true, 30));

        result.StatusCode.Should().Be(StatusCodes.Status403Forbidden);
    }

    [Fact]
    public async Task Notification_OnlyTargetsActiveConfirmedOrganizationMembers()
    {
        var (owner, organization) = fixture.SeedUserWithOrg();
        fixture.Db.GlobalEmailSettings.Add(new GlobalEmailSettings { Enabled = true, Host = "smtp.test", FromAddress = "from@test.local" });
        fixture.Db.OrganizationNotificationSettings.Add(new() { OrganizationId = organization.Id, IncidentCreated = true });
        var unconfirmed = new User { Email = "unconfirmed@test.local", DisplayName = "No", EmailConfirmed = false };
        var outsider = new User { Email = "outsider@test.local", DisplayName = "Out" };
        fixture.Db.Users.AddRange(unconfirmed, outsider);
        fixture.Db.UserOrganizations.Add(new() { OrganizationId = organization.Id, UserId = unconfirmed.Id });
        await fixture.Db.SaveChangesAsync();

        await new NotificationService(fixture.Db, email).NotifyAsync(organization.Id, "incident_created", "Incident", "Body");

        email.Messages.Should().ContainSingle(message => message.Recipient == owner.Email);
    }

    [Fact]
    public async Task Notification_DoesNotSendDisabledOrganizationEvent()
    {
        var (_, organization) = fixture.SeedUserWithOrg();
        fixture.Db.GlobalEmailSettings.Add(new GlobalEmailSettings { Enabled = true, Host = "smtp.test", FromAddress = "from@test.local" });
        fixture.Db.OrganizationNotificationSettings.Add(new() { OrganizationId = organization.Id, IncidentCreated = false });
        await fixture.Db.SaveChangesAsync();

        await new NotificationService(fixture.Db, email).NotifyAsync(organization.Id, "incident_created", "Incident", "Body");

        email.Messages.Should().BeEmpty();
    }

    public void Dispose() => fixture.Dispose();

    private sealed class FakeSecretProtector : IEmailSecretProtector
    {
        public byte[] Protect(string value) => Encoding.UTF8.GetBytes("protected:" + value);
        public string Unprotect(byte[] value) => Encoding.UTF8.GetString(value)[10..];
    }
}
