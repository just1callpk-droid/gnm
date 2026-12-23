# giftsnmoments Commerce Store

Database-driven Next.js storefront and Shopify-style admin for the giftsnmoments project,
built and branded with the GNM mark for the UAE market.
See [../IMPLEMENTATION_PLAN.md](../IMPLEMENTATION_PLAN.md) and [BUILD_STATUS.md](BUILD_STATUS.md).

## Workspace

- `apps/web`: Next.js storefront and `/admin` CMS
- `apps/api`: Fastify commerce API
- `apps/worker`: BullMQ background jobs
- `packages/shared`: schemas, permissions, money, order workflow
- `packages/db`: tenant-safe Mongoose models and database helpers
- `scripts`: captured-catalog importer

## Implemented commerce surface

- Captured responsive storefront and product routes with the final GNM logo and runtime rebranding
- Database catalog, CSV import/export, inventory reservations/transfers and multi-location fulfillment
- Cart, checkout, promotions, gift cards, delivery/tax, customer accounts and order lifecycle
- Cash on delivery at launch; Safepay checkout/webhook/refund code stays in place but is off until keys are set
- Shopify-style staff/RBAC, CMS, markets, customers, marketing, integrations and audit admin
- SEO sitemap/robots/redirects and encrypted Google Search Console OAuth
- Tenant-namespaced signed R2 uploads, scheduled campaign dispatch, and a signed ERP webhook adapter

External providers remain disabled until their credentials and sandbox certification are supplied.

The reference clone outside this directory is input data and a visual contract. Application code
must not modify it.

## Local admin

1. Copy `.env.example` to `.env`; set `MONGODB_URI`, `STOREFRONT_ORG_ID`, and a random
   `JWT_ACCESS_SECRET` of at least 32 characters.
2. Start local services with `docker compose up -d`.
3. Install and initialize the workspace with `pnpm install` and `pnpm store:bootstrap`.
4. Create a local Owner account with `pnpm admin:bootstrap`. The generated login is written to
   the git-ignored `CREDENTIALS.local.md` file with owner-only permissions.
5. Run `pnpm dev` and open `http://localhost:3000/admin`.

The bootstrap command is disabled in production. It creates a local development credential only;
production staff accounts must be provisioned through an approved identity workflow.
