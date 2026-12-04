import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach } from 'vitest';
import { connectDatabase, disconnectDatabase, ensureIndexes } from '@gnm/db';

/**
 * Connects the shared Mongoose connection to a fresh database for this test file and
 * empties every collection before each test.
 */
export function useTestDatabase(): void {
  beforeAll(async () => {
    const base = process.env.TEST_MONGODB_URI;
    if (!base) throw new Error('TEST_MONGODB_URI is not set; is the vitest globalSetup configured?');
    const url = new URL(base);
    url.pathname = `/gnm_test_${randomUUID().replaceAll('-', '').slice(0, 12)}`;
    await connectDatabase(url.toString());
    await ensureIndexes();
  });

  beforeEach(async () => {
    const collections = await mongoose.connection.db!.collections();
    await Promise.all(collections.map((collection) => collection.deleteMany({})));
  });

  afterAll(async () => {
    await mongoose.connection.db?.dropDatabase();
    await disconnectDatabase();
  });
}
