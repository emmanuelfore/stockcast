using Microsoft.EntityFrameworkCore;
using System.Security;

namespace StockDisplay.Api;

public static class Seed
{
    private static readonly (string Name,string Category,string Tone)[] Kinds = [
        ("Linen Shirt","Shirts","#c9b99d"),("Oxford Shirt","Shirts","#899db1"),("Relaxed Tee","T-Shirts","#d3a68a"),
        ("Cargo Pants","Pants","#6f7664"),("Wide Leg Pants","Pants","#b09c89"),("Denim Jacket","Jackets","#6581a0"),
        ("Canvas Jacket","Jackets","#9e8772"),("Ribbed Dress","Dresses","#b67f83"),("Wrap Dress","Dresses","#819e91"),
        ("Knit Sweater","Knitwear","#b7a399"),("Zip Hoodie","Knitwear","#8b909c"),("Pleated Skirt","Skirts","#a88c94")];
    private static readonly string[] Colors = ["Sand","Slate","Olive","Cream","Black"];
    public static async Task Run(StoreDb db,string dataDir)
    {
        await db.Database.MigrateAsync();
        var defaults=new Dictionary<string,string>{{"mode","demo"},{"storeName","CMD Fashion Wholesale"},{"currency","USD"},{"threshold","5"},{"maxAgeSeconds","120"},{"template","auto"},{"connected","true"},{"inventoryAt",DateTimeOffset.UtcNow.ToString("O")}};
        foreach(var (key,value) in defaults)if(!await db.Settings.AnyAsync(x=>x.Key==key))db.Settings.Add(new AppSetting{Key=key,Value=value});
        var existingName=await db.Settings.FindAsync("storeName");
        if(existingName is not null&&existingName.Value=="STOCK / DISPLAY")existingName.Value="CMD Fashion Wholesale";
        if(!await db.Products.AnyAsync(x=>x.Source=="demo"))
        {
            var imageDir=Path.Combine(dataDir,"images");Directory.CreateDirectory(imageDir);
            for(var i=0;i<60;i++)
            {
                var kind=Kinds[i%Kinds.Length];var color=Colors[i/Kinds.Length];var sku=$"SD-{i+1:0000}";
                var file=Path.Combine(imageDir,sku+".svg");
                if(!File.Exists(file))await File.WriteAllTextAsync(file,Art(kind.Name,color,kind.Tone,i));
                db.Products.Add(new Product{Source="demo",ExternalId=sku,Sku=sku,Name=$"{color} {kind.Name}",Category=kind.Category,Color=color,Sizes="[\"S\",\"M\",\"L\",\"XL\"]",PriceCents=1800+(i%12)*375,Stock=i%13==0?0:i%11==0?3:7+(i*7)%83,Image=$"/images/{sku}.svg",Featured=i%9==0,Priority=i%9==0?30:0,IsNew=i>51});
            }
            db.Events.Add(new InventoryEvent{Type="demo_seed",Detail="60 fictional products"});
        }
        await db.SaveChangesAsync();
    }
    private static string Art(string kind,string color,string tone,int i)
    {
        var garment=kind.Contains("Pants")?"<path d='M285 125h230l-24 500h-83l-32-285-34 285h-83z'/>":kind.Contains("Skirt")?"<path d='M325 125h150l70 475H255z'/>":kind.Contains("Dress")?"<path d='M327 118h146l61 482H266z'/>":"<path d='M326 118h148l82 75-38 85-45-25v350H327V253l-45 25-38-85z'/>";
        return $"<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 800 800'><rect width='800' height='800' fill='#e8e2d8'/><circle cx='650' cy='140' r='160' fill='#fff' opacity='.26'/><ellipse cx='400' cy='675' rx='190' ry='28' fill='#aa9f94'/><g fill='{tone}' stroke='#655d59' stroke-opacity='.25' stroke-width='3'>{garment}</g><text x='40' y='740' font-family='Arial' font-size='24' letter-spacing='5' fill='#625c59'>{SecurityElement.Escape(color.ToUpperInvariant())} / {i+1:00}</text></svg>";
    }
}
