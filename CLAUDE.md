# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

This is the code behind the x-ati.com shop: three .NET 8 services, a Vue storefront and a few Cloudflare Workers.

- **In use:** `XatiCraft`, `Realtime`, `Webhook`, the `XcLib.*` libraries they share, `Eshop`, and the projects in `cf/`.
- **Older, not deployed from here:** `WhisperMap` (a map API on Orleans and PostGIS), `Client` (its Leaflet page) and `Healthcheck`. The repository is named after WhisperMap, but the shop is the main application.
- `Dependecies.EfLogger` is a vendored logging package used by `XcLib.Data`. The folder name really is spelled that way.

**Commit messages can deploy to production.** Pushing a commit to `master` with `[XC]`, `[RT]` or `[WH]` in its message rolls out that service (see Deployment). Only use a tag when a deploy is wanted.

## Commands

### .NET, from the repository root

```bash
dotnet build WhisperMap.sln
dotnet test _test_/TESTS

# One class, then one test. Every test class is called Main, so filter by namespace.
dotnet test _test_/TESTS --filter "FullyQualifiedName~TESTS.TokenProviderTests"
dotnet test _test_/TESTS --filter "FullyQualifiedName=TESTS.SerializerTests.Main.Compress"
```

The tests only cover the serializers and `TokenProvider` in `XcLib.Shared`. No linter is set up for the .NET code.

### Running the services

```bash
podman compose up -d            # or docker-compose; Postgres 9990, Mongo 9991, SQL Server 9992
dotnet run --project XatiCraft  # http://localhost:8888, Swagger at /swagger
dotnet run --project Realtime   # http://localhost:8889, Swagger at /swagger
dotnet run --project Webhook    # http://localhost:8887
```

The tracked `appsettings.Development.json` files point at these databases but leave out some required values. Pass them as environment variables:

- `PaymentConfiguration__CallbackSecret`, any value. Without it XatiCraft answers `GET /p` with 409 and Realtime cannot create orders.
- `TokenProvider__Key`, `TokenProvider__Issuer` and `TokenProvider__Audience` for Realtime, copied from XatiCraft's development settings. Without them every Realtime request returns 500.

On Linux kernel 6.19 and newer, the Mongo 8.0 image in `compose.yaml` refuses to start ([SERVER-121912](https://jira.mongodb.org/browse/SERVER-121912)). XatiCraft and Realtime cannot start without Mongo.

XatiCraft expects headers that the Eshop worker normally adds. To call it directly:

```bash
curl -i -H "x-public-ip: 127.0.0.1" http://localhost:8888/s   # sets the __xc_se_1 session cookie
curl -H "x-api-key: <a key from ApiKeySettings:AllowedKeys>" -H "Cookie: __xc_se_1=<value>" http://localhost:8888/p
```

### EF Core migrations

```bash
dotnet tool restore
# Postgres
dotnet ef migrations add <Name> --project XcLib.Data --startup-project XatiCraft --context ApplicationContext --output-dir Postgres/XatiCraft/Migrations
# SQL Server
dotnet ef migrations add <Name> --project XcLib.Data --startup-project Realtime --context MasterDbContext --output-dir SqlServer/Realtime/Migrations
```

- Pending migrations are applied when a service starts: XatiCraft runs both sets, Realtime runs the SQL Server set, Webhook runs none. Deploying a migration therefore runs it in production.
- `dotnet ef database update` takes its connection string from the `CONN` environment variable.
- With Realtime as the startup project, the tool prints "An error occurred while accessing the Microsoft.Extensions.Hosting services". The command still works.

### Eshop

```bash
cd Eshop
npm run dev:all   # Vite on 18000 plus the proxy worker on 18070
npm run build     # type check, then bundle
```

`Eshop` and `Eshop/worker` each need their own `npm install`. The worker reads `XC_API_KEY` and `XC_BACKEND_URL` from `Eshop/worker/.dev.vars`. The URL must end with a slash: `http://localhost:8888/`.

### Cloudflare projects

Each folder in `cf/` is a separate npm project with the same scripts:

```bash
npm run dev                                       # for the chat, start durable-objects (5173) before chat-client (5174)
npm run check                                     # formatting, lint and types
npm run format
npm test -- --run                                 # without --run it keeps watching
npm test -- --run test/room.test.ts -t "<name>"   # one test
npm run deploy -- --dry-run                       # build without uploading
```

## Architecture

### Request paths

```
Browser     x-ati.com/cl/*            -> Eshop/worker             -> nginx -> XatiCraft   catalogue, cart, sign-in, uploads
Browser     api.x-ati.com/realtime/*                              -> nginx -> Realtime    payments, live updates (SSE)
Flitt       queue.x-ati.com           -> cf/queue-webhook-worker  -> nginx -> Webhook     payment results
Docker Hub  /webhook/{index}                                      -> nginx -> Webhook     redeploys a swarm service
```

nginx sends `/webhook/` and `/realtime/` to those services and everything else to XatiCraft. The Eshop worker drops the `/cl` prefix and adds `x-api-key` and `x-public-ip`. XatiCraft trusts both: the IP goes into the session cookie, and the right to create, edit or delete products comes from that IP (`IpRestrictionSettings`), not from the account.

### Data stores

| Store | Holds |
|---|---|
| Postgres (`ApplicationContext`) | Products and their file records, page visits, data protection keys |
| Mongo | Users, carts, orders, payment providers |
| SQL Server (`MasterDbContext`) | One log table per service, the distributed cache |
| Cloudflare R2 | Product files |
| Cloudflare D1 (`xati-db`) | Frontend audit log, raw payment callbacks |

- Mongo also gets a copy of each product at creation. Later edits and deletes only reach Postgres. The copy is read only when `GET /p/{id}` gets a Mongo id.
- `Eshop/worker` and `cf/queue-webhook-worker` share the D1 database. Its migrations are in `Eshop/worker/migrations`.

### Patterns that span files

- **Several implementations of one interface.** `IProductRepo` and `IProductMetadaRepo` (Postgres and Mongo), `Security`, `IAuthorizationHandler` and the product list handlers are each registered more than once. Consumers inject `IEnumerable<T>` and pick with `First(x => x is SomeClass)`. The Postgres and Mongo classes have the same names, so check the `using` lines to see which one a file means. For adding to and removing from the cart, every registered handler runs (cookie and Mongo).
- **Search flags.** Repository methods take an example object and an `sbyte searchFlag` that says which field to match on. Each repository defines its own numbers in `ToSearchPredicate` or `ToFilterDefinition`; the default is a match by id. Many repository methods throw `NotImplementedException`, so look before calling one.
- **XatiCraft handlers.** A controller action passes an `...Context` to an `IHandler<ApiContract, ...Context>` and returns the `...Contract` it produces. The contract is built from the context to keep the same request id. Expected failures are returned as an `Error` contract with HTTP 200, and unhandled exceptions become HTTP 409. Handlers are registered by hand in `Program.cs`.
- **JSON casing.** XatiCraft uses snake_case and Realtime uses camelCase. `Eshop/src/services/http.ts` depends on both.
- **SSE.** `AddSseService()` finds and registers every `SseEventFormatter<T>` and `ISseDataProvider<T>` in the running service's assembly.

### Sign-in and payments

1. `GET /s` sets the session cookie `__xc_se_1`, and `GET /s/gt/{provider}` adds `__xc_uid_1`, the user's Mongo id. The suffix is a version from `AppConstants`; Realtime finds the cookies by prefix and takes the highest version.
2. Release builds set the cookies for the domain `x-ati.com`, so `api.x-ati.com` receives them too. There, `/realtime/payments/token` exchanges them for a JWT.
3. `/realtime/payments/order` creates the order at Flitt, stores it in Mongo and links it to the cart as `<productId>_<orderObjId>`.
4. Flitt calls `cf/queue-webhook-worker`, which verifies an HMAC of the order id, saves the raw body in D1 and queues it. The queue consumer posts it to Webhook, which updates the order in Mongo.

In Development, `/s/gt/{provider}` does nothing and `/realtime/payments/token` returns a token for a seeded dev user.

These settings must have the same value on both sides:

| Setting | Must match |
|---|---|
| XatiCraft `TokenProvider` section | Realtime `TokenProvider` section |
| Realtime `PaymentConfiguration:CallbackSecret` | `QUEUE_TOKEN` in `cf/queue-webhook-worker` |
| Webhook `WebhookSecret` | `WEBHOOK_SECRET` in `cf/queue-webhook-worker` |
| XatiCraft `ApiKeySettings:AllowedKeys` (one of them) | `XC_API_KEY` in `Eshop/worker` |

### Chat

`cf/durable-objects` runs one Durable Object per room, reached by WebSocket at `/room/<name>?userId=<id>`. `cf/chat-client` imports the message types from `cf/durable-objects/src/types.ts`, so a protocol change affects both projects. The client resends unconfirmed messages, which is safe only because the server ignores a `clientId` it has already stored.

## Deployment

- CI builds an image only if a commit in the push to `master` has the service's tag: `[XC]` for XatiCraft, `[RT]` for Realtime, `[WH]` for Webhook. It runs no tests. A change in `XcLib.*` needs the tag of every service that should get it.
- Docker Hub then calls `/webhook/{index}`, and Webhook runs `docker service update` for that service. Repeat calls within a minute are ignored.
- A new service needs a CI job, an index in `WhProcessorNode`, and entries in `stack.app.yml` and `nginx.conf`.
- Production settings come from a swarm secret mounted at `/run/secrets/appsettings.Production.json`.
- The swarm reads `nginx.conf` and `prometheus.yml` from external configs, so editing the files here changes nothing until those configs are recreated.
- `stack.app.yml`, `stack.db.yml` and `stack.infra.yml` replace the older `swarm.old.yml`.
- Workers are deployed by hand with `npm run deploy` in their folder. `Eshop/worker/wrangler.toml` still routes `www.xati.org/cl/*`, while the site runs on x-ati.com, so check the route before deploying it.
