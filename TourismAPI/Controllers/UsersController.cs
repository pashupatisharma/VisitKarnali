using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using TourismAPI.Common;
using TourismAPI.Domain;
using TourismAPI.DTOs;
using TourismAPI.Infrastructure.Security;
using TourismAPI.Services;

namespace TourismAPI.Controllers;

/// <summary>User Management (Module 9): users, roles, permissions, login history, audit trail.</summary>
[Route("api/users")]
[HasPermission(Permissions.ManageUsers)]
public class UsersController(IUserService users) : ApiControllerBase
{
    [HttpGet]
    public async Task<ActionResult<PagedResult<UserListItem>>> List([FromQuery] UserQuery q, CancellationToken ct) => Ok(await users.ListAsync(q, ct));

    [HttpGet("{id:int}")]
    public async Task<ActionResult<UserListItem>> Get(int id, CancellationToken ct) => Ok(await users.GetAsync(id, ct));

    [HttpPost]
    public async Task<ActionResult<UserListItem>> Create(CreateUserRequest req, CancellationToken ct)
    {
        var user = await users.CreateAsync(req, ct);
        return CreatedAtAction(nameof(Get), new { id = user.Id }, user);
    }

    [HttpPut("{id:int}")]
    public async Task<ActionResult<UserListItem>> Update(int id, UpdateUserRequest req, CancellationToken ct) => Ok(await users.UpdateAsync(id, req, ct));

    [HttpPost("{id:int}/active")]
    public async Task<IActionResult> SetActive(int id, SetActiveRequest req, CancellationToken ct)
    {
        await users.SetActiveAsync(id, req.IsActive, ct);
        return NoContent();
    }

    [HttpPost("{id:int}/reset-password")]
    public async Task<IActionResult> ResetPassword(int id, AdminResetPasswordRequest req, CancellationToken ct)
    {
        await users.ResetPasswordAsync(id, req, ct);
        return NoContent();
    }

    [HttpPost("{id:int}/unlock")]
    public async Task<IActionResult> Unlock(int id, CancellationToken ct)
    {
        await users.UnlockAsync(id, ct);
        return NoContent();
    }

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Delete(int id, CancellationToken ct)
    {
        await users.DeleteAsync(id, ct);
        return NoContent();
    }

    // ---------- Roles & permissions ----------

    [HttpGet("/api/roles")]
    public async Task<ActionResult<IReadOnlyList<RoleDto>>> Roles(CancellationToken ct) => Ok(await users.GetRolesAsync(ct));

    [HttpGet("/api/permissions")]
    public async Task<ActionResult<IReadOnlyList<PermissionDto>>> PermissionList(CancellationToken ct) => Ok(await users.GetPermissionsAsync(ct));

    [HttpPut("/api/roles/{roleId:int}/permissions")]
    [HasPermission(Permissions.ManageRoles)]
    public async Task<ActionResult<RoleDto>> UpdateRolePermissions(int roleId, UpdateRolePermissionsRequest req, CancellationToken ct) =>
        Ok(await users.UpdateRolePermissionsAsync(roleId, req.Permissions, ct));

    // ---------- Security logs ----------

    [HttpGet("/api/security/login-history")]
    [HasPermission(Permissions.ViewAuditLogs)]
    public async Task<ActionResult<PagedResult<LoginHistoryDto>>> LoginHistory([FromQuery] LoginHistoryQuery q, CancellationToken ct) =>
        Ok(await users.GetLoginHistoryAsync(q, ct));

    [HttpGet("/api/security/audit-logs")]
    [HasPermission(Permissions.ViewAuditLogs)]
    public async Task<ActionResult<PagedResult<AuditLogDto>>> AuditLogs([FromQuery] AuditQuery q, CancellationToken ct) =>
        Ok(await users.GetAuditLogsAsync(q, ct));
}

[Route("api/notifications")]
[Authorize]
public class NotificationsController(INotificationQueryService notifications) : ApiControllerBase
{
    [HttpGet]
    public async Task<ActionResult<PagedResult<NotificationDto>>> List([FromQuery] PageQuery q, [FromQuery] bool unreadOnly, CancellationToken ct) =>
        Ok(await notifications.ListAsync(q, unreadOnly, ct));

    [HttpGet("unread-count")]
    public async Task<ActionResult<int>> UnreadCount(CancellationToken ct) => Ok(await notifications.UnreadCountAsync(ct));

    [HttpPost("{id:long}/read")]
    public async Task<IActionResult> MarkRead(long id, CancellationToken ct)
    {
        await notifications.MarkReadAsync(id, ct);
        return NoContent();
    }

    [HttpPost("read-all")]
    public async Task<IActionResult> MarkAllRead(CancellationToken ct)
    {
        await notifications.MarkReadAsync(null, ct);
        return NoContent();
    }
}
