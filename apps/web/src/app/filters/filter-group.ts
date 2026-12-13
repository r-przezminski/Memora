import { Component, computed, forwardRef, inject, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoPipe } from '@jsverse/transloco';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCheckboxImports } from '@spartan-ng/helm/checkbox';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmToggleGroupImports } from '@spartan-ng/helm/toggle-group';
import { operatorsFor, type FieldDef, type FilterIssue, type Target } from '@memora/filters';
import { LanguageService } from '../core/i18n/i18n';
import { AppIcon } from '../core/ui/icon';
import { AppPick, type PickOption } from '../core/ui/pick';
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
    HlmButtonImports,
    HlmCheckboxImports,
    HlmDropdownMenuImports,
    HlmInputImports,
    HlmLabelImports,
    HlmToggleGroupImports,
    AppIcon,
    AppPick,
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
  private readonly lang = inject(LanguageService);

  protected readonly fields = computed(() =>
    Object.keys(this.registry[this.target()]).filter((k) => {
      const def = fieldDef(this.registry, this.target(), k);
      return def && (def.type !== 'relation' || this.relationDepth() < MAX_RELATION_DEPTH);
    }),
  );
  // Opcje list wyboru (stałe referencje, przeliczane przy zmianie danych albo języka).
  protected readonly fieldOptions = computed<PickOption[]>(() =>
    this.fields().map((f) => ({ value: f, label: this.lang.t(this.def(f)?.label ?? f) })),
  );
  protected readonly opOptions = computed(
    () =>
      new Map<string, PickOption[]>(
        this.fields().map((f) => [
          f,
          this.ops(f).map((op) => ({ value: op, label: this.lang.t(`filters.op.${op}`) })),
        ]),
      ),
  );
  protected readonly enumOptions = computed(
    () =>
      new Map<string, PickOption[]>(
        this.fields().map((f) => [
          f,
          (this.def(f)?.values ?? []).map((v) => ({
            value: v,
            label: this.lang.t(`filters.value.${f}.${v}`),
          })),
        ]),
      ),
  );
  protected readonly tagOptions = computed<PickOption[]>(() =>
    this.tags.tags().map((t) => ({ value: t.id, label: t.name })),
  );
  protected readonly folderOptions = computed<PickOption[]>(() => {
    const list = this.folders.folders();
    return visibleNodes(buildTree(list), new Set(list.map((f) => f.id))).map((n) => ({
      value: n.folder.id,
      label: n.folder.name,
      depth: n.depth,
    }));
  });
  protected readonly boolOptions = computed<PickOption[]>(() => [
    { value: true, label: this.lang.t('filters.yes') },
    { value: false, label: this.lang.t('filters.no') },
  ]);
  protected readonly noOptions: PickOption[] = [];
  /** Identyfikator pola formularza z ścieżki węzła (unikalny w edytorze). */
  protected fieldId(path: string, suffix: string): string {
    return `flt-${path.replace(/[^a-zA-Z0-9]+/g, '-')}-${suffix}`;
  }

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
      return key ? this.lang.t(key) : m;
    });
  }

  // --- zmiany -------------------------------------------------------------------------------------

  private setItems(items: FilterNode[]): void {
    this.groupChange.emit({ ...this.group(), items });
  }

  protected pickOp(value: unknown): void {
    if (value === 'and' || value === 'or') this.setOp(value);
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
}
