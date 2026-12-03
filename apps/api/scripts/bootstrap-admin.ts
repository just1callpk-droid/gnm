import { randomBytes } from 'node:crypto';
import { access, unlink, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  Membership,
  Organization,
  Role,
  StaffUser,
  connectDatabase,
  disconnectDatabase,
} from '@gnm/db';
import { hashPassword } from '../src/auth.js';

if (process.env.NODE_ENV === 'production') {
  throw new Error('Admin bootstrap is local-development only');
}

const mongoUri = process.env.MONGODB_URI;
const orgId = process.env.STOREFRONT_ORG_ID;
if (!mongoUri || !orgId) {
  throw new Error('MONGODB_URI and STOREFRONT_ORG_ID are required');
}

const email = (process.env.ADMIN_EMAIL ?? 'owner@local.giftsnmoments').trim().toLowerCase();
const name = (process.env.ADMIN_NAME ?? 'Store Owner').trim();
const password = process.env.ADMIN_PASSWORD ?? randomBytes(24).toString('base64url');
const credentialsPath = resolve(process.cwd(), 'CREDENTIALS.local.md');
let credentialsAlreadyExist = false;
try {
  await access(credentialsPath);
  credentialsAlreadyExist = true;
} catch (error) {
  if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error;
}
if (credentialsAlreadyExist) {
  throw new Error('CREDENTIALS.local.md already exists; secure its contents before replacing it');
}

await connectDatabase(mongoUri);
let createdUserId: string | undefined;
let createdMembershipId: string | undefined;
let credentialsWritten = false;

try {
  const [organization, existingUser, ownerRole] = await Promise.all([
    Organization.findOne({ _id: orgId, status: 'ACTIVE' }).lean(),
    StaffUser.findOne({ email }).lean(),
    Role.findOne({ orgId, name: 'Owner' }).lean(),
  ]);
  if (!organization) throw new Error(`Active organization "${orgId}" was not found; run store:bootstrap first`);
  if (existingUser) throw new Error(`A staff user with email "${email}" already exists`);
  if (!ownerRole) throw new Error('The Owner role is missing; run store:bootstrap first');

  const user = await StaffUser.create({
    email,
    name,
    passwordHash: await hashPassword(password),
    status: 'ACTIVE',
  });
  createdUserId = user._id.toString();

  const membership = await Membership.create({
    orgId,
    userId: createdUserId,
    roleId: ownerRole._id.toString(),
    status: 'ACTIVE',
    scope: { all: true, countryIds: [], cityIds: [], storeIds: [], locationIds: [] },
  });
  createdMembershipId = membership._id.toString();

  await writeFile(
    credentialsPath,
    `# Local development admin credentials\n\n- URL: http://localhost:3000/admin\n- Email: ${email}\n- Password: ${password}\n- Organization: ${orgId}\n\nLocal development only. Do not copy these credentials to a production environment.\n`,
    { encoding: 'utf8', mode: 0o600, flag: 'wx' },
  );
  credentialsWritten = true;
  process.stdout.write(`Created local admin credentials in ${credentialsPath}\n`);
} catch (error) {
  if (createdMembershipId) {
    await Membership.deleteOne({ orgId, _id: createdMembershipId });
  }
  if (createdUserId) {
    await StaffUser.deleteOne({ _id: createdUserId });
  }
  if (credentialsWritten) await unlink(credentialsPath);
  throw error;
} finally {
  await disconnectDatabase();
}
