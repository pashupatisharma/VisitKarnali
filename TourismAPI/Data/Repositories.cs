using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace TourismAPI.Data;

/// <summary>Generic repository (Repository Pattern, Chapter 6).</summary>
public interface IRepository<T> where T : class
{
    /// <summary>Tracked query for reads that may be followed by updates.</summary>
    IQueryable<T> Query();
    /// <summary>No-tracking query for read-only projections.</summary>
    IQueryable<T> QueryNoTracking();
    /// <summary>Query that ignores the soft-delete filter.</summary>
    IQueryable<T> QueryIncludingDeleted();
    Task<T?> GetByIdAsync(object id, CancellationToken ct = default);
    Task<bool> AnyAsync(Expression<Func<T, bool>> predicate, CancellationToken ct = default);
    void Add(T entity);
    void AddRange(IEnumerable<T> entities);
    void Remove(T entity);
    void RemoveRange(IEnumerable<T> entities);
}

public class Repository<T>(TourismDbContext db) : IRepository<T> where T : class
{
    private readonly DbSet<T> _set = db.Set<T>();

    public IQueryable<T> Query() => _set;
    public IQueryable<T> QueryNoTracking() => _set.AsNoTracking();
    public IQueryable<T> QueryIncludingDeleted() => _set.IgnoreQueryFilters();
    public async Task<T?> GetByIdAsync(object id, CancellationToken ct = default) => await _set.FindAsync([id], ct);
    public Task<bool> AnyAsync(Expression<Func<T, bool>> predicate, CancellationToken ct = default) => _set.AnyAsync(predicate, ct);
    public void Add(T entity) => _set.Add(entity);
    public void AddRange(IEnumerable<T> entities) => _set.AddRange(entities);
    public void Remove(T entity) => _set.Remove(entity);
    public void RemoveRange(IEnumerable<T> entities) => _set.RemoveRange(entities);
}

public interface IUnitOfWork
{
    IRepository<T> Repo<T>() where T : class;
    Task<int> SaveChangesAsync(CancellationToken ct = default);
    Task<IDbContextTransaction> BeginTransactionAsync(System.Data.IsolationLevel level = System.Data.IsolationLevel.ReadCommitted, CancellationToken ct = default);
}

public class UnitOfWork(TourismDbContext db, IServiceProvider sp) : IUnitOfWork
{
    public IRepository<T> Repo<T>() where T : class => sp.GetRequiredService<IRepository<T>>();
    public Task<int> SaveChangesAsync(CancellationToken ct = default) => db.SaveChangesAsync(ct);

    public Task<IDbContextTransaction> BeginTransactionAsync(System.Data.IsolationLevel level, CancellationToken ct = default)
        => db.Database.BeginTransactionAsync(level, ct);
}
