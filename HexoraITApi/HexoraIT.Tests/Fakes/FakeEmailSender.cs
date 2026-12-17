using HexoraITApi.Application;

namespace HexoraIT.Tests.Fakes;

public sealed class FakeEmailSender : IEmailSender
{
    public List<(string Recipient, string Subject, string Body)> Messages { get; } = [];
    public bool Succeeds { get; set; } = true;
    public Task<EmailDeliveryResult> DeliverAsync(string recipient, string subject, string textBody, CancellationToken token = default, EmailPresentation? presentation = null)
    {
        Messages.Add((recipient, subject, textBody));
        return Task.FromResult(Succeeds ? EmailDeliveryResult.Sent : EmailDeliveryResult.Failed);
    }
}
