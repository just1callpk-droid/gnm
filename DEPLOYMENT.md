# Deployment

## Region layout

- Vercel web project: Dubai (`dxb1`), configured in `apps/web/vercel.json`.
- Railway API, worker, Redis, and any Railway stateful service: Singapore
  (`asia-southeast1-eqsg3a`).
- MongoDB Atlas: Singapore, colocated with the Railway services.
- Media: Cloudflare R2 with CDN delivery.

Railway does not currently offer Pakistan or UAE compute. Do not split API, Redis, workers, and
MongoDB across regions. If UAE data residency becomes a requirement, move all backend state and
compute together to a provider with a UAE region.

## Vercel

Create a project with root directory `fnp-ae-clone/store/apps/web` and set:

- `API_URL`: Railway API internal/public URL ending in `/api/v1`
- `NEXT_PUBLIC_API_URL`: public Railway API URL ending in `/api/v1`
- `STOREFRONT_DOMAIN`: production storefront host

Use Node.js 24. The project configuration pins functions to Dubai.

## Railway

Create separate API and worker services using the repository root
`fnp-ae-clone/store`. Point each service at its matching `railway.json`.

Required shared variables:

- `NODE_ENV=production`
- `MONGODB_URI`
- `REDIS_URL`
- `STOREFRONT_DOMAIN`
- `STOREFRONT_ORG_ID`
- `JWT_ACCESS_SECRET`
- `JWT_REFRESH_SECRET`
- `ENCRYPTION_KEY`
- `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, and `R2_PUBLIC_BASE_URL`
- `CAMPAIGN_DELIVERY_WEBHOOK_URL` and `CAMPAIGN_DELIVERY_WEBHOOK_SECRET` on the worker
- `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, and `GOOGLE_OAUTH_REDIRECT_URI`
- Safepay credentials and webhook secret after sandbox acceptance

Payment and OAuth variables stay unset until the corresponding merchant/app setup is approved.
When unset, those integrations must remain visibly disabled in admin and fail closed at the API.

Configure R2 CORS to allow `PUT` from the production admin origin and expose no credentials. Upload
URLs expire after 15 minutes, use tenant-prefixed object keys, and are generated only for staff with
`catalog.manage`. The campaign webhook must use HTTPS and verify `x-gnm-timestamp` plus the
`x-gnm-signature` HMAC before accepting a batch.

## First catalog load

1. Run `pnpm catalog:import` locally to regenerate the reviewable capture report.
2. Review `data/catalog-import-report.json`.
3. Set `MONGODB_URI` and `STOREFRONT_ORG_ID` for the staging tenant.
4. Run `pnpm catalog:load` once against staging.
4a. Listing filters: `pnpm facets:discover` reads the captured filters into `data/facets-import.json`;
    `pnpm catalog:filters --commit` sets each product's filter values and each listing's filter
    sections without touching anything else (run it without `--commit` first for a dry run).
5. Validate products, media, prices, personalization fields, and categories before production.

The importer is idempotent by `{ orgId, slug }` and updates captured products instead of creating
duplicates.

## Release checks

Run on Node.js 24 before every staging or production release:

```sh
pnpm install --frozen-lockfile
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

Then verify `/health`, `/`, a captured product route, `/account`, `/admin`, `/robots.txt`, and
`/sitemap.xml`. Perform one sandbox checkout and webhook, one refund, one stock transfer, and one
staff-scope denial before promotion.

## Backups and rollback

- Enable daily MongoDB Atlas snapshots with point-in-time recovery and test restoration quarterly.
- Use a persistent Railway Redis service, but treat queues as rebuildable; MongoDB is the source of truth.
- Enable R2 object versioning before media migration.
- Retain the previous Vercel deployment and Railway image for every release.
- To roll back, restore the previous web/API/worker images together. Do not roll application code
  behind an incompatible database migration; this build uses additive schemas only.

## Monitoring and alerts

- Probe API `/health` and the storefront homepage from UAE and Pakistan at one-minute intervals.
- Alert on API 5xx rate, payment webhook failures, queue failures, checkout latency, MongoDB
  connection saturation, and low inventory.
- Forward structured API logs to the chosen Railway log destination. Authorization headers,
  passwords, tokens, phone numbers, addresses, and cookies are redacted.
- Never mark a payment or OAuth connector live until its sandbox acceptance evidence is attached.
