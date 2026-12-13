import { Component, inject } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { BrnDialogRef, injectBrnDialogContext } from '@spartan-ng/brain/dialog';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import type { HlmDialogService } from '@spartan-ng/helm/dialog';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { firstValueFrom } from 'rxjs';

// Dialog potwierdzenia (wspólny: biblioteka, filtry, wylogowanie z niewysłanymi odpowiedziami).
// Dialog Spartana (D-83, CDK Dialog pod spodem), rola alertdialog; tytuł i opis podpina brain
// (aria-labelledby, aria-describedby).

export interface ConfirmData {
  readonly titleKey: string;
  readonly messageKey: string;
  readonly params?: Record<string, unknown>;
  readonly confirmKey: string;
  /** Nieodwracalna akcja (np. usunięcie konta): przycisk w kolorze ostrzegawczym. */
  readonly destructive?: boolean;
}

@Component({
  imports: [HlmDialogImports, HlmButtonImports, TranslocoPipe],
  template: `
    <hlm-dialog-header>
      <h2 hlmDialogTitle>{{ data.titleKey | transloco }}</h2>
      <p hlmDialogDescription>{{ data.messageKey | transloco: data.params }}</p>
    </hlm-dialog-header>
    <hlm-dialog-footer>
      <button hlmBtn variant="outline" type="button" (click)="ref.close(false)">
        {{ 'common.cancel' | transloco }}
      </button>
      <button
        hlmBtn
        type="button"
        [variant]="data.destructive ? 'destructive' : 'default'"
        (click)="ref.close(true)"
      >
        {{ data.confirmKey | transloco }}
      </button>
    </hlm-dialog-footer>
  `,
})
export class ConfirmDialog {
  protected readonly data = injectBrnDialogContext<ConfirmData>();
  protected readonly ref = inject<BrnDialogRef<boolean>>(BrnDialogRef);
}

export async function confirm(dialog: HlmDialogService, data: ConfirmData): Promise<boolean> {
  const ref = dialog.open<boolean, ConfirmData>(ConfirmDialog, {
    context: data,
    role: 'alertdialog',
    showCloseButton: false,
    contentClass: 'sm:max-w-md',
  });
  return (await firstValueFrom(ref.closed$)) === true;
}
