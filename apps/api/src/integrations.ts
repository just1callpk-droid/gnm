import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { IntegrationCredential, OAuthState } from '@gnm/db';
import {
  buildSearchConsoleAuthorizationUrl,
  createR2PresignedUpload,
  encryptCredential,
  type R2UploadConfiguration,
} from '@gnm/integrations';
import { AppError, requirePermission } from '@gnm/shared';
import type { AdminIntegrationService } from './app.js';

interface SearchConsoleTokens {
  accessToken: string;
  refreshToken?: string;
  expiresAt?: Date;
  scope?: string;
}

export interface SearchConsoleTokenProvider {
  exchange(code: string): Promise<SearchConsoleTokens>;
}

export class DisabledSearchConsoleTokenProvider implements SearchConsoleTokenProvider {
  async exchange(): Promise<SearchConsoleTokens> {
    throw new AppError('SEARCH_CONSOLE_NOT_CONFIGURED', 503, 'Google OAuth credentials are not configured');
  }
}

export class GoogleSearchConsoleTokenProvider implements SearchConsoleTokenProvider {
  constructor(
    private readonly clientId: string,
    private readonly clientSecret: string,
    private readonly redirectUri: string,
  ) {}

  async exchange(code: string): Promise<SearchConsoleTokens> {
    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: this.clientId,
        client_secret: this.clientSecret,
        redirect_uri: this.redirectUri,
        grant_type: 'authorization_code',
      }),
    });
    if (!response.ok) throw new AppError('OAUTH_EXCHANGE_FAILED', 502, 'Google authorization could not be completed');
    const payload = z.object({
      access_token: z.string().min(1),
      refresh_token: z.string().min(1).optional(),
      expires_in: z.number().int().positive().optional(),
      scope: z.string().optional(),
    }).parse(await response.json());
    return {
      accessToken: payload.access_token,
      ...(payload.refresh_token ? { refreshToken: payload.refresh_token } : {}),
      ...(payload.expires_in ? { expiresAt: new Date(Date.now() + payload.expires_in * 1000) } : {}),
      ...(payload.scope ? { scope: payload.scope } : {}),
    };
  }
}

function stateHash(state: string): string {
  return createHash('sha256').update(state, 'utf8').digest('hex');
}

export function createMongoAdminIntegrationService(input: {
  clientId?: string;
  redirectUri?: string;
  encryptionKey?: string;
  tokenProvider: SearchConsoleTokenProvider;
  r2?: R2UploadConfiguration;
}): AdminIntegrationService {
  return {
    async status(orgId, actor) {
      requirePermission(actor, 'integrations.manage');
      const records = await IntegrationCredential.find({ orgId }).select('provider status updatedAt').lean();
      return records.map((record) => ({
        provider: record.provider,
        status: record.status,
        ...(record.updatedAt ? { updatedAt: record.updatedAt.toISOString() } : {}),
      }));
    },

    async authorizeSearchConsole(orgId, actor) {
      requirePermission(actor, 'integrations.manage');
      if (!input.clientId || !input.redirectUri || !input.encryptionKey) {
        throw new AppError('SEARCH_CONSOLE_NOT_CONFIGURED', 503, 'Google OAuth and encryption credentials are not configured');
      }
      const state = randomBytes(32).toString('base64url');
      await OAuthState.create({
        orgId,
        actorUserId: actor.userId,
        provider: 'google-search-console',
        stateHash: stateHash(state),
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      });
      return {
        authorizationUrl: buildSearchConsoleAuthorizationUrl({
          clientId: input.clientId,
          redirectUri: input.redirectUri,
          state,
        }),
      };
    },

    async completeSearchConsole(orgId, _actor, oauthInput) {
      if (!input.encryptionKey) throw new AppError('SEARCH_CONSOLE_NOT_CONFIGURED', 503, 'Credential encryption is not configured');
      const state = await OAuthState.findOneAndUpdate(
        {
          orgId,
          provider: 'google-search-console',
          stateHash: stateHash(oauthInput.state),
          usedAt: { $exists: false },
          expiresAt: { $gt: new Date() },
        },
        { $set: { usedAt: new Date() } },
        { new: true },
      ).lean();
      if (!state) throw new AppError('INVALID_OAUTH_STATE', 400, 'OAuth state is invalid or expired');
      const tokens = await input.tokenProvider.exchange(oauthInput.code);
      const credential = encryptCredential(JSON.stringify({
        accessToken: tokens.accessToken,
        ...(tokens.refreshToken ? { refreshToken: tokens.refreshToken } : {}),
        ...(tokens.scope ? { scope: tokens.scope } : {}),
      }), input.encryptionKey);
      await IntegrationCredential.findOneAndUpdate(
        { orgId, provider: 'google-search-console' },
        {
          $set: {
            credential,
            status: 'CONNECTED',
            connectedByUserId: state.actorUserId,
            ...(tokens.expiresAt ? { expiresAt: tokens.expiresAt } : {}),
          },
        },
        { upsert: true, new: true, runValidators: true },
      );
    },

    async createMediaUpload(orgId, actor, uploadInput) {
      requirePermission(actor, 'catalog.manage');
      if (!input.r2) throw new AppError('MEDIA_STORAGE_NOT_CONFIGURED', 503, 'R2 media storage is not configured');
      return createR2PresignedUpload(input.r2, { key: `${orgId}/${uploadInput.key}` });
    },
  };
}
