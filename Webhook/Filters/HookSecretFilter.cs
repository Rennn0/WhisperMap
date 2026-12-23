using System.Security.Cryptography;
using System.Text;

namespace Webhook.Filters;

internal class HookSecretFilter : IEndpointFilter
{
    private readonly byte[] _expected;

    public HookSecretFilter(IConfiguration configuration)
    {
        string? secret = configuration["WebhookSecret"];
        if (secret is null) throw new InvalidOperationException("WebhookSecret not configured");

        _expected = SHA256.HashData(Encoding.UTF8.GetBytes(secret));
    }

    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        string provided = context.HttpContext.Request.Query["secret"].ToString();
        byte[] providedBytes = SHA256.HashData(Encoding.UTF8.GetBytes(provided));
        if (!CryptographicOperations.FixedTimeEquals(providedBytes, _expected)) return Results.NotFound();
        return await next(context);
    }
}