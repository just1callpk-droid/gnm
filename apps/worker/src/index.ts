import { Worker } from 'bullmq';
import IORedis from 'ioredis';
import { z } from 'zod';
import { connectDatabase, disconnectDatabase } from '@gnm/db';
import {
  DisabledCampaignDeliveryProvider,
  WebhookCampaignDeliveryProvider,
} from '@gnm/integrations';
import { dispatchDueCampaigns } from './campaigns.js';

const config = z
  .object({
    REDIS_URL: z.string().url(),
    MONGODB_URI: z.string().min(1),
    STOREFRONT_ORG_ID: z.string().min(1),
    CAMPAIGN_DELIVERY_WEBHOOK_URL: z.string().url().optional(),
    CAMPAIGN_DELIVERY_WEBHOOK_SECRET: z.string().min(32).optional(),
  })
  .parse(process.env);

const connection = new IORedis(config.REDIS_URL, { maxRetriesPerRequest: null });
await connectDatabase(config.MONGODB_URI);

const campaignProvider = config.CAMPAIGN_DELIVERY_WEBHOOK_URL && config.CAMPAIGN_DELIVERY_WEBHOOK_SECRET
  ? new WebhookCampaignDeliveryProvider(config.CAMPAIGN_DELIVERY_WEBHOOK_URL, config.CAMPAIGN_DELIVERY_WEBHOOK_SECRET)
  : new DisabledCampaignDeliveryProvider();

const worker = new Worker(
  'commerce',
  async (job) => {
    const orgId = z.string().min(1).parse(job.data.orgId);
    if (job.name === 'catalog.media.import') {
      // R2 media copy is intentionally isolated in a worker and will use an injected storage provider.
      return { orgId, status: 'queued_for_storage' };
    }
    if (job.name === 'checkout.abandoned') {
      return { orgId, status: 'eligible_for_campaign' };
    }
    if (job.name === 'campaign.dispatch') {
      const campaignId = z.string().min(1).parse(job.data.campaignId);
      return dispatchDueCampaigns(campaignProvider, { orgId, campaignId, limit: 1 });
    }
    throw new Error(`Unsupported job: ${job.name}`);
  },
  { connection },
);

const campaignTimer = config.CAMPAIGN_DELIVERY_WEBHOOK_URL
  ? setInterval(() => void dispatchDueCampaigns(campaignProvider, { orgId: config.STOREFRONT_ORG_ID }).catch((error: unknown) => {
      console.error({ errorName: error instanceof Error ? error.name : 'UnknownError' }, 'Campaign scan failed');
    }), 60_000)
  : undefined;
campaignTimer?.unref();

worker.on('failed', (job, error) => {
  console.error({ jobId: job?.id, jobName: job?.name, errorName: error.name }, 'Commerce job failed');
});

async function shutdown(): Promise<void> {
  if (campaignTimer) clearInterval(campaignTimer);
  await worker.close();
  await connection.quit();
  await disconnectDatabase();
}

process.on('SIGTERM', () => void shutdown());
process.on('SIGINT', () => void shutdown());
