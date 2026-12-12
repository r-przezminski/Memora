import { Component, computed, forwardRef, inject, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatSelectModule } from '@angular/material/select';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { operatorsFor, type FieldDef, type FilterIssue, type Target } from '@memora/filters';
import { FoldersStore } from '../features/library/data/folders.store';
import { TagsStore } from '../features/library/data/tags.store';
import { buildTree, visibleNodes } from '../features/library/data/tree';
import { DateValueEditor } from './date-value';
import { issueKey } from './issue-text';
import {
  EMPTY_GROUP,
  EMPTY_LIST,
  FILTER_FIELDS,
  fieldDef,
  isCond,
  isGroup,
  isNot,
  newCondition,
  NO_VALUE_OPS,
  ownIssues,
  withOperator,
  type CondNode,
  type FilterNode,
  type GroupNode,
} from './model';

// Edytor grupy warunków (poziom 2): AND/OR, negacja każdego elementu, warunki z polami,
// operatorami i edytorami wartości wyprowadzonymi z rejestru pól (żadnego pola nie wymienia się
// tu z nazwy). Relacje (source, cards) edytują zagnieżdżoną grupę na encji docelowej – ten sam
// komponent rekurencyjnie. Problemy walidacji (parseFilter) przy węzłach według ścieżek.

const MAX_RELATION_DEPTH = 2;

@Component({
  selector: 'app-filter-group',
  imports: [
    FormsModule,
    MatButtonModule,
    MatButtonToggleModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatMenuModule,
    MatSelectModule,
    TranslocoPipe,
    DateValueEditor,
    forwardRef(() => FilterGroupEditor),
  ],
  templateUrl: './filter-group.html',
  styleUrl: './filter-group.scss',
})
export class FilterGroupEditor {
  readonly target = input.required<Target>();
  readonly group = input.required<GroupNode>();
  /** Ścieżka tej grupy w AST, np. "where", "where.items[1].item", "where.items[0].value". */
  readonly path = input('where');
  readonly issues = input<readonly FilterIssue[]>([]);
  readonly relationDepth = input(0);
  readonly groupChange = output<GroupNode>();
  readonly remove = output<true>();

  private readonly registry = inject(FILTER_FIELDS);
  protected readonly tags = inject(TagsStore);
  private readonly folders = inject(FoldersStore);
  private readonly t = inject(TranslocoService);

  protected readonly fields = computed(() =>
    Object.keys(this.registry[this.target()]).filter((k) => {
      const def = fieldDef(this.registry, this.target(), k);
      return def && (def.type !== 'relation' || this.relationDepth() < MAX_RELATION_DEPTH);
    }),
  );
  protected readonly folderOptions = computed(() => {
    const list = this.folders.folders();
    return visibleNodes(buildTree(list), new Set(list.map((f) => f.id)));
  });

  protected def(field: string): FieldDef | undefined {
    return fieldDef(this.registry, this.target(), field);
  }
  protected ops(field: string): readonly string[] {
    const def = this.def(field);
    return def ? operatorsFor(def) : [];
  }
  protected readonly isCond = isCond;
  protected readonly isGroup = isGroup;
  protected readonly isNot = isNot;
  protected readonly noValue = (cond: string) => NO_VALUE_OPS.has(cond);

  /** Element grupy bez ewentualnej negacji. */
  protected inner(node: FilterNode): FilterNode {
    return isNot(node) ? node.item : node;
  }
  protected childPath(i: number, negated: boolean): string {
    return `${this.path()}.items[${i}]${negated ? '.item' : ''}`;
  }
  protected messages(path: string): string[] {
    return ownIssues(this.issues(), path).map((m) => {
      const key = issueKey(m);
      return key ? this.t.translate(key) : m;
    });
  }

  // --- zmiany -------------------------------------------------------------------------------------

  private setItems(items: FilterNode[]): void {
    this.groupChange.emit({ ...this.group(), items });
  }

  protected setOp(op: 'and' | 'or'): void {
    this.groupChange.emit({ ...this.group(), op });
  }

  protected replace(i: number, node: FilterNode): void {
    const items = [...this.group().items];
    const old = items[i];
    items[i] = old && isNot(old) && !isNot(node) ? { op: 'not', item: node } : node;
    this.setItems(items);
  }

  protected removeAt(i: number): void {
    this.setItems(this.group().items.filter((_, j) => j !== i));
  }

  protected toggleNot(i: number): void {
    const items = [...this.group().items];
    const node = items[i];
    if (!node) return;
    items[i] = isNot(node) ? node.item : { op: 'not', item: node };
    this.setItems(items);
  }

  protected addCondition(field: string): void {
    const def = this.def(field);
    if (def) this.setItems([...this.group().items, newCondition(def, field)]);
  }

  protected addGroup(): void {
    this.setItems([
      ...this.group().items,
      { op: this.group().op === 'and' ? 'or' : 'and', items: [] },
    ]);
  }

  protected setField(i: number, field: string): void {
    const def = this.def(field);
    if (def) this.replace(i, newCondition(def, field));
  }

  protected setCond(i: number, node: CondNode, cond: string): void {
    const def = this.def(node.field);
    if (def) this.replace(i, withOperator(node, def, cond));
  }

  protected setValue(i: number, node: CondNode, value: unknown): void {
    this.replace(i, { ...node, value });
  }

  protected setPart(i: number, node: CondNode, part: 0 | 1, value: unknown): void {
    const pair = Array.isArray(node.value)
      ? [...(node.value as unknown[])]
      : [undefined, undefined];
    pair[part] = value;
    this.replace(i, { ...node, value: pair });
  }

  protected setNumber(i: number, node: CondNode, raw: unknown, part?: 0 | 1): void {
    const n = raw === '' || raw === null ? Number.NaN : Number(raw);
    if (part === undefined) this.setValue(i, node, n);
    else this.setPart(i, node, part, n);
  }

  protected setList(i: number, node: CondNode, raw: string): void {
    this.setValue(
      i,
      node,
      raw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    );
  }

  protected setDescendants(i: number, node: CondNode, checked: boolean): void {
    this.replace(i, { ...node, includeDescendants: checked });
  }

  protected relationGroup(node: CondNode): GroupNode {
    const v = node.value as FilterNode | undefined;
    if (v && isGroup(v)) return v;
    return v ? { op: 'and', items: [v] } : EMPTY_GROUP;
  }

  protected asArray(value: unknown): readonly unknown[] {
    return Array.isArray(value) ? value : EMPTY_LIST;
  }

  protected pairPart(value: unknown, part: 0 | 1): unknown {
    return Array.isArray(value) ? value[part] : undefined;
  }
  /** Etykiety wybranych wartości enuma (do <mat-select-trigger>, D-81). */
  protected enumLabels(field: string, value: unknown): string {
    const values = Array.isArray(value) ? (value as string[]) : [];
    return values
      .map((v) => {
        const key = `filters.value.${field}.${v}`;
        const text = this.t.translate(key);
        return text === key ? v : text;
      })
      .join(', ');
  }
}
