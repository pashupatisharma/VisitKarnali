using Microsoft.EntityFrameworkCore;
using TourismAPI.Data;
using TourismAPI.Domain;
using TourismAPI.Domain.Entities;

namespace TourismAPI.Infrastructure.Notifications;

/// <summary>In-app notifications (Notification &amp; Alert Module).</summary>
public interface INotificationService
{
    void Notify(int userId, string title, string message, NotificationType type, string? link = null);
    Task NotifyPermissionHoldersAsync(string permission, string title, string message, NotificationType type, string? link = null, CancellationToken ct = default);
}

/// <summary>Adds notifications to the current unit of work; the caller's SaveChanges persists them.</summary>
public class NotificationService(TourismDbContext db) : INotificationService
{
    public void Notify(int userId, string title, string message, NotificationType type, string? link = null)
    {
        db.Notifications.Add(new Notification
        {
            UserId = userId,
            Title = Trim(title, 200),
            Message = Trim(message, 1000),
            Type = type,
            Link = link
        });
    }

    public async Task NotifyPermissionHoldersAsync(string permission, string title, string message, NotificationType type, string? link = null, CancellationToken ct = default)
    {
        var userIds = await db.Users
            .Where(u => u.IsActive && (u.Role.Name == Roles.SuperAdmin || u.Role.RolePermissions.Any(rp => rp.Permission.Code == permission)))
            .Select(u => u.Id)
            .ToListAsync(ct);
        foreach (var id in userIds) Notify(id, title, message, type, link);
    }

    private static string Trim(string s, int max) => s.Length > max ? s[..max] : s;
}
