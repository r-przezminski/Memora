import { HttpClient, HttpEventType } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { lastValueFrom, tap } from 'rxjs';
import { v7 as uuidv7 } from 'uuid';
import { ApiClient } from '../../../core/api/api-client';
import { toProblem } from '../../../core/api/problem';
import { FORMAT_FILES, type ImportFormat, type ImportJob } from './import-model';

// Start importu (D-103): rezerwacja uploadu w API → plik prosto do S3 (presigned POST, z postępem)
// → zadanie z kluczem idempotencji (ponowienie po zgubionej odpowiedzi nie tworzy drugiego
// importu). Dalsze kroki (podgląd, opcje, zatwierdzenie) to wywołania API na zadaniu.

@Injectable({ providedIn: 'root' })
export class ImportService {
  private readonly api = inject(ApiClient);
  private readonly http = inject(HttpClient);

  async start(
    file: File,
    format: ImportFormat,
    options: Record<string, unknown>,
    onProgress: (fraction: number) => void,
  ): Promise<ImportJob> {
    const reservation = await this.api.post('/api/v1/imports/uploads', {
      body: {
        fileName: file.name.slice(0, 255) || 'import',
        contentType: FORMAT_FILES[format].contentType,
      },
    });
    if (file.size > reservation.maxBytes) {
      throw new ImportTooLargeError(reservation.maxBytes);
    }
    const form = new FormData();
    for (const [k, v] of Object.entries(reservation.upload.fields)) form.append(k, v);
    form.append('file', file);
    try {
      await lastValueFrom(
        this.http
          .post(reservation.upload.url, form, {
            reportProgress: true,
            observe: 'events',
            responseType: 'text',
          })
          .pipe(
            tap((event) => {
              if (event.type === HttpEventType.UploadProgress && event.total)
                onProgress(event.loaded / event.total);
            }),
          ),
      );
    } catch (err) {
      throw toProblem(err);
    }
    onProgress(1);
    return this.api.post('/api/v1/imports', {
      body: { fileId: reservation.fileId, format, options, idempotencyKey: uuidv7() },
    });
  }
}

/** Plik większy niż limit importu (sprawdzane przed wysłaniem, żeby nie czekać na odrzucenie). */
export class ImportTooLargeError extends Error {
  constructor(readonly maxBytes: number) {
    super(`import file larger than ${maxBytes} bytes`);
    this.name = 'ImportTooLargeError';
  }
}
