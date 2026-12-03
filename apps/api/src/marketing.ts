import { createHash, randomBytes } from 'node:crypto';
import { AuditEvent, Campaign, Cart, Customer, GiftCard, LoyaltyAccount, Promotion, Referral, Segment } from '@gnm/db';
import { AppError, requirePermission } from '@gnm/shared';
import type { AdminMarketingService } from './app.js';

async function audit(orgId: string, actorUserId: string, action: string, type: string, id: string): Promise<void> {
  await AuditEvent.create({ orgId, actorUserId, action, resourceType: type, resourceId: id });
}

export function createMongoAdminMarketingService(): AdminMarketingService {
  return {
    async snapshot(orgId, actor) {
      requirePermission(actor, 'marketing.manage');
      const [promotions, segments, campaigns, abandonedCheckoutCount, giftCards, loyaltyAccountCount, referrals] = await Promise.all([
        Promotion.find({ orgId }).sort({ createdAt: -1 }).lean(),
        Segment.find({ orgId }).sort({ name: 1 }).lean(),
        Campaign.find({ orgId }).sort({ createdAt: -1 }).lean(),
        Cart.countDocuments({
          orgId,
          status: 'ACTIVE',
          'lines.0': { $exists: true },
          updatedAt: { $lt: new Date(Date.now() - 60 * 60 * 1000) },
        }),
        GiftCard.find({ orgId }).sort({ createdAt: -1 }).limit(100).lean(),
        LoyaltyAccount.countDocuments({ orgId }),
        Referral.find({ orgId }).sort({ createdAt: -1 }).limit(100).lean(),
      ]);
      return {
        promotions: promotions.map((row) => ({
          id: row._id.toString(), ...(row.code ? { code: row.code } : {}), title: row.title,
          kind: row.kind, value: row.value, ...(row.currency ? { currency: row.currency } : {}), active: row.active,
        })),
        segments: segments.map((row) => ({ id: row._id.toString(), name: row.name, rules: row.rules, active: row.active })),
        campaigns: campaigns.map((row) => ({
          id: row._id.toString(), name: row.name, channel: row.channel, segmentId: row.segmentId,
          ...(row.subject ? { subject: row.subject } : {}), status: row.status,
          ...(row.scheduledAt ? { scheduledAt: row.scheduledAt.toISOString() } : {}),
        })),
        abandonedCheckoutCount,
        giftCards: giftCards.map((row) => ({
          id: row._id.toString(), lastFour: row.lastFour, currency: row.currency,
          initialBalanceMinor: row.initialBalanceMinor, balanceMinor: row.balanceMinor, status: row.status,
          ...(row.expiresAt ? { expiresAt: row.expiresAt.toISOString() } : {}),
        })),
        loyaltyAccountCount,
        referrals: referrals.map((row) => ({ id: row._id.toString(), customerId: row.customerId, code: row.code, uses: row.uses, active: row.active })),
      };
    },

    async createPromotion(orgId, actor, input) {
      requirePermission(actor, 'marketing.manage');
      if (input.startsAt && input.endsAt && input.endsAt <= input.startsAt) {
        throw new AppError('INVALID_PROMOTION_DATES', 400, 'Promotion end must be after its start');
      }
      const promotion = await Promotion.create({ orgId, ...input });
      await audit(orgId, actor.userId, 'marketing.promotion.created', 'promotion', promotion._id.toString());
      return { id: promotion._id.toString() };
    },

    async createSegment(orgId, actor, input) {
      requirePermission(actor, 'marketing.manage');
      const segment = await Segment.create({ orgId, ...input, active: true });
      await audit(orgId, actor.userId, 'marketing.segment.created', 'segment', segment._id.toString());
      return { id: segment._id.toString() };
    },

    async createCampaign(orgId, actor, input) {
      requirePermission(actor, 'marketing.manage');
      const segment = await Segment.findOne({ orgId, _id: input.segmentId, active: true }).lean();
      if (!segment) throw new AppError('INVALID_SEGMENT', 400, 'Campaign segment is not active');
      if (input.scheduledAt && input.scheduledAt <= new Date()) {
        throw new AppError('INVALID_SCHEDULE', 400, 'Campaign schedule must be in the future');
      }
      const status = input.scheduledAt ? 'SCHEDULED' as const : 'DRAFT' as const;
      const campaign = await Campaign.create({ orgId, ...input, status });
      await audit(orgId, actor.userId, 'marketing.campaign.created', 'campaign', campaign._id.toString());
      return { id: campaign._id.toString(), status };
    },

    async updateCampaignStatus(orgId, actor, input) {
      requirePermission(actor, 'marketing.manage');
      if (input.status === 'SCHEDULED' && (!input.scheduledAt || input.scheduledAt <= new Date())) {
        throw new AppError('INVALID_SCHEDULE', 400, 'A future schedule is required');
      }
      const campaign = await Campaign.findOneAndUpdate(
        { orgId, _id: input.campaignId, status: { $in: ['DRAFT', 'SCHEDULED', 'FAILED'] } },
        {
          $set: { status: input.status, ...(input.scheduledAt ? { scheduledAt: input.scheduledAt } : {}) },
          $unset: { failureCode: 1 },
        },
        { new: true },
      ).lean();
      if (!campaign) throw new AppError('NOT_FOUND', 404, 'Campaign not found or cannot be changed');
      await audit(orgId, actor.userId, 'marketing.campaign.updated', 'campaign', campaign._id.toString());
      return { id: campaign._id.toString(), status: campaign.status };
    },

    async createGiftCard(orgId, actor, input) {
      requirePermission(actor, 'marketing.manage');
      if (input.expiresAt && input.expiresAt <= new Date()) throw new AppError('INVALID_EXPIRY', 400, 'Gift card expiry must be in the future');
      const code = `GNM-${randomBytes(4).toString('hex').toUpperCase()}-${randomBytes(4).toString('hex').toUpperCase()}`;
      const card = await GiftCard.create({
        orgId,
        codeHash: createHash('sha256').update(code).digest('hex'),
        lastFour: code.slice(-4),
        currency: input.currency,
        initialBalanceMinor: input.balanceMinor,
        balanceMinor: input.balanceMinor,
        status: 'ACTIVE',
        ...(input.expiresAt ? { expiresAt: input.expiresAt } : {}),
      });
      await audit(orgId, actor.userId, 'marketing.gift_card.created', 'gift_card', card._id.toString());
      return { id: card._id.toString(), code };
    },

    async createReferral(orgId, actor, input) {
      requirePermission(actor, 'marketing.manage');
      const customer = await Customer.findOne({ orgId, _id: input.customerId, status: 'ACTIVE' }).select('_id').lean();
      if (!customer) throw new AppError('NOT_FOUND', 404, 'Customer not found');
      const code = (input.code ?? `GNM-${randomBytes(4).toString('hex')}`).toUpperCase();
      const referral = await Referral.create({ orgId, customerId: input.customerId, code, rewardBasisPoints: 1000, uses: 0, active: true });
      await audit(orgId, actor.userId, 'marketing.referral.created', 'referral', referral._id.toString());
      return { id: referral._id.toString(), code };
    },
  };
}
