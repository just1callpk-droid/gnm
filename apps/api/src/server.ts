import { connectDatabase } from '@gnm/db';
import { DisabledEmailProvider, ResendEmailProvider } from '@gnm/integrations';
import {
  DisabledPaymentProvider,
  SafepayPaymentProvider,
  type PaymentProvider,
  type PaymentProviderName,
} from '@gnm/payments';
import {
  buildApp,
  createMongoCatalogService,
  createMongoStorefrontCatalogService,
} from './app.js';
import {
  createMongoAdminAuthService,
  createMongoAdminPasswordService,
  createMongoSessionResolver,
} from './auth.js';
import { readConfig } from './config.js';
import { createMongoAdminPricingService } from './pricing.js';
import { createMongoCheckoutService } from './checkout.js';
import { createMongoDeliveryOptionsService } from './delivery-options.js';
import { startPaymentExpirySweep } from './payment-expiry.js';
import { createMongoOrderIndexService } from './order-index.js';
import { createMongoProductIndexService } from './product-index.js';
import { createMongoAdminOperationsService } from './operations.js';
import { createMongoCustomerAuthService, type EmailVerificationNotifier } from './customer-auth.js';
import { createEmailNotifiers } from './notifications.js';
import { createMongoPaymentOperationsService } from './payments.js';
import {
  createMongoAdminIdentityService,
} from './admin-identity.js';
import { createMongoAdminCustomerService } from './customer-admin.js';
import { createMongoAdminCmsService } from './cms.js';
import { createMongoAdminMarketService } from './markets.js';
import { createMongoAdminMarketingService } from './marketing.js';
import { createMongoStorefrontSeoService } from './seo.js';
import { createMongoStorefrontFeedService } from './feeds.js';
import {
  createMongoAdminIntegrationService,
  DisabledSearchConsoleTokenProvider,
  GoogleSearchConsoleTokenProvider,
} from './integrations.js';

const config = readConfig();
await connectDatabase(config.MONGODB_URI);

const paymentProviders: Partial<Record<PaymentProviderName, PaymentProvider>> = {
  safepay:
    config.SAFEPAY_API_KEY && config.SAFEPAY_SECRET_KEY
      ? new SafepayPaymentProvider(
          config.SAFEPAY_SECRET_KEY,
          config.SAFEPAY_API_KEY,
          config.SAFEPAY_ENV,
          config.SAFEPAY_WEBHOOK_SECRET,
        )
      : new DisabledPaymentProvider('safepay'),
  jazzcash: new DisabledPaymentProvider('jazzcash'),
  easypaisa: new DisabledPaymentProvider('easypaisa'),
  azanpay: new DisabledPaymentProvider('azanpay'),
};

const searchConsoleTokenProvider =
  config.GOOGLE_OAUTH_CLIENT_ID && config.GOOGLE_OAUTH_CLIENT_SECRET && config.GOOGLE_OAUTH_REDIRECT_URI
    ? new GoogleSearchConsoleTokenProvider(
        config.GOOGLE_OAUTH_CLIENT_ID,
        config.GOOGLE_OAUTH_CLIENT_SECRET,
        config.GOOGLE_OAUTH_REDIRECT_URI,
      )
    : new DisabledSearchConsoleTokenProvider();

const emailProvider = config.RESEND_API_KEY && config.EMAIL_FROM
  ? new ResendEmailProvider(config.RESEND_API_KEY, config.EMAIL_FROM)
  : new DisabledEmailProvider();
const emailConfigured = emailProvider instanceof ResendEmailProvider;
const notifiers = createEmailNotifiers(emailProvider, {
  webUrl: config.WEB_URL,
  storeName: config.STORE_NAME,
  onError: (kind, errorName) => console.error(`[email] ${kind} failed: ${errorName}`),
});
// Without Resend, development prints the sign-up code to the console so the flow can still be tried.
// Production never does this: sign-up fails with a clear error until email is configured.
const verificationNotifier: EmailVerificationNotifier = emailConfigured || config.NODE_ENV === 'production'
  ? notifiers.customerEmailVerification
  : {
      async send({ email, code }) {
        console.warn(`[email:dev] verification code for ${email}: ${code}`);
        return 'SENT';
      },
    };
if (!emailConfigured) console.warn('[email] RESEND_API_KEY / EMAIL_FROM not set: no emails will be sent.');

const r2 = config.R2_ACCOUNT_ID && config.R2_ACCESS_KEY_ID && config.R2_SECRET_ACCESS_KEY && config.R2_BUCKET && config.R2_PUBLIC_BASE_URL
  ? {
      accountId: config.R2_ACCOUNT_ID,
      accessKeyId: config.R2_ACCESS_KEY_ID,
      secretAccessKey: config.R2_SECRET_ACCESS_KEY,
      bucket: config.R2_BUCKET,
      publicBaseUrl: config.R2_PUBLIC_BASE_URL,
    }
  : undefined;

const app = await buildApp({
  catalog: createMongoCatalogService(),
  adminAuth: createMongoAdminAuthService(config.STOREFRONT_ORG_ID, config.JWT_ACCESS_SECRET),
  adminPassword: createMongoAdminPasswordService(notifiers.adminPasswordReset),
  adminIdentity: createMongoAdminIdentityService(notifiers.staffInvitation),
  adminOrgId: config.STOREFRONT_ORG_ID,
  operations: createMongoAdminOperationsService(),
  payments: createMongoPaymentOperationsService(paymentProviders, notifiers.orders),
  paymentWebhookOrgId: config.STOREFRONT_ORG_ID,
  customerAuth: createMongoCustomerAuthService(config.JWT_ACCESS_SECRET, notifiers.customerPasswordReset, verificationNotifier),
  customers: createMongoAdminCustomerService(),
  cms: createMongoAdminCmsService(),
  markets: createMongoAdminMarketService(),
  pricing: createMongoAdminPricingService(),
  marketing: createMongoAdminMarketingService(),
  seo: createMongoStorefrontSeoService(),
  feeds: createMongoStorefrontFeedService(),
  integrations: createMongoAdminIntegrationService({
    tokenProvider: searchConsoleTokenProvider,
    ...(config.GOOGLE_OAUTH_CLIENT_ID ? { clientId: config.GOOGLE_OAUTH_CLIENT_ID } : {}),
    ...(config.GOOGLE_OAUTH_REDIRECT_URI ? { redirectUri: config.GOOGLE_OAUTH_REDIRECT_URI } : {}),
    ...(config.ENCRYPTION_KEY ? { encryptionKey: config.ENCRYPTION_KEY } : {}),
    ...(r2 ? { r2 } : {}),
  }),
  integrationOrgId: config.STOREFRONT_ORG_ID,
  integrationCallbackUrl: `${config.WEB_URL}/admin?integration=search-console-connected`,
  checkout: createMongoCheckoutService(paymentProviders, notifiers.orders),
  onlinePaymentProviders: Object.values(paymentProviders)
    .filter((provider) => !(provider instanceof DisabledPaymentProvider))
    .map((provider) => provider.name),
  delivery: createMongoDeliveryOptionsService(),
  productIndex: createMongoProductIndexService(),
  orderIndex: createMongoOrderIndexService(),
  storefrontCatalog: createMongoStorefrontCatalogService(),
  resolveStorefront: async (host) => {
    const normalizedHost = host.split(':')[0]?.toLowerCase();
    return normalizedHost === config.STOREFRONT_DOMAIN.toLowerCase()
      ? { orgId: config.STOREFRONT_ORG_ID }
      : null;
  },
  resolveSession: createMongoSessionResolver(config.JWT_ACCESS_SECRET),
  webUrl: config.WEB_URL,
});

await app.listen({ port: config.PORT, host: config.HOST });
const stopPaymentExpiry = startPaymentExpirySweep(config.STOREFRONT_ORG_ID, app.log);

async function shutdown(signal: string): Promise<void> {
  app.log.info({ signal }, 'Shutting down');
  stopPaymentExpiry();
  await app.close();
  process.exit(0);
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
