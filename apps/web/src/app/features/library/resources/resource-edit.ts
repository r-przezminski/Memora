import { DatePipe, DecimalPipe } from '@angular/common';
import {
  Component,
  computed,
  inject,
  input,
  signal,
  type OnDestroy,
  type OnInit,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmDialogService } from '@spartan-ng/helm/dialog';
import { HlmFieldImports } from '@spartan-ng/helm/field';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmSwitchImports } from '@spartan-ng/helm/switch';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { DomSanitizer, type SafeResourceUrl } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { ApiClient } from '../../../core/api/api-client';
import { ApiProblem } from '../../../core/api/problem';
import { LanguageService } from '../../../core/i18n/i18n';
import { AppIcon } from '../../../core/ui/icon';
import { ResourceContributions, ResourceView } from '../../../core/modules/resource-contributions';
import { NotifyService } from '../../../core/ui/notify.service';
import { ProgressLine } from '../../../core/ui/progress-line';
import { FoldersStore } from '../data/folders.store';
import { TagsStore } from '../data/tags.store';
import { RESOURCE_TYPES, TYPE_ICONS, type Resource, type ResourceType } from '../data/types';
import { UploadService } from '../data/upload';
import { confirm } from '../shared/dialogs';
import { FolderSelect } from '../shared/folder-select';
import { MarkdownEditor } from '../shared/markdown-editor';
import { MarkdownView } from '../shared/markdown';
import { TagPicker } from '../shared/tag-picker';
import { playerUrl } from './embed';

// Zasób: tworzenie (?type=…&folder=…) i edycja (/resources/:id). Plik: wybór → upload z postępem
// → utworzenie zasobu; przetwarzanie (sha256, ekstrakcja, metadane linku) odpytywane co 1,5 s.

const POLL_MS = 1500;

@Component({
  selector: 'app-resource-edit',
  imports: [
    FormsModule,
    RouterLink,
    DatePipe,
    DecimalPipe,
    HlmButtonImports,
    HlmCardImports,
    HlmFieldImports,
    HlmInputImports,
    HlmLabelImports,
    HlmSwitchImports,
    HlmTextareaImports,
    AppIcon,
    ProgressLine,
    ResourceView,
    FolderSelect,
    TagPicker,
    MarkdownEditor,
    MarkdownView,
    TranslocoPipe,
  ],
  templateUrl: './resource-edit.html',
  styleUrl: './resource-edit.scss',
})
export class ResourceEditPage implements OnInit, OnDestroy {
  readonly id = input<string>();
  readonly type = input<string>();
  readonly folder = input<string>();

  private readonly api = inject(ApiClient);
  private readonly router = inject(Router);
  private readonly notify = inject(NotifyService);
  private readonly dialog = inject(HlmDialogService);
  private readonly uploads = inject(UploadService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly folders = inject(FoldersStore);
  private readonly tagsStore = inject(TagsStore);
  protected readonly lang = inject(LanguageService).lang;
  protected readonly icons = TYPE_ICONS;
  protected readonly links = inject(ResourceContributions);
  /** Własny edytor modułu dla typu zasobu (D-86), jeśli inny niż ta strona. */
  protected readonly ownEditor = computed(() => {
    const r = this.resource();
    if (!r) return null;
    const link = this.links.editLink(r.type, r.id);
    return link === `/library/resources/${r.id}` ? null : link;
  });

  protected readonly resource = signal<Resource | null>(null);
  protected readonly kind = computed<ResourceType>(() => {
    const r = this.resource();
    if (r) return r.type;
    const t = this.type();
    return (RESOURCE_TYPES as readonly string[]).includes(t ?? '')
      ? (t as ResourceType)
      : 'document';
  });
  protected readonly isNew = computed(() => !this.id());

  // formularz
  protected readonly title = signal('');
  protected readonly description = signal('');
  protected readonly url = signal('');
  protected readonly body = signal('');
  protected readonly folderId = signal<string | null>(null);
  protected readonly tagIds = signal<string[]>([]);
  protected readonly preview = signal(true);
  protected file: File | null = null;

  protected readonly saving = signal(false);
  protected readonly progress = signal<number | null>(null);
  protected readonly errors = signal<Record<string, string>>({});

  protected readonly player = computed<SafeResourceUrl | null>(() => {
    const url = playerUrl(this.resource()?.embed ?? null);
    // Zaufany po sprawdzeniu wzorca w playerUrl (tylko youtube-nocookie i player.vimeo.com).
    return url ? this.sanitizer.bypassSecurityTrustResourceUrl(url) : null;
  });
  protected readonly processing = computed(() => {
    const s = this.resource()?.processingStatus;
    return s === 'pending' || s === 'processing';
  });

  private timer: ReturnType<typeof setTimeout> | null = null;

  async ngOnInit(): Promise<void> {
    void this.folders.load().catch(() => undefined);
    void this.tagsStore.load().catch(() => undefined);
    const id = this.id();
    if (id) await this.load(id);
    else this.folderId.set(this.folder() ?? null);
  }

  ngOnDestroy(): void {
    if (this.timer) clearTimeout(this.timer);
  }

  private async load(id: string): Promise<void> {
    try {
      const r = await this.api.get('/api/v1/resources/{id}', { params: { id } });
      this.fill(r);
      this.schedulePoll();
    } catch (err) {
      this.notify.error(err);
      if (err instanceof ApiProblem && err.status === 404)
        await this.router.navigateByUrl('/library');
    }
  }

  private fill(r: Resource): void {
    this.resource.set(r);
    this.title.set(r.title);
    this.description.set(r.description ?? '');
    this.url.set(r.url ?? '');
    this.body.set(r.bodyMd);
    this.folderId.set(r.folderId);
    this.tagIds.set([...r.tagIds]);
  }

  /** Odpytywanie, dopóki worker przetwarza plik albo link. */
  private schedulePoll(): void {
    if (this.timer) clearTimeout(this.timer);
    if (!this.processing()) return;
    this.timer = setTimeout(async () => {
      const r = this.resource();
      if (!r) return;
      try {
        const fresh = await this.api.get('/api/v1/resources/{id}', { params: { id: r.id } });
        // Zmieniamy tylko dane z przetwarzania (bez nadpisywania edytowanych pól formularza).
        this.resource.set(fresh);
        if (!this.title() || this.title() === r.title) this.title.set(fresh.title);
      } catch {
        // kolejna próba przy następnym cyklu
      }
      this.schedulePoll();
    }, POLL_MS);
  }

  protected onFile(event: Event): void {
    this.file = (event.target as HTMLInputElement).files?.[0] ?? null;
  }

  protected async save(): Promise<void> {
    if (this.saving()) return;
    this.saving.set(true);
    this.errors.set({});
    try {
      const r = this.resource();
      if (r) {
        const updated = await this.api.patch('/api/v1/resources/{id}', {
          params: { id: r.id },
          body: {
            title: this.title().trim(),
            description: this.description().trim() || null,
            folderId: this.folderId(),
            tagIds: this.tagIds(),
            ...(r.type === 'link' || r.type === 'video' ? { url: this.url().trim() } : {}),
            ...(r.type === 'document' || r.type === 'diagram' ? { bodyMd: this.body() } : {}),
          },
        });
        this.fill(updated);
        this.schedulePoll();
        this.notify.info('settings.saved');
      } else {
        const created = await this.create();
        if (created)
          await this.router.navigate(['/library/resources', created.id], { replaceUrl: true });
      }
    } catch (err) {
      this.showError(err);
    } finally {
      this.saving.set(false);
      this.progress.set(null);
    }
  }

  private async create(): Promise<Resource | null> {
    const common = {
      ...(this.title().trim() ? { title: this.title().trim() } : {}),
      description: this.description().trim() || null,
      folderId: this.folderId(),
      tagIds: this.tagIds(),
    };
    const kind = this.kind();
    if (kind === 'file') {
      if (!this.file) {
        this.errors.set({ fileId: 'library.resource.chooseFile' });
        return null;
      }
      this.progress.set(0);
      const fileId = await this.uploads.upload(this.file, (p) => this.progress.set(p));
      return this.api.post('/api/v1/resources', { body: { type: 'file', fileId, ...common } });
    }
    if (kind === 'link' || kind === 'video') {
      return this.api.post('/api/v1/resources', {
        body: { type: kind, url: this.url().trim(), ...common },
      });
    }
    if (!common.title) {
      this.errors.set({ title: 'validation.required' });
      return null;
    }
    return this.api.post('/api/v1/resources', {
      body: { type: kind, title: common.title, ...common, bodyMd: this.body() },
    });
  }

  private showError(err: unknown): void {
    if (err instanceof ApiProblem && err.issues.length > 0) {
      const map: Record<string, string> = {};
      for (const i of err.issues)
        map[i.path.replace(/^body\./, '').split('.')[0] ?? ''] = i.message;
      this.errors.set(map);
    }
    this.notify.error(err);
  }

  protected async reprocess(): Promise<void> {
    const r = this.resource();
    if (!r) return;
    try {
      this.resource.set(
        await this.api.post('/api/v1/resources/{id}/reprocess', { params: { id: r.id } }),
      );
      this.schedulePoll();
    } catch (err) {
      this.notify.error(err);
    }
  }

  protected async download(): Promise<void> {
    const r = this.resource();
    if (!r) return;
    try {
      const link = await this.api.get('/api/v1/resources/{id}/download', { params: { id: r.id } });
      const a = document.createElement('a');
      a.href = link.url;
      a.rel = 'noopener';
      a.click();
    } catch (err) {
      this.notify.error(err);
    }
  }

  protected async remove(): Promise<void> {
    const r = this.resource();
    if (!r) return;
    const ok = await confirm(this.dialog, {
      titleKey: 'library.resource.deleteTitle',
      messageKey: 'library.resource.deleteBody',
      params: { title: r.title },
      confirmKey: 'common.delete',
    });
    if (!ok) return;
    try {
      await this.api.delete('/api/v1/resources/{id}', { params: { id: r.id } });
      await this.router.navigate(['/library'], { queryParams: { folder: r.folderId } });
    } catch (err) {
      this.notify.error(err);
    }
  }
}
