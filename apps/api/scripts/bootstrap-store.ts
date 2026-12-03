import {
  connectDatabase,
  DeliveryPolicy,
  disconnectDatabase,
  ensureIndexes,
  Organization,
  Role,
  TaxRule,
} from '@gnm/db';
import { defaultRoles } from '@gnm/shared';

const mongoUri = process.env.MONGODB_URI;
const orgId = process.env.STOREFRONT_ORG_ID;
if (!mongoUri || !orgId) throw new Error('MONGODB_URI and STOREFRONT_ORG_ID are required');
if (!process.argv.includes('--commit')) throw new Error('Refusing to write without --commit');

const taxRateBasisPoints = Number.parseInt(process.env.DEFAULT_TAX_RATE_BPS ?? '0', 10);
if (!Number.isSafeInteger(taxRateBasisPoints) || taxRateBasisPoints < 0) {
  throw new Error('DEFAULT_TAX_RATE_BPS must be a non-negative integer');
}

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

for (const role of defaultRoles) {
  await Role.updateOne(
    { orgId, name: role.name },
    { $set: { system: true, permissions: role.permissions } },
    { upsert: true },
  );
}

await disconnectDatabase();
process.stdout.write(
  `${JSON.stringify({ orgId, collections: collections.length, roles: defaultRoles.length, deliveryCountry: 'AE', taxRateBasisPoints }, null, 2)}\n`,
);
