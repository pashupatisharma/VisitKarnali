using Microsoft.EntityFrameworkCore;
using TourismAPI.Common;
using TourismAPI.Data;
using TourismAPI.Domain;
using TourismAPI.Domain.Entities;
using TourismAPI.DTOs;
using TourismAPI.Infrastructure.Security;

namespace TourismAPI.Services;

/// <summary>Tourism packages, local cuisine/handicrafts, transportation and emergency contacts.</summary>
public interface ITourismInfoService
{
    Task<PagedResult<PackageDto>> ListPackagesAsync(PackageQuery q, bool publicOnly, CancellationToken ct = default);
    Task<PackageDto> GetPackageAsync(string idOrSlug, bool publicOnly, CancellationToken ct = default);
    Task<PackageDto> SavePackageAsync(int? id, PackageRequest req, CancellationToken ct = default);
    Task DeletePackageAsync(int id, CancellationToken ct = default);

    Task<IReadOnlyList<LocalProductDto>> ListProductsAsync(LocalProductType? type, bool publicOnly, CancellationToken ct = default);
    Task<LocalProductDto> SaveProductAsync(int? id, LocalProductRequest req, CancellationToken ct = default);
    Task DeleteProductAsync(int id, CancellationToken ct = default);

    Task<IReadOnlyList<TransportDto>> ListTransportAsync(bool publicOnly, CancellationToken ct = default);
    Task<TransportDto> SaveTransportAsync(int? id, TransportRequest req, CancellationToken ct = default);
    Task DeleteTransportAsync(int id, CancellationToken ct = default);

    Task<IReadOnlyList<EmergencyContactDto>> ListEmergencyContactsAsync(bool publicOnly, CancellationToken ct = default);
    Task<EmergencyContactDto> SaveEmergencyContactAsync(int? id, EmergencyContactRequest req, CancellationToken ct = default);
    Task DeleteEmergencyContactAsync(int id, CancellationToken ct = default);
}

public class TourismInfoService(IUnitOfWork uow, IHtmlSanitizerService sanitizer, ILogger<TourismInfoService> logger) : ITourismInfoService
{
    // ---------------- Packages ----------------
    public async Task<PagedResult<PackageDto>> ListPackagesAsync(PackageQuery q, bool publicOnly, CancellationToken ct = default)
    {
        var query = uow.Repo<TourismPackage>().QueryNoTracking();
        if (publicOnly) query = query.Where(p => p.Status == ContentStatus.Published);
        else if (q.Status.HasValue) query = query.Where(p => p.Status == q.Status);
        if (q.Featured.HasValue) query = query.Where(p => p.IsFeatured == q.Featured);
        if (!string.IsNullOrWhiteSpace(q.Search))
            query = query.Where(p => p.TitleEnglish.Contains(q.Search) || (p.TitleNepali != null && p.TitleNepali.Contains(q.Search)));

        var page = await query.OrderByDescending(p => p.IsFeatured).ThenBy(p => p.TitleEnglish).ToPagedAsync(q, ct);
        return new PagedResult<PackageDto>
        {
            Items = page.Items.Select(ToDto).ToList(),
            Page = page.Page,
            PageSize = page.PageSize,
            TotalCount = page.TotalCount
        };
    }

    public async Task<PackageDto> GetPackageAsync(string idOrSlug, bool publicOnly, CancellationToken ct = default)
    {
        var q = uow.Repo<TourismPackage>().QueryNoTracking();
        var p = int.TryParse(idOrSlug, out var id) ? await q.FirstOrDefaultAsync(x => x.Id == id, ct) : await q.FirstOrDefaultAsync(x => x.Slug == idOrSlug, ct);
        if (p == null || (publicOnly && p.Status != ContentStatus.Published)) throw new NotFoundException("Package", idOrSlug);
        return ToDto(p);
    }

    public async Task<PackageDto> SavePackageAsync(int? id, PackageRequest r, CancellationToken ct = default)
    {
        var repo = uow.Repo<TourismPackage>();
        TourismPackage p;
        if (id is int existing)
            p = await repo.GetByIdAsync(existing, ct) ?? throw new NotFoundException("Package", existing);
        else
        {
            p = new TourismPackage { Slug = await Slug.UniqueAsync(r.TitleEnglish, s => repo.QueryIncludingDeleted().AnyAsync(x => x.Slug == s, ct)) };
            repo.Add(p);
        }
        p.TitleEnglish = r.TitleEnglish.Trim();
        p.TitleNepali = r.TitleNepali?.Trim();
        p.Description = sanitizer.Sanitize(r.Description);
        p.DescriptionNepali = sanitizer.Sanitize(r.DescriptionNepali);
        p.DurationDays = r.DurationDays;
        p.Price = r.Price;
        p.Inclusions = sanitizer.Sanitize(r.Inclusions);
        p.Exclusions = sanitizer.Sanitize(r.Exclusions);
        p.Itinerary = sanitizer.Sanitize(r.Itinerary);
        p.DestinationIds = r.DestinationIds is { Count: > 0 } ? string.Join(',', r.DestinationIds.Distinct()) : null;
        p.ContactInfo = r.ContactInfo;
        p.CoverImage = r.CoverImage;
        p.IsFeatured = r.IsFeatured;
        p.Status = r.Status;
        await uow.SaveChangesAsync(ct);
        logger.LogInformation("Package {PackageId} {Action} (status {Status})", p.Id, id is null ? "created" : "updated", p.Status);
        return ToDto(p);
    }

    public Task DeletePackageAsync(int id, CancellationToken ct = default) => DeleteAsync<TourismPackage>(id, "Package", ct);

    private static PackageDto ToDto(TourismPackage p) => new(p.Id, p.TitleEnglish, p.TitleNepali, p.Slug, p.Description, p.DescriptionNepali,
        p.DurationDays, p.Price, p.Inclusions, p.Exclusions, p.Itinerary,
        string.IsNullOrEmpty(p.DestinationIds) ? [] : p.DestinationIds.Split(',').Select(int.Parse).ToList(),
        p.ContactInfo, p.CoverImage, p.IsFeatured, p.Status);

    // ---------------- Local products ----------------
    public async Task<IReadOnlyList<LocalProductDto>> ListProductsAsync(LocalProductType? type, bool publicOnly, CancellationToken ct = default)
    {
        var q = uow.Repo<LocalProduct>().QueryNoTracking();
        if (publicOnly) q = q.Where(p => p.Status == ContentStatus.Published);
        if (type.HasValue) q = q.Where(p => p.Type == type);
        return await q.OrderBy(p => p.Type).ThenBy(p => p.DisplayOrder).ThenBy(p => p.NameEnglish)
            .Select(p => new LocalProductDto(p.Id, p.Type, p.NameEnglish, p.NameNepali, p.Description, p.DescriptionNepali, p.WhereToFind, p.Image, p.DisplayOrder, p.Status))
            .ToListAsync(ct);
    }

    public async Task<LocalProductDto> SaveProductAsync(int? id, LocalProductRequest r, CancellationToken ct = default)
    {
        var p = await LoadOrCreateAsync<LocalProduct>(id, "Local product", ct);
        p.Type = r.Type;
        p.NameEnglish = r.NameEnglish.Trim();
        p.NameNepali = r.NameNepali?.Trim();
        p.Description = sanitizer.Sanitize(r.Description);
        p.DescriptionNepali = sanitizer.Sanitize(r.DescriptionNepali);
        p.WhereToFind = r.WhereToFind;
        p.Image = r.Image;
        p.DisplayOrder = r.DisplayOrder;
        p.Status = r.Status;
        await uow.SaveChangesAsync(ct);
        logger.LogInformation("Local product {ProductId} {Action} (type {Type})", p.Id, id is null ? "created" : "updated", p.Type);
        return new LocalProductDto(p.Id, p.Type, p.NameEnglish, p.NameNepali, p.Description, p.DescriptionNepali, p.WhereToFind, p.Image, p.DisplayOrder, p.Status);
    }

    public Task DeleteProductAsync(int id, CancellationToken ct = default) => DeleteAsync<LocalProduct>(id, "Local product", ct);

    // ---------------- Transport ----------------
    public async Task<IReadOnlyList<TransportDto>> ListTransportAsync(bool publicOnly, CancellationToken ct = default)
    {
        var q = uow.Repo<TransportInfo>().QueryNoTracking();
        if (publicOnly) q = q.Where(t => t.IsActive);
        return await q.OrderBy(t => t.Mode).ThenBy(t => t.DisplayOrder)
            .Select(t => new TransportDto(t.Id, t.Mode, t.Title, t.Route, t.Description, t.Schedule, t.Fare, t.ContactNo, t.DisplayOrder, t.IsActive))
            .ToListAsync(ct);
    }

    public async Task<TransportDto> SaveTransportAsync(int? id, TransportRequest r, CancellationToken ct = default)
    {
        var t = await LoadOrCreateAsync<TransportInfo>(id, "Transport info", ct);
        t.Mode = r.Mode;
        t.Title = r.Title.Trim();
        t.Route = r.Route;
        t.Description = sanitizer.Sanitize(r.Description);
        t.Schedule = r.Schedule;
        t.Fare = r.Fare;
        t.ContactNo = r.ContactNo;
        t.DisplayOrder = r.DisplayOrder;
        t.IsActive = r.IsActive;
        await uow.SaveChangesAsync(ct);
        logger.LogInformation("Transport info {TransportId} {Action} (mode {Mode})", t.Id, id is null ? "created" : "updated", t.Mode);
        return new TransportDto(t.Id, t.Mode, t.Title, t.Route, t.Description, t.Schedule, t.Fare, t.ContactNo, t.DisplayOrder, t.IsActive);
    }

    public Task DeleteTransportAsync(int id, CancellationToken ct = default) => DeleteAsync<TransportInfo>(id, "Transport info", ct);

    // ---------------- Emergency contacts ----------------
    public async Task<IReadOnlyList<EmergencyContactDto>> ListEmergencyContactsAsync(bool publicOnly, CancellationToken ct = default)
    {
        var q = uow.Repo<EmergencyContact>().QueryNoTracking();
        if (publicOnly) q = q.Where(e => e.IsActive);
        return await q.OrderBy(e => e.DisplayOrder).ThenBy(e => e.Category)
            .Select(e => new EmergencyContactDto(e.Id, e.Category, e.Name, e.NameNepali, e.Phone, e.AlternatePhone, e.Address, e.DisplayOrder, e.IsActive))
            .ToListAsync(ct);
    }

    public async Task<EmergencyContactDto> SaveEmergencyContactAsync(int? id, EmergencyContactRequest r, CancellationToken ct = default)
    {
        var e = await LoadOrCreateAsync<EmergencyContact>(id, "Emergency contact", ct);
        e.Category = r.Category;
        e.Name = r.Name.Trim();
        e.NameNepali = r.NameNepali?.Trim();
        e.Phone = r.Phone.Trim();
        e.AlternatePhone = r.AlternatePhone;
        e.Address = r.Address;
        e.DisplayOrder = r.DisplayOrder;
        e.IsActive = r.IsActive;
        await uow.SaveChangesAsync(ct);
        // Phone numbers are intentionally not logged
        logger.LogInformation("Emergency contact {ContactId} {Action} (category {Category})", e.Id, id is null ? "created" : "updated", e.Category);
        return new EmergencyContactDto(e.Id, e.Category, e.Name, e.NameNepali, e.Phone, e.AlternatePhone, e.Address, e.DisplayOrder, e.IsActive);
    }

    public Task DeleteEmergencyContactAsync(int id, CancellationToken ct = default) => DeleteAsync<EmergencyContact>(id, "Emergency contact", ct);

    // ---------------- helpers ----------------
    private async Task<T> LoadOrCreateAsync<T>(int? id, string name, CancellationToken ct) where T : AuditableEntity, new()
    {
        var repo = uow.Repo<T>();
        if (id is int existing) return await repo.GetByIdAsync(existing, ct) ?? throw new NotFoundException(name, existing);
        var entity = new T();
        repo.Add(entity);
        return entity;
    }

    private async Task DeleteAsync<T>(int id, string name, CancellationToken ct) where T : AuditableEntity
    {
        var repo = uow.Repo<T>();
        var entity = await repo.GetByIdAsync(id, ct) ?? throw new NotFoundException(name, id);
        repo.Remove(entity);
        await uow.SaveChangesAsync(ct);
        logger.LogInformation("{Entity} {EntityId} deleted", name, id);
    }
}


