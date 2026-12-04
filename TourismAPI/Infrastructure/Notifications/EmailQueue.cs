using System.Threading.Channels;

namespace TourismAPI.Infrastructure.Notifications;

public record EmailMessage(string To, string Subject, string HtmlBody);

/// <summary>Fire-and-forget e-mail queue so SMTP latency never slows down API requests.</summary>
public interface IEmailQueue
{
    void Enqueue(string? to, string subject, string htmlBody);
}

public class EmailQueue(ILogger<EmailQueue> logger) : IEmailQueue
{
    private const int Capacity = 1000;

    private readonly Channel<EmailMessage> _channel = Channel.CreateBounded<EmailMessage>(
        new BoundedChannelOptions(Capacity) { FullMode = BoundedChannelFullMode.DropOldest });

    public ChannelReader<EmailMessage> Reader => _channel.Reader;

    public void Enqueue(string? to, string subject, string htmlBody)
    {
        if (string.IsNullOrWhiteSpace(to))
        {
            // Common and harmless (guest e-mail is optional), so Debug only
            logger.LogDebug("Email not queued (no recipient): {Subject}", subject);
            return;
        }

        // With DropOldest a full queue silently discards the oldest message – make that visible
        if (_channel.Reader.CanCount && _channel.Reader.Count >= Capacity)
            logger.LogWarning("Email queue is full ({Capacity}); the oldest queued message will be dropped", Capacity);

        _channel.Writer.TryWrite(new EmailMessage(to.Trim(), subject, htmlBody));
        logger.LogDebug("Email queued to {To}: {Subject}", to.Trim(), subject);
    }
}

public class EmailBackgroundService(EmailQueue queue, IServiceScopeFactory scopeFactory, ILogger<EmailBackgroundService> logger)
    : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        logger.LogInformation("Email background worker started");
        try
        {
            await foreach (var msg in queue.Reader.ReadAllAsync(stoppingToken))
            {
                try
                {
                    using var scope = scopeFactory.CreateScope();
                    var sender = scope.ServiceProvider.GetRequiredService<IEmailService>();
                    await sender.SendAsync(msg.To, msg.Subject, msg.HtmlBody, stoppingToken);
                }
                catch (Exception ex) when (ex is not OperationCanceledException)
                {
                    logger.LogError(ex, "Email worker failed for {To}: {Subject}", msg.To, msg.Subject);
                }
            }
        }
        catch (OperationCanceledException)
        {
            // Normal during application shutdown
        }
        logger.LogInformation("Email background worker stopped");
    }
}