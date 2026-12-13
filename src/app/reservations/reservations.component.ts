import { Component, HostListener, OnInit, computed, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { NgIcon } from '@ng-icons/core';
import { flexRenderComponent } from '@tanstack/angular-table';
import { ReservationsService } from '../reservations.service';
import { HolidayEntry, Reservation } from '../reservation';
import { AccessPoint } from '../accessPoint';
import { House } from '../house';
import { AuthService } from '../auth.service';
import { EntranceService } from '../entrance.service';
import { ToastService as ToastrService } from '../ui/toast.service';
import { PageShellComponent } from '../ui/page-shell.component';
import { FormSheetComponent } from '../ui/form-sheet.component';
import { SpartanSharedModule } from '../ui/spartan-shared.module';
import {
  DataTableComponent,
  TableFiltersDirective,
} from '../ui/data-table.component';
import { createAppColumnHelper, injectAppTable, injectTableCellContext } from '../ui/table/app-table';

interface CalendarTag {
  short: string;
  badgeClass: string;
}

interface MonthCell {
  date: Date;
  inMonth: boolean;
  isToday: boolean;
  /** Festivo (Google Calendar Perú), solo informativo. */
  holidaySummary?: string;
  tags: CalendarTag[];
  extraCount: number;
}

const reservationHelper = createAppColumnHelper<Reservation>();

function formatReservationStamp(value: string | undefined | null): string {
  if (!value) return '—';
  const d = new Date(String(value).trim().replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' });
}

import { ConfirmService } from '../ui/confirm.service';
@Component({
  selector: 'app-reservation-status-cell',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium" [ngClass]="badge()">{{ status() }}</span>
  `,
  imports: [CommonModule],
})
export class ReservationStatusCell {
  private readonly cell = injectTableCellContext<unknown, Reservation>();
  private readonly host = inject(ReservationsComponent);
  readonly status = computed(() => this.cell().row.original.status);
  readonly badge = computed(() => this.host.statusBadgeClass(this.status()));
}

@Component({
  selector: 'app-reservation-detail-cell',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="max-w-[14rem] space-y-0.5 text-xs leading-snug sm:max-w-xs">
      <div><span class="font-medium text-muted-foreground">Invitados:</span> {{ row().num_guests ?? '—' }}</div>
      <div><span class="font-medium text-muted-foreground">Tel.:</span> {{ row().contact_phone?.trim() || '—' }}</div>
      <div class="break-words"><span class="font-medium text-muted-foreground">Obs.:</span> {{ row().observation?.trim() || '—' }}</div>
    </div>
  `,
})
export class ReservationDetailCell {
  private readonly cell = injectTableCellContext<unknown, Reservation>();
  readonly row = computed(() => this.cell().row.original);
}

@Component({
  selector: 'app-reservation-actions-cell',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgIcon, SpartanSharedModule],
  template: `
    <div class="inline-flex flex-wrap justify-end gap-1">
      @if (host.canEdit(row())) {
        <button type="button" hlmBtn variant="outline" size="icon" class="h-11 w-11" (click)="host.openEdit(row())" title="Editar" aria-label="Editar reservación">
          <ng-icon name="lucidePencil" size="1rem" />
        </button>
      }
      @if (host.canCancelAsNeighbor(row())) {
        <button type="button" hlmBtn variant="destructive" size="icon" class="h-11 w-11" (click)="host.cancelReservation(row())" title="Cancelar solicitud (tu domicilio)" aria-label="Cancelar solicitud de tu domicilio">
          <ng-icon name="lucideX" size="1rem" />
        </button>
      }
      @if (host.canCancelAsAdmin(row())) {
        <button type="button" hlmBtn variant="outline" size="icon" class="h-11 w-11" (click)="host.cancelReservation(row())" title="Cancelar (tu domicilio como administrador)" aria-label="Cancelar reservación de tu domicilio">
          <ng-icon name="lucideX" size="1rem" />
        </button>
      }
      @if (host.isAdmin && row().status === 'PENDIENTE') {
        <button type="button" hlmBtn size="icon" class="h-11 w-11" (click)="host.setStatus(row(), 'CONFIRMADA')" title="Confirmar" aria-label="Confirmar reservación">
          <ng-icon name="lucideCheck" size="1rem" />
        </button>
      }
      @if (host.isAdmin && row().status === 'PENDIENTE') {
        <button type="button" hlmBtn variant="destructive" size="icon" class="h-11 w-11" (click)="host.setStatus(row(), 'RECHAZADA')" title="Rechazar" aria-label="Rechazar solicitud">
          <ng-icon name="lucideX" size="1rem" />
        </button>
      }
      @if (host.isAdmin && row().status === 'CONFIRMADA') {
        <button type="button" hlmBtn variant="outline" size="icon" class="h-11 w-11" (click)="host.setStatus(row(), 'COMPLETADA')" title="Marcar completada" aria-label="Marcar reservación como completada">
          <ng-icon name="lucideCheck" size="1rem" />
        </button>
      }
    </div>
  `,
})
export class ReservationActionsCell {
  private readonly cell = injectTableCellContext<unknown, Reservation>();
  readonly host = inject(ReservationsComponent);
  readonly row = computed(() => this.cell().row.original);
}

@Component({
    selector: 'app-reservations',
    imports: [CommonModule, FormsModule, NgIcon, PageShellComponent, FormSheetComponent, SpartanSharedModule, DataTableComponent, TableFiltersDirective],
    templateUrl: './reservations.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReservationsComponent implements OnInit {
  private readonly confirmDlg = inject(ConfirmService);
  viewMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  readonly monthCalendarReservations = signal<Reservation[]>([]);
  readonly monthTableReservations = signal<Reservation[]>([]);
  readonly areas = signal<AccessPoint[]>([]);
  readonly houses = signal<House[]>([]);
  readonly loading = signal(false);
  readonly monthFailed = signal(false);
  private monthRequest = 0;
  readonly saving = signal(false);

  modalOpen = false;
  modalMode: 'create' | 'edit' = 'create';
  editingId: number | null = null;

  formAccessPointId: number | null = null;
  formHouseId: number | null = null;
  /** Día lógico de reserva (YYYY-MM-DD). */
  formReservationDay = '';
  /** Franja horaria (HH:MM), solo si el área es FRANJA_HORARIA. */
  formStartTime = '09:00';
  formEndTime = '10:00';
  formGuests = 1;
  formObservation = '';
  formPhone = '';

  readonly tableSearch = signal('');
  readonly selectedBlock = signal('');
  readonly selectedLot = signal('');
  readonly calendarAreaFilter = signal<'ALL' | number>('ALL');
  readonly pagination = signal({ pageIndex: 0, pageSize: 10 });
  readonly sorting = signal<{ id: string; desc: boolean }[]>([]);

  readonly monthCells = signal<MonthCell[]>([]);

  /** Festivos del mes visible (YYYY-MM-DD → texto del ICS). */
  private holidaysByDate = new Map<string, string>();

  readonly weekDayLabels = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
  private readonly monthNames = [
    'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
    'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
  ];

  constructor(
    private reservationsService: ReservationsService,
    private auth: AuthService,
    private entrance: EntranceService,
    private toastr: ToastrService
  ) {}

  get isAdmin(): boolean {
    return this.auth.isAdministratorRole();
  }

  /** Vista vecino (USUARIO u OPERARIO con vínculo de hogar), no staff sin casa. */
  get isNeighbor(): boolean {
    return this.auth.isReservationsNeighborUi();
  }

  /** Residente con casa en sesión: puede enviar solicitudes. */
  get canRequest(): boolean {
    if (this.isAdmin) {
      return true;
    }
    return this.auth.isReservationsNeighborUi();
  }

  get monthTitle(): string {
    return `${this.monthNames[this.viewMonth.getMonth()]} ${this.viewMonth.getFullYear()}`;
  }

  private filterByCalendarArea(list: Reservation[]): Reservation[] {
    if (this.calendarAreaFilter() === 'ALL') {
      return list;
    }
    const apId = this.calendarAreaFilter() as number;
    return list.filter((r) => Number(r.access_point_id) === apId);
  }

  /** Reservas del mes para la grilla (calendario comunitario). */
  get reservationsForMonthView(): Reservation[] {
    return this.filterByCalendarArea(this.monthCalendarReservations());
  }

  get tableReservationsForMonth(): Reservation[] {
    return this.filterByCalendarArea(this.monthTableReservations());
  }

  readonly tableRows = computed(() => {
    this.houses();
    const sorted = [...this.tableReservationsForMonth].sort(
      (a, b) =>
        new Date(b.reservation_date).getTime() - new Date(a.reservation_date).getTime()
    );
    return sorted.filter((r) => this.reservationMatchesFilters(r));
  });

  readonly reservationsEmptyMessage = computed(() => {
    if (this.monthTableReservations().length === 0) {
      return this.isAdmin
        ? 'No hay solicitudes en este mes.'
        : 'No hay solicitudes de tu domicilio en este mes.';
    }
    if (this.tableReservationsForMonth.length === 0) {
      return 'No hay solicitudes para el área seleccionada en este mes.';
    }
    return 'Ninguna solicitud coincide con la búsqueda o los filtros de domicilio (Mz / Lt).';
  });

  private buildReservationColumns() {
    const start = reservationHelper.accessor((row) => formatReservationStamp(row.reservation_date), {
      id: 'start',
      header: 'Inicio',
      enableSorting: true,
    });
    const end = reservationHelper.accessor((row) => formatReservationStamp(row.end_date), {
      id: 'end',
      header: 'Fin',
      enableSorting: true,
    });
    const area = reservationHelper.accessor((row) => row.area_name || '—', {
      id: 'area',
      header: 'Área',
      enableSorting: true,
    });
    const house = reservationHelper.accessor((row) => this.houseDisplay(row), {
      id: 'house',
      header: 'Domicilio',
      enableSorting: true,
    });
    const status = reservationHelper.display({
      id: 'status',
      header: 'Estado',
      enableSorting: false,
      cell: () => flexRenderComponent(ReservationStatusCell),
    });
    const detail = reservationHelper.display({
      id: 'detail',
      header: 'Detalle',
      enableSorting: false,
      cell: () => flexRenderComponent(ReservationDetailCell),
    });
    const actions = reservationHelper.display({
      id: 'actions',
      header: 'Acciones',
      enableSorting: false,
      cell: () => flexRenderComponent(ReservationActionsCell),
    });
    return this.isAdmin
      ? reservationHelper.columns([start, end, area, house, status, detail, actions])
      : reservationHelper.columns([start, end, area, status, detail, actions]);
  }

  readonly requestsTable = injectAppTable(() => ({
    columns: this.buildReservationColumns(),
    data: this.tableRows(),
    getRowId: (row) => String(row.id ?? `${row.access_point_id}-${row.reservation_date}`),
    state: {
      pagination: this.pagination(),
      sorting: this.sorting(),
    },
    onPaginationChange: (updater) => {
      this.pagination.update((prev) => (typeof updater === 'function' ? updater(prev) : updater));
    },
    onSortingChange: (updater) => {
      this.sorting.update((prev) => (typeof updater === 'function' ? updater(prev) : updater));
    },
  }));

  clearTableFilters(): void {
    this.tableSearch.set('');
    this.selectedBlock.set('');
    this.selectedLot.set('');
    this.pagination.update((p) => ({ ...p, pageIndex: 0 }));
  }

  get uniqueBlocks(): string[] {
    return [...new Set(this.houses().map((h) => h.block_house.toString()))].sort();
  }

  get uniqueLots(): string[] {
    const block = this.selectedBlock();
    const filtered = block
      ? this.houses().filter((h) => h.block_house.toString() === block)
      : this.houses();
    return [...new Set(filtered.map((h) => h.lot.toString()))].sort((a, b) => parseInt(a, 10) - parseInt(b, 10));
  }

  onReservationBlockFilterChange(value: string): void {
    this.selectedBlock.set(value);
    this.selectedLot.set('');
    this.pagination.update((p) => ({ ...p, pageIndex: 0 }));
  }

  onReservationLotFilterChange(value: string): void {
    this.selectedLot.set(value);
    this.pagination.update((p) => ({ ...p, pageIndex: 0 }));
  }

  onTableSearch(value: string): void {
    this.tableSearch.set(value);
    this.pagination.update((p) => ({ ...p, pageIndex: 0 }));
  }

  private reservationMatchesFilters(r: Reservation): boolean {
    const hid = r.house_id;
    const house = hid != null ? this.houses().find((h) => h.house_id === hid) : undefined;

    const blockVal = (house?.block_house ?? '').toString();
    const lotVal = house?.lot != null ? String(house.lot) : '';

    const block = this.selectedBlock();
    const lot = this.selectedLot();
    if (block && blockVal !== block) {
      return false;
    }
    if (lot && lotVal !== lot) {
      return false;
    }

    const q = this.tableSearch().trim().toLowerCase();
    if (!q) {
      return true;
    }

    const parts: string[] = [
      r.area_name ?? '',
      r.status ?? '',
      r.observation ?? '',
      r.contact_phone ?? '',
      String(r.house_id ?? ''),
      this.houseDisplay(r),
      r.reservation_date ?? '',
      r.end_date ?? '',
    ];
    const haystack = parts.join(' ').toLowerCase();
    return haystack.includes(q);
  }

  /** Reconstruye la grilla solo cuando cambian mes o datos cargados (ver `loadMonth`). */
  private rebuildMonthCells(): void {
    const y = this.viewMonth.getFullYear();
    const m = this.viewMonth.getMonth();
    const first = new Date(y, m, 1);
    const lastDay = new Date(y, m + 1, 0).getDate();
    const mondayFirst = (first.getDay() + 6) % 7;
    const cells: MonthCell[] = [];

    for (let i = 0; i < mondayFirst; i++) {
      const day = new Date(y, m, 1 - mondayFirst + i);
      cells.push(this.makeCell(day, false));
    }
    for (let d = 1; d <= lastDay; d++) {
      cells.push(this.makeCell(new Date(y, m, d), true));
    }
    while (cells.length % 7 !== 0) {
      const prev = cells[cells.length - 1].date;
      const next = new Date(prev);
      next.setDate(next.getDate() + 1);
      cells.push(this.makeCell(next, false));
    }
    this.monthCells.set(cells);
  }

  private makeCell(date: Date, inMonth: boolean): MonthCell {
    const list = this.reservationsForDay(date).sort(
      (a, b) => new Date(a.reservation_date).getTime() - new Date(b.reservation_date).getTime()
    );
    const maxTags = 3;
    const tags = list.slice(0, maxTags).map((r) => ({
      short: this.statusTagShort(r.status),
      badgeClass: this.statusBadgeClass(r.status ?? ''),
    }));
    const extraCount = Math.max(0, list.length - maxTags);
    const ymd = this.formatYmd(date);
    const holidaySummary = inMonth ? this.holidaysByDate.get(ymd) : undefined;
    return {
      date,
      inMonth,
      isToday: this.isSameDay(date, new Date()),
      holidaySummary,
      tags,
      extraCount,
    };
  }

  onCalendarAreaFilterChange(value: 'ALL' | number): void {
    this.calendarAreaFilter.set(value);
    this.pagination.update((p) => ({ ...p, pageIndex: 0 }));
    this.loadMonth();
  }

  ngOnInit(): void {
    this.loadAreas();
    this.loadHouses();
    this.loadMonth();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.modalOpen) {
      this.closeModal();
    }
  }

  trackCell(_i: number, cell: MonthCell): string {
    return `${cell.date.getTime()}-${cell.inMonth}`;
  }

  dayCellClasses(cell: MonthCell): Record<string, boolean> {
    return {
      'opacity-40': !cell.inMonth,
      'ring-2': cell.isToday,
      'ring-teal-500': cell.isToday,
      'bg-teal-50': cell.isToday && cell.inMonth,
      'dark:bg-teal-900': cell.isToday && cell.inMonth,
    };
  }

  goToday(): void {
    const n = new Date();
    this.viewMonth = new Date(n.getFullYear(), n.getMonth(), 1);
    this.loadMonth();
  }

  prevMonth(): void {
    const d = new Date(this.viewMonth);
    d.setMonth(d.getMonth() - 1);
    this.viewMonth = new Date(d.getFullYear(), d.getMonth(), 1);
    this.loadMonth();
  }

  nextMonth(): void {
    const d = new Date(this.viewMonth);
    d.setMonth(d.getMonth() + 1);
    this.viewMonth = new Date(d.getFullYear(), d.getMonth(), 1);
    this.loadMonth();
  }

  loadMonth(): void {
    const request = ++this.monthRequest;
    this.monthFailed.set(false);
    const y = this.viewMonth.getFullYear();
    const mo = this.viewMonth.getMonth();
    const start = this.formatYmd(new Date(y, mo, 1));
    const end = this.formatYmd(new Date(y, mo + 1, 0));
    this.loading.set(true);
    const area = this.calendarAreaFilter();
    const apFilter = area === 'ALL' ? undefined : (area as number);
    forkJoin({
      calendar: this.reservationsService.getCalendarReservations(start, end, 500, apFilter),
      table: this.reservationsService.getReservationsInRange(start, end, 250),
      holidays: this.reservationsService.getHolidaysInRange(start, end).pipe(
        catchError(() => of([] as HolidayEntry[]))
      ),
    }).subscribe({
      next: ({ calendar, table, holidays }) => {
        if (request !== this.monthRequest) return;
        this.monthCalendarReservations.set(calendar);
        this.monthTableReservations.set(table);
        this.holidaysByDate.clear();
        for (const h of holidays) {
          if (h.date && h.summary) {
            this.holidaysByDate.set(h.date, h.summary);
          }
        }
        this.loading.set(false);
        this.rebuildMonthCells();
      },
      error: () => {
        if (request !== this.monthRequest) return;
        this.loading.set(false);
        this.monthFailed.set(true);
      },
    });
  }

  loadAreas(): void {
    this.reservationsService.getAreas().subscribe({
      next: (areas) => this.areas.set(areas),
      error: () => this.toastr.error('No se pudieron cargar las áreas.'),
    });
  }

  loadHouses(): void {
    this.entrance.getAllHouses().subscribe({
      next: (res: unknown) => {
        const list = Array.isArray(res) ? res : ((res as { data?: House[] })?.data ?? []);
        this.houses.set(list as House[]);
      },
      error: () => {},
    });
  }

  onDayClick(cell: MonthCell): void {
    if (!cell.inMonth) {
      this.viewMonth = new Date(cell.date.getFullYear(), cell.date.getMonth(), 1);
      this.loadMonth();
      return;
    }
    if (!this.isAdmin && !this.canRequest) {
      this.toastr.info('Con tu usuario no puedes registrar nuevas solicitudes.');
      return;
    }
    this.openCreate(cell.date);
  }

  openCreate(day: Date): void {
    this.modalMode = 'create';
    this.editingId = null;
    this.formObservation = '';
    this.formPhone = '';
    this.formGuests = 1;
    this.formReservationDay = this.formatYmd(day);
    if (this.calendarAreaFilter() !== 'ALL') {
      this.formAccessPointId = this.calendarAreaFilter() as number;
    } else {
      const list = this.areas();
      this.formAccessPointId = list.length ? this.areaId(list[0]) : null;
    }
    this.applyDefaultTimesForSelectedArea();

    const u = this.auth.getUser();
    if (this.isAdmin) {
      const homes = this.houses();
      this.formHouseId = homes.length ? homes[0].house_id ?? null : null;
    } else {
      this.formHouseId = Number((u as { house_id?: number })?.house_id ?? 0) || null;
    }

    this.modalOpen = true;
  }

  openEdit(r: Reservation): void {
    if (!r.id) {
      return;
    }
    this.modalMode = 'edit';
    this.editingId = r.id;
    this.formAccessPointId = r.access_point_id;
    this.formHouseId = r.house_id ?? null;
    this.formReservationDay = (r.reservation_date || '').substring(0, 10);
    this.formStartTime = this.extractHm(r.reservation_date) || '09:00';
    this.formEndTime = this.extractHm(r.end_date) || '10:00';
    this.formGuests = r.num_guests ?? 1;
    this.formObservation = r.observation ?? '';
    this.formPhone = r.contact_phone ?? '';
    this.modalOpen = true;
  }

  closeModal(): void {
    this.modalOpen = false;
    this.saving.set(false);
  }

  submitModal(): void {
    if (this.saving()) {
      return;
    }
    if (this.formAccessPointId == null || !this.formReservationDay) {
      this.toastr.warning('Completa área y día de la reserva.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(this.formReservationDay)) {
      this.toastr.warning('Fecha no válida (use AAAA-MM-DD).');
      return;
    }
    if (this.selectedAreaIsFranja) {
      if (!this.formStartTime || !this.formEndTime) {
        this.toastr.warning('Indica hora de inicio y fin.');
        return;
      }
      if (this.formEndTime <= this.formStartTime) {
        this.toastr.warning('La hora de fin debe ser posterior a la de inicio.');
        return;
      }
    }

    const u = this.auth.getUser();
    const houseId = this.isAdmin
      ? this.formHouseId
      : this.formHouseId ?? Number((u as { house_id?: number })?.house_id ?? 0);
    if (!houseId) {
      this.toastr.warning('Falta la casa.');
      return;
    }

    const payload: Partial<Reservation> = {
      access_point_id: this.formAccessPointId,
      house_id: houseId,
      reservation_day: this.formReservationDay,
      num_guests: this.formGuests,
      observation: this.formObservation?.trim() || undefined,
      contact_phone: this.formPhone?.trim() || undefined,
    };
    if (this.selectedAreaIsFranja) {
      payload.start_time = this.formStartTime;
      payload.end_time = this.formEndTime;
    }
    const pid = (u as { person_id?: number })?.person_id;
    if (pid && pid > 0) {
      payload.person_id = pid;
    }

    this.saving.set(true);
    if (this.modalMode === 'edit' && this.editingId != null) {
      this.reservationsService.updateReservation(this.editingId, payload).subscribe({
        next: () => {
          this.saving.set(false);
          this.toastr.success('Reserva actualizada.');
          this.closeModal();
          this.loadMonth();
        },
        error: (err) => {
          this.saving.set(false);
          this.toastr.error(err?.error?.error || 'No se pudo guardar.');
        },
      });
    } else {
      this.reservationsService.createReservation(payload).subscribe({
        next: () => {
          this.saving.set(false);
          this.toastr.success('Solicitud enviada.');
          this.closeModal();
          this.loadMonth();
        },
        error: (err) => {
          this.saving.set(false);
          this.toastr.error(err?.error?.error || 'No se pudo enviar la solicitud.');
        },
      });
    }
  }

  setStatus(r: Reservation, status: Reservation['status']): void {
    if (!r.id) {
      return;
    }
    this.reservationsService.updateStatus(r.id, status).subscribe({
      next: () => {
        this.toastr.success('Estado actualizado.');
        this.loadMonth();
      },
      error: (err) => this.toastr.error(err?.error?.error || 'No se pudo cambiar el estado.'),
    });
  }

  async cancelReservation(r: Reservation): Promise<void> {
    if (!(await this.confirmDlg.ask({ title: '¿Cancelar la reservación?', description: 'El espacio quedará libre para otros vecinos.', confirmLabel: 'Cancelar reservación', cancelLabel: 'Volver', destructive: true }))) {
      return;
    }
    this.setStatus(r, 'CANCELADA');
  }

  canEdit(r: Reservation): boolean {
    const hid = Number(r.house_id ?? 0);
    if (this.isAdmin) {
      const sessionHid = this.getSessionHouseId();
      if (sessionHid <= 0 || hid !== sessionHid) {
        return false;
      }
      return r.status === 'PENDIENTE' || r.status === 'CONFIRMADA';
    }
    if (!this.isNeighbor) {
      return false;
    }
    return r.status === 'PENDIENTE';
  }

  /**
   * Vecino: cancelar por domicilio (misma casa), no solo quien creó la solicitud.
   */
  canCancelAsNeighbor(r: Reservation): boolean {
    if (this.isAdmin || !this.isNeighbor) {
      return false;
    }
    return r.status === 'PENDIENTE' || r.status === 'CONFIRMADA';
  }

  /**
   * Administrador: solo si la reserva es del mismo domicilio que el del usuario en sesión.
   */
  canCancelAsAdmin(r: Reservation): boolean {
    if (!this.isAdmin) {
      return false;
    }
    const hid = this.getSessionHouseId();
    if (hid <= 0 || r.house_id == null) {
      return false;
    }
    return (
      Number(r.house_id) === hid &&
      (r.status === 'PENDIENTE' || r.status === 'CONFIRMADA')
    );
  }

  private getSessionHouseId(): number {
    const u = this.auth.getUser() as { house_id?: number } | null;
    return Number(u?.house_id ?? 0);
  }

  /**
   * Misma lógica visual que usuarios/vehículos (tablas): MZ / LT / DPTO si aplica.
   * Solo en este componente, sin dependencias extra.
   */
  private domicilioDesdeCasa(h: House): string {
    const mz = (h.block_house ?? '-').toString().toUpperCase();
    const lt = (h.lot ?? '-').toString().toUpperCase();
    const apt = (h.apartment ?? '').toString().trim();
    let out = `MZ:${mz} LT:${lt}`;
    if (apt !== '') {
      out += ` DPTO:${apt.toUpperCase()}`;
    }
    return out;
  }

  houseDisplay(r: Reservation): string {
    const h = this.houses().find((x) => x.house_id === r.house_id);
    if (h) {
      return this.domicilioDesdeCasa(h);
    }
    return r.house_id != null && Number(r.house_id) > 0 ? `#${r.house_id}` : '—';
  }

  houseOptionLabel(h: House): string {
    return this.domicilioDesdeCasa(h);
  }

  areaId(a: AccessPoint): number | null {
    const v = (a as { ap_id?: number; id?: number }).ap_id ?? (a as { id?: number }).id;
    return v != null ? Number(v) : null;
  }

  areaName(a: AccessPoint): string {
    return (a as { name?: string }).name || 'Área';
  }

  selectedArea(): AccessPoint | undefined {
    if (this.formAccessPointId == null) {
      return undefined;
    }
    return this.areas().find((a) => this.areaId(a) === this.formAccessPointId);
  }

  get selectedAreaIsFranja(): boolean {
    const a = this.selectedArea();
    return String((a as { modo_reserva?: string } | undefined)?.modo_reserva ?? '')
      .toUpperCase() === 'FRANJA_HORARIA';
  }

  get selectedAreaHorarioHint(): string {
    const a = this.selectedArea() as
      | { hora_apertura?: string; hora_cierre?: string; max_reservas_simultaneas?: number }
      | undefined;
    if (!a) {
      return '';
    }
    const ap = (a.hora_apertura || '08:00:00').substring(0, 5);
    const ci = (a.hora_cierre || '22:00:00').substring(0, 5);
    const max = a.max_reservas_simultaneas;
    const cupo =
      max === 0 ? 'sin tope de solapes' : max === 1 ? 'uso exclusivo en la franja' : `hasta ${max} solapes`;
    return `Horario permitido: ${ap}–${ci} (${cupo}).`;
  }

  onFormAreaChange(): void {
    this.applyDefaultTimesForSelectedArea();
  }

  private applyDefaultTimesForSelectedArea(): void {
    const a = this.selectedArea() as
      | { hora_apertura?: string; hora_cierre?: string }
      | undefined;
    if (!a || !this.selectedAreaIsFranja) {
      return;
    }
    const ap = (a.hora_apertura || '08:00:00').substring(0, 5);
    const ci = (a.hora_cierre || '22:00:00').substring(0, 5);
    this.formStartTime = ap;
    // Default 1h slot, capped at cierre
    const [h, m] = ap.split(':').map(Number);
    let endH = h + 1;
    let endM = m;
    const endStr = `${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}`;
    this.formEndTime = endStr <= ci ? endStr : ci;
  }

  private extractHm(dt: string | undefined | null): string | null {
    if (!dt) {
      return null;
    }
    const m = String(dt).match(/[T ](\d{2}:\d{2})/);
    return m ? m[1] : null;
  }

  /** Etiqueta en selector: nombre + tipo. */
  areaOptionLabel(a: AccessPoint): string {
    const name = this.areaName(a);
    const t = String((a as { type?: string }).type ?? '')
      .trim()
      .toUpperCase();
    const map: Record<string, string> = {
      ENTRADA: 'Entrada',
      AREA_COMUN: 'Área común',
      AREA_LIMITADA: 'Área limitada',
    };
    const kind = t ? map[t] || t : 'Área';
    return `${name} (${kind})`;
  }

  /** Opciones válidas para el select (evita ids nulos). */
  get areasSelectable(): AccessPoint[] {
    return this.areas().filter((a) => this.areaId(a) != null);
  }

  statusBadgeClass(status: string): string {
    const s = (status || '').toUpperCase();
    switch (s) {
      case 'CONFIRMADA':
        return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200';
      case 'PENDIENTE':
        return 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200';
      case 'CANCELADA':
        return 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200';
      case 'RECHAZADA':
        return 'bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-200';
      case 'COMPLETADA':
        return 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200';
      default:
        return 'bg-muted text-muted-foreground';
    }
  }

  private statusTagShort(status: string): string {
    const s = (status || '').toUpperCase();
    const map: Record<string, string> = {
      CONFIRMADA: 'CONF',
      PENDIENTE: 'PEND',
      CANCELADA: 'CANC',
      RECHAZADA: 'RECH',
      COMPLETADA: 'COMP',
    };
    return map[s] ?? (s.slice(0, 4) || '—');
  }

  /**
   * Reservas que se muestran en la celda del calendario (tags).
   * Solo el día lógico reservado (fecha de inicio de ventana 8:00–8:00), no el “arrastre”
   * hasta las 8:00 del día siguiente: así el día siguiente se ve libre en la grilla.
   */
  private reservationsForDay(d: Date): Reservation[] {
    const ymd = this.formatYmd(d);
    return this.reservationsForMonthView.filter((r) => this.reservationLogicalDayYmd(r) === ymd);
  }

  /** YYYY-MM-DD del día de reserva según el API (parte fecha de reservation_date). */
  private reservationLogicalDayYmd(r: Reservation): string {
    const raw = (r.reservation_date || '').trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(raw)) {
      return raw.substring(0, 10);
    }
    return this.formatYmd(this.parseApiDate(r.reservation_date));
  }

  private isSameDay(a: Date, b: Date): boolean {
    return (
      a.getFullYear() === b.getFullYear() &&
      a.getMonth() === b.getMonth() &&
      a.getDate() === b.getDate()
    );
  }

  formatYmd(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  private parseApiDate(s: string): Date {
    const normalized = s.trim().replace(' ', 'T');
    let d = new Date(normalized);
    if (!isNaN(d.getTime())) {
      return d;
    }
    d = new Date(s);
    return d;
  }

}
