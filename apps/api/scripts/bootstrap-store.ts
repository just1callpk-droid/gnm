import {
  connectDatabase,
  DeliveryPolicy,
  disconnectDatabase,
  ensureIndexes,
  Organization,
  PricingMarket,
  Role,
  TaxRule,
} from '@gnm/db';
import { rateToMicros } from '@gnm/commerce';
import { fetchExchangeRates } from '@gnm/integrations';
import { defaultRoles } from '@gnm/shared';
import { ensureMultanFulfilment } from './fulfilment.js';

const mongoUri = process.env.MONGODB_URI;
const orgId = process.env.STOREFRONT_ORG_ID;
if (!mongoUri || !orgId) throw new Error('MONGODB_URI and STOREFRONT_ORG_ID are required');
const tenantId: string = orgId;
if (!process.argv.includes('--commit')) throw new Error('Refusing to write without --commit');

function basisPoints(name: string): number {
  const value = Number.parseInt(process.env[name] ?? '0', 10);
  if (!Number.isSafeInteger(value) || value < 0) throw new Error(`${name} must be a non-negative integer`);
  return value;
}
const taxRateBasisPoints = basisPoints('DEFAULT_TAX_RATE_BPS');
const pkTaxRateBasisPoints = basisPoints('PK_TAX_RATE_BPS');

await connectDatabase(mongoUri);
const collections = await ensureIndexes();
await Organization.updateOne(
  { _id: orgId },
  {
    $set: {
      name: 'giftsnmoments UAE',
      slug: 'giftsnmoments-uae',
      defaultCurrency: 'AED',
      timezone: 'Asia/Dubai',
      status: 'ACTIVE',
    },
  },
  { upsert: true },
);

await DeliveryPolicy.updateOne(
  { orgId, countryCode: 'AE', name: 'UAE standard' },
  {
    $set: {
      currency: 'AED',
      timezoneOffsetMinutes: 240,
      active: true,
      zones: [
        {
          name: 'UAE cities',
          cityCodes: ['Dubai', 'Abu Dhabi', 'Sharjah', 'Ajman', 'Fujairah', 'Al Ain', 'Ras Al Khaimah', 'Umm Al Quwain'],
          baseChargeMinor: 2500,
          sameDaySurchargeMinor: 1500,
          cutoffLocalHour: 16,
          freeDeliveryAboveMinor: 40000,
        },
      ],
    },
  },
  { upsert: true },
);

await TaxRule.updateOne(
  { orgId, countryCode: 'AE' },
  { $set: { rateBasisPoints: taxRateBasisPoints, active: true } },
  { upsert: true },
);

await DeliveryPolicy.updateOne(
  { orgId, countryCode: 'PK', name: 'Pakistan standard' },
  {
    $set: {
      currency: 'PKR',
      timezoneOffsetMinutes: 300,
      active: true,
      zones: [
        {
          name: 'Pakistan major cities',
          cityCodes: [
            'Karachi', 'Lahore', 'Islamabad', 'Rawalpindi', 'Faisalabad', 'Multan',
            'Peshawar', 'Quetta', 'Hyderabad', 'Sialkot', 'Gujranwala',
          ],
          baseChargeMinor: 25_000, // Rs 250
          sameDaySurchargeMinor: 15_000, // Rs 150
          cutoffLocalHour: 16,
          freeDeliveryAboveMinor: 1_000_000, // Rs 10,000
        },
      ],
    },
  },
  { upsert: true },
);

await TaxRule.updateOne(
  { orgId, countryCode: 'PK' },
  { $set: { rateBasisPoints: pkTaxRateBasisPoints, active: true } },
  { upsert: true },
);

// Pricing markets: AE is the base (product prices are authored in AED); PK converts from AED.
await PricingMarket.updateOne(
  { orgId, code: 'AE' },
  { $set: { name: 'United Arab Emirates', currency: 'AED', baseCurrency: 'AED', base: true, roundToMinor: 1 }, $setOnInsert: { active: true } },
  { upsert: true },
);
const existingPk = await PricingMarket.findOne({ orgId, code: 'PK' }).lean();
let pkRate: { rateMicros: number; source: string } | null = null;
if (!existingPk?.rateMicros) {
  try {
    const snapshot = await fetchExchangeRates('AED');
    const rate = snapshot.rates.PKR;
    if (rate) pkRate = { rateMicros: rateToMicros(rate), source: snapshot.source };
  } catch {
    process.stderr.write('Could not fetch the AED->PKR rate; the worker will set it on its next refresh.\n');
  }
}
const pkIdentity = { name: 'Pakistan', currency: 'PKR', baseCurrency: 'AED', base: false };
const pkRateFields = pkRate
  ? { rateMicros: pkRate.rateMicros, rateSource: pkRate.source, rateUpdatedAt: new Date() }
  : null;
await PricingMarket.updateOne(
  { orgId, code: 'PK' },
  {
    $set: { ...pkIdentity, ...(pkRateFields ?? {}) },
    $setOnInsert: {
      active: true,
      rateMode: 'AUTO',
      markupBasisPoints: 0,
      roundToMinor: 1000, // round PKR prices up to Rs 10
      ...(pkRateFields ? {} : { rateMicros: null, rateSource: null, rateUpdatedAt: null }),
    },
  },
  { upsert: true },
);

const multanLocationId = await ensureMultanFulfilment(tenantId);

for (const role of defaultRoles) {
  await Role.updateOne(
    { orgId, name: role.name },
    { $set: { system: true, permissions: role.permissions } },
    { upsert: true },
  );
}

await disconnectDatabase();
process.stdout.write(
  `${JSON.stringify({ orgId, collections: collections.length, roles: defaultRoles.length, deliveryCountries: ['AE', 'PK'], fulfilmentLocationId: multanLocationId, taxRateBasisPoints, pkTaxRateBasisPoints, pkRateMicros: pkRate?.rateMicros ?? existingPk?.rateMicros ?? null }, null, 2)}\n`,
);
