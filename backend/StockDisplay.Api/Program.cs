using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.FileProviders;
using StockDisplay.Api;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Threading.RateLimiting;

var webRoot=Directory.Exists(Path.Combine(AppContext.BaseDirectory,"wwwroot"))?Path.Combine(AppContext.BaseDirectory,"wwwroot"):Path.GetFullPath(Path.Combine(AppContext.BaseDirectory,"..","..","..","wwwroot"));
Directory.CreateDirectory(webRoot);
var builder=WebApplication.CreateBuilder(new WebApplicationOptions{Args=args,WebRootPath=webRoot});
var dataDir=Path.GetFullPath(Environment.GetEnvironmentVariable("STOCKDISPLAY_DATA")??Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"StockDisplay"));
Directory.CreateDirectory(dataDir);Directory.CreateDirectory(Path.Combine(dataDir,"images"));
var keysDir=Path.Combine(dataDir,"keys");Directory.CreateDirectory(keysDir);
if(!OperatingSystem.IsWindows())throw new PlatformNotSupportedException("StockDisplay server requires Windows protected storage");
builder.Services.AddDataProtection().PersistKeysToFileSystem(new DirectoryInfo(keysDir)).ProtectKeysWithDpapi();
builder.Services.AddDbContext<StoreDb>(x=>x.UseSqlite($"Data Source={Path.Combine(dataDir,"stockdisplay-net.sqlite")}"));
builder.Services.AddScoped<SqlInventoryService>();builder.Services.AddSingleton<EventStream>();builder.Services.AddSingleton<ManifestCache>();
builder.Services.AddSignalR();builder.Services.AddHostedService<SyncWorker>();builder.Services.AddOpenApi();
builder.Services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme).AddCookie(x=>{
    x.Cookie.Name="stockdisplay_admin";x.Cookie.HttpOnly=true;x.Cookie.SameSite=SameSiteMode.Strict;x.Cookie.SecurePolicy=CookieSecurePolicy.SameAsRequest;x.ExpireTimeSpan=TimeSpan.FromHours(12);
    x.Events.OnRedirectToLogin=ctx=>{ctx.Response.StatusCode=401;return Task.CompletedTask;};
});
builder.Services.AddAuthorization();
builder.Services.AddRateLimiter(x=>x.AddPolicy("auth",ctx=>RateLimitPartition.GetFixedWindowLimiter(ctx.Connection.RemoteIpAddress?.ToString()??"unknown",_=>new FixedWindowRateLimiterOptions{PermitLimit=8,Window=TimeSpan.FromMinutes(1),QueueLimit=0})));
builder.WebHost.UseUrls(Environment.GetEnvironmentVariable("STOCKDISPLAY_URL")??"http://127.0.0.1:8080");
var app=builder.Build();
using(var scope=app.Services.CreateScope())await Seed.Run(scope.ServiceProvider.GetRequiredService<StoreDb>(),dataDir);
app.UseRateLimiter();app.UseAuthentication();app.UseAuthorization();
app.UseStaticFiles(new StaticFileOptions{FileProvider=new PhysicalFileProvider(Path.Combine(dataDir,"images")),RequestPath="/images"});app.UseDefaultFiles();app.UseStaticFiles();
app.MapGet("/api/health",()=>Results.Ok(new{ok=true,version="0.2.0",platform=".NET 10"}));
app.MapOpenApi("/openapi/{documentName}.json").RequireAuthorization();app.MapHub<DisplayHub>("/hubs/display");
app.MapGet("/api/events",(HttpContext ctx,EventStream stream)=>stream.Serve(ctx));
app.MapGet("/api/auth/status",async (StoreDb db,HttpContext ctx)=>Results.Ok(new{setup=!await db.Users.AnyAsync(),authenticated=ctx.User.Identity?.IsAuthenticated==true}));
app.MapPost("/api/auth/setup",async Task<IResult> (PasswordRequest body,StoreDb db)=>{
    if(await db.Users.AnyAsync())return Results.Conflict(new{error="Already configured"});
    if(body.Password is null||body.Password.Length<12)return Results.BadRequest(new{error="Use at least 12 characters"});
    var salt=RandomNumberGenerator.GetBytes(16);db.Users.Add(new AdminUser{Username="admin",Salt=Convert.ToBase64String(salt),PasswordHash=Hash(body.Password,salt)});await db.SaveChangesAsync();return Results.Ok(new{ok=true});
}).RequireRateLimiting("auth");
app.MapPost("/api/auth/login",async Task<IResult> (PasswordRequest body,StoreDb db,HttpContext ctx)=>{
    var user=await db.Users.SingleOrDefaultAsync(x=>x.Username=="admin");if(user is null||body.Password is null||!Verify(body.Password,user))return Results.Unauthorized();
    var identity=new ClaimsIdentity([new Claim(ClaimTypes.Name,"admin"),new Claim(ClaimTypes.Role,"Admin")],CookieAuthenticationDefaults.AuthenticationScheme);
    await ctx.SignInAsync(CookieAuthenticationDefaults.AuthenticationScheme,new ClaimsPrincipal(identity));return Results.Ok(new{ok=true});
}).RequireRateLimiting("auth");
app.MapPost("/api/auth/logout",async (HttpContext ctx)=>{await ctx.SignOutAsync();return Results.Ok(new{ok=true});});
app.MapGet("/api/manifest",async (StoreDb db,ManifestCache cache)=>{
    var settings=await ReadSettings(db);var now=DateTimeOffset.UtcNow;var fresh=settings.Connected&&now-settings.InventoryAt<=TimeSpan.FromSeconds(settings.MaxAgeSeconds);
    if(cache.Value is not null&&cache.Fresh==fresh&&now-cache.At<TimeSpan.FromSeconds(45))return Results.Ok(cache.Value);
    var all=await db.Products.Where(x=>x.Source==settings.Mode).ToListAsync();var available=fresh?all.Where(x=>Eligible(x,settings)).ToList():new List<Product>();
    var selected=Rotate(available,6).Select(ToDto).ToList();var value=new{settings,fresh,generatedAt=now,products=selected,eligibleCount=available.Count};cache.Set(value,fresh,now);return Results.Ok(value);
});
var api=app.MapGroup("/api").RequireAuthorization();
api.MapGet("/dashboard",async (StoreDb db)=>{
    var s=await ReadSettings(db);var items=await db.Products.Where(x=>x.Source==s.Mode).ToListAsync();
    return Results.Ok(new{settings=s,stats=new{total=items.Count,inStock=items.Count(x=>x.Stock>0),outOfStock=items.Count(x=>x.Stock==0),lowStock=items.Count(x=>x.Stock is >0 and <=10),withImages=items.Count(x=>x.Image is not null),eligible=items.Count(x=>Eligible(x,s)),featured=items.Count(x=>x.Featured)},recent=await db.Events.OrderByDescending(x=>x.Id).Take(12).ToListAsync()});
});
api.MapGet("/products",async (StoreDb db,string? q,int? page)=>{
    var mode=await Get(db,"mode","demo");var query=db.Products.Where(x=>x.Source==mode);
    if(!string.IsNullOrWhiteSpace(q)){var term=q.Trim().ToLower();query=query.Where(x=>x.Name.ToLower().Contains(term)||x.Sku.ToLower().Contains(term)||x.Category.ToLower().Contains(term));}
    var total=await query.CountAsync();var p=Math.Max(1,page??1);var rows=await query.OrderBy(x=>x.Id).Skip((p-1)*24).Take(24).ToListAsync();return Results.Ok(new{items=rows.Select(ToDto),total,page=p,pages=(int)Math.Ceiling(total/24d)});
});
api.MapGet("/settings",async (StoreDb db)=>Results.Ok(await ReadSettings(db)));
api.MapPatch("/settings",async Task<IResult> (SettingsUpdate body,StoreDb db,ManifestCache cache,EventStream stream,IHubContext<DisplayHub> hub)=>{
    if(body.StoreName is {Length: >0 and <=80})await Set(db,"storeName",body.StoreName.Trim());
    if(body.Currency is not null&&System.Text.RegularExpressions.Regex.IsMatch(body.Currency,"^[A-Z]{3}$"))await Set(db,"currency",body.Currency);
    if(body.Threshold is >=1 and <=1000)await Set(db,"threshold",body.Threshold.Value.ToString());
    if(body.MaxAgeSeconds is >=15 and <=3600)await Set(db,"maxAgeSeconds",body.MaxAgeSeconds.Value.ToString());
    if(body.Template is "auto" or "grid" or "spotlight" or "collection" or "new")await Set(db,"template",body.Template);
    await db.SaveChangesAsync();await Notify(cache,stream,hub);return Results.Ok(await ReadSettings(db));
});
api.MapPost("/simulate",async Task<IResult> (SimulateInput body,StoreDb db,ManifestCache cache,EventStream stream,IHubContext<DisplayHub> hub)=>{
    if(await Get(db,"mode","demo")!="demo")return Results.Conflict(new{error="Demo mode only"});
    if(body.Action is "disconnect" or "reconnect"){
        await Set(db,"connected",body.Action=="reconnect"?"true":"false");if(body.Action=="reconnect")await Set(db,"inventoryAt",DateTimeOffset.UtcNow.ToString("O"));
    }else if(body.Action=="reset"){
        await db.Products.Where(x=>x.Source=="demo").ExecuteDeleteAsync();await Seed.Run(db,dataDir);await Set(db,"connected","true");await Set(db,"inventoryAt",DateTimeOffset.UtcNow.ToString("O"));
    }else if(body.Action=="new"){
        var sku=$"SD-NEW-{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}";db.Products.Add(new Product{Source="demo",ExternalId=sku,Sku=sku,Name="New Arrival / Studio Jacket",Category="Jackets",Color="Stone",Sizes="[\"S\",\"M\",\"L\"]",PriceCents=5900,Stock=35,Image="/images/SD-0006.svg",Featured=true,Priority=30,IsNew=true});await Set(db,"inventoryAt",DateTimeOffset.UtcNow.ToString("O"));
    }else{
        var p=await db.Products.SingleOrDefaultAsync(x=>x.Source=="demo"&&x.Id==body.Id);if(p is null)return Results.NotFound(new{error="Product not found"});var old=p.Stock;
        switch(body.Action){case "sale":p.Stock=Math.Max(0,old-Math.Max(1,body.Amount??1));break;case "sellout":p.Stock=0;break;case "restock":p.Stock=old+Math.Max(1,body.Amount??25);break;case "price":p.PriceCents=body.PriceCents is >=0?body.PriceCents.Value:p.PriceCents+500;break;default:return Results.BadRequest(new{error="Invalid action"});}
        if(old==0&&p.Stock>0)p.RestockedAt=DateTimeOffset.UtcNow;p.UpdatedAt=DateTimeOffset.UtcNow;db.Events.Add(new InventoryEvent{Type=body.Action,ProductId=p.Id,Detail=$"{old} → {p.Stock}"});await Set(db,"inventoryAt",DateTimeOffset.UtcNow.ToString("O"));
    }
    db.Events.Add(new InventoryEvent{Type=body.Action});await db.SaveChangesAsync();await Notify(cache,stream,hub);return Results.Ok(new{ok=true});
});
api.MapPatch("/products/{id:int}/advertising",async Task<IResult> (int id,AdvertisingUpdate body,StoreDb db,ManifestCache cache,EventStream stream,IHubContext<DisplayHub> hub)=>{
    var mode=await Get(db,"mode","demo");var p=await db.Products.SingleOrDefaultAsync(x=>x.Id==id&&x.Source==mode);if(p is null)return Results.NotFound();
    if(body.Enabled.HasValue)p.Enabled=body.Enabled.Value;if(body.Featured.HasValue)p.Featured=body.Featured.Value;if(body.Priority.HasValue)p.Priority=Math.Clamp(body.Priority.Value,-50,100);
    await db.SaveChangesAsync();await Notify(cache,stream,hub);return Results.Ok(new{ok=true});
});
api.MapPost("/products/{id:int}/image",async Task<IResult> (int id,ImageInput body,StoreDb db,ManifestCache cache,EventStream stream,IHubContext<DisplayHub> hub)=>{
    var mode=await Get(db,"mode","demo");var p=await db.Products.SingleOrDefaultAsync(x=>x.Id==id&&x.Source==mode);if(p is null)return Results.NotFound();
    var match=System.Text.RegularExpressions.Regex.Match(body.Data??"","^data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$");if(!match.Success)return Results.BadRequest(new{error="Use PNG, JPEG or WebP"});
    byte[] bytes;try{bytes=Convert.FromBase64String(match.Groups[2].Value);}catch{return Results.BadRequest(new{error="Invalid image encoding"});}
    if(bytes.Length<12||bytes.Length>5_000_000)return Results.BadRequest(new{error="Image size must be under 5 MB"});
    var format=match.Groups[1].Value;var valid=format=="png"?bytes.AsSpan(0,8).SequenceEqual(Convert.FromHexString("89504e470d0a1a0a")):format=="jpeg"?bytes[0]==255&&bytes[1]==216:Encoding.ASCII.GetString(bytes,0,4)=="RIFF"&&Encoding.ASCII.GetString(bytes,8,4)=="WEBP";
    if(!valid)return Results.BadRequest(new{error="Invalid image contents"});
    var ext=format=="jpeg"?"jpg":format;var name=$"product-{p.Id}-{Guid.NewGuid():N}.{ext}";await File.WriteAllBytesAsync(Path.Combine(dataDir,"images",name),bytes);
    p.Image=$"/images/{name}";await db.SaveChangesAsync();await Notify(cache,stream,hub);return Results.Ok(new{image=p.Image});
});
api.MapGet("/sql/sources",async (StoreDb db)=>Results.Ok((await db.SqlSources.ToListAsync()).Select(x=>new{x.Id,x.Name,x.Host,x.Instance,x.Port,x.Database,x.IntegratedSecurity,x.Username,x.Encrypt,x.TrustServerCertificate,x.TimeoutSeconds,x.Enabled,x.LastSuccessAt})));
api.MapPost("/sql/test",async Task<IResult> (SqlConnectionInput body,SqlInventoryService sql,HttpContext ctx)=>{
    try{SqlInventoryService.Validate(body);await sql.TestAsync(SqlInventoryService.ToSource(body),ctx.RequestAborted);return Results.Ok(new{ok=true});}
    catch(Exception ex){return Results.BadRequest(new{error=ex is ArgumentException?ex.Message:"Connection failed. Check server, credentials, encryption, and SELECT permission."});}
}).RequireRateLimiting("auth");
api.MapPost("/sql/sources",async Task<IResult> (SqlConnectionInput body,SqlInventoryService sql,StoreDb db,HttpContext ctx)=>{
    try{SqlInventoryService.Validate(body);var source=SqlInventoryService.ToSource(body);await sql.TestAsync(source,ctx.RequestAborted);db.SqlSources.Add(source);await db.SaveChangesAsync();return Results.Json(new{id=source.Id,source.Name},statusCode:201);}
    catch(Exception ex){return Results.BadRequest(new{error=ex is ArgumentException?ex.Message:"Connection test failed; configuration was not saved."});}
}).RequireRateLimiting("auth");
api.MapGet("/sql/{id:int}/schema",async Task<IResult> (int id,StoreDb db,SqlInventoryService sql,HttpContext ctx)=>{
    var source=await db.SqlSources.FindAsync([id],ctx.RequestAborted);if(source is null)return Results.NotFound();
    try{return Results.Ok(await sql.DiscoverAsync(source,ctx.RequestAborted));}catch{return Results.BadRequest(new{error="Schema discovery failed; check connection and SELECT permission."});}
});
api.MapPost("/sql/{id:int}/preview",async Task<IResult> (int id,MappingInput body,StoreDb db,SqlInventoryService sql,HttpContext ctx)=>{
    var source=await db.SqlSources.FindAsync([id],ctx.RequestAborted);if(source is null)return Results.NotFound();
    try{var rows=await sql.ReadAsync(source,body,50,ctx.RequestAborted);return Results.Ok(new{items=rows,count=rows.Count});}catch(Exception ex){return Results.BadRequest(new{error=ex is ArgumentException?ex.Message:"Mapping preview failed. Verify product and stock columns."});}
});
api.MapPost("/sql/{id:int}/mapping",async Task<IResult> (int id,MappingInput body,StoreDb db,SqlInventoryService sql,HttpContext ctx)=>{
    var source=await db.SqlSources.FindAsync([id],ctx.RequestAborted);if(source is null)return Results.NotFound();
    try{var preview=await sql.ReadAsync(source,body,50,ctx.RequestAborted);if(preview.Count==0)return Results.BadRequest(new{error="Preview is empty; mapping not saved"});
        var mapping=await db.Mappings.SingleOrDefaultAsync(x=>x.SourceId==id)??new SourceMapping{SourceId=id};if(mapping.Id==0)db.Mappings.Add(mapping);SqlInventoryService.Copy(body,mapping);await Set(db,$"stockValidated:{id}","false");await db.SaveChangesAsync();return Results.Ok(new{ok=true,previewCount=preview.Count});}
    catch(Exception ex){return Results.BadRequest(new{error=ex is ArgumentException?ex.Message:"Mapping validation failed"});}
});
api.MapPost("/sql/{id:int}/validate-stock",async Task<IResult> (int id,StockCheckRequest body,StoreDb db,SqlInventoryService sql,HttpContext ctx)=>{
    var source=await db.SqlSources.FindAsync([id],ctx.RequestAborted);var mapping=await db.Mappings.SingleOrDefaultAsync(x=>x.SourceId==id,ctx.RequestAborted);
    if(source is null||mapping is null)return Results.NotFound(new{error="Save a mapping first"});
    if(body.Samples is null||body.Samples.Count<2||body.Samples.Any(x=>string.IsNullOrWhiteSpace(x.ExternalId)||x.ExpectedStock<0))return Results.BadRequest(new{error="Enter at least two known product IDs and stock quantities"});
    try{
        var rows=await sql.ReadAsync(source,SqlInventoryService.Input(mapping),null,ctx.RequestAborted);var found=rows.ToDictionary(x=>x.ExternalId,StringComparer.Ordinal);
        var checks=body.Samples.Select(x=>new{x.ExternalId,x.ExpectedStock,ActualStock=found.TryGetValue(x.ExternalId,out var row)?row.Stock:(decimal?)null}).ToList();
        if(checks.Any(x=>x.ActualStock!=x.ExpectedStock))return Results.BadRequest(new{error="Stock values do not match; check the mapping or stock calculation",checks});
        await Set(db,$"stockValidated:{id}","true");await db.SaveChangesAsync();return Results.Ok(new{ok=true,checks});
    }catch{return Results.BadRequest(new{error="Stock validation query failed"});}
});
api.MapPost("/sql/{id:int}/activate",async Task<IResult> (int id,StoreDb db,SqlInventoryService sql,IHubContext<DisplayHub> hub,EventStream stream,ManifestCache cache,ILogger<Program> logger,HttpContext ctx)=>{
    if(await Get(db,$"stockValidated:{id}","false")!="true")return Results.BadRequest(new{error="Validate at least two known stock examples before enabling live mode"});
    var source=await db.SqlSources.FindAsync([id],ctx.RequestAborted);if(source is null)return Results.NotFound();source.Enabled=true;await db.SaveChangesAsync();
    if(!await SyncWorker.SyncAsync(db,sql,id,hub,stream,logger,ctx.RequestAborted)){var failed=await db.SqlSources.FindAsync([id],ctx.RequestAborted);if(failed is not null){failed.Enabled=false;await db.SaveChangesAsync();}return Results.BadRequest(new{error="Initial sync failed; demo mode remains active"});}
    await Set(db,"mode",$"live:{id}");await Set(db,"connected","true");await db.SaveChangesAsync();await Notify(cache,stream,hub);return Results.Ok(new{ok=true,mode=$"live:{id}"});
});
api.MapPost("/sql/{id:int}/sync",async Task<IResult> (int id,StoreDb db,SqlInventoryService sql,IHubContext<DisplayHub> hub,EventStream stream,ManifestCache cache,ILogger<Program> logger,HttpContext ctx)=>{
    var success=await SyncWorker.SyncAsync(db,sql,id,hub,stream,logger,ctx.RequestAborted);if(!success)return Results.BadRequest(new{error="Synchronisation failed"});cache.Invalidate();return Results.Ok(new{ok=true});
});
api.MapPost("/mode/demo",async (StoreDb db,ManifestCache cache,EventStream stream,IHubContext<DisplayHub> hub)=>{await Set(db,"mode","demo");await Set(db,"connected","true");await Set(db,"inventoryAt",DateTimeOffset.UtcNow.ToString("O"));await db.SaveChangesAsync();await Notify(cache,stream,hub);return Results.Ok(new{mode="demo"});});
api.MapGet("/diagnostics",async (StoreDb db)=>Results.Ok(new{lastSync=await db.SyncRecords.OrderByDescending(x=>x.Id).Take(10).ToListAsync(),sources=(await db.SqlSources.ToListAsync()).Select(x=>new{x.Id,x.Name,x.LastSuccessAt,x.Enabled})}));
app.MapGet("/admin",(IWebHostEnvironment env)=>Results.File(Path.Combine(env.WebRootPath,"index.html"),"text/html"));
app.MapGet("/admin/{**path}",(IWebHostEnvironment env)=>Results.File(Path.Combine(env.WebRootPath,"index.html"),"text/html"));
app.MapGet("/display",(IWebHostEnvironment env)=>Results.File(Path.Combine(env.WebRootPath,"index.html"),"text/html"));
app.Run();

static string Hash(string password,byte[] salt)=>Convert.ToBase64String(Rfc2898DeriveBytes.Pbkdf2(password,salt,210_000,HashAlgorithmName.SHA256,32));
static bool Verify(string password,AdminUser user)=>CryptographicOperations.FixedTimeEquals(Convert.FromBase64String(user.PasswordHash),Convert.FromBase64String(Hash(password,Convert.FromBase64String(user.Salt))));
static async Task<string> Get(StoreDb db,string key,string fallback)=>(await db.Settings.FindAsync(key))?.Value??fallback;
static async Task Set(StoreDb db,string key,string value){var row=await db.Settings.FindAsync(key);if(row is null)db.Settings.Add(new AppSetting{Key=key,Value=value});else row.Value=value;}
static async Task<DisplaySettings> ReadSettings(StoreDb db){var values=await db.Settings.ToDictionaryAsync(x=>x.Key,x=>x.Value);string v(string k,string f)=>values.GetValueOrDefault(k,f);return new(v("storeName","CMD Fashion Wholesale"),v("currency","USD"),int.Parse(v("threshold","5")),int.Parse(v("maxAgeSeconds","120")),v("template","auto"),v("mode","demo"),v("connected","true")=="true",DateTimeOffset.Parse(v("inventoryAt",DateTimeOffset.MinValue.ToString("O"))));}
static bool Eligible(Product p,DisplaySettings s)=>p.Active&&p.Enabled&&p.Image is not null&&p.PriceCents>0&&p.Stock>=s.Threshold&&p.Stock>0&&s.Connected&&DateTimeOffset.UtcNow-s.InventoryAt<=TimeSpan.FromSeconds(s.MaxAgeSeconds);
static object ToDto(Product p)=>new{id=p.Id,source=p.Source,externalId=p.ExternalId,name=p.Name,sku=p.Sku,barcode=p.Barcode,category=p.Category,color=p.Color,sizes=JsonSerializer.Deserialize<string[]>(p.Sizes)??[],price_cents=p.PriceCents,stock=p.Stock,image=p.Image,featured=p.Featured,enabled=p.Enabled,priority=p.Priority,is_new=p.IsNew,restocked_at=p.RestockedAt,updated_at=p.UpdatedAt,last_shown_at=p.LastShownAt,exposure_count=p.ExposureCount};
static List<Product> Rotate(List<Product> pool,int count){var chosen=new List<Product>();var now=DateTimeOffset.UtcNow;while(pool.Count>0&&chosen.Count<count){var w=pool.Select(p=>Math.Max(1,10+p.Priority+(p.Featured?40:0)+(p.IsNew?30:0)+(p.RestockedAt.HasValue&&now-p.RestockedAt.Value<TimeSpan.FromDays(1)?25:0)+(p.Stock>=50?20:0)+(p.Stock<=10?-20:0)+(p.LastShownAt.HasValue&&now-p.LastShownAt.Value<TimeSpan.FromMinutes(1)?-40:0)+(!p.LastShownAt.HasValue||now-p.LastShownAt.Value>TimeSpan.FromHours(1)?30:0)-Math.Min(30,p.ExposureCount))).ToArray();var draw=Random.Shared.Next(w.Sum());var index=0;for(;index<w.Length-1;index++){draw-=w[index];if(draw<0)break;}chosen.Add(pool[index]);pool.RemoveAt(index);}return chosen;}
static async Task Notify(ManifestCache cache,EventStream stream,IHubContext<DisplayHub> hub){cache.Invalidate();stream.Publish("refresh");await hub.Clients.All.SendAsync("InventoryUpdated",new{at=DateTimeOffset.UtcNow});}

public sealed record PasswordRequest(string? Password);
public sealed record DisplaySettings(string StoreName,string Currency,int Threshold,int MaxAgeSeconds,string Template,string Mode,bool Connected,DateTimeOffset InventoryAt);
public sealed record SettingsUpdate(string? StoreName,string? Currency,int? Threshold,int? MaxAgeSeconds,string? Template);
public sealed record SimulateInput(string Action,int? Id,int? Amount,long? PriceCents);
public sealed record AdvertisingUpdate(bool? Enabled,bool? Featured,int? Priority);
public sealed record ImageInput(string? Data);
public sealed record StockCheck(string ExternalId,decimal ExpectedStock);
public sealed record StockCheckRequest(List<StockCheck> Samples);
public sealed class ManifestCache {public object? Value{get;private set;}public bool Fresh{get;private set;}public DateTimeOffset At{get;private set;}public void Set(object value,bool fresh,DateTimeOffset at){Value=value;Fresh=fresh;At=at;}public void Invalidate()=>Value=null;}
