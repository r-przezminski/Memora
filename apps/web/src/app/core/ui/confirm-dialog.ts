import { Component, inject } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { BrnDialogRef, injectBrnDialogContext } from '@spartan-ng/brain/dialog';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import type { HlmDialogService } from '@spartan-ng/helm/dialog';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { firstValueFrom } from 'rxjs';

// Dialog potwierdzenia (wspólny: biblioteka, filtry, wylogowanie z niewysłanymi odpowiedziami).
// Próba Spartana: dialog z brain/helm (CDK Dialog pod spodem), rola alertdialog.

export interface ConfirmData {
  readonly titleKey: string;
  readonly messageKey: string;
  readonly params?: Record<string, unknown>;
  readonly confirmKey: string;
}

const TITLE_ID = 'confirm-dialog-title';
const BODY_ID = 'confirm-dialog-body';

@Component({
  imports: [HlmDialogImports, HlmButtonImports, TranslocoPipe],
  template: `
    <hlm-dialog-header>
      <h2 hlmDialogTitle [id]="titleId">{{ data.titleKey | transloco }}</h2>
      <p hlmDialogDescription [id]="bodyId">{{ data.messageKey | transloco: data.params }}</p>
    </hlm-dialog-header>
    <hlm-dialog-footer>
      <button hlmBtn variant="outline" type="button" (click)="ref.close(false)">
        {{ 'common.cancel' | transloco }}
      </button>
      <button hlmBtn type="button" (click)="ref.close(true)">
        {{ data.confirmKey | transloco }}
      </button>
    </hlm-dialog-footer>
  `,
})
export class ConfirmDialog {
  protected readonly data = injectBrnDialogContext<ConfirmData>();
  protected readonly ref = inject<BrnDialogRef<boolean>>(BrnDialogRef);
  protected readonly titleId = TITLE_ID;
  protected readonly bodyId = BODY_ID;
}

export async function confirm(dialog: HlmDialogService, data: ConfirmData): Promise<boolean> {
  const ref = dialog.open<boolean, ConfirmData>(ConfirmDialog, {
    context: data,
    role: 'alertdialog',
    ariaLabelledBy: TITLE_ID,
    ariaDescribedBy: BODY_ID,
    showCloseButton: false,
    contentClass: 'sm:max-w-md',
  });
  return (await firstValueFrom(ref.closed$)) === true;
}
