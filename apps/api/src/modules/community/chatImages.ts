import type pg from 'pg';
import { config } from '../../config/index.js';
import { getPgPool } from '../../db/client.js';
import { getConfiguredMediaStorage, type MediaStorage } from '../media/r2Storage.js';
import { READ_URL_TTL_SECONDS } from '../social/mediaSchemas.js';
import { createConversationRepository, type MessageImageRow, type ReleasedUploadRow } from './conversationRepository.js';

/** B4: what old builds (and pushes, previews) show instead of the photo. */
export function imageFallbackText(count: number | null | undefined): string {
  return count && count > 1 ? `📷 ${count} Fotos` : '📷 Foto';
}

/**
 * One photo as the app sees it. 'sensitive': the automatic check was unsure (or could not run);
 * the app blurs it until tapped and an admin looks at it. 'removed': blocked or deleted.
 */
export type ChatImageView = {
  id: string;
  url: string | null;
  thumb_url: string | null;
  width: number | null;
  height: number | null;
  state: 'visible' | 'sensitive' | 'removed';
};

export function imageState(row: Pick<MessageImageRow, 'status' | 'moderation_status'>): ChatImageView['state'] {
  if (row.status !== 'ready' || row.moderation_status === 'blocked') return 'removed';
  return row.moderation_status === 'approved' ? 'visible' : 'sensitive';
}

/** Signs short-lived read URLs and removes files of recalled photos. null = storage off. */
export type ChatMediaFiles = {
  sign(keys: string[]): Promise<Map<string, string>>;
  remove(rows: ReleasedUploadRow[]): Promise<void>;
};

export function createChatMediaFiles(storage: MediaStorage | null = getConfiguredMediaStorage(config)): ChatMediaFiles | null {
  if (!storage) return null;
  return {
    async sign(keys) {
      const unique = [...new Set(keys)];
      const urls = await Promise.all(unique.map((key) => storage.createReadUrl(key, READ_URL_TTL_SECONDS).catch(() => null)));
      return new Map(unique.flatMap((key, index) => (urls[index] ? [[key, urls[index] as string] as const] : [])));
    },
    async remove(rows) {
      const keys = [...new Set(rows.flatMap((row) => [row.object_key, row.display_key, row.thumb_key]))]
        .filter((key): key is string => Boolean(key));
      await Promise.all(keys.map((key) => storage.deleteObject(key).catch(() => undefined)));
    },
  };
}

export function toImageViews(
  rows: MessageImageRow[] | null | undefined,
  urls: Map<string, string>,
): ChatImageView[] {
  return (rows ?? []).map((row) => {
    const state = imageState(row);
    const shown = state !== 'removed';
    return {
      id: row.upload_id,
      url: shown && row.display_key ? urls.get(row.display_key) ?? null : null,
      thumb_url: shown && (row.thumb_key ?? row.display_key) ? urls.get((row.thumb_key ?? row.display_key) as string) ?? null : null,
      width: row.width,
      height: row.height,
      state,
    };
  });
}

/** Keys to sign for a page of messages (removed photos get no URL). */
export function imageKeys(rows: Array<MessageImageRow[] | null | undefined>): string[] {
  return rows.flatMap((images) => (images ?? []).flatMap((row) => (
    imageState(row) === 'removed' ? [] : [row.display_key, row.thumb_key].filter((key): key is string => Boolean(key))
  )));
}

/**
 * B4: admin preview of a reported photo message. Works after a recall, because an open report
 * keeps the files (releaseRecalledImages).
 */
export function createMessageImagePreviewer(
  db: Pick<pg.Pool, 'query'> | null = null,
  files: ChatMediaFiles | null | undefined = undefined,
): (uploadIds: string[]) => Promise<string[]> {
  let media = files;
  return async (uploadIds) => {
    if (media === undefined) media = createChatMediaFiles();
    if (!media || uploadIds.length === 0) return [];
    const result = await (db ?? getPgPool()).query<{ id: string; display_key: string | null; object_key: string }>(
      `select id, display_key, object_key from public.social_media_uploads
       where id = any($1::uuid[]) and purpose = 'chat' and status <> 'deleted'`,
      [uploadIds.slice(0, 10)],
    );
    const byId = new Map(result.rows.map((row) => [row.id, row.display_key ?? row.object_key]));
    const keys = uploadIds.map((id) => byId.get(id)).filter((key): key is string => Boolean(key));
    const urls = await media.sign(keys);
    return keys.map((key) => urls.get(key)).filter((url): url is string => Boolean(url));
  };
}

/** B4: deletes the files of a recalled photo message once nothing needs them any more. */
export function createMessageImageReleaser(
  repository: Pick<ReturnType<typeof createConversationRepository>, 'releaseRecalledImages'> = createConversationRepository(),
  files: ChatMediaFiles | null | undefined = undefined,
): (messageId: string) => Promise<void> {
  let media = files;
  return async (messageId) => {
    const released = await repository.releaseRecalledImages(messageId);
    if (media === undefined) media = createChatMediaFiles();
    if (released.length > 0) await media?.remove(released);
  };
}
