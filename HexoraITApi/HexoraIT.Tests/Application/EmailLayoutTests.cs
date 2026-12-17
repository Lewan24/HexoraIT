using HexoraITApi.Application;
using MimeKit;

namespace HexoraIT.Tests.Application;

public class EmailLayoutTests
{
    [Theory]
    [InlineData(EmailKind.Security, "Bezpieczeństwo")]
    [InlineData(EmailKind.ClientReminder, "Przypomnienie o zgłoszeniu")]
    [InlineData(EmailKind.Test, "Test SMTP")]
    [InlineData(EmailKind.Notification, "Powiadomienie")]
    public void RendersBothFormatsWithoutInterpretingEventMarkup(EmailKind kind, string label)
    {
        const string text = "Pierwsza linia\nDruga\n\n<img src=x> & test";
        using var message = new MimeMessage { Body = EmailLayout.Create("<script>alert(1)</script>", text, new(kind)) };
        Assert.IsType<MultipartAlternative>(message.Body);
        Assert.Equal(text, message.TextBody?.ReplaceLineEndings("\n"));
        Assert.Contains(label, message.HtmlBody);
        Assert.Contains("linia<br>Druga", message.HtmlBody);
        Assert.Contains("&lt;img src=x&gt; &amp; test", message.HtmlBody);
        Assert.DoesNotContain("<script>", message.HtmlBody);
        Assert.DoesNotContain("href=", message.HtmlBody);
    }

    [Theory]
    [InlineData(EmailKind.PasswordReset, "Reset password", "1 hour")]
    [InlineData(EmailKind.Confirmation, "Confirm email address", "24 hours")]
    public void AccountMessagesUseTheSuppliedActionLink(EmailKind kind, string label, string expires)
    {
        const string url = "https://example.test/action?token=abc&lang=en";
        using var message = new MimeMessage { Body = EmailLayout.Create("Account", url, new(kind, url)) };
        Assert.Equal(url, message.TextBody);
        Assert.Contains(label, message.HtmlBody);
        Assert.Contains(expires, message.HtmlBody);
        Assert.Contains("href=\"https://example.test/action?token=abc&amp;lang=en\"", message.HtmlBody);
        using var invalid = new MimeMessage { Body = EmailLayout.Create("Account", "Fallback", new(kind, "javascript:alert(1)")) };
        Assert.DoesNotContain("href=", invalid.HtmlBody);
        Assert.Contains("Fallback", invalid.HtmlBody);
    }
}
