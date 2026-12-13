import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmSelectImports } from '@spartan-ng/helm/select';

// Lista wyboru z etykietą (D-83): pojedyncza albo wielokrotna, na selekcie Spartana. Wspólna dla
// edytora filtrów i ekranu nauki: opcje z gotowymi (przetłumaczonymi) etykietami, opcjonalne
// wcięcie (drzewo folderów), w polu skrót wybranych wartości.

export interface PickOption {
  readonly value: unknown;
  readonly label: string;
  /** Poziom wcięcia (np. folder w drzewie). */
  readonly depth?: number;
}

let nextId = 0;

@Component({
  selector: 'app-pick',
  imports: [HlmLabelImports, HlmSelectImports],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'grid gap-1.5 min-w-0' },
  template: `
    <label hlmLabel class="text-xs text-muted-foreground" [for]="id">{{ label() }}</label>
    @if (multiple()) {
      <hlm-select-multiple [value]="values()" (valueChange)="changed($event)">
        <hlm-select-trigger [buttonId]="id" class="w-full">
          <span class="truncate">{{ summary() }}</span>
        </hlm-select-trigger>
        <hlm-select-content *hlmSelectPortal class="max-h-80">
          @for (o of options(); track $index) {
            <hlm-select-item [value]="o.value">
              <span [style.padding-inline-start.px]="(o.depth ?? 0) * 16">{{ o.label }}</span>
            </hlm-select-item>
          }
        </hlm-select-content>
      </hlm-select-multiple>
    } @else {
      <hlm-select [value]="value()" (valueChange)="changed($event)">
        <hlm-select-trigger [buttonId]="id" class="w-full">
          <span class="truncate">{{ summary() }}</span>
        </hlm-select-trigger>
        <hlm-select-content *hlmSelectPortal class="max-h-80">
          @for (o of options(); track $index) {
            <hlm-select-item [value]="o.value">
              <span [style.padding-inline-start.px]="(o.depth ?? 0) * 16">{{ o.label }}</span>
            </hlm-select-item>
          }
        </hlm-select-content>
      </hlm-select>
    }
  `,
})
export class AppPick {
  readonly label = input.required<string>();
  readonly options = input.required<readonly PickOption[]>();
  readonly value = input<unknown>(null);
  readonly multiple = input(false, { transform: booleanAttribute });
  /** Tekst pola bez wyboru. */
  readonly placeholder = input('—');
  readonly valueChange = output<unknown>();

  protected readonly id = `pick-${nextId++}`;
  protected readonly values = computed(() => {
    const v = this.value();
    return Array.isArray(v) ? (v as unknown[]) : [];
  });
  protected readonly summary = computed(() => {
    const labels = new Map(this.options().map((o) => [o.value, o.label]));
    const chosen = this.multiple() ? this.values() : this.value() == null ? [] : [this.value()];
    const text = chosen.map((v) => labels.get(v) ?? String(v)).join(', ');
    return text || this.placeholder();
  });

  protected changed(value: unknown): void {
    this.valueChange.emit(this.multiple() ? (Array.isArray(value) ? value : []) : value);
  }
}
