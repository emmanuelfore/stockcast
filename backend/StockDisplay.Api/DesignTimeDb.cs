using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace StockDisplay.Api;

public sealed class DesignTimeDb : IDesignTimeDbContextFactory<StoreDb>
{
    public StoreDb CreateDbContext(string[] args)
    {
        var options=new DbContextOptionsBuilder<StoreDb>().UseSqlite("Data Source=stockdisplay-design.sqlite").Options;
        return new StoreDb(options);
    }
}
