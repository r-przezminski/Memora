import { Component, computed, inject, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoPipe } from '@jsverse/transloco';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { RELATIVE_ANCHORS } from '@memora/filters';
import { LanguageService } from '../core/i18n/i18n';
import { AppPick, type PickOption } from '../core/ui/pick';

let nextId = 0;

// Wartość daty w filtrze (pkt 5): względna (kotwica + przesunięcie w dniach, rozwiązywana przy
// wykonaniu w strefie użytkownika) albo bezwzględna (ISO z offsetem; z pola datetime-local).

type DateValue = { kind: 'rel'; anchor: string; offsetDays?: number } | { kind: 'abs'; at: string };

/** "2026-12-12T10:00" (czas lokalny) → ISO z offsetem przeglądarki. */
export function localToIso(local: string): string | null {
  const d = new Date(local);
  if (Number.isNaN(d.getTime())) return null;
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? '+' : '-';
  const pad = (n: number) => String(Math.floor(Math.abs(n))).padStart(2, '0');
  return `${local.length === 16 ? `${local}:00` : local}${sign}${pad(off / 60)}:${pad(off % 60)}`;
}

/** ISO z offsetem → wartość pola datetime-local (czas lokalny przeglądarki). */
export function isoToLocal(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

@Component({
  selector: 'app-date-value',
  imports: [FormsModule, HlmInputImports, HlmLabelImports, AppPick, TranslocoPipe],
  host: { class: 'inline-flex flex-wrap items-end gap-2' },
  template: `
    <app-pick
      class="w-44"
      [label]="label() | transloco"
      [options]="anchorOptions()"
      [value]="mode()"
      (valueChange)="setMode($any($event))"
    />
    @if (value(); as v) {
      @if (v.kind === 'rel') {
        <div class="grid w-28 gap-1.5">
          <label hlmLabel class="text-xs text-muted-foreground" [for]="id + '-offset'">{{
            'filters.offsetDays' | transloco
          }}</label>
          <input
            hlmInput
            type="number"
            [id]="id + '-offset'"
            [ngModel]="v.offsetDays ?? 0"
            (ngModelChange)="setOffset($event)"
          />
        </div>
      } @else {
        <div class="grid gap-1.5">
          <label hlmLabel class="text-xs text-muted-foreground" [for]="id + '-abs'">{{
            'filters.dateTime' | transloco
          }}</label>
          <input
            hlmInput
            type="datetime-local"
            [id]="id + '-abs'"
            [ngModel]="local()"
            (ngModelChange)="setAbs($event)"
          />
        </div>
      }
    }
  `,
})
export class DateValueEditor {
  readonly value = input<DateValue | undefined>();
  readonly label = input('filters.date');
  readonly valueChange = output<DateValue>();
  private readonly lang = inject(LanguageService);
  protected readonly id = `date-value-${nextId++}`;
  protected readonly anchorOptions = computed<PickOption[]>(() =>
    [...RELATIVE_ANCHORS, 'abs'].map((a) => ({
      value: a,
      label: this.lang.t(`filters.anchor.${a}`),
    })),
  );
  protected readonly mode = computed(() => {
    const v = this.value();
    return !v || v.kind === 'rel' ? (v?.anchor ?? 'startOfToday') : 'abs';
  });
  protected readonly local = computed(() => {
    const v = this.value();
    return v?.kind === 'abs' ? isoToLocal(v.at) : '';
  });

  protected setMode(mode: string): void {
    if (mode === 'abs') {
      const now = new Date();
      now.setSeconds(0, 0);
      this.valueChange.emit({
        kind: 'abs',
        at: localToIso(isoToLocal(now.toISOString())) ?? now.toISOString(),
      });
    } else {
      const v = this.value();
      const offset = v?.kind === 'rel' ? v.offsetDays : undefined;
      this.valueChange.emit({
        kind: 'rel',
        anchor: mode,
        ...(offset ? { offsetDays: offset } : {}),
      });
    }
  }

  protected setOffset(raw: unknown): void {
    const v = this.value();
    if (v?.kind !== 'rel') return;
    const n = Number(raw);
    const { offsetDays: _old, ...rest } = v;
    void _old;
    this.valueChange.emit(
      Number.isFinite(n) && n !== 0 ? { ...rest, offsetDays: Math.trunc(n) } : rest,
    );
  }

  protected setAbs(local: string): void {
    const iso = localToIso(local);
    if (iso) this.valueChange.emit({ kind: 'abs', at: iso });
  }
}
