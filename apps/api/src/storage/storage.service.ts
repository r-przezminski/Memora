import { Global, Inject, Injectable, Module, type OnApplicationShutdown } from '@nestjs/common';
import {
  GetObjectCommand,
  HeadObjectCommand,
  NoSuchKey,
  NotFound,
  S3Client,
  DeleteObjectCommand,
  DeleteObjectsCommand,
  ListObjectsV2Command,
} from '@aws-sdk/client-s3';
import { Upload } from '@aws-sdk/lib-storage';
import { createPresignedPost, type PresignedPost } from '@aws-sdk/s3-presigned-post';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { Readable } from 'node:stream';
import { ENV, type Env } from '../config/env.js';

// Magazyn plików S3/MinIO (D-62). Zasady (pkt 9 specyfikacji):
// - bucket prywatny; przeglądarka dostaje wyłącznie krótkotrwałe presigned URL;
// - upload przez presigned POST z warunkami (dokładny klucz, typ, zakres rozmiaru), więc klient
//   nie może wgrać większego pliku ani pod inny klucz;
// - klucze zawsze z prefiksem user_id (sprawdza też CHECK w tabeli files) – keyFor() jest jedynym
//   miejscem, które je buduje.

export interface PresignedUpload {
  readonly url: string;
  readonly fields: Record<string, string>;
  readonly expiresAt: string;
}

@Injectable()
export class StorageService implements OnApplicationShutdown {
  private readonly s3: S3Client;
  /** Klient do podpisywania URL-i dla przeglądarki (może mieć inny adres niż wewnętrzny). */
  private readonly publicS3: S3Client;
  private readonly bucket: string;
  private readonly ttl: number;

  constructor(@Inject(ENV) env: Env) {
    const base = {
      region: env.S3_REGION,
      forcePathStyle: true,
      credentials: { accessKeyId: env.S3_ACCESS_KEY, secretAccessKey: env.S3_SECRET_KEY },
    };
    this.s3 = new S3Client({ ...base, endpoint: env.S3_ENDPOINT });
    this.publicS3 = env.S3_PUBLIC_ENDPOINT
      ? new S3Client({ ...base, endpoint: env.S3_PUBLIC_ENDPOINT })
      : this.s3;
    this.bucket = env.S3_BUCKET;
    this.ttl = env.PRESIGN_TTL_SEC;
  }

  onApplicationShutdown(): void {
    this.s3.destroy();
    if (this.publicS3 !== this.s3) this.publicS3.destroy();
  }

  /** Jedyne miejsce budowania kluczy: <user_id>/<kategoria>/<id>. */
  keyFor(userId: string, category: 'imports' | 'exports' | 'files', id: string): string {
    return `${userId}/${category}/${id}`;
  }

  async presignUpload(
    key: string,
    contentType: string,
    maxBytes: number,
  ): Promise<PresignedUpload> {
    const post: PresignedPost = await createPresignedPost(this.publicS3, {
      Bucket: this.bucket,
      Key: key,
      Expires: this.ttl,
      Fields: { 'Content-Type': contentType },
      Conditions: [
        ['eq', '$key', key],
        ['eq', '$Content-Type', contentType],
        ['content-length-range', 1, maxBytes],
      ],
    });
    return {
      url: post.url,
      fields: post.fields,
      expiresAt: new Date(Date.now() + this.ttl * 1000).toISOString(),
    };
  }

  async presignDownload(
    key: string,
    filename: string,
    contentType?: string,
    disposition: 'attachment' | 'inline' = 'attachment',
  ): Promise<{ url: string; expiresAt: string }> {
    const safeName = filename.replace(/[^A-Za-z0-9._-]/g, '_');
    const url = await getSignedUrl(
      this.publicS3,
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
        ResponseContentDisposition: `${disposition}; filename="${safeName}"`,
        // Typ ustalony po zawartości (nie ten zadeklarowany przy uploadzie).
        ...(contentType ? { ResponseContentType: contentType } : {}),
      }),
      { expiresIn: this.ttl },
    );
    return { url, expiresAt: new Date(Date.now() + this.ttl * 1000).toISOString() };
  }

  /** Rozmiar i typ obiektu albo null, gdy nie istnieje. */
  async head(key: string): Promise<{ size: number; contentType: string | undefined } | null> {
    try {
      const res = await this.s3.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
      return { size: res.ContentLength ?? 0, contentType: res.ContentType };
    } catch (err) {
      if (err instanceof NotFound || err instanceof NoSuchKey) return null;
      throw err;
    }
  }

  async read(key: string): Promise<Readable> {
    const res = await this.s3.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
    return res.Body as Readable;
  }

  /** Bajty z zakresu [start, endInclusive] (nagłówek Range). */
  async readRange(key: string, start: number, endInclusive: number): Promise<Uint8Array> {
    const res = await this.s3.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Range: `bytes=${start}-${endInclusive}`,
      }),
    );
    return res.Body ? await res.Body.transformToByteArray() : new Uint8Array();
  }

  /** Zapis strumieniowy (multipart dla dużych plików), bez trzymania całości w pamięci. */
  async write(key: string, body: Readable | Buffer | string, contentType: string): Promise<void> {
    await new Upload({
      client: this.s3,
      params: { Bucket: this.bucket, Key: key, Body: body, ContentType: contentType },
    }).done();
  }

  async remove(key: string): Promise<void> {
    await this.s3.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }

  /** Prefiks wszystkich plików użytkownika (jego katalog w buckecie). */
  userPrefix(userId: string): string {
    return `${userId}/`;
  }

  /** Obiekty pod prefiksem stronami po 1000 (klucz i czas ostatniej zmiany). */
  async *pages(prefix: string): AsyncGenerator<{ key: string; lastModified: Date }[]> {
    let token: string | undefined;
    do {
      const page = await this.s3.send(
        new ListObjectsV2Command({ Bucket: this.bucket, Prefix: prefix, ContinuationToken: token }),
      );
      yield (page.Contents ?? []).flatMap((o) =>
        o.Key ? [{ key: o.Key, lastModified: o.LastModified ?? new Date(0) }] : [],
      );
      token = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (token);
  }

  /** Klucze pod prefiksem. */
  async list(prefix: string): Promise<string[]> {
    const keys: string[] = [];
    for await (const page of this.pages(prefix)) keys.push(...page.map((o) => o.key));
    return keys;
  }

  /** Usuwa podane obiekty (partiami po 1000; brakujące nie są błędem). */
  async removeKeys(keys: readonly string[]): Promise<void> {
    for (let i = 0; i < keys.length; i += 1000) {
      const batch = keys.slice(i, i + 1000);
      const res = await this.s3.send(
        new DeleteObjectsCommand({
          Bucket: this.bucket,
          Delete: { Objects: batch.map((Key) => ({ Key })), Quiet: true },
        }),
      );
      if (res.Errors?.length) throw new Error(`S3 delete failed for ${res.Errors.length} objects`);
    }
  }

  /**
   * Usuwa wszystkie obiekty pod prefiksem (RODO, D-91); zwraca liczbę usuniętych. Prefiks musi
   * kończyć się „/” (katalog użytkownika), żeby literówka nie skasowała cudzych plików.
   */
  async removePrefix(prefix: string): Promise<number> {
    if (!/^[0-9a-f-]{36}\/$/i.test(prefix))
      throw new Error(`refusing to delete prefix "${prefix}"`);
    const keys = await this.list(prefix);
    await this.removeKeys(keys);
    return keys.length;
  }
}

@Global()
@Module({ providers: [StorageService], exports: [StorageService] })
export class StorageModule {}
