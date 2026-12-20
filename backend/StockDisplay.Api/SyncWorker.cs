using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using System.Diagnostics;

namespace StockDisplay.Api;

public sealed class DisplayHub : Hub { }

public sealed class SyncWorker(IServiceScopeFactory scopes,IHubContext<DisplayHub> hub,EventStream streams,ILogger<SyncWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while(!stoppingToken.IsCancellationRequested)
        {
            try
            {
                using var scope=scopes.CreateScope();var db=scope.ServiceProvider.GetRequiredService<StoreDb>();
                var mode=(await db.Settings.FindAsync(["mode"],stoppingToken))?.Value??"demo";
                if(mode.StartsWith("live:")&&int.TryParse(mode[5..],out var sourceId))await SyncAsync(db,scope.ServiceProvider.GetRequiredService<SqlInventoryService>(),sourceId,hub,streams,logger,stoppingToken);
                else
                {
                    var inventoryAt=await db.Settings.FindAsync(["inventoryAt"],stoppingToken);
                    var connected=(await db.Settings.FindAsync(["connected"],stoppingToken))?.Value=="true";
                    if(connected&&inventoryAt is not null){inventoryAt.Value=DateTimeOffset.UtcNow.ToString("O");await db.SaveChangesAsync(stoppingToken);}
                }
            }
            catch(Exception ex){logger.LogError(ex,"Inventory worker failed");}
            await Task.Delay(TimeSpan.FromSeconds(15),stoppingToken);
        }
    }
    public static async Task<bool> SyncAsync(StoreDb db,SqlInventoryService sql,int sourceId,IHubContext<DisplayHub> hub,EventStream streams,ILogger logger,CancellationToken ct)
    {
        var source=await db.SqlSources.FindAsync([sourceId],ct);var mapping=await db.Mappings.SingleOrDefaultAsync(x=>x.SourceId==sourceId,ct);
        if(source is null||mapping is null||!mapping.Validated||!source.Enabled)return false;
        var watch=Stopwatch.StartNew();
        try
        {
            var snapshot=await sql.ReadAsync(source,SqlInventoryService.Input(mapping),null,ct);
            if(snapshot.Count==0)throw new InvalidOperationException("Empty inventory snapshot; existing availability remains unchanged");
            var ns=$"live:{sourceId}";var local=await db.Products.Where(x=>x.Source==ns).ToDictionaryAsync(x=>x.ExternalId,ct);var seen=new HashSet<string>(StringComparer.Ordinal);
            foreach(var item in snapshot)
            {
                seen.Add(item.ExternalId);
                if(!local.TryGetValue(item.ExternalId,out var product))
                {
                    product=new Product{Source=ns,ExternalId=item.ExternalId,Enabled=true,IsNew=false};db.Products.Add(product);
                    db.Events.Add(new InventoryEvent{Type="product_discovered",Detail=item.ExternalId});
                }
                var stock=(int)Math.Clamp(Math.Floor(item.Stock),0,int.MaxValue);
                if(product.Stock!=stock)
                {
                    if(product.Stock==0&&stock>0)product.RestockedAt=DateTimeOffset.UtcNow;
                    db.Events.Add(new InventoryEvent{Type=stock==0?"out_of_stock":product.Stock==0?"restocked":stock>product.Stock?"stock_increased":"stock_decreased",ProductId=product.Id==0?null:product.Id,Detail=$"{item.ExternalId}: {product.Stock} → {stock}"});
                }
                product.Name=item.Name;product.Sku=item.Sku;product.Barcode=item.Barcode;product.Category=item.Category;product.Color=item.Color;
                product.Sizes=string.IsNullOrWhiteSpace(item.Size)?"[]":System.Text.Json.JsonSerializer.Serialize(new[]{item.Size});
                product.PriceCents=decimal.ToInt64(decimal.Round(Math.Max(0,item.Price)*100,0,MidpointRounding.AwayFromZero));
                product.Stock=stock;product.Active=item.Active;product.UpdatedAt=DateTimeOffset.UtcNow;
            }
            foreach(var product in local.Values.Where(x=>!seen.Contains(x.ExternalId))){product.Stock=0;product.Active=false;db.Events.Add(new InventoryEvent{Type="product_missing",ProductId=product.Id,Detail=product.ExternalId});}
            source.LastSuccessAt=DateTimeOffset.UtcNow;
            var inventoryAt=await db.Settings.FindAsync(["inventoryAt"],ct);if(inventoryAt is not null)inventoryAt.Value=source.LastSuccessAt.Value.ToString("O");
            watch.Stop();db.SyncRecords.Add(new SyncRecord{SourceId=sourceId,Success=true,ProductCount=snapshot.Count,DurationMs=watch.ElapsedMilliseconds});await db.SaveChangesAsync(ct);
            await hub.Clients.All.SendAsync("InventoryUpdated",new{sourceId,count=snapshot.Count,at=source.LastSuccessAt},ct);streams.Publish("refresh",new{sourceId});return true;
        }
        catch(Exception ex)
        {
            watch.Stop();logger.LogWarning(ex,"Inventory sync failed for source {SourceId}",sourceId);
            db.ChangeTracker.Clear();db.SyncRecords.Add(new SyncRecord{SourceId=sourceId,Success=false,Error=ex.Message.Length>500?ex.Message[..500]:ex.Message,DurationMs=watch.ElapsedMilliseconds});await db.SaveChangesAsync(ct);return false;
        }
    }
}
