import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { NgIcon } from '@ng-icons/core';
import { flexRenderComponent } from '@tanstack/angular-table';
import { AccessLogService } from '../access-log.service';
import {
  DataTableComponent,
  TableFiltersDirective,
} from '../ui/data-table.component';
import { PageShellComponent } from '../ui/page-shell.component';
import { SpartanSharedModule } from '../ui/spartan-shared.module';
import { createAppColumnHelper, injectAppTable, injectTableCellContext } from '../ui/table/app-table';
import { ToastService as ToastrService } from '../ui/toast.service';
import { AccessIncident, AccessIncidentService } from './access-incident.service';

interface AccessPointOption {
  id: number;
  label: string;
}

const helper = createAppColumnHelper<AccessIncident>();

function formatStamp(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

@Component({
  selector: 'app-incident-source-cell',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span
      class="inline-flex rounded-full px-2 py-0.5 text-xs font-medium"
      [class.bg-teal-100]="scan()"
      [class.text-teal-800]="scan()"
      [class.dark:bg-teal-900/40]="scan()"
      [class.dark:text-teal-200]="scan()"
      [class.bg-muted]="!scan()"
      [class.text-muted-foreground]="!scan()"
    >
      {{ label() }}
    </span>
  `,
})
export class IncidentSourceCell {
  private readonly cell = injectTableCellContext<unknown, AccessIncident>();
  private readonly host = inject(IncidentsComponent);
  readonly scan = computed(() => this.cell().row.original.source === 'scan');
  readonly label = computed(() => this.host.sourceLabel(this.cell().row.original.source));
}

@Component({
  selector: 'app-incident-description-cell',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="m-0 line-clamp-3 max-w-[18rem] text-sm" [title]="text()">{{ text() }}</p>
  `,
})
export class IncidentDescriptionCell {
  private readonly cell = injectTableCellContext<unknown, AccessIncident>();
  readonly text = computed(() => this.cell().row.original.description || '—');
}

@Component({
  selector: 'app-incident-photo-cell',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (urls().length) {
      <button
        type="button"
        class="relative block h-11 w-11 rounded focus:outline-none focus:ring-2 focus:ring-primary"
        title="Ver foto"
        aria-label="Ver foto de incidencia"
        (click)="open($event)"
      >
        <img [src]="urls()[0]" alt="" loading="lazy" decoding="async" class="h-11 w-11 rounded object-cover" />
        @if (urls().length > 1) {
          <span class="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground">
            {{ urls().length }}
          </span>
        }
      </button>
    } @else {
      <span class="text-muted-foreground">—</span>
    }
  `,
})
export class IncidentPhotoCell {
  private readonly cell = injectTableCellContext<unknown, AccessIncident>();
  private readonly host = inject(IncidentsComponent);
  readonly urls = computed(() => this.host.photoUrlsOf(this.cell().row.original));

  open(event: Event): void {
    this.host.openViewPhoto(this.cell().row.original, event);
  }
}

@Component({
  selector: 'app-incident-actions-cell',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgIcon, SpartanSharedModule],
  template: `
    <button
      type="button"
      hlmBtn
      variant="outline"
      size="icon"
      class="h-11 w-11"
      title="Ver detalle"
      aria-label="Ver detalle"
      (click)="open()"
    >
      <ng-icon name="lucideEye" size="1rem" />
    </button>
  `,
})
export class IncidentActionsCell {
  private readonly cell = injectTableCellContext<unknown, AccessIncident>();
  private readonly host = inject(IncidentsComponent);

  open(): void {
    this.host.openDetail(this.cell().row.original);
  }
}

@Component({
  selector: 'app-incidents',
  templateUrl: './incidents.component.html',
  styleUrls: ['./incidents.component.css'],
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    NgIcon,
    PageShellComponent,
    DataTableComponent,
    TableFiltersDirective,
    SpartanSharedModule,
  ],
})
export class IncidentsComponent implements OnInit {
  private readonly incidentService = inject(AccessIncidentService);
  private readonly accessLogService = inject(AccessLogService);
  private readonly toastr = inject(ToastrService);

  readonly loading = signal(false);
  readonly rows = signal<AccessIncident[]>([]);
  readonly accessPointOptions = signal<AccessPointOption[]>([]);
  readonly total = signal(0);

  readonly fechaInicial = signal('');
  readonly fechaFinal = signal('');
  readonly accessPointId = signal<number | null>(null);
  readonly sourceFilter = signal<'' | 'scan' | 'manual'>('');
  readonly searchTerm = signal('');

  readonly pagination = signal({ pageIndex: 0, pageSize: 50 });
  readonly sorting = signal<{ id: string; desc: boolean }[]>([]);
  readonly pageSizeOptions = [25, 50, 100];

  readonly selected = signal<AccessIncident | null>(null);
  readonly detailLoading = signal(false);

  readonly showViewPhotoDialog = signal(false);
  readonly viewPhotoUrl = signal<string | null>(null);
  readonly viewPhotoTitle = signal('');
  readonly photoZoom = signal(1);
  private readonly zoomMin = 0.5;
  private readonly zoomMax = 3;
  private readonly zoomStep = 0.25;

  readonly visibleRows = computed(() => {
    const q = this.searchTerm().trim().toLowerCase();
    const list = this.rows();
    if (!q) return list;
    return list.filter((row) => {
      const hay = [
        row.description,
        row.access_point_name,
        row.created_by_username,
        this.sourceLabel(row.source),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  });

  readonly emptyMessage = computed(() =>
    this.searchTerm().trim()
      ? 'Ninguna incidencia de esta página coincide con la búsqueda.'
      : 'No hay incidencias en el rango seleccionado.'
  );

  private readonly columns = helper.columns([
    helper.accessor((row) => formatStamp(row.created_at), {
      id: 'created_at',
      header: 'Fecha',
      enableSorting: true,
    }),
    helper.display({
      id: 'source',
      header: 'Origen',
      cell: () => flexRenderComponent(IncidentSourceCell),
      enableSorting: false,
    }),
    helper.accessor((row) => row.access_point_name || '—', {
      id: 'point',
      header: 'Punto',
      enableSorting: true,
    }),
    helper.display({
      id: 'description',
      header: 'Descripción',
      cell: () => flexRenderComponent(IncidentDescriptionCell),
      enableSorting: false,
    }),
    helper.accessor((row) => row.created_by_username || '—', {
      id: 'operator',
      header: 'Operario',
      enableSorting: true,
    }),
    helper.display({
      id: 'photo',
      header: 'Foto',
      cell: () => flexRenderComponent(IncidentPhotoCell),
      enableSorting: false,
    }),
    helper.display({
      id: 'actions',
      header: '',
      cell: () => flexRenderComponent(IncidentActionsCell),
      enableSorting: false,
    }),
  ]);

  readonly table = injectAppTable(() => ({
    columns: this.columns,
    data: this.visibleRows(),
    manualPagination: true,
    rowCount: this.total(),
    autoResetPageIndex: false,
    getRowId: (row) => String(row.incident_id),
    state: {
      pagination: this.pagination(),
      sorting: this.sorting(),
    },
    onPaginationChange: (updater) => {
      const prev = this.pagination();
      const next = typeof updater === 'function' ? updater(prev) : updater;
      this.pagination.set(next);
      if (next.pageIndex !== prev.pageIndex || next.pageSize !== prev.pageSize) {
        this.loadRows();
      }
    },
    onSortingChange: (updater) => {
      this.sorting.update((prev) => (typeof updater === 'function' ? updater(prev) : updater));
    },
  }));

  ngOnInit(): void {
    const today = new Date();
    const weekAgo = new Date(today);
    weekAgo.setDate(weekAgo.getDate() - 7);
    this.fechaFinal.set(this.formatDateInput(today));
    this.fechaInicial.set(this.formatDateInput(weekAgo));
    this.loadAccessPoints();
    this.loadRows();
  }

  loadRows(): void {
    this.loading.set(true);
    const page = this.pagination();
    this.incidentService
      .list({
        fecha_inicial: this.fechaInicial(),
        fecha_final: this.fechaFinal(),
        access_point_id: this.accessPointId() ?? undefined,
        source: this.sourceFilter(),
        page: page.pageIndex + 1,
        page_size: page.pageSize,
      })
      .subscribe({
        next: (result) => {
          this.rows.set(result.items);
          this.total.set(result.pagination.total);
          this.loading.set(false);
        },
        error: (e: Error) => {
          this.loading.set(false);
          this.rows.set([]);
          this.total.set(0);
          this.toastr.error(e.message || 'No se pudieron cargar las incidencias');
        },
      });
  }

  onSearchChange(value: string): void {
    this.searchTerm.set(value);
  }

  onFechaInicial(value: string): void {
    this.fechaInicial.set(value);
    this.applyFilters();
  }

  onFechaFinal(value: string): void {
    this.fechaFinal.set(value);
    this.applyFilters();
  }

  onAccessPoint(value: string): void {
    this.accessPointId.set(value ? Number(value) : null);
    this.applyFilters();
  }

  onSource(value: string): void {
    this.sourceFilter.set(value === 'scan' || value === 'manual' ? value : '');
    this.applyFilters();
  }

  applyFilters(): void {
    this.pagination.update((p) => ({ ...p, pageIndex: 0 }));
    this.loadRows();
  }

  openDetail(row: AccessIncident): void {
    this.detailLoading.set(true);
    this.selected.set(row);
    this.incidentService.get(row.incident_id).subscribe({
      next: (detail) => {
        this.selected.set(detail);
        this.detailLoading.set(false);
      },
      error: (e: Error) => {
        this.detailLoading.set(false);
        this.toastr.error(e.message || 'No se pudo cargar el detalle');
      },
    });
  }

  closeDetail(): void {
    this.selected.set(null);
    this.detailLoading.set(false);
  }

  openViewPhoto(row: AccessIncident, event?: Event): void {
    event?.stopPropagation();
    const urls = this.photoUrlsOf(row);
    if (!urls.length) return;
    this.openViewPhotoUrl(urls[0], row.incident_id, 0);
  }

  openViewPhotoUrl(url: string, incidentId: number, index = 0): void {
    if (!url) return;
    this.viewPhotoUrl.set(url);
    this.viewPhotoTitle.set(`Incidencia #${incidentId} · foto ${index + 1}`);
    this.photoZoom.set(1);
    this.showViewPhotoDialog.set(true);
  }

  closeViewPhoto(): void {
    this.showViewPhotoDialog.set(false);
    this.viewPhotoUrl.set(null);
    this.viewPhotoTitle.set('');
    this.photoZoom.set(1);
  }

  zoomIn(): void {
    this.photoZoom.update((z) => Math.min(this.zoomMax, Math.round((z + this.zoomStep) * 100) / 100));
  }

  zoomOut(): void {
    this.photoZoom.update((z) => Math.max(this.zoomMin, Math.round((z - this.zoomStep) * 100) / 100));
  }

  resetZoom(): void {
    this.photoZoom.set(1);
  }

  photoUrlsOf(incident: AccessIncident | null | undefined): string[] {
    return this.incidentService.photoUrlsOf(incident);
  }

  sourceLabel(source: string): string {
    if (source === 'scan') return 'Escaneo / historial';
    if (source === 'manual') return 'Histórico';
    return source;
  }

  private loadAccessPoints(): void {
    this.accessLogService.getAllAccessPoints().subscribe({
      next: (points: unknown) => {
        const list = Array.isArray(points) ? points : [];
        this.accessPointOptions.set(
          list.map((p: { id?: number; name?: string; label?: string }) => ({
            id: Number(p.id),
            label: String(p.name ?? p.label ?? ''),
          }))
        );
      },
      error: () => {},
    });
  }

  private formatDateInput(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
}
