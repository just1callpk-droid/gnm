# Build Status

Updated: 2026-12-04

## Milestone status

| Milestone | Status | Delivered | Remaining before production |
| --- | --- | --- | --- |
| M0 — Workspace and deployment foundation | Done | Next.js, Fastify, BullMQ, strict TypeScript, tests, Vercel/Railway configuration | Create and verify the real cloud projects |
| M1 — Storefront capture and branding | Done for captured routes | Original responsive HTML/CSS/assets/product pages plus giftsnmoments and GNM runtime branding | Add automated visual coverage for every captured route and move the archive to production media storage |
| M2 — Multi-country organization model | Done | Market/country/city/store/location APIs and admin, tenant guards, scoped roles and staff invitations | Seed final production hierarchy |
| M3 — Catalog and inventory | Code complete, media activation gated | 1,103-product pipeline, CRUD, CSV import/export, reservations, adjustments, atomic transfers and signed R2 upload flow | Add R2 credentials and migrate captured media |
| M4 — Cart, checkout and orders | Done | Database carts, totals, delivery/tax, checkout, customer history, fulfillment, returns/replacements and refunds | Run staging acceptance with real providers |
| M5 — Payments | Safepay code complete | Checkout, signed/replay-safe webhooks, idempotency, partial/full refunds and deterministic fakes | Merchant activation; JazzCash/Easypaisa/Azan Pay contracts and certification |
| M6 — Shopify-style CMS/admin | Code complete, activation gated | Catalog, media upload, orders, inventory, customers, content, markets, delivery/tax, staff/roles, marketing, settings, audit and CSV import/export | Add production provider credentials |
| M7 — Accounts and customer lifecycle | Done; needs Resend keys | Registration with a 6-digit emailed code (10 min, 5 tries, 1 resend a minute), login, one-time password reset, profile, addresses and order history | Set `RESEND_API_KEY` and `EMAIL_FROM` (domain verified in Resend) |
| M8 — Marketing, SEO and integrations | Code complete, activation gated | Promotions, consent-aware scheduled campaign dispatch, signed ERP connector, gift cards, referrals, loyalty, Google/Meta feeds, sitemap/robots/redirects and encrypted Search Console OAuth | Delivery/ERP provider credentials and contract mapping |
| M9 — Localization and markets | Partial | Currency/market-aware domain models. Arabic was removed: the store is English only for now | Production exchange-rate/tax configuration |
| M10 — Production launch and operations | Code complete, activation gated | Rate limiting, security headers, secret redaction, deployment/backup/rollback runbook and passing production build | Cloud credentials, staging deployment, monitoring destinations and launch acceptance |

## Implemented and verified

- Independent Next.js/Fastify/BullMQ pnpm workspace
- Strict TypeScript, monorepo build, test, and deployment configuration
- Vercel Dubai and Railway Singapore region configuration
- Organization geography model: market/country/city/store/inventory location
- Tenant query guard and organization-scoped catalog API
- Shopify-style default role catalogue and fine-grained permission keys
- Integer-minor-unit money helpers and controlled order state machine
- Product, role, membership, inventory, cart, order, delivery policy, promotion, and audit schemas
- Dynamic public product-list/product-detail API resolved by storefront host
- Captured storefront HTML renderer using the original CSS, fonts, images, scripts, desktop/mobile variants, and product pages
- Runtime-wide giftsnmoments branding with GNM storefront, PWA, admin, cart, catalog, and order identifiers
- Namespaced captured-asset delivery with a safe `/_next/static` fallback for original hydration
- Database-backed browser cart, checkout, and order-confirmation surfaces
- Authenticated `/admin` workspace for catalog, orders, inventory, customers, CMS, markets, marketing, staff, integrations and audit
- Admin access tokens are short-lived and each API request revalidates the active user, organization, membership and role
- Product visibility and assignment enforce membership store scope; local Owner bootstrap stores generated credentials in a mode-0600 git-ignored file
- Captured-product discovery/import pipeline
- Safepay official SDK adapter plus deterministic fake provider
- Signed, replay-windowed and idempotent payment webhooks plus partial/full refunds
- Disabled/fail-closed JazzCash, Easypaisa, and Azan Pay adapters
- AES-256-GCM credential encryption and Google Search Console OAuth URL builder
- One-time OAuth state validation, encrypted Search Console token storage and admin connection status
- Deterministic checkout totals, tax, delivery, and inventory-reservation domain rules
- Atomic inventory transfers, fulfillment state transitions, returns and replacements
- Customer registration/login/profile/addresses/order history and enumeration-safe password recovery
- Usage-limited promotions, hashed gift cards, referrals, segments and consent-aware scheduled campaign dispatch
- Tenant-namespaced signed R2 browser uploads and signed webhook ERP pull/push adapter
- CMS pages, redirects, sitemap, robots and sanitized localized page rendering
- Per-client authentication rate limits and browser/API security headers
- Local MongoDB/Redis compose stack and deployment runbook
- Server-chosen fulfilment location (shopper's city first, then any in-country location with stock)
- Delivery date and time-slot scheduling at checkout with per-date slot capacity, gift messages, and a
  public `GET /api/v1/storefront/delivery/options` endpoint for the date/slot picker
- Delivery slots, slot capacity and advance-booking window editable in admin
  (`PATCH /admin/markets/delivery-policies/:id`)
- Unpaid online orders expire after 30 minutes and give back stock, discounts and the delivery slot

## Catalog discovery result

- Direct product pages scanned: 499
- Direct Product schemas parsed: 498
- Embedded product-card occurrences inspected: 293,609
- Unique products deduplicated: 1,103
- Products exposing personalisation: 75
- Direct pages missing Product schema: 1 (`boo-scary-cookies-8pcs`)

The full generated catalog is intentionally ignored by Git because it is derived data. Regenerate
it with `pnpm catalog:import`. The review report is stored at
`data/catalog-import-report.json`.

## Quality gates

- `pnpm lint`: pass, 8 packages
- `pnpm typecheck`: pass, 8 packages
- `pnpm test`: pass, including captured-storefront URL rewrite and traversal tests
- `pnpm build`: pass, including Next.js production build
- Local production smoke: homepage, captured product page, four original CSS chunks, and `/admin` return 200
- Visual QA: homepage and product route pass at 1440 x 900 and 390 x 844; report in `design-qa.md`

The local machine uses Node 26 and therefore prints an engine warning. The project and deployment
are pinned to Node 24, which is the supported target.

## Launch scope

- Payments at launch are cash on delivery only. Online gateways stay off: while no Safepay keys are set,
  `/storefront/payment-methods` returns just `cod`, and a COD order is confirmed and emailed at once.
- Email goes through Resend. Without `RESEND_API_KEY` and `EMAIL_FROM`, production refuses sign-ups with a
  clear error; development prints the code to the API console.
- Google Search Console OAuth is optional and not needed for launch.

## Not production-complete yet

The following are planned milestones, not claims of completed behaviour:

- pixel-level visual regression parity for every route
- Cloudflare R2 credential activation and production archive migration
- delivery-provider activation and ERP-specific field mapping
- provider-specific JazzCash, Easypaisa and Azan Pay implementations (merchant contracts unavailable)
- staging/production deployment and operational verification

## External activation gates

- MongoDB Atlas, Redis, R2, Railway, and Vercel project credentials
- Safepay merchant sandbox/production keys and webhook secret
- JazzCash, Easypaisa, and Azan Pay merchant documentation, signing keys, and callback approval
- Google Cloud OAuth client and approved Search Console redirect URI
- final production domains and a verified Resend sending domain (`RESEND_API_KEY`, `EMAIL_FROM`)

No integration is marked live until its credentials, provider-specific webhook verification, and
sandbox acceptance tests are complete.
