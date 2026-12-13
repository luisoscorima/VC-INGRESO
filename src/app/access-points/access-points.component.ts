import { SpartanSharedModule } from '../ui/spartan-shared.module';
import { FormsModule } from '@angular/forms';
import { NgIcon } from '@ng-icons/core';
import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { flexRenderComponent } from '@tanstack/angular-table';
import { EntranceService } from '../entrance.service';
import { ToastService as ToastrService } from '../ui/toast.service';
import {
  DataTableComponent,
  TableActionsDirective,
} from '../ui/data-table.component';
import { PageShellComponent } from '../ui/page-shell.component';
import { FormSheetComponent } from '../ui/form-sheet.component';
import { createAppColumnHelper, injectAppTable, injectTableCellContext } from '../ui/table/app-table';

/** Fila de `access_points` (catálogo / gestión). */
export interface AccessPointRow {
  id: number;
  name: string;
  type: string;
  location?: string | null;
  is_active: number | boolean;
  controla_aforo?: number | boolean;
  permite_reserva?: number | boolean;
  permite_registro?: number | boolean;
  modo_reserva?: 'DIA_COMPLETO' | 'FRANJA_HORARIA' | string;
  max_reservas_simultaneas?: number | null;
  hora_apertura?: string | null;
  hora_cierre?: string | null;
  max_capacity?: number | null;
  current_capacity?: number | null;
}

const helper = createAppColumnHelper<AccessPointRow>();

@Component({
  selector: 'app-access-point-actions-cell',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgIcon, SpartanSharedModule],
  template: `
    <button
      hlmBtn
      variant="ghost"
      size="icon"
      type="button"
      class="h-11 w-11"
      aria-label="Editar"
      (click)="edit()"
    >
      <ng-icon name="lucidePencil" size="1.1rem" />
    </button>
  `,
})
export class AccessPointActionsCell {
  private readonly cell = injectTableCellContext<unknown, AccessPointRow>();
  private readonly host = inject(AccessPointsComponent);

  edit(): void {
    this.host.editPoint(this.cell().row.original);
  }
}

@Component({
  selector: 'app-access-points',
  templateUrl: './access-points.component.html',
  styleUrls: ['./access-points.component.css'],
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    NgIcon,
    PageShellComponent,
    DataTableComponent,
    TableActionsDirective,
    SpartanSharedModule,
    FormSheetComponent,
  ],
})
export class AccessPointsComponent implements OnInit {
  private readonly entranceService = inject(EntranceService);
  private readonly toastr = inject(ToastrService);

  readonly accessPoints = signal<AccessPointRow[]>([]);
  readonly searchTerm = signal('');
  readonly pagination = signal({ pageIndex: 0, pageSize: 10 });
  readonly sorting = signal<{ id: string; desc: boolean }[]>([]);
  readonly showNewAccessPointModal = signal(false);
  readonly showEditAccessPointModal = signal(false);

  pointToAdd: AccessPointRow = this.emptyPoint();
  pointToEdit: AccessPointRow = this.emptyPoint();

  readonly types: string[] = ['ENTRADA', 'AREA_COMUN', 'AREA_LIMITADA'];
  readonly modosReserva: { value: string; label: string }[] = [
    { value: 'DIA_COMPLETO', label: 'Día completo (8:00–8:00)' },
    { value: 'FRANJA_HORARIA', label: 'Franja horaria' },
  ];

  readonly filteredPoints = computed(() => {
    const term = this.searchTerm().trim().toLowerCase();
    const list = this.accessPoints();
    if (!term) {
      return list;
    }
    return list.filter(
      (p) =>
        (p.name && p.name.toLowerCase().includes(term)) ||
        (p.type && p.type.toLowerCase().includes(term)) ||
        (p.location && String(p.location).toLowerCase().includes(term))
    );
  });

  private readonly columns = helper.columns([
    helper.accessor('name', { header: 'Nombre', enableSorting: true }),
    helper.accessor((row) => this.typeLabel(row.type), {
      id: 'type',
      header: 'Tipo',
      enableSorting: true,
    }),
    helper.accessor((row) => row.location || '—', {
      id: 'location',
      header: 'Ubicación',
      enableSorting: true,
    }),
    helper.accessor((row) => this.siNo(row.permite_reserva), {
      id: 'reserva',
      header: 'Reserva',
      enableSorting: true,
    }),
    helper.accessor((row) => this.modoReservaCell(row), {
      id: 'modo',
      header: 'Modo',
      enableSorting: true,
    }),
    helper.accessor((row) => this.maxSimCell(row), {
      id: 'solapes',
      header: 'Solapes',
      enableSorting: true,
    }),
    helper.accessor((row) => this.horarioCell(row), {
      id: 'horario',
      header: 'Horario',
      enableSorting: true,
    }),
    helper.accessor((row) => this.siNo(row.permite_registro), {
      id: 'escaner',
      header: 'Escáner',
      enableSorting: true,
    }),
    helper.accessor((row) => this.isActiveLabel(row.is_active), {
      id: 'estado',
      header: 'Estado',
      enableSorting: true,
    }),
    helper.accessor((row) => this.siNo(row.controla_aforo), {
      id: 'aforo',
      header: 'Aforo',
      enableSorting: true,
    }),
    helper.accessor((row) => (row.max_capacity == null ? '—' : String(row.max_capacity)), {
      id: 'max_capacity',
      header: 'Aforo máx.',
      enableSorting: true,
    }),
    helper.accessor((row) => (row.current_capacity == null ? '—' : String(row.current_capacity)), {
      id: 'current_capacity',
      header: 'Ocupación',
      enableSorting: true,
    }),
    helper.display({
      id: 'actions',
      header: 'Acciones',
      cell: () => flexRenderComponent(AccessPointActionsCell),
      enableSorting: false,
    }),
  ]);

  readonly table = injectAppTable(() => ({
    columns: this.columns,
    data: this.filteredPoints(),
    getRowId: (row) => String(row.id),
    state: {
      pagination: this.pagination(),
      sorting: this.sorting(),
    },
    onPaginationChange: (updater) => {
      this.pagination.update((prev) =>
        typeof updater === 'function' ? updater(prev) : updater
      );
    },
    onSortingChange: (updater) => {
      this.sorting.update((prev) =>
        typeof updater === 'function' ? updater(prev) : updater
      );
    },
  }));

  ngOnInit(): void {
    this.reload();
  }

  private emptyPoint(): AccessPointRow {
    return {
      id: 0,
      name: '',
      type: 'ENTRADA',
      location: '',
      is_active: 1,
      controla_aforo: 0,
      permite_reserva: 0,
      permite_registro: 1,
      modo_reserva: 'DIA_COMPLETO',
      max_reservas_simultaneas: 1,
      hora_apertura: null,
      hora_cierre: null,
      max_capacity: null,
      current_capacity: null,
    };
  }

  reload(): void {
    this.entranceService.getAllAreas().subscribe({
      next: (res: any) => {
        const list = Array.isArray(res) ? res : (res?.data ?? []);
        this.accessPoints.set(list as AccessPointRow[]);
      },
      error: (err) => console.error('Error cargando puntos de acceso:', err),
    });
  }

  onSearchChange(value: string): void {
    this.searchTerm.set(value);
    this.pagination.update((p) => ({ ...p, pageIndex: 0 }));
  }

  newPoint(): void {
    this.pointToAdd = this.emptyPoint();
    this.showNewAccessPointModal.set(true);
  }

  editPoint(row: AccessPointRow): void {
    this.pointToEdit = {
      ...row,
      location: row.location ?? '',
      max_capacity: row.max_capacity ?? null,
      current_capacity: row.current_capacity ?? null,
      is_active: row.is_active === 1 || row.is_active === true ? 1 : 0,
      controla_aforo: row.controla_aforo === 1 || row.controla_aforo === true ? 1 : 0,
      permite_reserva: row.permite_reserva === 1 || row.permite_reserva === true ? 1 : 0,
      permite_registro: row.permite_registro === 1 || row.permite_registro === true ? 1 : 0,
      modo_reserva: (row.modo_reserva as string) || 'DIA_COMPLETO',
      max_reservas_simultaneas:
        row.max_reservas_simultaneas == null ? 1 : Number(row.max_reservas_simultaneas),
      hora_apertura: this.timeInputValue(row.hora_apertura),
      hora_cierre: this.timeInputValue(row.hora_cierre),
    };
    this.showEditAccessPointModal.set(true);
  }

  closeAccessPointModals(): void {
    this.showNewAccessPointModal.set(false);
    this.showEditAccessPointModal.set(false);
  }

  saveNewPoint(): void {
    if (!this.pointToAdd.name?.trim()) {
      this.toastr.error('El nombre es obligatorio');
      return;
    }
    const controla = this.pointToAdd.controla_aforo === 1 || this.pointToAdd.controla_aforo === true;
    if (controla) {
      const max = this.normalizeMaxCapacity(this.pointToAdd.max_capacity);
      if (max === null || max <= 0) {
        this.toastr.error('Si controla aforo, indique un aforo máximo mayor que cero');
        return;
      }
    }
    const body: Record<string, unknown> = {
      name: this.pointToAdd.name.trim(),
      type: this.pointToAdd.type || 'ENTRADA',
      location: (this.pointToAdd.location ?? '').toString().trim() || null,
      is_active: this.pointToAdd.is_active === 1 || this.pointToAdd.is_active === true,
      controla_aforo: controla,
      permite_reserva: this.pointToAdd.permite_reserva === 1 || this.pointToAdd.permite_reserva === true,
      permite_registro: this.pointToAdd.permite_registro === 1 || this.pointToAdd.permite_registro === true,
      modo_reserva: this.pointToAdd.modo_reserva || 'DIA_COMPLETO',
      max_reservas_simultaneas: this.normalizeMaxSim(this.pointToAdd.max_reservas_simultaneas),
      hora_apertura: this.payloadTime(this.pointToAdd.hora_apertura),
      hora_cierre: this.payloadTime(this.pointToAdd.hora_cierre),
      max_capacity: controla ? this.normalizeMaxCapacity(this.pointToAdd.max_capacity) : null,
      current_capacity: controla ? this.normalizeOccupancy(this.pointToAdd.current_capacity) : null,
    };
    this.entranceService.addAccessPoint(body).subscribe({
      next: (res: any) => {
        if (res.success) {
          this.toastr.success(res.message ?? 'Creado');
          this.handleSuccess();
        } else {
          this.toastr.error(res.error || res.message || 'Error al crear');
        }
      },
      error: () => this.toastr.error('Error al crear el punto de acceso'),
    });
  }

  saveEditPoint(): void {
    if (!this.pointToEdit.name?.trim()) {
      this.toastr.error('El nombre es obligatorio');
      return;
    }
    const id = this.pointToEdit.id;
    if (!id) {
      this.toastr.error('ID no válido');
      return;
    }
    const controla = this.pointToEdit.controla_aforo === 1 || this.pointToEdit.controla_aforo === true;
    if (controla) {
      const max = this.normalizeMaxCapacity(this.pointToEdit.max_capacity);
      if (max === null || max <= 0) {
        this.toastr.error('Si controla aforo, indique un aforo máximo mayor que cero');
        return;
      }
    }
    const body: Record<string, unknown> = {
      name: this.pointToEdit.name.trim(),
      type: this.pointToEdit.type || 'ENTRADA',
      location: (this.pointToEdit.location ?? '').toString().trim() || null,
      is_active: this.pointToEdit.is_active === 1 || this.pointToEdit.is_active === true,
      controla_aforo: controla,
      permite_reserva: this.pointToEdit.permite_reserva === 1 || this.pointToEdit.permite_reserva === true,
      permite_registro: this.pointToEdit.permite_registro === 1 || this.pointToEdit.permite_registro === true,
      modo_reserva: this.pointToEdit.modo_reserva || 'DIA_COMPLETO',
      max_reservas_simultaneas: this.normalizeMaxSim(this.pointToEdit.max_reservas_simultaneas),
      hora_apertura: this.payloadTime(this.pointToEdit.hora_apertura),
      hora_cierre: this.payloadTime(this.pointToEdit.hora_cierre),
      max_capacity: controla ? this.normalizeMaxCapacity(this.pointToEdit.max_capacity) : null,
      current_capacity: controla ? this.normalizeOccupancy(this.pointToEdit.current_capacity) : null,
    };
    this.entranceService.updateAccessPoint(id, body).subscribe({
      next: (res: any) => {
        if (res.success) {
          this.toastr.success(res.message ?? 'Actualizado');
          this.handleSuccess();
        } else {
          this.toastr.error(res.error || res.message || 'Error al actualizar');
        }
      },
      error: () => this.toastr.error('Error al actualizar el punto de acceso'),
    });
  }

  private handleSuccess(): void {
    this.pointToAdd = this.emptyPoint();
    this.pointToEdit = this.emptyPoint();
    this.closeAccessPointModals();
    this.reload();
  }

  isActiveLabel(v: number | boolean | undefined): string {
    return v === 1 || v === true ? 'ACTIVO' : 'INACTIVO';
  }

  siNo(v: number | boolean | undefined): string {
    return v === 1 || v === true ? 'Sí' : 'No';
  }

  typeLabel(t: string | undefined): string {
    const u = String(t ?? '')
      .trim()
      .toUpperCase();
    const map: Record<string, string> = {
      ENTRADA: 'Entrada',
      AREA_COMUN: 'Área común',
      AREA_LIMITADA: 'Área limitada',
    };
    return map[u] || u || '—';
  }

  modoReservaLabel(m: string | undefined): string {
    const u = String(m ?? '')
      .trim()
      .toUpperCase();
    if (u === 'FRANJA_HORARIA') {
      return 'Franja';
    }
    if (u === 'DIA_COMPLETO') {
      return 'Día completo';
    }
    return u || '—';
  }

  permiteReservaOn(p: AccessPointRow): boolean {
    return p.permite_reserva === 1 || p.permite_reserva === true;
  }

  modoReservaCell(p: AccessPointRow): string {
    return this.permiteReservaOn(p) ? this.modoReservaLabel(p.modo_reserva) : '—';
  }

  maxSimLabel(v: number | null | undefined): string {
    if (v == null) {
      return '1';
    }
    const n = Number(v);
    if (n === 0) {
      return 'Sin tope';
    }
    return String(n);
  }

  maxSimCell(p: AccessPointRow): string {
    return this.permiteReservaOn(p) ? this.maxSimLabel(p.max_reservas_simultaneas) : '—';
  }

  timeDisplay(v: string | null | undefined): string {
    if (!v) {
      return '—';
    }
    return String(v).substring(0, 5);
  }

  horarioCell(p: AccessPointRow): string {
    if (!this.permiteReservaOn(p) || !this.isFranja(p)) {
      return '—';
    }
    return `${this.timeDisplay(p.hora_apertura)}–${this.timeDisplay(p.hora_cierre)}`;
  }

  isFranja(point: AccessPointRow): boolean {
    return String(point.modo_reserva ?? '').toUpperCase() === 'FRANJA_HORARIA';
  }

  onModoReservaChangeAdd(modo: string): void {
    this.pointToAdd.modo_reserva = modo;
    if (modo === 'FRANJA_HORARIA') {
      if (!this.pointToAdd.hora_apertura) {
        this.pointToAdd.hora_apertura = '08:00';
      }
      if (!this.pointToAdd.hora_cierre) {
        this.pointToAdd.hora_cierre = '22:00';
      }
    } else {
      this.pointToAdd.hora_apertura = null;
      this.pointToAdd.hora_cierre = null;
    }
  }

  onModoReservaChangeEdit(modo: string): void {
    this.pointToEdit.modo_reserva = modo;
    if (modo === 'FRANJA_HORARIA') {
      if (!this.pointToEdit.hora_apertura) {
        this.pointToEdit.hora_apertura = '08:00';
      }
      if (!this.pointToEdit.hora_cierre) {
        this.pointToEdit.hora_cierre = '22:00';
      }
    } else {
      this.pointToEdit.hora_apertura = null;
      this.pointToEdit.hora_cierre = null;
    }
  }

  onControlaAforoChangeAdd(checked: boolean): void {
    this.pointToAdd.controla_aforo = checked ? 1 : 0;
    if (!checked) {
      this.pointToAdd.max_capacity = null;
      this.pointToAdd.current_capacity = null;
    }
  }

  onControlaAforoChangeEdit(checked: boolean): void {
    this.pointToEdit.controla_aforo = checked ? 1 : 0;
    if (!checked) {
      this.pointToEdit.max_capacity = null;
      this.pointToEdit.current_capacity = null;
    }
  }

  private normalizeMaxCapacity(v: number | string | null | undefined): number | null {
    if (v === null || v === undefined || v === '') {
      return null;
    }
    const n = Number(v);
    return Number.isNaN(n) || n < 0 ? null : n;
  }

  private normalizeOccupancy(v: number | string | null | undefined): number | null {
    if (v === null || v === undefined || v === '') {
      return null;
    }
    const n = Number(v);
    if (Number.isNaN(n) || n < 0) {
      return null;
    }
    return Math.floor(n);
  }

  private normalizeMaxSim(v: number | string | null | undefined): number {
    if (v === null || v === undefined || v === '') {
      return 1;
    }
    const n = Number(v);
    if (Number.isNaN(n) || n < 0) {
      return 1;
    }
    return Math.floor(n);
  }

  private timeInputValue(v: string | null | undefined): string | null {
    if (!v) {
      return null;
    }
    const s = String(v).trim();
    return s.length >= 5 ? s.substring(0, 5) : s;
  }

  private payloadTime(v: string | null | undefined): string | null {
    if (!v) {
      return null;
    }
    const s = String(v).trim();
    if (/^\d{2}:\d{2}$/.test(s)) {
      return `${s}:00`;
    }
    if (/^\d{2}:\d{2}:\d{2}$/.test(s)) {
      return s;
    }
    return null;
  }
}
