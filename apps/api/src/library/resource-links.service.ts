import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { sql } from 'kysely';
import type { Job } from 'bullmq';
import { newId } from '../common/api.js';
import { ENV, type Env } from '../config/env.js';
import type { Database } from '../db/database.js';
import type { Json } from '../db/schema.js';
import { ApiError } from '../http/problem.js';
import { DATABASE } from '../infra/infra.module.js';
import { JobsService, type UserJobData } from '../jobs/jobs.module.js';
import {
  LINK_FETCH_POLICY,
  systemResolver,
  type LinkFetchPolicy,
} from '../links/address-policy.js';
import { parseLinkMetadata } from '../links/html-meta.js';
import { safeFetchHtml, type FetchFailure } from '../links/safe-fetch.js';

// Metadane linków (faza 3c, D-73): po utworzeniu linku albo zmianie jego adresu worker (kolejka
// "links") pobiera stronę przez safeFetchHtml (ochrona SSRF) i zapisuje metadata.link
// (tytuł, opis, nazwa witryny, adres og:image, końcowy URL). Gdy użytkownik nie podał tytułu
// (metadata.titleFromUrl), tytuł zasobu zastępuje tytuł strony. Wynik pobrania nie jest
// ponawiany (to cecha adresu, nie awaria); błędy bazy – tak.

interface LinkJobData extends UserJobData {
  readonly resourceId: string;
}

const MESSAGES: Record<FetchFailure, string> = {
  invalid_url: 'The address cannot be fetched',
  blocked: 'The address is not allowed (private or internal network, or a non-standard port)',
  timeout: 'The page did not respond in time',
  too_many_redirects: 'The page redirects too many times',
  http_error: 'The page returned an error',
  not_html: 'The address is not a web page',
  network: 'The page could not be reached',
};

@Injectable()
export class ResourceLinksService implements OnModuleInit {
  private readonly logger = new Logger('ResourceLinks');

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(ENV) private readonly env: Env,
    @Inject(LINK_FETCH_POLICY) private readonly policy: LinkFetchPolicy,
    private readonly jobs: JobsService,
  ) {}

  onModuleInit(): void {
    this.jobs.register<LinkJobData>('links', (data, job) => this.process(data, job));
  }

  get enabled(): boolean {
    return this.env.LINK_FETCH_ENABLED;
  }

  async enqueue(userId: string, resourceId: string): Promise<void> {
    if (!this.enabled) return;
    await this.jobs.enqueue<LinkJobData>('links', `${resourceId}-link-${newId()}`, {
      userId,
      resourceId,
    });
  }

  async reprocess(userId: string, resourceId: string, status: string): Promise<void> {
    if (!this.enabled)
      throw new ApiError(409, 'LINK_FETCH_DISABLED', 'Fetching link metadata is disabled');
    if (status === 'pending' || status === 'processing') {
      throw new ApiError(409, 'ALREADY_PROCESSING', 'The link is being processed');
    }
    await this.db
      .updateTable('resources')
      .set({ processing_status: 'pending', processing_error: null })
      .where('user_id', '=', userId)
      .where('id', '=', resourceId)
      .execute();
    await this.enqueue(userId, resourceId);
  }

  async process(data: LinkJobData, job?: Job<LinkJobData>): Promise<void> {
    const resource = await this.db
      .selectFrom('resources')
      .select(['id', 'url', 'metadata'])
      .where('user_id', '=', data.userId)
      .where('id', '=', data.resourceId)
      .where('type', 'in', ['link', 'video'])
      .where('deleted_at', 'is', null)
      .executeTakeFirst();
    if (!resource?.url) return;
    const url = resource.url;
    try {
      await this.db
        .updateTable('resources')
        .set({ processing_status: 'processing', processing_error: null })
        .where('user_id', '=', data.userId)
        .where('id', '=', resource.id)
        .where('url', '=', url)
        .execute();
      const result = await safeFetchHtml(url, {
        policy: this.policy,
        resolve: systemResolver,
        timeoutMs: this.env.LINK_FETCH_TIMEOUT_MS,
        maxBytes: this.env.LINK_FETCH_MAX_BYTES,
        maxRedirects: this.env.LINK_FETCH_MAX_REDIRECTS,
      });
      const fetchedAt = new Date().toISOString();
      const titleFromUrl = (resource.metadata as Record<string, unknown>)['titleFromUrl'] === true;
      let set;
      if (result.ok) {
        const meta = parseLinkMetadata(result.html, result.finalUrl);
        const replaceTitle = titleFromUrl && meta.title !== null;
        set = {
          processing_status: 'done',
          processing_error: null,
          ...(replaceTitle && meta.title ? { title: meta.title } : {}),
          metadata: sql<Json>`(metadata - 'link'${replaceTitle ? sql` - 'titleFromUrl'` : sql``}) || ${JSON.stringify(
            {
              link: { ...meta, finalUrl: result.finalUrl, fetchedAt },
            },
          )}::jsonb`,
        };
      } else {
        this.logger.log(
          { resourceId: resource.id, reason: result.reason, detail: result.detail },
          'Link fetch failed',
        );
        set = {
          processing_status: 'failed',
          processing_error:
            result.reason === 'http_error'
              ? `${MESSAGES.http_error} (${result.detail})`
              : MESSAGES[result.reason],
          metadata: sql<Json>`(metadata - 'link') || ${JSON.stringify({ link: { error: result.reason, fetchedAt } })}::jsonb`,
        };
      }
      // Zapis tylko, jeśli w międzyczasie nie zmieniono adresu ani nie usunięto zasobu.
      await this.db
        .updateTable('resources')
        .set(set)
        .where('user_id', '=', data.userId)
        .where('id', '=', resource.id)
        .where('url', '=', url)
        .where('deleted_at', 'is', null)
        .execute();
    } catch (err) {
      const last = !job || job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
      this.logger.warn({ err, resourceId: resource.id, last }, 'Link processing failed');
      if (!last) throw err;
      await this.db
        .updateTable('resources')
        .set({ processing_status: 'failed', processing_error: 'Link processing failed' })
        .where('user_id', '=', data.userId)
        .where('id', '=', resource.id)
        .execute();
    }
  }
}
