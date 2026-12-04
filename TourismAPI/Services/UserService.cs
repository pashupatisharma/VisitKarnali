using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using TourismAPI.Common;
using TourismAPI.Data;
using TourismAPI.Domain;
using TourismAPI.Domain.Entities;
using TourismAPI.DTOs;
using TourismAPI.Infrastructure.Security;

namespace TourismAPI.Services;

public interface IUserService
{
    Task<PagedResult<UserListItem>> ListAsync(UserQuery q, CancellationToken ct = default);
    Task<UserListItem> GetAsync(int id, CancellationToken ct = default);
    Task<UserListItem> CreateAsync(CreateUserRequest req, CancellationToken ct = default);
    Task<UserListItem> UpdateAsync(int id, UpdateUserRequest req, CancellationToken ct = default);
    Task SetActiveAsync(int id, bool active, CancellationToken ct = default);
    Task ResetPasswordAsync(int id, AdminResetPasswordRequest req, CancellationToken ct = default);
    Task UnlockAsync(int id, CancellationToken ct = default);
    Task DeleteAsync(int id, CancellationToken ct = default);

    Task<IReadOnlyList<RoleDto>> GetRolesAsync(CancellationToken ct = default);
    Task<IReadOnlyList<PermissionDto>> GetPermissionsAsync(CancellationToken ct = default);
    Task<RoleDto> UpdateRolePermissionsAsync(int roleId, List<string> permissionCodes, CancellationToken ct = default);

    Task<PagedResult<LoginHistoryDto>> GetLoginHistoryAsync(LoginHistoryQuery q, CancellationToken ct = default);
    Task<PagedResult<AuditLogDto>> GetAuditLogsAsync(AuditQuery q, CancellationToken ct = default);
}

public class UserService(
    TourismDbContext db,
    IPasswordHasher hasher,
    ICurrentUser currentUser,
    IMemoryCache cache,
    ILogger<UserService> logger) : IUserService
{
    public async Task<PagedResult<UserListItem>> ListAsync(UserQuery q, CancellationToken ct = default)
    {
        var query = db.Users.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(q.Search))
        {
            var s = q.Search.Trim();
            query = query.Where(u => u.FullName.Contains(s) || u.Username.Contains(s) || u.Email.Contains(s) || (u.Phone != null && u.Phone.Contains(s)));
        }
        if (!string.IsNullOrWhiteSpace(q.Role)) query = query.Where(u => u.Role.Name == q.Role);
        if (q.IsActive.HasValue) query = query.Where(u => u.IsActive == q.IsActive);

        var now = DateTime.UtcNow;
        return await query.OrderBy(u => u.FullName)
            .Select(u => new UserListItem(u.Id, u.FullName, u.Username, u.Email, u.Phone, u.Role.Name, u.Role.DisplayName,
                u.IsActive, u.LockoutEndUtc != null && u.LockoutEndUtc > now, u.LastLoginAt, u.CreatedAt))
            .ToPagedAsync(q, ct);
    }

    public async Task<UserListItem> GetAsync(int id, CancellationToken ct = default)
    {
        var now = DateTime.UtcNow;
        return await db.Users.AsNoTracking().Where(u => u.Id == id)
            .Select(u => new UserListItem(u.Id, u.FullName, u.Username, u.Email, u.Phone, u.Role.Name, u.Role.DisplayName,
                u.IsActive, u.LockoutEndUtc != null && u.LockoutEndUtc > now, u.LastLoginAt, u.CreatedAt))
            .FirstOrDefaultAsync(ct) ?? throw new NotFoundException("User", id);
    }

    public async Task<UserListItem> CreateAsync(CreateUserRequest req, CancellationToken ct = default)
    {
        var role = await ResolveAssignableRoleAsync(req.Role, ct);
        var errors = PasswordPolicy.Validate(req.Password);
        if (errors.Count > 0) throw new ValidationException(nameof(req.Password), [.. errors]);

        var username = req.Username.Trim();
        var email = req.Email.Trim().ToLowerInvariant();
        if (await db.Users.AnyAsync(u => u.Username == username, ct))
            throw new ValidationException(nameof(req.Username), "Username is already taken.");
        if (await db.Users.AnyAsync(u => u.Email == email, ct))
            throw new ValidationException(nameof(req.Email), "E-mail is already in use.");

        var user = new User
        {
            FullName = req.FullName.Trim(),
            Username = username,
            Email = email,
            Phone = req.Phone?.Trim(),
            RoleId = role.Id,
            PasswordHash = hasher.Hash(req.Password),
            MustChangePassword = req.MustChangePassword
        };
        db.Users.Add(user);
        await db.SaveChangesAsync(ct);
        logger.LogInformation("User {NewUserId} created with role {Role} by admin user {AdminUserId}", user.Id, role.Name, currentUser.UserId);
        return await GetAsync(user.Id, ct);
    }

    public async Task<UserListItem> UpdateAsync(int id, UpdateUserRequest req, CancellationToken ct = default)
    {
        var user = await db.Users.Include(u => u.Role).FirstOrDefaultAsync(u => u.Id == id, ct) ?? throw new NotFoundException("User", id);
        EnsureCanManage(user);
        var role = await ResolveAssignableRoleAsync(req.Role, ct);

        var email = req.Email.Trim().ToLowerInvariant();
        if (email != user.Email && await db.Users.AnyAsync(u => u.Email == email && u.Id != id, ct))
            throw new ValidationException(nameof(req.Email), "E-mail is already in use.");
        if (id == currentUser.UserId && (!req.IsActive || role.Id != user.RoleId))
            throw new AppException("You cannot deactivate yourself or change your own role.");

        var previousRole = user.Role.Name;
        var invalidateSessions = role.Id != user.RoleId || (user.IsActive && !req.IsActive);
        user.FullName = req.FullName.Trim();
        user.Email = email;
        user.Phone = req.Phone?.Trim();
        user.RoleId = role.Id;
        user.IsActive = req.IsActive;
        if (invalidateSessions) InvalidateSessions(user);
        await db.SaveChangesAsync(ct);
        logger.LogInformation("User {UserId} updated by admin user {AdminUserId} (role {PreviousRole} -> {Role}, active: {IsActive}, sessions invalidated: {Invalidated})",
            id, currentUser.UserId, previousRole, role.Name, req.IsActive, invalidateSessions);
        return await GetAsync(id, ct);
    }

    public async Task SetActiveAsync(int id, bool active, CancellationToken ct = default)
    {
        var user = await db.Users.Include(u => u.Role).FirstOrDefaultAsync(u => u.Id == id, ct) ?? throw new NotFoundException("User", id);
        EnsureCanManage(user);
        if (id == currentUser.UserId) throw new AppException("You cannot change your own active status.");
        user.IsActive = active;
        if (!active) InvalidateSessions(user);
        await db.SaveChangesAsync(ct);
        logger.LogInformation("User {UserId} {State} by admin user {AdminUserId}", id, active ? "activated" : "deactivated", currentUser.UserId);
    }

    public async Task ResetPasswordAsync(int id, AdminResetPasswordRequest req, CancellationToken ct = default)
    {
        var user = await db.Users.Include(u => u.Role).FirstOrDefaultAsync(u => u.Id == id, ct) ?? throw new NotFoundException("User", id);
        EnsureCanManage(user);
        var errors = PasswordPolicy.Validate(req.NewPassword);
        if (errors.Count > 0) throw new ValidationException(nameof(req.NewPassword), [.. errors]);
        user.PasswordHash = hasher.Hash(req.NewPassword);
        user.MustChangePassword = req.MustChangePassword;
        user.PasswordChangedAt = DateTime.UtcNow;
        user.FailedLoginAttempts = 0;
        user.LockoutEndUtc = null;
        InvalidateSessions(user);
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Password of user {UserId} reset by admin user {AdminUserId}; all sessions revoked", id, currentUser.UserId);
    }

    public async Task UnlockAsync(int id, CancellationToken ct = default)
    {
        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == id, ct) ?? throw new NotFoundException("User", id);
        user.LockoutEndUtc = null;
        user.FailedLoginAttempts = 0;
        await db.SaveChangesAsync(ct);
        logger.LogInformation("User {UserId} unlocked by admin user {AdminUserId}", id, currentUser.UserId);
    }

    public async Task DeleteAsync(int id, CancellationToken ct = default)
    {
        var user = await db.Users.Include(u => u.Role).FirstOrDefaultAsync(u => u.Id == id, ct) ?? throw new NotFoundException("User", id);
        EnsureCanManage(user);
        if (id == currentUser.UserId) throw new AppException("You cannot delete your own account.");
        user.IsActive = false;
        // Free the unique username/e-mail for reuse
        user.Username = $"deleted_{user.Id}_{user.Username}"[..Math.Min(64, $"deleted_{user.Id}_{user.Username}".Length)];
        user.Email = $"deleted_{user.Id}_{user.Email}"[..Math.Min(256, $"deleted_{user.Id}_{user.Email}".Length)];
        InvalidateSessions(user);
        db.Users.Remove(user); // soft delete via DbContext
        await db.SaveChangesAsync(ct);
        logger.LogInformation("User {UserId} (role {Role}) deleted by admin user {AdminUserId}", id, user.Role.Name, currentUser.UserId);
    }

    public async Task<IReadOnlyList<RoleDto>> GetRolesAsync(CancellationToken ct = default)
    {
        var roles = await db.Roles.AsNoTracking()
            .Select(r => new
            {
                r.Id,
                r.Name,
                r.DisplayName,
                r.Description,
                r.IsSystem,
                UserCount = r.Users.Count(u => !u.IsDeleted),
                Permissions = r.RolePermissions.Select(rp => rp.Permission.Code).ToList()
            })
            .OrderBy(r => r.Id)
            .ToListAsync(ct);
        return roles.Select(r => new RoleDto(r.Id, r.Name, r.DisplayName, r.Description, r.IsSystem, r.UserCount, r.Permissions)).ToList();
    }

    public async Task<IReadOnlyList<PermissionDto>> GetPermissionsAsync(CancellationToken ct = default) =>
        await db.Permissions.AsNoTracking().OrderBy(p => p.Module).ThenBy(p => p.Name)
            .Select(p => new PermissionDto(p.Id, p.Code, p.Name, p.Module)).ToListAsync(ct);

    public async Task<RoleDto> UpdateRolePermissionsAsync(int roleId, List<string> permissionCodes, CancellationToken ct = default)
    {
        var role = await db.Roles.Include(r => r.RolePermissions).FirstOrDefaultAsync(r => r.Id == roleId, ct)
                   ?? throw new NotFoundException("Role", roleId);
        if (role.Name == Roles.SuperAdmin)
            throw new AppException("Super Administrator always has every permission.");

        var perms = await db.Permissions.Where(p => permissionCodes.Contains(p.Code)).ToListAsync(ct);
        var unknown = permissionCodes.Except(perms.Select(p => p.Code)).ToList();
        if (unknown.Count > 0) throw new ValidationException("Permissions", $"Unknown permission(s): {string.Join(", ", unknown)}");

        role.RolePermissions.Clear();
        foreach (var p in perms) role.RolePermissions.Add(new RolePermission { RoleId = role.Id, PermissionId = p.Id });

        // Force affected users to pick up the new permission set
        var users = await db.Users.Where(u => u.RoleId == roleId).ToListAsync(ct);
        foreach (var u in users) InvalidateSessions(u);

        await db.SaveChangesAsync(ct);
        logger.LogInformation("Permissions of role {Role} replaced by admin user {AdminUserId}: {PermissionCount} permission(s), {UserCount} user session(s) invalidated",
            role.Name, currentUser.UserId, perms.Count, users.Count);
        return (await GetRolesAsync(ct)).First(r => r.Id == roleId);
    }

    public async Task<PagedResult<LoginHistoryDto>> GetLoginHistoryAsync(LoginHistoryQuery q, CancellationToken ct = default)
    {
        var query = db.LoginHistories.AsNoTracking().AsQueryable();
        if (q.UserId.HasValue) query = query.Where(l => l.UserId == q.UserId);
        if (q.Success.HasValue) query = query.Where(l => l.Success == q.Success);
        if (q.From.HasValue) query = query.Where(l => l.TimestampUtc >= q.From);
        if (q.To.HasValue) query = query.Where(l => l.TimestampUtc < q.To.Value.AddDays(1));
        if (!string.IsNullOrWhiteSpace(q.Search)) query = query.Where(l => l.Username.Contains(q.Search) || (l.IpAddress != null && l.IpAddress.Contains(q.Search)));
        return await query.OrderByDescending(l => l.Id)
            .Select(l => new LoginHistoryDto(l.Id, l.UserId, l.Username, l.Success, l.FailureReason, l.IpAddress, l.UserAgent, l.TimestampUtc))
            .ToPagedAsync(q, ct);
    }

    public async Task<PagedResult<AuditLogDto>> GetAuditLogsAsync(AuditQuery q, CancellationToken ct = default)
    {
        var query = db.AuditLogs.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(q.EntityName)) query = query.Where(a => a.EntityName == q.EntityName);
        if (!string.IsNullOrWhiteSpace(q.EntityId)) query = query.Where(a => a.EntityId == q.EntityId);
        if (q.UserId.HasValue) query = query.Where(a => a.UserId == q.UserId);
        if (q.From.HasValue) query = query.Where(a => a.TimestampUtc >= q.From);
        if (q.To.HasValue) query = query.Where(a => a.TimestampUtc < q.To.Value.AddDays(1));
        return await query.OrderByDescending(a => a.Id)
            .Select(a => new AuditLogDto(a.Id, a.UserId, a.Username, a.Action, a.EntityName, a.EntityId, a.Changes, a.IpAddress, a.TimestampUtc))
            .ToPagedAsync(q, ct);
    }

    // ------------------------------------------------------------------

    private async Task<Role> ResolveAssignableRoleAsync(string roleName, CancellationToken ct)
    {
        var role = await db.Roles.FirstOrDefaultAsync(r => r.Name == roleName, ct)
                   ?? throw new ValidationException("Role", $"Unknown role '{roleName}'. Valid roles: {string.Join(", ", Roles.All)}");
        if (role.Name is Roles.SuperAdmin or Roles.MunicipalityAdmin && !currentUser.IsInRole(Roles.SuperAdmin))
        {
            logger.LogWarning("User {UserId} tried to assign administrator role {Role} without being a Super Administrator", currentUser.UserId, role.Name);
            throw new ForbiddenException("Only a Super Administrator can assign administrator roles.");
        }
        return role;
    }

    private void EnsureCanManage(User target)
    {
        if (target.Role.Name is Roles.SuperAdmin or Roles.MunicipalityAdmin &&
            !currentUser.IsInRole(Roles.SuperAdmin) && target.Id != currentUser.UserId)
        {
            logger.LogWarning("User {UserId} tried to manage administrator account {TargetUserId} without being a Super Administrator", currentUser.UserId, target.Id);
            throw new ForbiddenException("Only a Super Administrator can manage administrator accounts.");
        }
    }

    private void InvalidateSessions(User user)
    {
        user.SecurityStamp++;
        cache.Remove($"user-state:{user.Id}");
        db.RefreshTokens.Where(t => t.UserId == user.Id && t.RevokedUtc == null).ExecuteUpdate(s => s.SetProperty(t => t.RevokedUtc, DateTime.UtcNow));
    }
}