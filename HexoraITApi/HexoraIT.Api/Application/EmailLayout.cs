using System.Net;
using MimeKit;

namespace HexoraITApi.Application;

public enum EmailKind { Notification, Security, Test, Confirmation, PasswordReset, ClientReminder }
public sealed record EmailPresentation(EmailKind Kind, string? ActionUrl = null);

internal static class EmailLayout
{
    internal static MimeEntity Create(string subject, string text, EmailPresentation? presentation = null)
    {
        var kind = presentation?.Kind ?? EmailKind.Notification;
        var (label, accent, tint) = kind switch
        {
            EmailKind.Security => ("Bezpieczeństwo", "#b42318", "#fff1ee"),
            EmailKind.ClientReminder => ("Przypomnienie o zgłoszeniu", "#92400e", "#fef3c7"),
            EmailKind.Test => ("Test SMTP", "#06755b", "#e7f8f2"),
            EmailKind.Confirmation or EmailKind.PasswordReset => ("Account", "#4338ca", "#eef2ff"),
            _ => ("Powiadomienie", "#4338ca", "#eef2ff")
        };
        var account = kind is EmailKind.Confirmation or EmailKind.PasswordReset;
        var footer = account ? "If you didn’t request this, you can ignore this email."
            : "Wiadomość automatyczna z systemu HexoraIT.";
        var content = Paragraphs(text);
        if (account && Uri.TryCreate(presentation?.ActionUrl, UriKind.Absolute, out var url)
            && url.Scheme is "https" or "http")
        {
            var link = WebUtility.HtmlEncode(url.AbsoluteUri);
            var reset = kind == EmailKind.PasswordReset;
            var title = reset ? "Reset password" : "Confirm email address";
            var info = reset ? "Choose a new password for your HexoraIT account. This link expires in 1 hour."
                : "Confirm your email address to activate your HexoraIT account. This link expires in 24 hours.";
            content = $"""
                <p style="margin:0 0 22px">{info}</p>
                <table role="presentation" cellpadding="0" cellspacing="0"><tr>
                <td bgcolor="{accent}" style="border-radius:8px;mso-padding-alt:13px 22px">
                <a href="{link}" style="display:inline-block;padding:13px 22px;color:#ffffff;text-decoration:none;font-size:15px;font-weight:bold">{title}</a>
                </td></tr></table>
                <p style="margin:24px 0 5px;color:#52637a;font-size:13px">Or copy this link into your browser</p>
                <a href="{link}" style="font-size:13px;line-height:20px;word-break:break-all;color:{accent}">{link}</a>
                """;
        }
        var html = $"""
            <!doctype html>
            <html lang="{(account ? "en" : "pl")}"><head><meta charset="utf-8">
            <meta name="viewport" content="width=device-width, initial-scale=1"></head>
            <body style="margin:0;background:#eef2f8;font-family:Arial,Helvetica,sans-serif">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#eef2f8">
            <tr><td align="center" style="padding:32px 12px">
            <!--[if mso]><table role="presentation" width="600"><tr><td><![endif]-->
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#ffffff"
                style="max-width:600px;table-layout:fixed;border:1px solid #dfe5ef;border-radius:16px;border-spacing:0;text-align:left">
            <tr><td bgcolor="#151f36" style="padding:21px 28px;border-radius:15px 15px 0 0;color:#ffffff;font-size:22px;font-weight:bold;letter-spacing:-0.6px">
              Hexora<span style="color:#a5b4fc">IT</span>
            </td></tr>
            <tr><td style="padding:30px 28px;color:#33435b;font-size:16px;line-height:25px;word-wrap:break-word;overflow-wrap:anywhere">
              <span style="display:inline-block;background:{tint};color:{accent};padding:4px 10px;border-radius:6px;font-size:12px;line-height:18px;font-weight:bold">{label}</span>
              <h1 style="font-size:23px;line-height:30px;color:#152238;margin:15px 0 18px">{WebUtility.HtmlEncode(subject)}</h1>
              {content}
            </td></tr>
            <tr><td style="border-top:1px solid #e3eaf3;padding:18px 28px;color:#586880;font-size:13px;line-height:20px">{footer}</td></tr>
            </table>
            <!--[if mso]></td></tr></table><![endif]-->
            </td></tr></table></body></html>
            """;
        return new BodyBuilder { TextBody = text, HtmlBody = html }.ToMessageBody();
    }

    // Template fields and event data are always text, including user-entered markup.
    private static string Paragraphs(string text) => string.Join("", text.ReplaceLineEndings("\n")
        .Split("\n\n", StringSplitOptions.RemoveEmptyEntries)
        .Select((part, index) => $"<p style=\"margin:{(index == 0 ? 0 : 16)}px 0 0\">{WebUtility.HtmlEncode(part).Replace("\n", "<br>")}</p>"));
}
