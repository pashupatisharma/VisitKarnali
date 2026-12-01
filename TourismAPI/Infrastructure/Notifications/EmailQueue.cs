using System.Threading.Channels;

namespace TourismAPI.Infrastructure.Notifications;

public record EmailMessage(string To, string Subject, string HtmlBody);

/// <summary>Fire-and-forget e-mail queue so SMTP latency never slows down API requests.</summary>
public interface IEmailQueue
{
    void Enqueue(string? to, string subject, string htmlBody);
}

public class EmailQueue : IEmailQueue
{
    private readonly Channel<EmailMessage> _channel = Channel.CreateBounded<EmailMessage>(
        new BoundedChannelOptions(1000) { FullMode = BoundedChannelFullMode.DropOldest });

    public ChannelReader<EmailMessage> Reader => _channel.Reader;

    public void Enqueue(string? to, string subject, string htmlBody)
    {
        if (string.IsNullOrWhiteSpace(to)) return;
        _channel.Writer.TryWrite(new EmailMessage(to.Trim(), subject, htmlBody));
    }
}

public class EmailBackgroundService(EmailQueue queue, IServiceScopeFactory scopeFactory, ILogger<EmailBackgroundService> logger)
    : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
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
                logger.LogError(ex, "Email worker failed for {To}", msg.To);
            }
        }
    }
}
