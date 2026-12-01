using System.Text.RegularExpressions;

namespace TourismAPI.Infrastructure.Security;

public interface IPasswordHasher
{
    string Hash(string password);
    bool Verify(string password, string hash);
}

/// <summary>BCrypt (work factor 12) password hashing.</summary>
public class BCryptPasswordHasher : IPasswordHasher
{
    public string Hash(string password) => BCrypt.Net.BCrypt.HashPassword(password, workFactor: 12);

    public bool Verify(string password, string hash)
    {
        try { return BCrypt.Net.BCrypt.Verify(password, hash); }
        catch (BCrypt.Net.SaltParseException) { return false; }
    }
}

/// <summary>Password complexity rules (Chapter 14.2).</summary>
public static partial class PasswordPolicy
{
    public const int MinLength = 8;

    public static IReadOnlyList<string> Validate(string? password)
    {
        var errors = new List<string>();
        if (string.IsNullOrEmpty(password) || password.Length < MinLength)
            errors.Add($"Password must be at least {MinLength} characters long.");
        if (password is { Length: > 128 })
            errors.Add("Password must not exceed 128 characters.");
        if (password == null) return errors;
        if (!Upper().IsMatch(password)) errors.Add("Password must contain an uppercase letter.");
        if (!Lower().IsMatch(password)) errors.Add("Password must contain a lowercase letter.");
        if (!Digit().IsMatch(password)) errors.Add("Password must contain a digit.");
        if (!Special().IsMatch(password)) errors.Add("Password must contain a special character.");
        return errors;
    }

    [GeneratedRegex("[A-Z]")] private static partial Regex Upper();
    [GeneratedRegex("[a-z]")] private static partial Regex Lower();
    [GeneratedRegex("[0-9]")] private static partial Regex Digit();
    [GeneratedRegex("[^A-Za-z0-9]")] private static partial Regex Special();
}
