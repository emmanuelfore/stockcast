using Dapper;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using System.Security.Cryptography;

namespace StockDisplay.Api;

public sealed record SqlConnectionInput(string Name,string Host,string? Instance,int? Port,string Database,bool IntegratedSecurity,string? Username,string? Password,bool Encrypt=true,bool TrustServerCertificate=false,int TimeoutSeconds=5);
public sealed record ColumnInfo(string Name,string DataType,bool Nullable);
public sealed record DbObjectInfo(string Schema,string Name,string Type,List<ColumnInfo> Columns);
public sealed record MappingInput(string ProductSchema,string ProductObject,string IdColumn,string NameColumn,string? SkuColumn,string? BarcodeColumn,string? CategoryColumn,string? PriceColumn,string? ActiveColumn,string? ColorColumn,string? SizeColumn,string StockSchema,string StockObject,string StockJoinColumn,string StockQuantityColumn,string? WarehouseColumn,string? WarehouseValue);
public sealed record InventoryRow(string ExternalId,string Name,string Sku,string? Barcode,string Category,decimal Price,decimal Stock,bool Active,string? Color,string? Size);

public sealed class SqlInventoryService
{
    public static string Protect(string secret) { if(!OperatingSystem.IsWindows())throw new PlatformNotSupportedException("Windows credential storage is required");return Convert.ToBase64String(ProtectedData.Protect(System.Text.Encoding.UTF8.GetBytes(secret),null,DataProtectionScope.CurrentUser)); }
    public static string Unprotect(string secret) { if(!OperatingSystem.IsWindows())throw new PlatformNotSupportedException("Windows credential storage is required");return System.Text.Encoding.UTF8.GetString(ProtectedData.Unprotect(Convert.FromBase64String(secret),null,DataProtectionScope.CurrentUser)); }
    public static void Validate(SqlConnectionInput x)
    {
        if(string.IsNullOrWhiteSpace(x.Host)||x.Host.Length>255||string.IsNullOrWhiteSpace(x.Database)||x.Database.Length>128)throw new ArgumentException("Host and database are required");
        if(x.Port is <1 or >65535 || x.TimeoutSeconds is <1 or >30)throw new ArgumentException("Invalid port or timeout");
        if(!x.IntegratedSecurity&&(string.IsNullOrWhiteSpace(x.Username)||string.IsNullOrWhiteSpace(x.Password)))throw new ArgumentException("SQL username and password are required");
        if(x.Instance is { Length: > 128 })throw new ArgumentException("Invalid instance name");
    }
    public static SqlSource ToSource(SqlConnectionInput x)=>new(){Name=x.Name,Host=x.Host.Trim(),Instance=x.Instance?.Trim(),Port=x.Port,Database=x.Database.Trim(),IntegratedSecurity=x.IntegratedSecurity,Username=x.IntegratedSecurity?null:x.Username,ProtectedPassword=x.IntegratedSecurity?null:Protect(x.Password!),Encrypt=x.Encrypt,TrustServerCertificate=x.TrustServerCertificate,TimeoutSeconds=x.TimeoutSeconds};
    public SqlConnection Connection(SqlSource source)
    {
        var builder=new SqlConnectionStringBuilder{DataSource=source.Port.HasValue?$"{source.Host},{source.Port}":string.IsNullOrWhiteSpace(source.Instance)?source.Host:$"{source.Host}\\{source.Instance}",InitialCatalog=source.Database,IntegratedSecurity=source.IntegratedSecurity,Encrypt=source.Encrypt,TrustServerCertificate=source.TrustServerCertificate,ConnectTimeout=source.TimeoutSeconds,ApplicationIntent=ApplicationIntent.ReadOnly,ConnectRetryCount=0,Pooling=true};
        if(!source.IntegratedSecurity){builder.UserID=source.Username;builder.Password=Unprotect(source.ProtectedPassword!);}
        return new SqlConnection(builder.ConnectionString);
    }
    public async Task TestAsync(SqlSource source,CancellationToken ct)
    {
        await using var connection=Connection(source);await connection.OpenAsync(ct);
        await connection.ExecuteScalarAsync<int>(new CommandDefinition("SELECT 1",commandTimeout:source.TimeoutSeconds,cancellationToken:ct));
    }
    public async Task<List<DbObjectInfo>> DiscoverAsync(SqlSource source,CancellationToken ct)
    {
        await using var connection=Connection(source);await connection.OpenAsync(ct);
        const string sql="""
            SELECT s.name AS [Schema],o.name AS [Name],CASE o.type WHEN 'U' THEN 'TABLE' ELSE 'VIEW' END AS [Type],c.name AS ColumnName,t.name AS DataType,c.is_nullable AS Nullable
            FROM sys.objects o JOIN sys.schemas s ON o.schema_id=s.schema_id
            JOIN sys.columns c ON c.object_id=o.object_id JOIN sys.types t ON c.user_type_id=t.user_type_id
            WHERE o.type IN ('U','V') AND o.is_ms_shipped=0 ORDER BY s.name,o.name,c.column_id
            """;
        var rows=await connection.QueryAsync<ColumnRow>(new CommandDefinition(sql,commandTimeout:source.TimeoutSeconds,cancellationToken:ct));
        return rows.GroupBy(x=>(x.Schema,x.Name,x.Type)).Select(g=>new DbObjectInfo(g.Key.Schema,g.Key.Name,g.Key.Type,g.Select(c=>new ColumnInfo(c.ColumnName,c.DataType,c.Nullable)).ToList())).ToList();
    }
    private sealed class ColumnRow { public string Schema { get; set; }=""; public string Name { get; set; }=""; public string Type { get; set; }=""; public string ColumnName { get; set; }=""; public string DataType { get; set; }=""; public bool Nullable { get; set; } }
    private static string Q(string value)=>"["+value.Replace("]","]]",StringComparison.Ordinal)+"]";
    public async Task ValidateMappingAsync(SqlSource source,MappingInput m,CancellationToken ct)
    {
        var schema=await DiscoverAsync(source,ct);
        var product=schema.SingleOrDefault(x=>x.Schema==m.ProductSchema&&x.Name==m.ProductObject)??throw new ArgumentException("Product source not found");
        var stock=schema.SingleOrDefault(x=>x.Schema==m.StockSchema&&x.Name==m.StockObject)??throw new ArgumentException("Stock source not found");
        foreach(var name in new[]{m.IdColumn,m.NameColumn,m.SkuColumn,m.BarcodeColumn,m.CategoryColumn,m.PriceColumn,m.ActiveColumn,m.ColorColumn,m.SizeColumn}.Where(x=>!string.IsNullOrWhiteSpace(x)))if(!product.Columns.Any(x=>x.Name==name))throw new ArgumentException($"Product column {name} not found");
        foreach(var name in new[]{m.StockJoinColumn,m.StockQuantityColumn,m.WarehouseColumn}.Where(x=>!string.IsNullOrWhiteSpace(x)))if(!stock.Columns.Any(x=>x.Name==name))throw new ArgumentException($"Stock column {name} not found");
        if(string.IsNullOrWhiteSpace(m.IdColumn)||string.IsNullOrWhiteSpace(m.NameColumn)||string.IsNullOrWhiteSpace(m.PriceColumn)||string.IsNullOrWhiteSpace(m.StockJoinColumn)||string.IsNullOrWhiteSpace(m.StockQuantityColumn))throw new ArgumentException("Product ID, name, price, stock join, and stock quantity columns are required");
    }
    public async Task<List<InventoryRow>> ReadAsync(SqlSource source,MappingInput m,int? limit,CancellationToken ct)
    {
        await ValidateMappingAsync(source,m,ct);
        string field(string? c,string fallback)=>string.IsNullOrWhiteSpace(c)?fallback:$"CONVERT(nvarchar(450),p.{Q(c)})";
        var top=limit.HasValue?"TOP (@Limit) ":"";
        var warehouse=string.IsNullOrWhiteSpace(m.WarehouseColumn)||string.IsNullOrWhiteSpace(m.WarehouseValue)?"":$"WHERE CONVERT(nvarchar(450),{Q(m.WarehouseColumn)})=@Warehouse";
        var price=string.IsNullOrWhiteSpace(m.PriceColumn)?"CAST(0 AS decimal(19,4))":$"COALESCE(TRY_CONVERT(decimal(19,4),p.{Q(m.PriceColumn)}),0)";
        var active=string.IsNullOrWhiteSpace(m.ActiveColumn)?"CAST(1 AS bit)":$"COALESCE(TRY_CONVERT(bit,p.{Q(m.ActiveColumn)}),0)";
        var sql=$"""
            SELECT {top}CONVERT(nvarchar(450),p.{Q(m.IdColumn)}) AS ExternalId,
              CONVERT(nvarchar(450),p.{Q(m.NameColumn)}) AS Name,
              {field(m.SkuColumn,"CONVERT(nvarchar(450),p."+Q(m.IdColumn)+")")} AS Sku,
              {field(m.BarcodeColumn,"NULL")} AS Barcode,
              {field(m.CategoryColumn,"'Uncategorised'")} AS Category,
              {price} AS Price,COALESCE(s.Quantity,0) AS Stock,{active} AS Active,
              {field(m.ColorColumn,"NULL")} AS Color,{field(m.SizeColumn,"NULL")} AS Size
            FROM {Q(m.ProductSchema)}.{Q(m.ProductObject)} p
            LEFT JOIN (SELECT CONVERT(nvarchar(450),{Q(m.StockJoinColumn)}) AS ExternalId,
              SUM(COALESCE(TRY_CONVERT(decimal(19,3),{Q(m.StockQuantityColumn)}),0)) AS Quantity
              FROM {Q(m.StockSchema)}.{Q(m.StockObject)} {warehouse}
              GROUP BY CONVERT(nvarchar(450),{Q(m.StockJoinColumn)})) s
              ON s.ExternalId=CONVERT(nvarchar(450),p.{Q(m.IdColumn)})
            ORDER BY CONVERT(nvarchar(450),p.{Q(m.IdColumn)})
            """;
        await using var connection=Connection(source);await connection.OpenAsync(ct);
        var rows=await connection.QueryAsync<InventoryRow>(new CommandDefinition(sql,new{Limit=limit,Warehouse=m.WarehouseValue},commandTimeout:Math.Max(source.TimeoutSeconds,30),cancellationToken:ct));
        var list=rows.ToList();
        if(list.Any(x=>string.IsNullOrWhiteSpace(x.ExternalId)||string.IsNullOrWhiteSpace(x.Name)))throw new InvalidOperationException("One or more mapped products lack an ID or name; snapshot was rejected");
        if(list.Any(x=>x.Price<=0))throw new InvalidOperationException("One or more mapped prices are missing or invalid; verify the price column before synchronising");
        if(list.Select(x=>x.ExternalId).Distinct(StringComparer.Ordinal).Count()!=list.Count)throw new InvalidOperationException("Product IDs are not unique; adjust the mapping before synchronising");
        return list;
    }
    public static MappingInput Input(SourceMapping m)=>new(m.ProductSchema,m.ProductObject,m.IdColumn,m.NameColumn,m.SkuColumn,m.BarcodeColumn,m.CategoryColumn,m.PriceColumn,m.ActiveColumn,m.ColorColumn,m.SizeColumn,m.StockSchema,m.StockObject,m.StockJoinColumn,m.StockQuantityColumn,m.WarehouseColumn,m.WarehouseValue);
    public static void Copy(MappingInput input,SourceMapping m)
    {
        m.ProductSchema=input.ProductSchema;m.ProductObject=input.ProductObject;m.IdColumn=input.IdColumn;m.NameColumn=input.NameColumn;m.SkuColumn=input.SkuColumn;m.BarcodeColumn=input.BarcodeColumn;m.CategoryColumn=input.CategoryColumn;m.PriceColumn=input.PriceColumn;m.ActiveColumn=input.ActiveColumn;m.ColorColumn=input.ColorColumn;m.SizeColumn=input.SizeColumn;m.StockSchema=input.StockSchema;m.StockObject=input.StockObject;m.StockJoinColumn=input.StockJoinColumn;m.StockQuantityColumn=input.StockQuantityColumn;m.WarehouseColumn=input.WarehouseColumn;m.WarehouseValue=input.WarehouseValue;m.Validated=true;
    }
}
