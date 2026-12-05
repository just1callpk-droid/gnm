import { z } from 'zod';
import { Order, type StoredOrder } from '@gnm/db';
import { orderStatusSchema, requirePermission, type Actor, type OrderStatus } from '@gnm/shared';
import { accessibleLocationIds } from './scope.js';

/** Shopify-style order tabs; each groups order statuses an operator acts on together. */
export const orderViews = {
  unfulfilled: ['PAID', 'CONFIRMED', 'PREPARING', 'READY_FOR_DISPATCH'],
  unpaid: ['PENDING_PAYMENT', 'PAYMENT_FAILED'],
  in_transit: ['DISPATCHED', 'DELIVERY_FAILED'],
  delivered: ['DELIVERED'],
  returns: ['RETURN_REQUESTED', 'RETURNED', 'REPLACEMENT_REQUESTED', 'REPLACED', 'PARTIALLY_REFUNDED', 'REFUNDED'],
  cancelled: ['CANCELLED'],
} as const satisfies Record<string, readonly OrderStatus[]>;

type OrderView = keyof typeof orderViews | 'all' | 'attention';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');

export const orderIndexQuerySchema = z.object({
  q: z.string().trim().min(1).max(120).optional(),
  view: z.enum(['all', 'attention', ...(Object.keys(orderViews) as Array<keyof typeof orderViews>)]).default('all'),
  status: orderStatusSchema.optional(),
  provider: z.enum(['cod', 'safepay', 'jazzcash', 'easypaisa', 'azanpay']).optional(),
  /** Created-date range, inclusive, in UTC days. */
  from: isoDate.optional(),
  to: isoDate.optional(),
  deliveryDate: isoDate.optional(),
  sort: z.enum(['created-desc', 'created-asc', 'total-desc', 'total-asc', 'delivery-asc']).default('created-desc'),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

export type OrderIndexQuery = z.input<typeof orderIndexQuerySchema>;

export interface OrderIndexRow {
  id: string;
  number: string;
  status: OrderStatus;
  createdAt?: string;
  customerName: string;
  customerEmail: string;
  city: string;
  country: string;
  currency: string;
  totalMinor: number;
  refundedMinor: number;
  paymentProvider: string;
  paymentStatus: string;
  itemCount: number;
  fulfillmentLocationId: string;
  delivery?: { date: string; slotCode?: string; sameDay: boolean };
  attention?: string;
}

export interface OrderIndexResult {
  items: OrderIndexRow[];
  total: number;
  page: number;
  pageSize: number;
  counts: Record<OrderView, number>;
}

export interface AdminOrderIndexService {
  search(orgId: string, actor: Actor, input: OrderIndexQuery): Promise<OrderIndexResult>;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const sorts: Record<z.infer<typeof orderIndexQuerySchema>['sort'], Record<string, 1 | -1>> = {
  'created-desc': { createdAt: -1, _id: -1 },
  'created-asc': { createdAt: 1, _id: 1 },
  'total-desc': { 'totals.totalMinor': -1, _id: -1 },
  'total-asc': { 'totals.totalMinor': 1, _id: 1 },
  'delivery-asc': { 'delivery.date': 1, createdAt: 1 },
};

function viewFilter(view: OrderView): Record<string, unknown> {
  if (view === 'all') return {};
  if (view === 'attention') return { attention: { $exists: true } };
  return { status: { $in: [...orderViews[view]] } };
}

function toRow(document: StoredOrder): OrderIndexRow {
  return {
    id: document._id.toString(),
    number: document.number,
    status: orderStatusSchema.parse(document.status),
    ...(document.createdAt ? { createdAt: document.createdAt.toISOString() } : {}),
    customerName: document.customer.name,
    customerEmail: document.customer.email,
    city: document.shippingAddress.city,
    country: document.shippingAddress.country,
    currency: document.currency,
    totalMinor: document.totals.totalMinor,
    refundedMinor: document.payment.refundedMinor ?? 0,
    paymentProvider: document.payment.provider,
    paymentStatus: document.payment.status,
    itemCount: document.lines.reduce((sum, line) => sum + line.quantity, 0),
    fulfillmentLocationId: document.fulfillmentLocationId,
    ...(document.delivery
      ? {
          delivery: {
            date: document.delivery.date,
            sameDay: document.delivery.sameDay,
            ...(document.delivery.slotCode ? { slotCode: document.delivery.slotCode } : {}),
          },
        }
      : {}),
    ...(document.attention ? { attention: document.attention } : {}),
  };
}

export function createMongoOrderIndexService(): AdminOrderIndexService {
  return {
    async search(orgId, actor, rawInput) {
      requirePermission(actor, 'orders.view');
      const input = orderIndexQuerySchema.parse(rawInput);
      const emptyCounts: OrderIndexResult['counts'] = {
        all: 0, unfulfilled: 0, unpaid: 0, in_transit: 0, delivered: 0, returns: 0, cancelled: 0, attention: 0,
      };
      const locations = await accessibleLocationIds(orgId, actor);
      if (locations?.length === 0) {
        return { items: [], total: 0, page: input.page, pageSize: input.pageSize, counts: emptyCounts };
      }
      const scope = { orgId, ...(locations ? { fulfillmentLocationId: { $in: locations } } : {}) };
      const pattern = input.q ? new RegExp(escapeRegex(input.q), 'i') : null;
      const created: Record<string, Date> = {};
      if (input.from) created.$gte = new Date(`${input.from}T00:00:00.000Z`);
      if (input.to) created.$lt = new Date(new Date(`${input.to}T00:00:00.000Z`).getTime() + 24 * 60 * 60 * 1000);
      const filter = {
        ...scope,
        ...viewFilter(input.view),
        ...(input.status ? { status: input.status } : {}),
        ...(input.provider ? { 'payment.provider': input.provider } : {}),
        ...(input.deliveryDate ? { 'delivery.date': input.deliveryDate } : {}),
        ...(Object.keys(created).length ? { createdAt: created } : {}),
        ...(pattern
          ? { $or: [{ number: pattern }, { 'customer.name': pattern }, { 'customer.email': pattern }, { 'customer.phone': pattern }] }
          : {}),
      };

      const [documents, total, byStatus, attention] = await Promise.all([
        Order.find(filter)
          .sort(sorts[input.sort])
          .skip((input.page - 1) * input.pageSize)
          .limit(input.pageSize)
          .lean(),
        Order.countDocuments(filter),
        Order.aggregate<{ _id: string; count: number }>([{ $match: scope }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
        Order.countDocuments({ ...scope, attention: { $exists: true } }),
      ]);

      const counts = { ...emptyCounts, attention };
      for (const row of byStatus) {
        counts.all += row.count;
        for (const [view, statuses] of Object.entries(orderViews) as Array<[keyof typeof orderViews, readonly string[]]>) {
          if (statuses.includes(row._id)) counts[view] += row.count;
        }
      }

      return { items: documents.map(toRow), total, page: input.page, pageSize: input.pageSize, counts };
    },
  };
}
