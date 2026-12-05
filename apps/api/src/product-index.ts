import { z } from 'zod';
import { InventoryLevel, Product } from '@gnm/db';
import { requirePermission, type Actor } from '@gnm/shared';

const productStatuses = ['ACTIVE', 'DRAFT', 'ARCHIVED'] as const;
type ProductStatus = (typeof productStatuses)[number];

export const productIndexQuerySchema = z.object({
  q: z.string().trim().min(1).max(120).optional(),
  status: z.enum(productStatuses).optional(),
  productType: z.string().trim().min(1).max(120).optional(),
  vendor: z.string().trim().min(1).max(120).optional(),
  tag: z.string().trim().min(1).max(80).optional(),
  sort: z.enum(['title-asc', 'title-desc', 'created-desc', 'created-asc', 'updated-desc']).default('title-asc'),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

export type ProductIndexQuery = z.input<typeof productIndexQuerySchema>;

export interface ProductIndexRow {
  id: string;
  title: string;
  slug: string;
  status: ProductStatus;
  productType: string;
  vendor: string;
  tags: string[];
  imageUrl?: string;
  variantCount: number;
  sku?: string;
  /** Lowest base price across variants. */
  price?: { amountMinor: number; currency: string };
  inventory: { tracked: false } | { tracked: true; available: number };
  updatedAt?: string;
}

export interface ProductIndexResult {
  items: ProductIndexRow[];
  total: number;
  page: number;
  pageSize: number;
  counts: Record<'all' | ProductStatus, number>;
  facets: { productTypes: string[]; vendors: string[]; tags: string[] };
}

export interface AdminProductIndexService {
  search(orgId: string, actor: Actor, input: ProductIndexQuery): Promise<ProductIndexResult>;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const sorts: Record<z.infer<typeof productIndexQuerySchema>['sort'], Record<string, 1 | -1>> = {
  'title-asc': { title: 1, _id: 1 },
  'title-desc': { title: -1, _id: -1 },
  'created-desc': { createdAt: -1, _id: -1 },
  'created-asc': { createdAt: 1, _id: 1 },
  'updated-desc': { updatedAt: -1, _id: -1 },
};

interface IndexDocument {
  _id: { toString(): string };
  title: string;
  slug: string;
  status: ProductStatus;
  productType?: string;
  vendor?: string;
  tags?: string[];
  media?: Array<{ sourceUrl?: string; position?: number }>;
  variants?: Array<{ sku: string; price?: { amountMinor: number; currency: string }; inventoryTracked?: boolean }>;
  updatedAt?: Date;
}

function sortedFacet(values: unknown[]): string[] {
  return values
    .filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
    .sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));
}

export function createMongoProductIndexService(): AdminProductIndexService {
  return {
    async search(orgId, actor, rawInput) {
      requirePermission(actor, 'catalog.view');
      const input = productIndexQuerySchema.parse(rawInput);
      // Store scope is part of the query, so counts, facets and pages never include out-of-scope products.
      const scope = { orgId, ...(actor.scope.all ? {} : { storeIds: { $in: actor.scope.storeIds } }) };
      const pattern = input.q ? new RegExp(escapeRegex(input.q), 'i') : null;
      const filter = {
        ...scope,
        ...(input.status ? { status: input.status } : {}),
        ...(input.productType ? { productType: input.productType } : {}),
        ...(input.vendor ? { vendor: input.vendor } : {}),
        ...(input.tag ? { tags: input.tag } : {}),
        ...(pattern
          ? { $or: [{ title: pattern }, { slug: pattern }, { 'variants.sku': pattern }, { tags: pattern }, { vendor: pattern }] }
          : {}),
      };

      const [documents, total, statusCounts, productTypes, vendors, tags] = await Promise.all([
        Product.find(filter)
          .sort(sorts[input.sort])
          .skip((input.page - 1) * input.pageSize)
          .limit(input.pageSize)
          .select('title slug status productType vendor tags media variants.sku variants.price variants.inventoryTracked updatedAt')
          .lean<IndexDocument[]>(),
        Product.countDocuments(filter),
        Product.aggregate<{ _id: ProductStatus; count: number }>([
          { $match: scope },
          { $group: { _id: '$status', count: { $sum: 1 } } },
        ]),
        Product.distinct('productType', scope),
        Product.distinct('vendor', scope),
        Product.distinct('tags', scope),
      ]);

      const trackedIds = documents
        .filter((document) => document.variants?.some((variant) => variant.inventoryTracked))
        .map((document) => document._id.toString());
      const stock = trackedIds.length
        ? await InventoryLevel.aggregate<{ _id: string; available: number }>([
            { $match: { orgId, productId: { $in: trackedIds } } },
            { $group: { _id: '$productId', available: { $sum: { $subtract: ['$onHand', '$reserved'] } } } },
          ])
        : [];
      const availableById = new Map(stock.map((row) => [row._id, row.available]));

      const counts: ProductIndexResult['counts'] = { all: 0, ACTIVE: 0, DRAFT: 0, ARCHIVED: 0 };
      for (const row of statusCounts) {
        if (productStatuses.includes(row._id)) counts[row._id] = row.count;
        counts.all += row.count;
      }

      const items = documents.map((document): ProductIndexRow => {
        const id = document._id.toString();
        const variants = document.variants ?? [];
        const image = [...(document.media ?? [])]
          .filter((media) => media.sourceUrl)
          .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))[0];
        const cheapest = variants
          .map((variant) => variant.price)
          .filter((price): price is { amountMinor: number; currency: string } => Boolean(price))
          .sort((a, b) => a.amountMinor - b.amountMinor)[0];
        const tracked = variants.some((variant) => variant.inventoryTracked);
        return {
          id,
          title: document.title,
          slug: document.slug,
          status: document.status,
          productType: document.productType ?? '',
          vendor: document.vendor ?? '',
          tags: document.tags ?? [],
          ...(image?.sourceUrl ? { imageUrl: image.sourceUrl } : {}),
          variantCount: variants.length,
          ...(variants[0]?.sku ? { sku: variants[0].sku } : {}),
          ...(cheapest ? { price: { amountMinor: cheapest.amountMinor, currency: cheapest.currency } } : {}),
          inventory: tracked ? { tracked: true, available: availableById.get(id) ?? 0 } : { tracked: false },
          ...(document.updatedAt ? { updatedAt: document.updatedAt.toISOString() } : {}),
        };
      });

      return {
        items,
        total,
        page: input.page,
        pageSize: input.pageSize,
        counts,
        facets: { productTypes: sortedFacet(productTypes), vendors: sortedFacet(vendors), tags: sortedFacet(tags).slice(0, 200) },
      };
    },
  };
}
