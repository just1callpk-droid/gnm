import { AuditEvent, ContentPage, Redirect, type StoredContentPage, type StoredRedirect } from '@gnm/db';
import { AppError, requirePermission } from '@gnm/shared';
import type { AdminCmsService, ContentPageRecord, RedirectRecord } from './app.js';

function mapPage(page: StoredContentPage): ContentPageRecord {
  return {
    id: page._id.toString(),
    title: page.title,
    slug: page.slug,
    locale: page.locale,
    body: page.body,
    status: page.status,
    ...(page.seoTitle ? { seoTitle: page.seoTitle } : {}),
    ...(page.seoDescription ? { seoDescription: page.seoDescription } : {}),
    ...(page.updatedAt ? { updatedAt: page.updatedAt.toISOString() } : {}),
  };
}

function mapRedirect(redirect: StoredRedirect): RedirectRecord {
  return {
    id: redirect._id.toString(),
    fromPath: redirect.fromPath,
    toPath: redirect.toPath,
    statusCode: redirect.statusCode,
    active: redirect.active,
  };
}

async function audit(orgId: string, actorUserId: string, action: string, resourceType: string, resourceId: string): Promise<void> {
  await AuditEvent.create({ orgId, actorUserId, action, resourceType, resourceId });
}

export function createMongoAdminCmsService(): AdminCmsService {
  return {
    async listPages(orgId, actor) {
      requirePermission(actor, 'content.manage');
      return (await ContentPage.find({ orgId }).sort({ updatedAt: -1 }).lean()).map(mapPage);
    },

    async createPage(orgId, actor, input) {
      requirePermission(actor, 'content.manage');
      const page = await ContentPage.create({ orgId, ...input });
      await audit(orgId, actor.userId, 'content.page.created', 'content_page', page._id.toString());
      return mapPage(page.toObject());
    },

    async updatePage(orgId, actor, input) {
      requirePermission(actor, 'content.manage');
      const { pageId, ...update } = input;
      const page = await ContentPage.findOneAndUpdate(
        { orgId, _id: pageId },
        { $set: update },
        { new: true, runValidators: true },
      ).lean();
      if (!page) throw new AppError('NOT_FOUND', 404, 'Page not found');
      await audit(orgId, actor.userId, 'content.page.updated', 'content_page', pageId);
      return mapPage(page);
    },

    async getPublishedPage(orgId, input) {
      const page = await ContentPage.findOne({
        orgId,
        slug: input.slug,
        locale: input.locale,
        status: 'PUBLISHED',
      }).lean();
      return page ? mapPage(page) : null;
    },

    async listPublishedPages(orgId, input) {
      const filter = {
        orgId,
        locale: input.locale,
        status: 'PUBLISHED' as const,
        // The prefix is validated as [a-z0-9-] by the route, so it is safe inside a regex.
        slug: { $regex: `^${input.prefix}--` },
      };
      const [pages, total] = await Promise.all([
        ContentPage.find(filter)
          .select({ slug: 1, title: 1, seoDescription: 1, updatedAt: 1 })
          .sort({ updatedAt: -1, _id: -1 })
          .skip(input.offset)
          .limit(input.limit)
          .lean(),
        ContentPage.countDocuments(filter),
      ]);
      return {
        pages: pages.map((page) => ({
          slug: page.slug,
          title: page.title,
          excerpt: page.seoDescription ?? '',
          ...(page.updatedAt ? { updatedAt: page.updatedAt.toISOString() } : {}),
        })),
        total,
      };
    },

    async listRedirects(orgId, actor) {
      requirePermission(actor, 'content.manage');
      return (await Redirect.find({ orgId }).sort({ createdAt: -1 }).lean()).map(mapRedirect);
    },

    async createRedirect(orgId, actor, input) {
      requirePermission(actor, 'content.manage');
      if (input.fromPath === input.toPath) throw new AppError('INVALID_REDIRECT', 400, 'Redirect paths must differ');
      const redirect = await Redirect.create({ orgId, ...input });
      await audit(orgId, actor.userId, 'content.redirect.created', 'redirect', redirect._id.toString());
      return mapRedirect(redirect.toObject());
    },

    async listAudit(orgId, actor, input) {
      requirePermission(actor, 'audit.view');
      const events = await AuditEvent.find({ orgId }).sort({ createdAt: -1 }).limit(input.limit).lean();
      return events.map((event) => ({
        id: event._id.toString(),
        actorUserId: event.actorUserId,
        action: event.action,
        resourceType: event.resourceType,
        resourceId: event.resourceId,
        ...(event.createdAt ? { createdAt: event.createdAt.toISOString() } : {}),
      }));
    },
  };
}
