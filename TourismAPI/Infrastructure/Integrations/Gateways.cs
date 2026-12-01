namespace TourismAPI.Infrastructure.Integrations;

/// <summary>
/// Future-ready integration points (Chapter 12): eSewa, Khalti, ConnectIPS, QR payment and SMS gateway.
/// The booking flow already records PaymentStatus / PaymentMethod / PaymentReference; plugging in a real
/// provider means implementing <see cref="IPaymentGateway"/> and registering it in DI – no schema change required.
/// </summary>
public record PaymentInitiation(string BookingNumber, decimal Amount, string ReturnUrl, string? CustomerName, string? CustomerPhone);

public record PaymentInitiationResult(bool Success, string? RedirectUrl, string? ProviderReference, string? Error);

public record PaymentVerificationResult(bool Success, decimal? Amount, string? ProviderReference, string? Error);

public interface IPaymentGateway
{
    /// <summary>Provider key, e.g. "esewa", "khalti", "connectips", "qr".</summary>
    string Provider { get; }
    Task<PaymentInitiationResult> InitiateAsync(PaymentInitiation request, CancellationToken ct = default);
    Task<PaymentVerificationResult> VerifyAsync(string providerReference, IDictionary<string, string> callbackData, CancellationToken ct = default);
}

public interface ISmsGateway
{
    Task<bool> SendAsync(string phoneNumber, string message, CancellationToken ct = default);
}

/// <summary>Placeholder SMS gateway – logs messages until a provider (e.g. Sparrow SMS) is configured.</summary>
public class LoggingSmsGateway(ILogger<LoggingSmsGateway> logger) : ISmsGateway
{
    public Task<bool> SendAsync(string phoneNumber, string message, CancellationToken ct = default)
    {
        logger.LogInformation("SMS (not sent – no provider configured) to {Phone}: {Message}", phoneNumber, message);
        return Task.FromResult(false);
    }
}
