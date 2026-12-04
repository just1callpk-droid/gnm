import { existsSync } from 'node:fs';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

let replSet: MongoMemoryReplSet | undefined;

/** Starts a single-node replica set so service tests can use real Mongo transactions. */
export async function setup(): Promise<void> {
  // Locally, reuse an installed mongod instead of downloading one (CI downloads).
  if (!process.env.CI && !process.env.MONGOMS_SYSTEM_BINARY) {
    const local = ['/usr/local/bin/mongod', '/opt/homebrew/bin/mongod'].find((path) => existsSync(path));
    if (local) process.env.MONGOMS_SYSTEM_BINARY = local;
  }
  replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  process.env.TEST_MONGODB_URI = replSet.getUri();
}

export async function teardown(): Promise<void> {
  await replSet?.stop();
}
