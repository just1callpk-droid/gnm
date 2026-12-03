import { AuditEvent, Customer, InventoryLocation, Order } from '@gnm/db';
import { AppError, requirePermission, type Actor } from '@gnm/shared';
import type { AdminCustomerRecord, AdminCustomerService } from './app.js';

async function accessibleLocationIds(orgId: string, actor: Actor): Promise<string[] | null> {
  if (actor.scope.all) return null;
  const ids = new Set(actor.scope.locationIds);
  const branches: Array<Record<string, unknown>> = [];
  if (actor.scope.storeIds.length) branches.push({ storeId: { $in: actor.scope.storeIds } });
  if (actor.scope.cityIds.length) branches.push({ cityId: { $in: actor.scope.cityIds } });
  if (actor.scope.countryIds.length) branches.push({ countryId: { $in: actor.scope.countryIds } });
  if (branches.length) {
    const locations = await InventoryLocation.find({ orgId, $or: branches }).select('_id').lean();
    for (const location of locations) ids.add(location._id.toString());
  }
  return [...ids];
}

async function visibleCustomerEmails(orgId: string, actor: Actor): Promise<string[] | null> {
  const locations = await accessibleLocationIds(orgId, actor);
  if (locations === null) return null;
  if (locations.length === 0) return [];
  return Order.distinct('customer.email', { orgId, fulfillmentLocationId: { $in: locations } });
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function createMongoAdminCustomerService(): AdminCustomerService {
  return {
    async list(orgId, actor, input) {
      requirePermission(actor, 'customers.view');
      const emails = await visibleCustomerEmails(orgId, actor);
      if (emails?.length === 0) return [];
      const query = input.query ? new RegExp(escapeRegex(input.query), 'i') : null;
      const customers = await Customer.find({
        orgId,
        ...(emails ? { email: { $in: emails } } : {}),
        ...(query ? { $or: [{ email: query }, { name: query }, { phone: query }] } : {}),
      }).sort({ createdAt: -1 }).limit(input.limit).lean();
      const customerEmails = customers.map((customer) => customer.email);
      const stats = customerEmails.length
        ? await Order.aggregate<{ _id: string; orderCount: number; lastOrderAt?: Date }>([
            { $match: { orgId, 'customer.email': { $in: customerEmails } } },
            { $group: { _id: '$customer.email', orderCount: { $sum: 1 }, lastOrderAt: { $max: '$createdAt' } } },
          ])
        : [];
      const statsByEmail = new Map(stats.map((row) => [row._id, row]));
      return customers.map((customer): AdminCustomerRecord => {
        const row = statsByEmail.get(customer.email);
        return {
          id: customer._id.toString(),
          email: customer.email,
          name: customer.name,
          ...(customer.phone ? { phone: customer.phone } : {}),
          status: customer.status,
          marketingConsent: customer.marketingConsent,
          orderCount: row?.orderCount ?? 0,
          ...(row?.lastOrderAt ? { lastOrderAt: row.lastOrderAt.toISOString() } : {}),
        };
      });
    },

    async update(orgId, actor, input) {
      requirePermission(actor, 'customers.manage');
      const emails = await visibleCustomerEmails(orgId, actor);
      if (emails?.length === 0) throw new AppError('NOT_FOUND', 404, 'Customer not found');
      const customer = await Customer.findOne({
        orgId,
        _id: input.customerId,
        ...(emails ? { email: { $in: emails } } : {}),
      });
      if (!customer) throw new AppError('NOT_FOUND', 404, 'Customer not found');
      if (input.name !== undefined) customer.name = input.name;
      if (input.status !== undefined) customer.status = input.status;
      if (input.marketingConsent !== undefined) customer.marketingConsent = input.marketingConsent;
      await customer.save();
      await AuditEvent.create({
        orgId,
        actorUserId: actor.userId,
        action: 'customer.updated',
        resourceType: 'customer',
        resourceId: customer._id.toString(),
      });
      const orderCount = await Order.countDocuments({ orgId, 'customer.email': customer.email });
      return {
        id: customer._id.toString(),
        email: customer.email,
        name: customer.name,
        ...(customer.phone ? { phone: customer.phone } : {}),
        status: customer.status,
        marketingConsent: customer.marketingConsent,
        orderCount,
      };
    },
  };
}
