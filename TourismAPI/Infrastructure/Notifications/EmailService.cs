using System.Net;
using MailKit.Net.Smtp;
using MailKit.Security;
using Microsoft.Extensions.Options;
using MimeKit;
using TourismAPI.Data;
using TourismAPI.Domain.Entities;

namespace TourismAPI.Infrastructure.Notifications;

public class EmailSettings
{
    public const string Section = "Email";
    /// <summary>When false, e-mails are only written to EmailLogs (useful for development).</summary>
    public bool Enabled { get; set; }
    public string SmtpHost { get; set; } = string.Empty;
    public int SmtpPort { get; set; } = 587;
    public bool UseStartTls { get; set; } = true;
    public string? Username { get; set; }
    public string? Password { get; set; }
    public string FromAddress { get; set; } = "tourism@example.gov.np";
    public string FromName { get; set; } = "Visit Karnali";
}

public interface IEmailService
{
    Task SendAsync(string to, string subject, string htmlBody, CancellationToken ct = default);
}

/// <summary>Email gateway (Chapter 12). Every attempt is logged in EmailLogs.</summary>
public class EmailService(IOptions<EmailSettings> options, TourismDbContext db, ILogger<EmailService> logger) : IEmailService
{
    private readonly EmailSettings _s = options.Value;

    public async Task SendAsync(string to, string subject, string htmlBody, CancellationToken ct = default)
    {
        var log = new EmailLog { To = to, Subject = subject, Body = htmlBody };
        try
        {
            if (_s.Enabled)
            {
                var message = new MimeMessage();
                message.From.Add(new MailboxAddress(_s.FromName, _s.FromAddress));
                message.To.Add(MailboxAddress.Parse(to));
                message.Subject = subject;
                message.Body = new BodyBuilder { HtmlBody = htmlBody }.ToMessageBody();

                using var client = new SmtpClient();
                await client.ConnectAsync(_s.SmtpHost, _s.SmtpPort, _s.UseStartTls ? SecureSocketOptions.StartTls : SecureSocketOptions.Auto, ct);
                if (!string.IsNullOrEmpty(_s.Username))
                    await client.AuthenticateAsync(_s.Username, _s.Password ?? string.Empty, ct);
                await client.SendAsync(message, ct);
                await client.DisconnectAsync(true, ct);
                log.Sent = true;
                logger.LogInformation("Email sent to {To}: {Subject}", to, subject);
            }
            else
            {
                logger.LogInformation("Email disabled – logged message to {To}: {Subject}", to, subject);
            }
        }
        catch (Exception ex)
        {
            // Never let an e-mail failure break the business operation
            log.Error = ex.Message.Length > 2000 ? ex.Message[..2000] : ex.Message;
            logger.LogError(ex, "Failed to send email to {To}", to);
        }

        db.EmailLogs.Add(log);
        await db.SaveChangesAsync(ct);
    }
}

public static class EmailTemplates
{
    private static string E(string? s) => WebUtility.HtmlEncode(s ?? string.Empty);

    public static string Wrap(string title, string body) => $"""
        <div style="font-family:Segoe UI,Arial,sans-serif;max-width:600px;margin:auto;border:1px solid #e5e7eb;border-radius:8px;overflow:hidden">
          <div style="background:#0f5132;color:#fff;padding:16px 20px;font-size:18px">{E(title)}</div>
          <div style="padding:20px;color:#1f2937;line-height:1.6">{body}</div>
          <div style="background:#f3f4f6;padding:12px 20px;font-size:12px;color:#6b7280">Visit Karnali – Tourism &amp; Homestay Booking System</div>
        </div>
        """;

    public static string BookingReceived(Booking b, string homestay) => Wrap("Booking request received", $"""
        <p>Dear {E(b.GuestName)},</p>
        <p>Your booking request <b>{E(b.BookingNumber)}</b> at <b>{E(homestay)}</b> has been received and is awaiting the owner's confirmation.</p>
        <p>Check-in: <b>{b.CheckIn:yyyy-MM-dd}</b><br/>Check-out: <b>{b.CheckOut:yyyy-MM-dd}</b><br/>Guests: {b.NumberOfGuests}<br/>Total: NPR {b.TotalAmount:N2}</p>
        <p>Your booking access code is <b>{E(b.AccessCode)}</b>. Keep it safe – you need it to view or cancel the booking.</p>
        """);

    public static string BookingStatusChanged(Booking b, string homestay) => Wrap($"Booking {b.BookingStatus}", $"""
        <p>Dear {E(b.GuestName)},</p>
        <p>Your booking <b>{E(b.BookingNumber)}</b> at <b>{E(homestay)}</b> is now <b>{b.BookingStatus}</b>.</p>
        <p>Check-in: {b.CheckIn:yyyy-MM-dd} &nbsp; Check-out: {b.CheckOut:yyyy-MM-dd}</p>
        {(string.IsNullOrWhiteSpace(b.OwnerRemarks) ? "" : $"<p>Remarks: {E(b.OwnerRemarks)}</p>")}
        {(string.IsNullOrWhiteSpace(b.AlternativeSuggestion) ? "" : $"<p>Alternative suggestion: {E(b.AlternativeSuggestion)}</p>")}
        """);

    public static string NewBookingForOwner(Booking b, string homestay) => Wrap("New booking request", $"""
        <p>A new booking request <b>{E(b.BookingNumber)}</b> has been submitted for <b>{E(homestay)}</b>.</p>
        <p>Guest: {E(b.GuestName)} ({E(b.Contact)})<br/>Dates: {b.CheckIn:yyyy-MM-dd} → {b.CheckOut:yyyy-MM-dd}<br/>Guests: {b.NumberOfGuests}</p>
        <p>Please log in to the owner dashboard to accept or reject it.</p>
        """);

    public static string InquiryReply(Inquiry i) => Wrap($"Re: {i.Subject}", $"""
        <p>Dear {E(i.Name)},</p>
        <p>{E(i.Reply).Replace("\n", "<br/>")}</p>
        <hr/><p style="color:#6b7280;font-size:13px">Your message: {E(i.Message)}</p>
        """);

    public static string ComplaintStatus(Complaint c) => Wrap($"Complaint {c.TrackingNumber}: {c.Status}", $"""
        <p>Dear {E(c.CitizenName)},</p>
        <p>The status of your complaint <b>{E(c.Title)}</b> (tracking no. <b>{E(c.TrackingNumber)}</b>) is now <b>{c.Status}</b>.</p>
        {(string.IsNullOrWhiteSpace(c.ResolutionDetails) ? "" : $"<p>Resolution: {E(c.ResolutionDetails)}</p>")}
        """);

    public static string PasswordReset(string name, string link) => Wrap("Password reset", $"""
        <p>Dear {E(name)},</p>
        <p>A password reset was requested for your account. Use the link below within 30 minutes:</p>
        <p><a href="{E(link)}">{E(link)}</a></p>
        <p>If you did not request this, you can ignore this e-mail.</p>
        """);
}
