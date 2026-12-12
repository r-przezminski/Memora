import { HttpClient, HttpEventType } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { lastValueFrom, tap } from 'rxjs';
import { ApiClient } from '../../../core/api/api-client';
import { toProblem } from '../../../core/api/problem';

// Upload pliku zasobu (D-71): rezerwacja w API → POST multipart prosto do S3 (presigned POST,
// bez ciasteczek) z postępem → zwraca fileId do utworzenia zasobu. Typ deklarowany to tylko
// podpowiedź; serwer ustala typ po zawartości.

const MIME = /^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/;

export function declaredType(file: File): string {
  const type = file.type.toLowerCase();
  return MIME.test(type) && type.length <= 127 ? type : 'application/octet-stream';
}

@Injectable({ providedIn: 'root' })
export class UploadService {
  private readonly api = inject(ApiClient);
  private readonly http = inject(HttpClient);

  async upload(file: File, onProgress: (fraction: number) => void): Promise<string> {
    const contentType = declaredType(file);
    const reservation = await this.api.post('/api/v1/resources/uploads', {
      body: { fileName: file.name.slice(0, 255) || 'file', contentType, sizeBytes: file.size },
    });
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
    return reservation.fileId;
  }
}
