using Microsoft.EntityFrameworkCore;

namespace StockDisplay.Api;

public sealed class StoreDb(DbContextOptions<StoreDb> options) : DbContext(options)
{
    public DbSet<Product> Products => Set<Product>();
    public DbSet<AppSetting> Settings => Set<AppSetting>();
    public DbSet<AdminUser> Users => Set<AdminUser>();
    public DbSet<InventoryEvent> Events => Set<InventoryEvent>();
    public DbSet<SqlSource> SqlSources => Set<SqlSource>();
    public DbSet<SourceMapping> Mappings => Set<SourceMapping>();
    public DbSet<SyncRecord> SyncRecords => Set<SyncRecord>();

    protected override void OnModelCreating(ModelBuilder model)
    {
        model.Entity<Product>(x => { x.HasIndex(p => new { p.Source, p.ExternalId }).IsUnique(); x.HasIndex(p => new { p.Source, p.Stock }); x.HasIndex(p => p.Sku); });
        model.Entity<AppSetting>().HasKey(x => x.Key);
        model.Entity<AdminUser>().HasIndex(x => x.Username).IsUnique();
        model.Entity<SqlSource>().HasIndex(x => x.Name).IsUnique();
        model.Entity<SourceMapping>().HasIndex(x => x.SourceId).IsUnique();
    }
}

public sealed class Product
{
    public int Id { get; set; }
    public string Source { get; set; } = "demo";
    public string ExternalId { get; set; } = "";
    public string Name { get; set; } = "";
    public string Sku { get; set; } = "";
    public string? Barcode { get; set; }
    public string Category { get; set; } = "";
    public string? Color { get; set; }
    public string Sizes { get; set; } = "[]";
    public long PriceCents { get; set; }
    public int Stock { get; set; }
    public string? Image { get; set; }
    public bool Featured { get; set; }
    public bool Active { get; set; } = true;
    public bool Enabled { get; set; } = true;
    public int Priority { get; set; }
    public bool IsNew { get; set; }
    public DateTimeOffset? RestockedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset? LastShownAt { get; set; }
    public int ExposureCount { get; set; }
}
public sealed class AppSetting { public string Key { get; set; } = ""; public string Value { get; set; } = ""; }
public sealed class AdminUser { public int Id { get; set; } public string Username { get; set; } = "admin"; public string PasswordHash { get; set; } = ""; public string Salt { get; set; } = ""; }
public sealed class InventoryEvent { public int Id { get; set; } public DateTimeOffset At { get; set; } = DateTimeOffset.UtcNow; public string Type { get; set; } = ""; public int? ProductId { get; set; } public string? Detail { get; set; } }
public sealed class SqlSource
{
    public int Id { get; set; }
    public string Name { get; set; } = "Aronium";
    public string Host { get; set; } = "";
    public string? Instance { get; set; }
    public int? Port { get; set; }
    public string Database { get; set; } = "";
    public bool IntegratedSecurity { get; set; }
    public string? Username { get; set; }
    public string? ProtectedPassword { get; set; }
    public bool Encrypt { get; set; } = true;
    public bool TrustServerCertificate { get; set; }
    public int TimeoutSeconds { get; set; } = 5;
    public bool Enabled { get; set; }
    public DateTimeOffset? LastSuccessAt { get; set; }
}
public sealed class SourceMapping
{
    public int Id { get; set; }
    public int SourceId { get; set; }
    public string ProductSchema { get; set; } = "";
    public string ProductObject { get; set; } = "";
    public string IdColumn { get; set; } = "";
    public string NameColumn { get; set; } = "";
    public string? SkuColumn { get; set; }
    public string? BarcodeColumn { get; set; }
    public string? CategoryColumn { get; set; }
    public string? PriceColumn { get; set; }
    public string? ActiveColumn { get; set; }
    public string? ColorColumn { get; set; }
    public string? SizeColumn { get; set; }
    public string StockSchema { get; set; } = "";
    public string StockObject { get; set; } = "";
    public string StockJoinColumn { get; set; } = "";
    public string StockQuantityColumn { get; set; } = "";
    public string? WarehouseColumn { get; set; }
    public string? WarehouseValue { get; set; }
    public bool Validated { get; set; }
}
public sealed class SyncRecord { public int Id { get; set; } public int SourceId { get; set; } public DateTimeOffset At { get; set; } = DateTimeOffset.UtcNow; public bool Success { get; set; } public int ProductCount { get; set; } public string? Error { get; set; } public long DurationMs { get; set; } }
