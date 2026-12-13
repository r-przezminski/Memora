import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

// Pasek postępu (D-83): bez `value` nieokreślony (animacja), z `value` 0–100 określony.
// Zastępuje mat-progress-bar; rola progressbar i etykieta dla czytników ekranu.
@Component({
  selector: 'app-progress-line',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    role: 'progressbar',
    class: 'block h-1 w-full overflow-hidden rounded-full bg-muted',
    '[attr.aria-label]': 'label()',
    '[attr.aria-valuemin]': 'value() === undefined ? null : 0',
    '[attr.aria-valuemax]': 'value() === undefined ? null : 100',
    '[attr.aria-valuenow]': 'value() ?? null',
  },
  template: `
    @if (value() === undefined) {
      <div
        class="h-full w-1/3 animate-[progress-slide_1.2s_ease-in-out_infinite] rounded-full bg-primary"
      ></div>
    } @else {
      <div
        class="h-full rounded-full bg-primary transition-[width]"
        [style.width.%]="clamped()"
      ></div>
    }
  `,
})
export class ProgressLine {
  readonly label = input.required<string>();
  readonly value = input<number>();
  protected readonly clamped = computed(() => Math.min(100, Math.max(0, this.value() ?? 0)));
}
