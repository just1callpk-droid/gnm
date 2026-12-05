import { connectDatabase, disconnectDatabase } from '@gnm/db';
import { ensureMultanFulfilment } from './fulfilment.js';

const mongoUri = process.env.MONGODB_URI;
const orgId = process.env.STOREFRONT_ORG_ID;
if (!mongoUri || !orgId) throw new Error('MONGODB_URI and STOREFRONT_ORG_ID are required');
if (!process.argv.includes('--commit')) throw new Error('Refusing to write without --commit');

await connectDatabase(mongoUri);
const locationId = await ensureMultanFulfilment(orgId);
await disconnectDatabase();
process.stdout.write(`${JSON.stringify({ fulfilmentLocation: 'Multan fulfilment centre', locationId })}\n`);
