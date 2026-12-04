using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using TourismAPI.Data;

namespace TourismAPI.Services;

public class BackupSettings
{
    public const string Section = "Backup";
    /// <summary>Enables the scheduled backup worker.</summary>
    public bool Enabled { get; set; }
    /// <summary>Folder on the SQL Server machine where .bak files are written (SQL Server service account needs write access).</summary>
    public string Directory { get; set; } = @"C:\TourismBackups";
    /// <summary>Local time of day the daily backup runs (HH:mm).</summary>
    public string DailyTime { get; set; } = "02:00";
    /// <summary>Day of week for the full backup; other days take differential (incremental) backups.</summary>
    public DayOfWeek FullBackupDay { get; set; } = DayOfWeek.Sunday;
    /// <summary>Full backup on this day of the month is kept as the monthly archive.</summary>
    public int MonthlyArchiveDay { get; set; } = 1;
    public int RetainDailyDays { get; set; } = 14;
    public int RetainWeeklyDays { get; set; } = 60;
    public int RetainMonthlyDays { get; set; } = 400;
}

public enum BackupKind { Full, Differential, Archive }

public record BackupFileInfo(string FileName, BackupKind Kind, long SizeBytes, DateTime CreatedUtc);

public interface IBackupService
{
    Task<BackupFileInfo> RunBackupAsync(BackupKind kind, CancellationToken ct = default);
    IReadOnlyList<BackupFileInfo> ListBackups();
    BackupKind DetermineScheduledKind(DateTime localNow);
    int ApplyRetention();
}

/// <summary>
/// Backup strategy (Chapter 15): daily differential, weekly full, monthly archive.
/// Uses native SQL Server BACKUP DATABASE with CHECKSUM and VERIFYONLY so restores are verified.
/// </summary>
public class BackupService(TourismDbContext db, IOptions<BackupSettings> options, ILogger<BackupService> logger) : IBackupService
{
    private readonly BackupSettings _s = options.Value;

    public async Task<BackupFileInfo> RunBackupAsync(BackupKind kind, CancellationToken ct = default)
    {
        var dbName = new SqlConnectionStringBuilder(db.Database.GetConnectionString()).InitialCatalog;
        if (string.IsNullOrWhiteSpace(dbName)) throw new InvalidOperationException("Database name could not be determined.");

        System.IO.Directory.CreateDirectory(_s.Directory);
        if (kind == BackupKind.Differential && !ListBackups().Any(b => b.Kind != BackupKind.Differential))
        {
            logger.LogInformation("No full backup found – taking a full backup instead of a differential one.");
            kind = BackupKind.Full;
        }

        var fileName = $"{dbName}_{kind.ToString().ToUpperInvariant()}_{DateTime.Now:yyyyMMdd_HHmmss}.bak";
        var path = Path.Combine(_s.Directory, fileName);
        // Renamed from "options" so it no longer shadows the constructor parameter
        var backupOptions = kind == BackupKind.Differential ? "DIFFERENTIAL, CHECKSUM, INIT" : "CHECKSUM, INIT";
        var quotedDb = "[" + dbName.Replace("]", "]]") + "]";

        logger.LogInformation("Starting {Kind} backup of database {Database}", kind, dbName);
        var sw = System.Diagnostics.Stopwatch.StartNew();

        // BACKUP cannot run inside a transaction; the database name is quoted and the path is parameterised
        db.Database.SetCommandTimeout(TimeSpan.FromMinutes(30));
#pragma warning disable EF1002 // identifier is bracket-quoted; values are parameterised
        await db.Database.ExecuteSqlRawAsync($"BACKUP DATABASE {quotedDb} TO DISK = {{0}} WITH {backupOptions}, NAME = {{1}}", [path, $"Tourism {kind} backup"], ct);
#pragma warning restore EF1002
        await db.Database.ExecuteSqlRawAsync("RESTORE VERIFYONLY FROM DISK = {0} WITH CHECKSUM", [path], ct);

        var info = new FileInfo(path);
        var size = info.Exists ? info.Length : 0;
        logger.LogInformation("{Kind} backup written and verified: {Path} ({SizeMb:N1} MB) in {Seconds:N1}s",
            kind, path, size / 1048576.0, sw.Elapsed.TotalSeconds);
        return new BackupFileInfo(fileName, kind, size, DateTime.UtcNow);
    }

    public IReadOnlyList<BackupFileInfo> ListBackups()
    {
        if (!System.IO.Directory.Exists(_s.Directory)) return [];
        return new DirectoryInfo(_s.Directory).GetFiles("*.bak")
            .Select(f => new BackupFileInfo(f.Name, ParseKind(f.Name), f.Length, f.CreationTimeUtc))
            .OrderByDescending(f => f.CreatedUtc).ToList();
    }

    public BackupKind DetermineScheduledKind(DateTime localNow) =>
        localNow.Day == _s.MonthlyArchiveDay ? BackupKind.Archive
        : localNow.DayOfWeek == _s.FullBackupDay ? BackupKind.Full
        : BackupKind.Differential;

    public int ApplyRetention()
    {
        var removed = 0;
        foreach (var b in ListBackups())
        {
            var keepDays = b.Kind switch
            {
                BackupKind.Differential => _s.RetainDailyDays,
                BackupKind.Full => _s.RetainWeeklyDays,
                _ => _s.RetainMonthlyDays
            };
            if (b.CreatedUtc < DateTime.UtcNow.AddDays(-keepDays))
            {
                try
                {
                    File.Delete(Path.Combine(_s.Directory, b.FileName));
                    removed++;
                    logger.LogInformation("Deleted expired {Kind} backup {File}", b.Kind, b.FileName);
                }
                catch (IOException ex) { logger.LogWarning(ex, "Could not delete old backup {File}", b.FileName); }
            }
        }
        return removed;
    }

    private static BackupKind ParseKind(string name) =>
        name.Contains("_DIFFERENTIAL_") ? BackupKind.Differential : name.Contains("_ARCHIVE_") ? BackupKind.Archive : BackupKind.Full;
}

/// <summary>Runs the scheduled backup once a day at the configured time.</summary>
public class BackupHostedService(IServiceScopeFactory scopeFactory, IOptions<BackupSettings> options, ILogger<BackupHostedService> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var s = options.Value;
        if (!s.Enabled)
        {
            logger.LogInformation("Scheduled backups are disabled (Backup:Enabled = false).");
            return;
        }
        var time = TimeOnly.TryParse(s.DailyTime, out var t) ? t : new TimeOnly(2, 0);

        while (!stoppingToken.IsCancellationRequested)
        {
            var now = DateTime.Now;
            var next = now.Date.Add(time.ToTimeSpan());
            if (next <= now) next = next.AddDays(1);
            logger.LogInformation("Next scheduled backup at {Next:yyyy-MM-dd HH:mm}", next);
            await Task.Delay(next - now, stoppingToken);

            try
            {
                using var scope = scopeFactory.CreateScope();
                var svc = scope.ServiceProvider.GetRequiredService<IBackupService>();
                var kind = svc.DetermineScheduledKind(DateTime.Now);
                logger.LogInformation("Scheduled backup starting: {Kind}", kind);
                await svc.RunBackupAsync(kind, stoppingToken);
                var removed = svc.ApplyRetention();
                logger.LogInformation("Scheduled backup finished; {Removed} old backup file(s) removed", removed);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogError(ex, "Scheduled backup failed");
            }
        }
    }
}