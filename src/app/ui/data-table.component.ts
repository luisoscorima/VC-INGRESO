import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  contentChild,
  DestroyRef,
  Directive,
  inject,
  input,
  model,
  signal,
  TemplateRef,
} from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideChevronLeft,
  lucideChevronRight,
  lucideArrowDown,
  lucideArrowUp,
  lucideChevronsUpDown,
  lucideFilter,
  lucideSearch,
} from '@ng-icons/lucide';
import { FlexRender } from '@tanstack/angular-table';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmSheetImports } from '@spartan-ng/helm/sheet';
import { HlmTableImports } from '@spartan-ng/helm/table';
import type { Cell, Row } from '@tanstack/angular-table';
import type { AppTable, AppTableFeatures } from './table/app-table';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type DtCell = Cell<AppTableFeatures, any>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type DtRow = Row<AppTableFeatures, any>;

/** Marca un `ng-template` con filtros reutilizables (desktop + sheet móvil). */
@Directive({
  selector: 'ng-template[tableFilters]',
  standalone: true,
})
export class TableFiltersDirective {}

@Directive({
  selector: 'ng-template[tableActions]',
  standalone: true,
})
export class TableActionsDirective {}

@Directive({
  selector: 'ng-template[tableMeta]',
  standalone: true,
})
export class TableMetaDirective {}

@Component({
  selector: 'app-data-table',
  standalone: true,
  imports: [
    NgTemplateOutlet,
    ...FlexRender,
    ...HlmTableImports,
    ...HlmButtonImports,
    ...HlmInputImports,
    ...HlmLabelImports,
    ...HlmSheetImports,
    NgIcon,
  ],
  providers: [
    provideIcons({
      lucideSearch,
      lucideFilter,
      lucideArrowUp,
      lucideChevronLeft,
      lucideChevronRight,
      lucideArrowDown,
      lucideChevronsUpDown,
    }),
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col gap-3">
      <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div class="flex min-w-0 flex-1 items-center gap-2">
          <div class="relative min-w-0 flex-1">
            <ng-icon
              name="lucideSearch"
              size="1rem"
              class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <input
              hlmInput
              class="h-11 w-full pl-9"
              type="search"
              [placeholder]="searchPlaceholder()"
              [value]="globalFilter()"
              (input)="onSearch($event)"
              aria-label="Buscar"
            />
          </div>

          @if (filtersTpl()) {
            <hlm-sheet side="bottom">
              <button
                hlmBtn
                variant="outline"
                size="icon"
                type="button"
                class="h-11 w-11 shrink-0 sm:hidden"
                hlmSheetTrigger
                aria-label="Abrir filtros"
              >
                <ng-icon name="lucideFilter" size="1.15rem" />
              </button>
              <hlm-sheet-content
                *hlmSheetPortal
                class="max-h-[85dvh] rounded-t-2xl pb-[max(1rem,env(safe-area-inset-bottom))]"
              >
                <hlm-sheet-header>
                  <h2 hlmSheetTitle>Filtros</h2>
                  <p hlmSheetDescription>Ajusta la vista de la tabla</p>
                </hlm-sheet-header>
                <div class="flex flex-col gap-4 px-1 py-3">
                  <ng-container *ngTemplateOutlet="filtersTpl()!" />
                </div>
                <hlm-sheet-footer>
                  <button hlmBtn variant="outline" type="button" class="h-11 w-full" hlmSheetClose>
                    Listo
                  </button>
                </hlm-sheet-footer>
              </hlm-sheet-content>
            </hlm-sheet>
          }
        </div>

        @if (actionsTpl()) {
          <div class="flex flex-wrap items-center gap-2">
            <ng-container *ngTemplateOutlet="actionsTpl()!" />
          </div>
        }
      </div>

      @if (filtersTpl()) {
        <div class="hidden flex-wrap items-center gap-2 sm:flex">
          <ng-container *ngTemplateOutlet="filtersTpl()!" />
        </div>
      }

      @if (metaTpl()) {
        <ng-container *ngTemplateOutlet="metaTpl()!" />
      }

      @if (compact()) {
        <!-- Móvil: cada fila como tarjeta (etiqueta: valor) para no deslizar de lado -->
        <ul class="flex flex-col gap-2" role="list">
          @for (row of rows(); track row.id) {
            <li
              class="rounded-xl border border-border bg-card p-3 shadow-xs data-[inactive=true]:opacity-60"
              [attr.data-inactive]="rowInactiveAttr(row.original)"
            >
              <div class="flex min-w-0 gap-3">
                @if (photoCell(row); as cell) {
                  <div class="shrink-0">
                    <ng-container *flexRenderCell="cell; let value">{{ value }}</ng-container>
                  </div>
                }
                <dl class="grid min-w-0 flex-1 grid-cols-[minmax(0,6.5rem)_minmax(0,1fr)] items-baseline gap-x-3 gap-y-1.5 text-sm">
                  @for (cell of dataCells(row); track cell.id) {
                    <dt class="break-words text-xs text-muted-foreground">{{ cellLabel(cell) }}</dt>
                    <dd class="min-w-0 break-words text-foreground">
                      <ng-container *flexRenderCell="cell; let value">{{ value }}</ng-container>
                    </dd>
                  }
                </dl>
              </div>
              @if (actionCell(row); as cell) {
                <div class="mt-3 flex justify-end border-t border-border pt-2">
                  <ng-container *flexRenderCell="cell; let value">{{ value }}</ng-container>
                </div>
              }
            </li>
          } @empty {
            <li role="status" class="rounded-xl border border-dashed border-border bg-card px-4 py-7 text-center text-sm text-muted-foreground">
              {{ emptyMessage() }}
            </li>
          }
        </ul>
      } @else {
        <div hlmTableContainer class="w-full min-w-0 overflow-x-auto rounded-lg border border-border bg-card">
          <table hlmTable class="w-max min-w-full text-sm">
            <thead hlmTHead>
              @for (headerGroup of headerGroups(); track headerGroup.id) {
                <tr hlmTr>
                  @for (header of headerGroup.headers; track header.id) {
                    <th
                      hlmTh
                      class="h-11 whitespace-nowrap px-3 text-left font-medium"
                      [attr.colSpan]="header.colSpan"
                    >
                      @if (!header.isPlaceholder) {
                        @if (header.column.getCanSort()) {
                          <button
                            type="button"
                            class="-mx-2 inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 hover:bg-muted/80"
                            (click)="header.column.toggleSorting()"
                          >
                            <ng-container *flexRenderHeader="header; let value">{{ value }}</ng-container>
                            @switch (header.column.getIsSorted()) {
                              @case ('asc') {
                                <ng-icon name="lucideArrowUp" size="0.9rem" class="text-primary" />
                              }
                              @case ('desc') {
                                <ng-icon name="lucideArrowDown" size="0.9rem" class="text-primary" />
                              }
                              @default {
                                <ng-icon name="lucideChevronsUpDown" size="0.9rem" class="opacity-40" />
                              }
                            }
                          </button>
                        } @else {
                          <ng-container *flexRenderHeader="header; let value">{{ value }}</ng-container>
                        }
                      }
                    </th>
                  }
                </tr>
              }
            </thead>
            <tbody hlmTBody>
              @for (row of rows(); track row.id) {
                <tr
                  hlmTr
                  class="hover:bg-muted/40 data-[inactive=true]:opacity-60"
                  [attr.data-inactive]="rowInactiveAttr(row.original)"
                >
                  @for (cell of row.getAllCells(); track cell.id) {
                    <td hlmTd class="px-3 py-3 align-middle">
                      <ng-container *flexRenderCell="cell; let value">{{ value }}</ng-container>
                    </td>
                  }
                </tr>
              } @empty {
                <tr hlmTr>
                  <td
                    hlmTd
                    class="px-3 py-10 text-center text-muted-foreground"
                    [attr.colspan]="colCount()"
                  >
                    {{ emptyMessage() }}
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }

      @if (showPagination() && (filteredCount() > 0 || pageIndex() > 0)) {
        <div
          class="flex flex-col gap-3 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between"
        >
          <div class="flex flex-wrap items-center gap-2">
            <label hlmLabel class="text-sm font-normal" for="app-dt-page-size">Filas</label>
            <select
              id="app-dt-page-size"
              class="h-11 min-w-20 rounded-md border border-input bg-background px-3 text-sm"
              [value]="pageSize()"
              (change)="onPageSizeChange($event)"
            >
              @for (size of pageSizeOptions(); track size) {
                <option [value]="size">{{ size }}</option>
              }
            </select>
            <span class="tabular-nums">
              {{ filteredCount() }} resultado{{ filteredCount() === 1 ? '' : 's' }}
            </span>
          </div>
          <div class="flex items-center justify-between gap-2 sm:justify-end">
            <button
              hlmBtn
              variant="outline"
              type="button"
              class="h-11 min-w-11 sm:min-w-24"
              [disabled]="!canPreviousPage()"
              (click)="previousPage()"
            >
              <ng-icon class="sm:hidden" aria-hidden="true" name="lucideChevronLeft" size="1.25rem" />
              <span class="max-sm:sr-only">Anterior</span>
            </button>
            <span class="min-w-16 text-center tabular-nums">
              {{ pageIndex() + 1 }} / {{ pageCount() }}
            </span>
            <button
              hlmBtn
              variant="outline"
              type="button"
              class="h-11 min-w-11 sm:min-w-24"
              [disabled]="!canNextPage()"
              (click)="nextPage()"
            >
              <ng-icon class="sm:hidden" aria-hidden="true" name="lucideChevronRight" size="1.25rem" />
              <span class="max-sm:sr-only">Siguiente</span>
            </button>
          </div>
        </div>
      }
    </div>
  `,
})
export class DataTableComponent<TData = unknown> {
  readonly table = input.required<AppTable<TData>>();
  readonly searchPlaceholder = input('Buscar…');
  readonly emptyMessage = input('Sin registros');
  readonly showPagination = input(true);
  readonly pageSizeOptions = input<number[]>([10, 25, 50, 100]);
  readonly globalFilter = model<string>('');

  private readonly filtersDir = contentChild(TableFiltersDirective, { read: TemplateRef });
  private readonly actionsDir = contentChild(TableActionsDirective, { read: TemplateRef });
  private readonly metaDir = contentChild(TableMetaDirective, { read: TemplateRef });

  readonly filtersTpl = computed(() => this.filtersDir() ?? null);
  readonly actionsTpl = computed(() => this.actionsDir() ?? null);
  readonly metaTpl = computed(() => this.metaDir() ?? null);

  readonly headerGroups = computed(() => this.table().getHeaderGroups());
  readonly rows = computed(() => this.table().getRowModel().rows);
  readonly colCount = computed(() => this.table().getAllLeafColumns().length || 1);
  /** `getRowCount()` usa `rowCount` en paginación manual (servidor) y, si no, el total filtrado. */
  readonly filteredCount = computed(() => this.table().getRowCount());
  readonly pageIndex = computed(() => this.table().atoms.pagination.get().pageIndex);
  readonly pageSize = computed(() => this.table().atoms.pagination.get().pageSize);
  readonly pageCount = computed(() => Math.max(1, this.table().getPageCount()));
  readonly canPreviousPage = computed(() => this.table().getCanPreviousPage());
  readonly canNextPage = computed(() => this.table().getCanNextPage());

  /** < 640px: filas como tarjetas. */
  readonly compact = signal(false);

  constructor() {
    if (typeof window !== 'undefined' && window.matchMedia) {
      const mq = window.matchMedia('(max-width: 639.98px)');
      this.compact.set(mq.matches);
      const onChange = (e: MediaQueryListEvent) => this.compact.set(e.matches);
      mq.addEventListener('change', onChange);
      inject(DestroyRef).onDestroy(() => mq.removeEventListener('change', onChange));
    }
  }

  cellLabel(cell: DtCell): string {
    const header = cell.column.columnDef.header;
    return typeof header === 'string' ? header : '';
  }

  photoCell(row: DtRow): DtCell | null {
    return row.getAllCells().find((c) => c.column.id === 'photo') ?? null;
  }

  actionCell(row: DtRow): DtCell | null {
    return row.getAllCells().find((c) => c.column.id === 'actions') ?? null;
  }

  dataCells(row: DtRow): DtCell[] {
    return row.getAllCells().filter((c) => c.column.id !== 'photo' && c.column.id !== 'actions');
  }

  onSearch(event: Event): void {
    this.globalFilter.set((event.target as HTMLInputElement).value);
  }

  onPageSizeChange(event: Event): void {
    this.table().setPageSize(Number((event.target as HTMLSelectElement).value));
  }

  previousPage(): void {
    this.table().previousPage();
  }

  nextPage(): void {
    this.table().nextPage();
  }

  rowInactiveAttr(original: TData): string | null {
    const status = (original as { status_system?: string } | null)?.status_system;
    if (!status) return null;
    return String(status).toUpperCase() === 'ACTIVO' ? null : 'true';
  }
}
