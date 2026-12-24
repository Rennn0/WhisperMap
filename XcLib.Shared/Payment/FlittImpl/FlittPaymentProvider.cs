using System.Diagnostics;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.Options;
using XcLib.Shared.Payment.FlittImpl.Docs;
using XcLib.Shared.Payment.Interfaces;
using XcLib.Shared.Utils;

namespace XcLib.Shared.Payment.FlittImpl;

public class FlittPaymentProvider : IPaymentProvider
{
    private readonly PaymentConfiguration _configuration;
    private readonly HttpClient _http;

    public FlittPaymentProvider(IEnumerable<ISignatureProvider> signatureProviders,
        IOptions<PaymentConfiguration> options, IHttpClientFactory httpClientFactory)
    {
        SignatureProvider = signatureProviders.First(sp => sp is FlittSignatureProvider);
        _configuration = options.Value;
        ArgumentNullException.ThrowIfNullOrEmpty(_configuration.CallbackSecret);
        _http = httpClientFactory.CreateClient(nameof(FlittPaymentProvider));
    }

    public AppOrderStatus MapStatus(string? status) => status switch
    {
        "approved" => AppOrderStatus.Paid,
        "expired" => AppOrderStatus.Expired,
        "created" or "processing" => AppOrderStatus.None,
        "declined" => AppOrderStatus.Declined,
        "reversed" => AppOrderStatus.Refunded,
        _ => AppOrderStatus.None
    };

    public ISignatureProvider SignatureProvider { get; }

    public async Task<CreatedOrder> CreateOrderAsync(CreateOrderArgs args, CancellationToken ct = default)
    {
        if (args is not CreateRedirectOrderArgs createArgs) throw new InvalidOperationException();
        ArgumentException.ThrowIfNullOrEmpty(_configuration.CreateOrderUrl);

        CreateOrderRequest request = GetRequest(createArgs);
        (CreateOrderResponse? model, string json) =
            await _http.MakePostAsync<CreateOrderResponse>(request, _configuration.CreateOrderUrl, ct);

        CreateOrderResponseData response = model?.Response ?? throw new InvalidOperationException();

        return new CreatedRedirectOrder(response.CheckoutUrl ?? "", request.Request.OrderId,
            response.ErrorMessage);
    }

    public async Task<OrderStatus> GetOrderStatusAsync(GetOrderStatusArgs args, CancellationToken ct = default)
    {
        if (args is not GetRedirectOrderStatusArgs getArgs) throw new InvalidOperationException();
        ArgumentException.ThrowIfNullOrEmpty(_configuration.OrderStatusUrl);

        GetOrderStatusRequest request = GetRequest(getArgs);
        (GetOrderStatusResponse? model, string json) =
            await _http.MakePostAsync<GetOrderStatusResponse>(request, _configuration.OrderStatusUrl, ct);

        if (model?.Response is not { } data)
            return new OrderStatus { Error = $"{getArgs.InternalOrderId} not found" };

        string signature = SignatureProvider.Sign(data);
        Trace.Assert(signature.Equals(data.Signature), "signature.Equals(data.Signature)");

        return new RedirectedOrderStatus(
            data.OrderId,
            int.TryParse(data.Amount, out int a) ? a : -1,
            data.CurrencyEnum,
            data.MaskedCard,
            data.OrderStatus,
            DateTime.TryParse(data.OrderTime, out DateTime t) ? t : null);
    }

    private CreateOrderRequest GetRequest(CreateRedirectOrderArgs args)
    {
        ArgumentNullException.ThrowIfNull(_configuration.MerchantId);
        ArgumentException.ThrowIfNullOrEmpty(_configuration.ServerCallbackUrlUnformated);

        string internalOrderid = Guid.NewGuid().ToString("N");
        CreateOrderRequestData requestData = new CreateOrderRequestData
        {
            MerchantId = _configuration.MerchantId.Value,
            ServerCallbackUrl = string.Format(_configuration.ServerCallbackUrlUnformated, internalOrderid, ComputeCallbackToken(internalOrderid)),
            OrderId = internalOrderid,
            Amount = args.Amount,
            Currency = args.Currency,
            OrderDescription = args.OrderDescription
        };
        requestData.Signature = SignatureProvider.Sign(requestData);
        return new CreateOrderRequest
        {
            Request = requestData
        };
    }

    private GetOrderStatusRequest GetRequest(GetRedirectOrderStatusArgs args)
    {
        ArgumentNullException.ThrowIfNull(_configuration.MerchantId);

        GetOrderStatusRequestData requestData = new GetOrderStatusRequestData
        {
            MerchantId = _configuration.MerchantId.Value,
            OrderId = args.InternalOrderId
        };
        requestData.Signature = SignatureProvider.Sign(requestData);
        return new GetOrderStatusRequest
        {
            Request = requestData
        };
    }

    private string ComputeCallbackToken(string orderId)
     => Convert.ToHexString(HMACSHA256.HashData(
        Encoding.UTF8.GetBytes(_configuration.CallbackSecret!),
        Encoding.UTF8.GetBytes(orderId)))
        .ToLowerInvariant();
}