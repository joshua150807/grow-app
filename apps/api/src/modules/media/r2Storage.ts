import {
  DeleteObjectCommand,
  DeleteObjectsCommand,
  ListObjectsV2Command,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { AppConfig } from '../../config/env.js';

export type StoredObjectInfo = { size: number; contentType: string | null };

/**
 * Private object storage for social media (Cloudflare R2 over its S3 API).
 * Objects are never public: the app only gets short-lived presigned URLs from the backend.
 */
export type MediaStorage = {
  /** Presigned PUT; content type and length are part of the signature. */
  createUploadUrl(key: string, contentType: string, byteSize: number, expiresInSeconds: number): Promise<string>;
  /**
   * `stableSeconds`: the same link for the same key within that window (signed at the start of the
   * window, valid that much longer), so apps can cache the file instead of loading it again.
   */
  createReadUrl(key: string, expiresInSeconds: number, options?: { stableSeconds?: number }): Promise<string>;
  /** null when the object does not exist. */
  headObject(key: string): Promise<StoredObjectInfo | null>;
  /** First bytes of an object (for file signature checks). */
  readPrefix(key: string, bytes: number): Promise<Uint8Array>;
  /** Bytes [start, start + length) of an object (shorter at the end of the file). */
  readRange(key: string, start: number, length: number): Promise<Uint8Array>;
  /** Whole object; refuses objects larger than maxBytes. */
  getObject(key: string, maxBytes: number): Promise<Uint8Array>;
  /** `cacheControl` is stored with the object and sent back on every download. */
  putObject(key: string, body: Uint8Array, contentType: string, options?: { cacheControl?: string }): Promise<void>;
  /** Idempotent: deleting a missing object succeeds. */
  deleteObject(key: string): Promise<void>;
  /** Deletes every object under a prefix (account deletion). Returns the number deleted. */
  deletePrefix(prefix: string): Promise<number>;
};

export type R2Settings = {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  jurisdiction: 'eu' | 'fedramp' | null;
};

/** Presigned links live at most 7 days. */
const MAX_PRESIGN_SECONDS = 7 * 24 * 60 * 60;

/**
 * Signing options for a read link. With `stableSeconds` the link is signed at the start of the
 * current window, so every request in that window gets the identical URL (and the app's image
 * cache works); it stays valid `stableSeconds` longer, so it is still valid at least `expiresIn`
 * seconds after it was handed out.
 */
export function stableSigning(now: number, expiresIn: number, stableSeconds?: number): { expiresIn: number; signingDate?: Date } {
  if (!stableSeconds || stableSeconds <= 0) return { expiresIn };
  const windowMs = stableSeconds * 1000;
  return {
    signingDate: new Date(Math.floor(now / windowMs) * windowMs),
    expiresIn: Math.min(MAX_PRESIGN_SECONDS, expiresIn + stableSeconds),
  };
}

const ACCOUNT_ID = /^[a-f0-9]{32}$/i;
const BUCKET = /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/;

/** Reads the R2 settings; null (uploads switched off) when anything is missing or malformed. */
export function readR2Settings(config: Pick<AppConfig,
  'R2_ACCOUNT_ID' | 'R2_ACCESS_KEY_ID' | 'R2_SECRET_ACCESS_KEY' | 'R2_SOCIAL_BUCKET' | 'R2_JURISDICTION'>): R2Settings | null {
  const accountId = config.R2_ACCOUNT_ID ?? '';
  const accessKeyId = config.R2_ACCESS_KEY_ID ?? '';
  const secretAccessKey = config.R2_SECRET_ACCESS_KEY ?? '';
  const bucket = config.R2_SOCIAL_BUCKET ?? '';
  const jurisdiction = config.R2_JURISDICTION ?? '';

  if (!ACCOUNT_ID.test(accountId) || !accessKeyId || !secretAccessKey || !BUCKET.test(bucket)) return null;
  if (jurisdiction && !['eu', 'fedramp', 'default'].includes(jurisdiction)) return null;

  return {
    accountId,
    accessKeyId,
    secretAccessKey,
    bucket,
    jurisdiction: jurisdiction === 'eu' || jurisdiction === 'fedramp' ? jurisdiction : null,
  };
}

export function r2Endpoint(settings: Pick<R2Settings, 'accountId' | 'jurisdiction'>): string {
  const region = settings.jurisdiction ? `.${settings.jurisdiction}` : '';
  return `https://${settings.accountId}${region}.r2.cloudflarestorage.com`;
}

function isNotFound(error: unknown): boolean {
  const candidate = error as { name?: string; $metadata?: { httpStatusCode?: number } } | null;
  return candidate?.name === 'NotFound'
    || candidate?.name === 'NoSuchKey'
    || candidate?.$metadata?.httpStatusCode === 404;
}

export const R2_REQUEST_TIMEOUTS = { connectionTimeout: 5_000, requestTimeout: 30_000 } as const;

export function createR2Storage(settings: R2Settings): MediaStorage {
  const client = new S3Client({
    region: 'auto',
    endpoint: r2Endpoint(settings),
    forcePathStyle: true,
    credentials: { accessKeyId: settings.accessKeyId, secretAccessKey: settings.secretAccessKey },
    // Default checksums would add x-amz-checksum-* to presigned PUTs, which a phone upload
    // cannot send. R2 does not need them.
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
    maxAttempts: 3,
    // Without limits a stalled R2 connection kept a post/story confirm pending for minutes.
    requestHandler: R2_REQUEST_TIMEOUTS,
  });
  const bucket = settings.bucket;

  return {
    createUploadUrl(key, contentType, byteSize, expiresInSeconds) {
      return getSignedUrl(
        client,
        new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: contentType, ContentLength: byteSize }),
        { expiresIn: expiresInSeconds, signableHeaders: new Set(['content-type', 'content-length']) },
      );
    },

    createReadUrl(key, expiresInSeconds, options) {
      const signing = stableSigning(Date.now(), expiresInSeconds, options?.stableSeconds);
      return getSignedUrl(client, new GetObjectCommand({ Bucket: bucket, Key: key }), signing);
    },

    async headObject(key) {
      try {
        const result = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
        return { size: Number(result.ContentLength ?? 0), contentType: result.ContentType ?? null };
      } catch (error) {
        if (isNotFound(error)) return null;
        throw error;
      }
    },

    async readPrefix(key, bytes) {
      const result = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key, Range: `bytes=0-${bytes - 1}` }));
      if (!result.Body) return new Uint8Array();
      const data = await result.Body.transformToByteArray();
      return data.subarray(0, bytes);
    },

    async readRange(key, start, length) {
      const result = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key, Range: `bytes=${start}-${start + length - 1}` }));
      if (!result.Body) return new Uint8Array();
      const data = await result.Body.transformToByteArray();
      return data.subarray(0, length);
    },

    async getObject(key, maxBytes) {
      const result = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
      if (Number(result.ContentLength ?? 0) > maxBytes) throw new Error('Object too large');
      if (!result.Body) return new Uint8Array();
      const data = await result.Body.transformToByteArray();
      if (data.byteLength > maxBytes) throw new Error('Object too large');
      return data;
    },

    async putObject(key, body, contentType, options) {
      await client.send(new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
        ...(options?.cacheControl ? { CacheControl: options.cacheControl } : {}),
      }));
    },

    async deletePrefix(prefix) {
      if (!prefix.startsWith('social/') || prefix.length < 'social/'.length + 10) throw new Error('Refusing to delete a broad prefix');
      let deleted = 0;
      let token: string | undefined;
      do {
        const page = await client.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: token }));
        const keys = (page.Contents ?? []).map((item) => item.Key).filter((key): key is string => Boolean(key));
        if (keys.length) {
          await client.send(new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: keys.map((Key) => ({ Key })), Quiet: true } }));
          deleted += keys.length;
        }
        token = page.IsTruncated ? page.NextContinuationToken : undefined;
      } while (token);
      return deleted;
    },

    async deleteObject(key) {
      try {
        await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
      } catch (error) {
        if (!isNotFound(error)) throw error;
      }
    },
  };
}

let cachedStorage: MediaStorage | null | undefined;

/** Storage from the environment; null when R2 is not configured. */
export function getConfiguredMediaStorage(config: Parameters<typeof readR2Settings>[0]): MediaStorage | null {
  if (cachedStorage === undefined) {
    const settings = readR2Settings(config);
    cachedStorage = settings ? createR2Storage(settings) : null;
  }
  return cachedStorage;
}
