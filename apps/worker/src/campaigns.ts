import { Campaign, Customer, Segment } from '@gnm/db';
import type { CampaignDeliveryProvider } from '@gnm/integrations';
import { AppError } from '@gnm/shared';

interface SegmentRule {
  field: string;
  operator: string;
  value: string;
}

interface CampaignCustomer {
  _id: unknown;
  email: string;
  phone?: string;
  status: 'ACTIVE' | 'DISABLED';
  marketingConsent: boolean;
  addresses: Array<{ country?: string; city?: string }>;
}

function comparableValue(customer: CampaignCustomer, field: string): string {
  if (field === 'email') return customer.email;
  if (field === 'status') return customer.status;
  if (field === 'marketingConsent') return String(customer.marketingConsent);
  if (field === 'country') return customer.addresses[0]?.country ?? '';
  if (field === 'city') return customer.addresses[0]?.city ?? '';
  return '';
}

export function matchesSegment(customer: CampaignCustomer, rules: SegmentRule[]): boolean {
  return rules.every((rule) => {
    const actual = comparableValue(customer, rule.field).toLocaleLowerCase();
    const expected = rule.value.toLocaleLowerCase();
    if (rule.operator === 'equals' || rule.operator === 'eq') return actual === expected;
    if (rule.operator === 'not_equals') return actual !== expected;
    if (rule.operator === 'contains') return actual.includes(expected);
    return false;
  });
}

function destination(customer: CampaignCustomer, channel: 'EMAIL' | 'SMS' | 'PUSH'): string | null {
  if (channel === 'EMAIL') return customer.email;
  if (channel === 'SMS') return customer.phone ?? null;
  return null;
}

export async function dispatchDueCampaigns(
  provider: CampaignDeliveryProvider,
  input: { orgId: string; now?: Date; limit?: number; campaignId?: string },
): Promise<{ sent: number; failed: number }> {
  const now = input.now ?? new Date();
  const limit = input.limit ?? 20;
  let sent = 0;
  let failed = 0;

  for (let index = 0; index < limit; index += 1) {
    const campaign = await Campaign.findOneAndUpdate(
      {
        orgId: input.orgId,
        ...(input.campaignId ? { _id: input.campaignId } : {}),
        status: 'SCHEDULED',
        scheduledAt: { $lte: now },
      },
      { $set: { status: 'PROCESSING' } },
      { new: true },
    ).lean();
    if (!campaign) break;

    try {
      const segment = await Segment.findOne({ orgId: campaign.orgId, _id: campaign.segmentId, active: true }).lean();
      if (!segment) throw new AppError('CAMPAIGN_SEGMENT_UNAVAILABLE', 409, 'Campaign segment is unavailable');
      const customers = await Customer.find({ orgId: campaign.orgId, status: 'ACTIVE', marketingConsent: true }).lean();
      const recipients = customers
        .filter((customer) => matchesSegment(customer, segment.rules))
        .flatMap((customer) => {
          const target = destination(customer, campaign.channel);
          return target ? [{ customerId: customer._id.toString(), destination: target }] : [];
        });
      const deliveryResults = [];
      for (let offset = 0; offset < recipients.length; offset += 500) {
        deliveryResults.push(await provider.deliver({
          campaignId: campaign._id.toString(),
          orgId: campaign.orgId,
          channel: campaign.channel,
          ...(campaign.subject ? { subject: campaign.subject } : {}),
          content: campaign.content,
          recipients: recipients.slice(offset, offset + 500),
        }));
      }
      const result = deliveryResults.length > 0
        ? {
            providerMessageId: deliveryResults.map((item) => item.providerMessageId).join(','),
            accepted: deliveryResults.reduce((total, item) => total + item.accepted, 0),
          }
        : { providerMessageId: 'no-recipients', accepted: 0 };
      await Campaign.updateOne(
        { orgId: campaign.orgId, _id: campaign._id, status: 'PROCESSING' },
        { $set: {
          status: 'SENT', sentAt: now, deliveryProvider: provider.provider,
          providerMessageId: result.providerMessageId, acceptedRecipientCount: result.accepted,
        } },
      );
      sent += 1;
    } catch (error) {
      const failureCode = error instanceof AppError ? error.code : 'CAMPAIGN_DELIVERY_FAILED';
      await Campaign.updateOne(
        { orgId: campaign.orgId, _id: campaign._id, status: 'PROCESSING' },
        { $set: { status: 'FAILED', failureCode } },
      );
      failed += 1;
    }

    if (input.campaignId) break;
  }
  return { sent, failed };
}
