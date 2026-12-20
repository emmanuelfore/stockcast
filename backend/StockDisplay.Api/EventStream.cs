using System.Collections.Concurrent;
using System.Threading.Channels;

namespace StockDisplay.Api;

public sealed class EventStream
{
    private readonly ConcurrentDictionary<Guid,Channel<string>> _subscribers=new();
    public void Publish(string eventName,object? payload=null)
    {
        var message=$"event: {eventName}\ndata: {System.Text.Json.JsonSerializer.Serialize(payload??new{})}\n\n";
        foreach(var channel in _subscribers.Values)channel.Writer.TryWrite(message);
    }
    public async Task Serve(HttpContext context)
    {
        context.Response.ContentType="text/event-stream";context.Response.Headers.CacheControl="no-cache";
        var id=Guid.NewGuid();var channel=Channel.CreateBounded<string>(new BoundedChannelOptions(20){FullMode=BoundedChannelFullMode.DropOldest});_subscribers[id]=channel;
        try
        {
            await context.Response.WriteAsync(": connected\n\n",context.RequestAborted);
            await context.Response.Body.FlushAsync(context.RequestAborted);
            await foreach(var message in channel.Reader.ReadAllAsync(context.RequestAborted))
            {
                await context.Response.WriteAsync(message,context.RequestAborted);await context.Response.Body.FlushAsync(context.RequestAborted);
            }
        }
        catch(OperationCanceledException){}
        finally{_subscribers.TryRemove(id,out _);channel.Writer.TryComplete();}
    }
}
