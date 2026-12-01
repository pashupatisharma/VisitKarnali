using Microsoft.EntityFrameworkCore;
using TourismAPI.Common;
using TourismAPI.Data;
using TourismAPI.DTOs;
using TourismAPI.Infrastructure.Security;

namespace TourismAPI.Services;

public interface INotificationQueryService
{
    Task<PagedResult<NotificationDto>> ListAsync(PageQuery q, bool unreadOnly, CancellationToken ct = default);
    Task<int> UnreadCountAsync(CancellationToken ct = default);
    Task MarkReadAsync(long? id, CancellationToken ct = default);
}

public class NotificationQueryService(TourismDbContext db, ICurrentUser currentUser) : INotificationQueryService
{
    private int UserId => currentUser.UserId ?? throw new AppException("Not authenticated.", 401);

    public async Task<PagedResult<NotificationDto>> ListAsync(PageQuery q, bool unreadOnly, CancellationToken ct = default)
    {
        var uid = UserId;
        var query = db.Notifications.AsNoTracking().Where(n => n.UserId == uid);
        if (unreadOnly) query = query.Where(n => !n.IsRead);
        var page = await query.OrderByDescending(n => n.Id).ToPagedAsync(q, ct);
        return new PagedResult<NotificationDto>
        {
            Items = page.Items.Select(n => new NotificationDto(n.Id, n.Title, n.Message, n.Type.ToString(), n.Link, n.IsRead, n.CreatedUtc)).ToList(),
            Page = page.Page, PageSize = page.PageSize, TotalCount = page.TotalCount
        };
    }

    public Task<int> UnreadCountAsync(CancellationToken ct = default)
    {
        var uid = UserId;
        return db.Notifications.CountAsync(n => n.UserId == uid && !n.IsRead, ct);
    }

    /// <summary>Marks one notification (or all when id is null) as read.</summary>
    public async Task MarkReadAsync(long? id, CancellationToken ct = default)
    {
        var uid = UserId;
        var q = db.Notifications.Where(n => n.UserId == uid && !n.IsRead);
        if (id.HasValue) q = q.Where(n => n.Id == id);
        await q.ExecuteUpdateAsync(s => s.SetProperty(n => n.IsRead, true), ct);
    }
}
