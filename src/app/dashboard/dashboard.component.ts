import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideAlertTriangle,
  lucideCake,
  lucideCalendar,
  lucideCamera,
  lucideCar,
  lucideClock,
  lucideHistory,
  lucideHome,
  lucideLogIn,
  lucideLogOut,
  lucidePawPrint,
  lucideQrCode,
  lucideTimerOff,
  lucideUsers,
  lucideWaves,
  lucideX,
} from '@ng-icons/lucide';
import { forkJoin, Observable, Subscription, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { RealtimeService } from '../realtime/realtime.service';

import {
  addDaysYmd,
  mondayOfWeekYmd,
  todayYmdInAppTimeZone,
} from '../app-date.util';
import { ApiService } from '../api.service';
import { AuthService } from '../auth.service';
import { AccessLogService } from '../access-log.service';
import { EntranceService } from '../entrance.service';
import { ReservationsService } from '../reservations.service';
import { hasEffectiveEntry, parseAccessLogScanStatus } from '../shared/access-details.util';
import { compressImageFile, MOBILE_PHOTO_COMPRESS } from '../shared/compress-image';
import { PhotoSourcePickerComponent } from '../shared/photo-source-picker/photo-source-picker.component';
import { User } from '../user';
import { UsersService } from '../users.service';
import { DataTableComponent, TableActionsDirective } from '../ui/data-table.component';
import { PageShellComponent } from '../ui/page-shell.component';
import { SpartanSharedModule } from '../ui/spartan-shared.module';
import { createAppColumnHelper, injectAppTable } from '../ui/table/app-table';
import { ToastService as ToastrService } from '../ui/toast.service';

type HourPreset = 'today' | 'yesterday' | 'week';

type DashLogRow = {
  id?: number;
  name?: string;
  access_point_name?: string;
  type?: string;
  hour_entrance?: string;
  date_entry?: string;
  created_at?: string;
  obs?: string;
};

type PoolOccupancy = {
  name: string;
  current: number;
  max: number | null;
  percent: number | null;
};

type DistributionSlice = {
  label: string;
  percent: number;
  count: number;
  colorClass: string;
};

type ChartBar = { label: string; value: number; count: number };

const logHelper = createAppColumnHelper<DashLogRow>();

@Component({
  selector: 'app-dashboard',
  templateUrl: './dashboard.component.html',
  styleUrls: ['./dashboard.component.css'],
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    NgIcon,
    SpartanSharedModule,
    PageShellComponent,
    PhotoSourcePickerComponent,
    DataTableComponent,
    TableActionsDirective,
  ],
  providers: [
    provideIcons({
      lucideAlertTriangle,
      lucideCake,
      lucideCalendar,
      lucideCamera,
      lucideCar,
      lucideClock,
      lucideHistory,
      lucideHome,
      lucideLogIn,
      lucideLogOut,
      lucidePawPrint,
      lucideQrCode,
      lucideTimerOff,
      lucideUsers,
      lucideWaves,
      lucideX,
    }),
  ],
})
export class DashboardComponent implements OnInit, OnDestroy {

  actualUser: User;
  private realtimeSub: Subscription | null = null;

  /** Staff: filtro opcional por punto de acceso (null = todos). */
  readonly staffAccessPointId = signal<number | null>(null);
  readonly staffAccessPointOptions = signal<{ id: number; label: string }[]>([]);

  /** Staff: cumpleaños del mes (persons?fecha_cumple=-MM-) */
  readonly staffBirthdaysMonth = signal<any[]>([]);
  readonly loadingStaffBirthdays = signal(false);
  /** Vecino: cumpleaños de la semana (Lun–Dom) con énfasis ayer/hoy/mañana */
  readonly neighborWeekBirthdays = signal<any[]>([]);
  readonly loadingNeighborBirthdays = signal(false);
  /** Dashboard: ingresos (movement INGRESO) hoy — mismo origen que Historial, todos los puntos */
  readonly accessLogsCountToday = signal(0);
  /** Salidas registradas hoy (EGRESO + visitas externas con temp_exit_time). */
  readonly exitsTodayCount = signal(0);
  /** Visitas externas que excedieron tiempo autorizado hoy. */
  readonly stayExceededTodayCount = signal(0);
  /** Promedio de permanencia (min) de salidas cerradas hoy. */
  readonly avgPermanenceMinutesToday = signal<number | null>(null);
  readonly loadingLogs = signal(false);
  readonly logsFailed = signal(false);
  /** Dashboard: últimos ingresos del día (INGRESO) */
  readonly lastAccessLogs = signal<DashLogRow[]>([]);
  /** Dashboard: total casas registradas */
  readonly housesCount = signal<number | null>(null);
  /** Dashboard: ingresos de personas hoy (tipo PERSONA, movement INGRESO) */
  readonly personsTodayCount = signal(0);
  /** Dashboard: ingresos de vehículos hoy (tipo VEHÍCULO, movement INGRESO) */
  readonly vehiclesTodayCount = signal(0);
  /** Primer punto con controla_aforo (prioridad nombre "piscina") */
  readonly poolOccupancy = signal<PoolOccupancy | null>(null);
  readonly loadingPool = signal(false);
  /** Dashboard: alertas activas (restringidos/observados); sin endpoint por ahora */
  readonly activeAlerts = signal<any[]>([]);
  /** Dashboard: ingresos por hora para gráfico (opcional) */
  readonly chartIngresosPorHora = signal<ChartBar[]>([]);
  readonly ingresosHoraTotalCount = signal(0);
  /** Staff: pastel ingresos por categoría de persona */
  readonly distributionVisitors = signal<DistributionSlice[]>([]);
  /** Dashboard: próximas reservas (primeras 5) */
  readonly upcomingReservations = signal<any[]>([]);

  isAdmin = false;
  readonly loadingSummary = signal(false);
  readonly usersCount = signal<number | null>(null);
  readonly registeredHousesCount = signal<number | null>(null);
  readonly registeredVehiclesCount = signal<number | null>(null);
  readonly petsCount = signal<number | null>(null);

  /** Vecino: métricas del día (historial filtrado por sus casas en API) */
  readonly neighborVisitsTodayCount = signal(0);
  readonly neighborLastVisitLogs = signal<DashLogRow[]>([]);
  readonly neighborUpcomingReservations = signal<any[]>([]);

  readonly hourChartPreset = signal<HourPreset>('today');
  readonly loadingHourChart = signal(false);
  dayTrendStart = '';
  dayTrendEnd = '';
  readonly chartIngresosPorDia = signal<ChartBar[]>([]);
  readonly loadingDayTrend = signal(false);
  readonly uploadingNeighborPhoto = signal(false);
  readonly compressingNeighborPhoto = signal(false);
  readonly showProfilePhotoPicker = signal(false);

  readonly staffLogsQuery = signal('');
  readonly neighborLogsQuery = signal('');
  readonly staffLogsSorting = signal<{ id: string; desc: boolean }[]>([]);
  readonly neighborLogsSorting = signal<{ id: string; desc: boolean }[]>([]);

  readonly filteredStaffLogs = computed(() =>
    this.filterLogs(this.lastAccessLogs(), this.staffLogsQuery())
  );
  readonly filteredNeighborLogs = computed(() =>
    this.filterLogs(this.neighborLastVisitLogs(), this.neighborLogsQuery())
  );

  private readonly staffLogColumns = [
    logHelper.accessor((row) => row.name || '—', { id: 'name', header: 'Nombre' }),
    logHelper.accessor((row) => row.access_point_name || '—', { id: 'point', header: 'Punto' }),
    logHelper.accessor((row) => row.type || '—', { id: 'type', header: 'Tipo' }),
    logHelper.accessor((row) => this.formatLogTime(row), { id: 'hour', header: 'Hora' }),
    logHelper.accessor((row) => row.obs || '—', { id: 'status', header: 'Estado' }),
  ];

  private readonly neighborLogColumns = [
    logHelper.accessor((row) => row.name || '—', { id: 'name', header: 'Quién' }),
    logHelper.accessor((row) => row.access_point_name || '—', { id: 'point', header: 'Punto' }),
    logHelper.accessor((row) => this.formatLogTime(row), { id: 'hour', header: 'Hora' }),
    logHelper.accessor((row) => row.obs || '—', { id: 'status', header: 'Estado' }),
  ];

  readonly staffLogsTable = injectAppTable(() => ({
    columns: this.staffLogColumns,
    data: this.filteredStaffLogs(),
    getRowId: (row, index) => `${row.id ?? 'n'}-${row.date_entry ?? ''}-${index}`,
    state: {
      pagination: { pageIndex: 0, pageSize: 20 },
      sorting: this.staffLogsSorting(),
    },
    onSortingChange: (updater) => {
      this.staffLogsSorting.update((prev) =>
        typeof updater === 'function' ? updater(prev) : updater
      );
    },
  }));

  readonly neighborLogsTable = injectAppTable(() => ({
    columns: this.neighborLogColumns,
    data: this.filteredNeighborLogs(),
    getRowId: (row, index) => `${row.id ?? 'n'}-${row.date_entry ?? ''}-${index}`,
    state: {
      pagination: { pageIndex: 0, pageSize: 20 },
      sorting: this.neighborLogsSorting(),
    },
    onSortingChange: (updater) => {
      this.neighborLogsSorting.update((prev) =>
        typeof updater === 'function' ? updater(prev) : updater
      );
    },
  }));

  constructor(
    private router: Router,
    private toastr: ToastrService,
    public auth: AuthService,
    private userService: UsersService,
    private entranceService: EntranceService,
    private accessLogService: AccessLogService,
    private reservationsService: ReservationsService,
    private api: ApiService,
    private realtime: RealtimeService,
  ) { }

  get dashboardSubtitle(): string {
    if (this.isStaffView) {
      return 'Panel operativo — zona horaria Lima (Perú).';
    }
    if (this.isNeighborView) {
      return 'Tus accesos y reservas en horario de Lima.';
    }
    return 'Resumen';
  }

  get isStaffView(): boolean {
    return this.auth.isStaff();
  }

  get isNeighborView(): boolean {
    return this.auth.isNeighbor();
  }

  get showRegistrationStats(): boolean {
    return this.isStaffView || this.isNeighborView;
  }

  get neighborHouseLabel(): string {
    const u = this.actualUser;
    if (!u) {
      return '—';
    }
    const mz = (u.block_house ?? '').toString().trim();
    const lt = u.lot != null && String(u.lot).trim() !== '' ? String(u.lot) : '';
    if (mz && lt) {
      return `Mz. ${mz} · Lt. ${lt}`;
    }
    if (mz) {
      return `Mz:${mz}`;
    }
    return '—';
  }

  get distributionVisitorsTotal(): number {
    return (this.distributionVisitors() || []).reduce((s, d) => s + (d.count || 0), 0);
  }

  /** Altura en px para barras del gráfico por hora (evita height.% sin contenedor con altura fija). */
  ingressBarHeightPx(bar: { count: number; value: number }): number {
    if (!bar.count) {
      return 0;
    }
    const maxBarPx = 152;
    return Math.max(6, Math.round((bar.value / 100) * maxBarPx));
  }

  /** Anillo tipo donut con conic-gradient según conteos por categoría. */
  distributionDonutStyle(): Record<string, string> | null {
    const total = this.distributionVisitorsTotal;
    if (!total) {
      return null;
    }
    const colorByClass: Record<string, string> = {
      'bg-emerald-500': '#10b981',
      'bg-sky-500': '#0ea5e9',
      'bg-amber-500': '#f59e0b',
      'bg-violet-500': '#8b5cf6',
    };
    let acc = 0;
    const stops: string[] = [];
    for (const d of this.distributionVisitors()) {
      if (!d.count) {
        continue;
      }
      const pct = (d.count / total) * 100;
      const color = colorByClass[d.colorClass] ?? '#94a3b8';
      stops.push(`${color} ${acc}% ${acc + pct}%`);
      acc += pct;
    }
    if (!stops.length) {
      return null;
    }
    return { background: `conic-gradient(${stops.join(', ')})` };
  }

  /** Obtiene mes-día (MM-DD) desde birth_date para filtrar cumpleaños. */
  private getMonthDayFromBirthDate(birthDate: string | null | undefined): string | null {
    if (!birthDate) return null;
    const d = typeof birthDate === 'string' && birthDate.includes('T') ? new Date(birthDate) : new Date(birthDate + (birthDate.includes('-') && birthDate.length === 10 ? 'T12:00:00' : ''));
    if (isNaN(d.getTime())) return null;
    const m = (d.getMonth() + 1).toString().padStart(2, '0');
    const day = d.getDate().toString().padStart(2, '0');
    return `${m}-${day}`;
  }

  /** Misma forma que Historial: array o { data }. */
  private unwrapHistoryRows(raw: unknown): any[] {
    if (Array.isArray(raw)) {
      return raw;
    }
    if (raw && typeof raw === 'object' && 'data' in raw && Array.isArray((raw as { data: unknown }).data)) {
      return (raw as { data: any[] }).data;
    }
    return [];
  }

  /** Query `access_point` para historial unificado (staff). */
  private staffHistoryAccessPointParam(): string | undefined {
    const pointId = this.staffAccessPointId();
    if (pointId == null || pointId <= 0) {
      return undefined;
    }
    return String(pointId);
  }

  get staffAccessPointFilterLabel(): string {
    const pointId = this.staffAccessPointId();
    if (pointId == null) {
      return 'Todos los puntos';
    }
    const match = this.staffAccessPointOptions().find((p) => p.id === pointId);
    return match?.label ?? 'Punto seleccionado';
  }

  private loadStaffAccessPointOptions(): void {
    this.entranceService.getAllAccessPoints().subscribe({
      next: (raw: unknown) => {
        const list = Array.isArray(raw) ? raw : [];
        this.staffAccessPointOptions.set(
          list
            .map((p: Record<string, unknown>) => ({
              id: Number(p['id'] ?? p['ap_id'] ?? 0),
              label: String(p['name'] ?? p['ap_location'] ?? p['location'] ?? `Punto ${p['id'] ?? ''}`),
            }))
            .filter((o) => o.id > 0)
        );
      },
      error: () => {
        this.staffAccessPointOptions.set([]);
      },
    });
  }

  private metricsRequest = 0;

  reloadTodayMetrics(todayStr = todayYmdInAppTimeZone(), silent = false): void {
    const request = ++this.metricsRequest;
    this.logsFailed.set(false);
    const ap = this.isStaffView ? this.staffHistoryAccessPointParam() : undefined;
    if (!silent) this.loadingLogs.set(true);
    if (!silent && this.isStaffView && this.hourChartPreset() === 'today') {
      this.loadingHourChart.set(true);
    }
    this.accessLogService.getHistoryByRange(todayStr, todayStr, ap, { limit: 500, offset: 0 }).subscribe({
      next: (raw: unknown) => {
        if (request !== this.metricsRequest) return;
        const list = this.unwrapHistoryRows(raw);
        const ingreso = list.filter((r: any) => this.rowIsIngressMovement(r));
        this.accessLogsCountToday.set(ingreso.length);
        this.exitsTodayCount.set(this.countExitsToday(list));
        this.stayExceededTodayCount.set(list.filter(
          (r: any) => Number(r?.stay_exceeded) === 1 && this.isRowFromToday(r, todayStr)
        ).length);
        this.avgPermanenceMinutesToday.set(this.computeAvgPermanenceClosedToday(list, todayStr));
        this.personsTodayCount.set(ingreso.filter(
          (r: any) => String(r?.type ?? '').toUpperCase() === 'PERSONA'
        ).length);
        const isVehicleType = (t: unknown) => {
          const x = String(t ?? '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toUpperCase();
          return x === 'VEHICULO';
        };
        this.vehiclesTodayCount.set(ingreso.filter((r: any) => isVehicleType(r?.type)).length);

        if (this.isStaffView) {
          this.buildDistributionFromRows(ingreso);
        }

        if (this.isNeighborView) {
          const visitRows = ingreso
            .filter((r: any) => this.isNeighborVisitRow(r))
            .sort((a: any, b: any) => {
              const ta = new Date(String(a?.date_entry ?? a?.created_at ?? 0)).getTime();
              const tb = new Date(String(b?.date_entry ?? b?.created_at ?? 0)).getTime();
              return tb - ta;
            });
          this.neighborVisitsTodayCount.set(visitRows.length);
          this.neighborLastVisitLogs.set(visitRows.slice(0, 8));
        }

        if (this.isStaffView) {
          const sorted = [...ingreso].sort((a: any, b: any) => {
            const ta = new Date(String(a?.date_entry ?? a?.created_at ?? 0)).getTime();
            const tb = new Date(String(b?.date_entry ?? b?.created_at ?? 0)).getTime();
            return tb - ta;
          });
          this.lastAccessLogs.set(sorted.slice(0, 8));
          if (this.hourChartPreset() === 'today') {
            this.applyHourBucketsFromRows(ingreso);
          }
        }
        this.loadingLogs.set(false);
      },
      error: () => {
        if (request !== this.metricsRequest) return;
        this.logsFailed.set(true);
        this.loadingLogs.set(false);
        if (this.isStaffView && this.hourChartPreset() === 'today') {
          this.loadingHourChart.set(false);
          this.chartIngresosPorHora.set([]);
          this.ingresosHoraTotalCount.set(0);
        }
      },
    });
  }

  onStaffAccessPointFilterChange(): void {
    if (!this.isStaffView) {
      return;
    }
    const todayStr = todayYmdInAppTimeZone();
    this.reloadTodayMetrics(todayStr);
    if (this.hourChartPreset() !== 'today') {
      this.reloadHourIngresos();
    }
    this.reloadDayTrendAndAlerts(todayStr);
  }

  private loadDashboardData(): void {
    const todayStr = todayYmdInAppTimeZone();
    const today = new Date(todayStr + 'T12:00:00');

    this.dayTrendEnd = todayStr;
    this.dayTrendStart = addDaysYmd(todayStr, -13);

    if (this.isStaffView) {
      const mm = todayStr.slice(5, 7);
      this.loadStaffMonthBirthdays(mm);
      if (this.hourChartPreset() !== 'today') {
        this.reloadHourIngresos();
      }
      this.reloadDayTrendAndAlerts(todayStr);
    }

    if (this.isNeighborView) {
      this.loadNeighborWeekBirthdays(todayStr);
      const hid = Number(this.actualUser?.house_id ?? 0);
      if (hid > 0) {
        const endR = addDaysYmd(todayStr, 90);
        this.reservationsService
          .getReservations({ house_id: hid, start_date: todayStr, end_date: endR, limit: 20 })
          .subscribe({
            next: (res: any) => {
              const list = res?.data && Array.isArray(res.data) ? res.data : [];
              const sorted = [...list].sort((a: any, b: any) =>
                String(a.reservation_date ?? '').localeCompare(String(b.reservation_date ?? ''))
              );
              this.neighborUpcomingReservations.set(sorted.slice(0, 8));
            },
            error: () => {
              this.neighborUpcomingReservations.set([]);
            },
          });
      } else {
        this.neighborUpcomingReservations.set([]);
      }
    }

    this.reloadTodayMetrics(todayStr);

    if (this.isStaffView || this.isNeighborView) {
      this.loadingPool.set(true);
      this.entranceService.getAllAccessPoints().subscribe({
        next: (pts: any) => {
          const arr = Array.isArray(pts) ? pts : [];
          const byPoolName = arr.find(
            (p: any) => Number(p?.controla_aforo) === 1 && /piscina/i.test(String(p?.name ?? ''))
          );
          const anyAforo = arr.find((p: any) => Number(p?.controla_aforo) === 1);
          const pool = byPoolName || anyAforo || null;
          if (pool) {
            const cur = Number(pool.current_capacity ?? 0);
            const maxRaw = pool.max_capacity;
            const max = maxRaw != null && maxRaw !== '' ? Number(maxRaw) : null;
            this.poolOccupancy.set({
              name: String(pool.name ?? 'Piscina'),
              current: cur,
              max,
              percent: max != null && max > 0 ? Math.min(100, Math.round((cur / max) * 100)) : null,
            });
          } else {
            this.poolOccupancy.set(null);
          }
          this.loadingPool.set(false);
        },
        error: () => {
          this.poolOccupancy.set(null);
          this.loadingPool.set(false);
        },
      });
    } else {
      this.poolOccupancy.set(null);
      this.loadingPool.set(false);
    }

    const endDate = new Date(today);
    endDate.setDate(endDate.getDate() + 30);
    const endStr =
      endDate.getFullYear() +
      '-' +
      String(endDate.getMonth() + 1).padStart(2, '0') +
      '-' +
      String(endDate.getDate()).padStart(2, '0');
    if (this.isStaffView && this.auth.canAccessReservationsPage()) {
      this.reservationsService.getByDateRange(todayStr, endStr).subscribe({
        next: (list: any[]) => {
          const sorted = [...(list || [])].sort((a: any, b: any) =>
            String(a.reservation_date ?? '').localeCompare(String(b.reservation_date ?? ''))
          );
          this.upcomingReservations.set(sorted.slice(0, 6));
        },
      });
    }
  }

  private loadRegistrationSummary(): void {
    if (!this.showRegistrationStats) {
      return;
    }
    this.loadingSummary.set(true);
    this.api.getRaw('api/v1/catalog/dashboard-summary').subscribe({
      next: (res: any) => {
        const d = res?.data ?? res;
        this.usersCount.set(d?.users_count ?? null);
        this.housesCount.set(d?.houses_total ?? null);
        this.registeredHousesCount.set(d?.houses_registered ?? null);
        this.registeredVehiclesCount.set(d?.vehicles_count ?? null);
        this.petsCount.set(d?.pets_count ?? null);
        this.loadingSummary.set(false);
      },
      error: () => {
        this.loadingSummary.set(false);
        this.usersCount.set(null);
        this.housesCount.set(null);
        this.registeredHousesCount.set(null);
        this.registeredVehiclesCount.set(null);
        this.petsCount.set(null);
      },
    });
  }

  private loadStaffMonthBirthdays(mm: string): void {
    this.loadingStaffBirthdays.set(true);
    this.userService.getPersons({ fecha_cumple: `-${mm}-` }).subscribe({
      next: (res: any) => {
        const raw = res?.data && Array.isArray(res.data) ? res.data : Array.isArray(res) ? res : [];
        const sorted = [...raw].sort((a: any, b: any) =>
          String(a.birth_date ?? '').localeCompare(String(b.birth_date ?? ''))
        );
        this.staffBirthdaysMonth.set(sorted.slice(0, 48));
        this.loadingStaffBirthdays.set(false);
      },
      error: () => {
        this.loadingStaffBirthdays.set(false);
        this.staffBirthdaysMonth.set([]);
      },
    });
  }

  private loadNeighborWeekBirthdays(todayStr: string): void {
    this.loadingNeighborBirthdays.set(true);
    const mon = mondayOfWeekYmd(todayStr);
    const yYesterday = addDaysYmd(todayStr, -1);
    const yTomorrow = addDaysYmd(todayStr, 1);
    const dowShort = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
    const reqs: Observable<any>[] = [];
    const meta: { ymd: string; label: string }[] = [];
    for (let i = 0; i < 7; i++) {
      const ymd = addDaysYmd(mon, i);
      const mmdd = `${ymd.slice(5, 7)}-${ymd.slice(8, 10)}`;
      let label = dowShort[i] ?? '';
      if (ymd === todayStr) {
        label = 'Hoy';
      } else if (ymd === yYesterday) {
        label = 'Ayer';
      } else if (ymd === yTomorrow) {
        label = 'Mañana';
      }
      meta.push({ ymd, label });
      reqs.push(
        this.userService.getPersonsByBirthday(mmdd).pipe(
          map((r: any) => {
            const raw = r?.data && Array.isArray(r.data) ? r.data : Array.isArray(r) ? r : [];
            return raw.map((p: any) => ({ ...p, dayLabel: label, sortYmd: ymd }));
          }),
          catchError(() => of([]))
        )
      );
    }
    forkJoin(reqs).subscribe({
      next: (arrays: any[][]) => {
        const merged = ([] as any[]).concat(...arrays);
        merged.sort((a, b) => String(a.sortYmd).localeCompare(String(b.sortYmd)));
        this.neighborWeekBirthdays.set(merged.slice(0, 32));
        this.loadingNeighborBirthdays.set(false);
      },
      error: () => {
        this.loadingNeighborBirthdays.set(false);
        this.neighborWeekBirthdays.set([]);
      },
    });
  }

  private loadStaffAlerts(todayStr: string): void {
    this.reloadDayTrendAndAlerts(todayStr);
  }

  /** Un solo fetch de ~14 días: tendencia diaria + alertas (últimos 7). */
  private reloadDayTrendAndAlerts(todayStr?: string): void {
    if (!this.isStaffView) {
      return;
    }
    const end = this.dayTrendEnd || todayStr || todayYmdInAppTimeZone();
    const start = this.dayTrendStart || addDaysYmd(end, -13);
    if (!start || !end || start > end) {
      this.toastr.warning('Indica un rango de fechas válido (desde ≤ hasta).');
      return;
    }
    this.loadingDayTrend.set(true);
    this.accessLogService
      .getHistoryByRange(start, end, this.staffHistoryAccessPointParam(), { limit: 500, offset: 0 })
      .subscribe({
        next: (raw: unknown) => {
          const list = this.unwrapHistoryRows(raw);
          const ingreso = list.filter((r: any) => this.rowIsIngressMovement(r));

          const byDay = new Map<string, number>();
          for (const r of ingreso) {
            const ds = String(r?.date_entry ?? r?.created_at ?? '').slice(0, 10);
            if (/^\d{4}-\d{2}-\d{2}$/.test(ds)) {
              byDay.set(ds, (byDay.get(ds) || 0) + 1);
            }
          }
          const keys = [...byDay.keys()].sort();
          const max = Math.max(1, ...keys.map((k) => byDay.get(k) || 0));
          this.chartIngresosPorDia.set(keys.map((k) => {
            const c = byDay.get(k) || 0;
            return { label: k, count: c, value: Math.round((c / max) * 100) };
          }));
          this.loadingDayTrend.set(false);

          const alertFrom = addDaysYmd(end, -7);
          const rows = list.filter((r: any) => {
            const ds = String(r?.date_entry ?? r?.created_at ?? '').slice(0, 10);
            return (
              String(r?.movement_type ?? '').toUpperCase() === 'INGRESO' &&
              ds >= alertFrom &&
              String(r?.type ?? '').toUpperCase() === 'PERSONA' &&
              this.isAlertIngressObs(r?.obs)
            );
          });
          rows.sort((a: any, b: any) => {
            const ta = new Date(String(a?.date_entry ?? 0)).getTime();
            const tb = new Date(String(b?.date_entry ?? 0)).getTime();
            return tb - ta;
          });
          this.activeAlerts.set(rows.slice(0, 5).map((r: any) => ({
            name: r.name,
            doc_number: r.doc_number,
            status: r.obs,
            at: r.date_entry,
          })));
        },
        error: () => {
          this.loadingDayTrend.set(false);
          this.chartIngresosPorDia.set([]);
          this.activeAlerts.set([]);
        },
      });
  }

  /**
   * Solo ingresos con estado de validación / observación explícitamente de riesgo.
   * Evita tratar como alerta textos libres o estados permitidos (p. ej. notas de cumpleaños).
   */
  private isAlertIngressObs(obs: unknown): boolean {
    const raw = String(obs ?? '').trim();
    if (!raw || raw === '—' || raw === '-') {
      return false;
    }
    const u = raw.toUpperCase();
    const risk = [
      'DENEGADO',
      'OBSERVADO',
      'RESTRINGIDO',
      'RECHAZADO',
      'NO PERMITIDO',
      'NO AUTORIZADO',
      'BLOQUEADO',
    ];
    return risk.some((k) => u === k || u.startsWith(k + ' ') || u.startsWith(k + ':') || u.includes(' ' + k));
  }

  /** INGRESO/EGRESO viene en `movement_type` (columna al.type en BD). */
  private rowIsIngressMovement(r: any): boolean {
    const m = String(r?.movement_type ?? r?.MOVEMENT_TYPE ?? '').trim().toUpperCase();
    return m === 'INGRESO' && (hasEffectiveEntry(r) || parseAccessLogScanStatus(r) !== 'DENEGADO');
  }

  private isRowFromToday(row: any, todayStr: string): boolean {
    const ds = String(row?.date_entry ?? row?.created_at ?? '').slice(0, 10);
    return ds === todayStr;
  }

  private countExitsToday(rows: any[]): number {
    let count = 0;
    for (const r of rows) {
      if (String(r?.movement_type ?? '').toUpperCase() === 'EGRESO') {
        count++;
        continue;
      }
      const exit = r?.date_exit;
      if (exit != null && exit !== '') {
        count++;
      }
    }
    return count;
  }

  private computeAvgPermanenceClosedToday(rows: any[], todayStr: string): number | null {
    const mins: number[] = [];
    for (const r of rows) {
      if (!this.isRowFromToday(r, todayStr)) {
        continue;
      }
      const exit = r?.date_exit;
      if (exit == null || exit === '') {
        continue;
      }
      const entry = new Date(String(r?.date_entry ?? ''));
      const exitDt = new Date(String(exit));
      if (Number.isNaN(entry.getTime()) || Number.isNaN(exitDt.getTime())) {
        continue;
      }
      mins.push(Math.max(0, Math.round((exitDt.getTime() - entry.getTime()) / 60000)));
    }
    if (!mins.length) {
      return null;
    }
    return Math.round(mins.reduce((a, b) => a + b, 0) / mins.length);
  }

  private isNeighborVisitRow(r: any): boolean {
    if (!this.rowIsIngressMovement(r)) {
      return false;
    }
    const id = Number(r?.id ?? 0);
    if (id < 0) {
      return true;
    }
    const pc = String(r?.person_category ?? '').toUpperCase();
    return pc === 'INVITADO' || pc === 'VISITA_TEMPORAL' || pc === 'VISITA_EXTERNA';
  }

  private buildDistributionFromRows(ingreso: any[]): void {
    let residentes = 0;
    let inquilinos = 0;
    let visitas = 0;
    let externas = 0;
    for (const r of ingreso) {
      if (!this.rowIsIngressMovement(r)) {
        continue;
      }
      const id = Number(r?.id ?? 0);
      const pc = String(r?.person_category ?? '').toUpperCase();
      if (id < 0 || pc === 'VISITA_EXTERNA') {
        externas++;
        continue;
      }
      if (String(r?.type ?? '').toUpperCase() !== 'PERSONA') {
        continue;
      }
      if (pc === 'INQUILINO') {
        inquilinos++;
        continue;
      }
      if (pc === 'INVITADO' || pc === 'VISITA_TEMPORAL') {
        visitas++;
        continue;
      }
      residentes++;
    }
    const total = residentes + inquilinos + visitas + externas;
    const pct = (n: number) => (total ? Math.round((n / total) * 100) : 0);
    this.distributionVisitors.set([
      {
        label: 'Residentes / propietarios',
        count: residentes,
        percent: pct(residentes),
        colorClass: 'bg-emerald-500',
      },
      {
        label: 'Inquilinos',
        count: inquilinos,
        percent: pct(inquilinos),
        colorClass: 'bg-sky-500',
      },
      {
        label: 'Visitas',
        count: visitas,
        percent: pct(visitas),
        colorClass: 'bg-amber-500',
      },
      {
        label: 'Visitas externas',
        count: externas,
        percent: pct(externas),
        colorClass: 'bg-violet-500',
      },
    ]);
  }

  private hourFromHistoryRow(r: any): number {
    const he = String(r?.hour_entrance ?? r?.HOUR_ENTRANCE ?? '').trim();
    const m1 = he.match(/^(\d{1,2})/);
    if (m1) {
      return Math.min(23, Math.max(0, parseInt(m1[1], 10)));
    }
    const s = String(r?.date_entry ?? r?.created_at ?? r?.DATE_ENTRY ?? '').trim();
    const m2 = s.match(/(?:T|\s)(\d{1,2}):(\d{2})(?::(\d{2}))?/);
    if (m2) {
      return Math.min(23, Math.max(0, parseInt(m2[1], 10)));
    }
    const d = new Date(s);
    return isNaN(d.getTime()) ? 0 : d.getHours();
  }

  private applyHourBucketsFromRows(ingreso: any[]): void {
    const buckets = new Array(24).fill(0);
    for (const r of ingreso) {
      const h = this.hourFromHistoryRow(r);
      if (h >= 0 && h < 24) {
        buckets[h]++;
      }
    }
    this.ingresosHoraTotalCount.set(buckets.reduce((a, b) => a + b, 0));
    const max = Math.max(...buckets, 1);
    this.chartIngresosPorHora.set(buckets.map((c, h) => ({
      label: `${h}h`,
      count: c,
      value: max > 0 ? Math.round((c / max) * 100) : 0,
    })));
    this.loadingHourChart.set(false);
  }

  reloadHourIngresos(): void {
    if (!this.isStaffView) {
      return;
    }
    const todayStr = todayYmdInAppTimeZone();
    if (this.hourChartPreset() === 'today') {
      this.reloadTodayMetrics(todayStr);
      return;
    }
    let start: string;
    let end: string;
    if (this.hourChartPreset() === 'yesterday') {
      start = end = addDaysYmd(todayStr, -1);
    } else {
      start = mondayOfWeekYmd(todayStr);
      end = todayStr;
    }
    this.loadingHourChart.set(true);
    this.accessLogService
      .getHistoryByRange(start, end, this.staffHistoryAccessPointParam(), { limit: 500, offset: 0 })
      .subscribe({
        next: (raw: unknown) => {
          const list = this.unwrapHistoryRows(raw).filter((r: any) => this.rowIsIngressMovement(r));
          this.applyHourBucketsFromRows(list);
        },
        error: () => {
          this.loadingHourChart.set(false);
          this.chartIngresosPorHora.set([]);
          this.ingresosHoraTotalCount.set(0);
        },
      });
  }

  reloadDayTrend(): void {
    this.reloadDayTrendAndAlerts();
  }

  onNeighborPhotoSelected(file: File): void {
    void this.uploadNeighborProfilePhoto(file);
  }

  private async uploadNeighborProfilePhoto(file: File): Promise<void> {
    if (!file?.type.startsWith('image/')) {
      this.toastr.warning('Seleccione una imagen (JPG, PNG o GIF).');
      return;
    }

    this.compressingNeighborPhoto.set(true);
    let ready = file;
    try {
      ready = await compressImageFile(file, MOBILE_PHOTO_COMPRESS);
    } catch {
      this.toastr.warning('No se pudo optimizar la foto; se usará el original.');
    }
    this.compressingNeighborPhoto.set(false);
    this.uploadingNeighborPhoto.set(true);
    this.api.uploadProfilePhoto(ready, { skipCompress: true }).subscribe({
      next: (res: any) => {
        this.uploadingNeighborPhoto.set(false);
        const user = res?.data;
        if (user) {
          this.auth.updateCurrentUser(user);
          this.actualUser = user;
          this.toastr.success('Foto de perfil actualizada.');
          this.closeProfilePhotoPicker();
        }
      },
      error: () => {
        this.uploadingNeighborPhoto.set(false);
      },
    });
  }

  triggerNeighborPhotoInput(): void {
    this.showProfilePhotoPicker.set(true);
  }

  closeProfilePhotoPicker(): void {
    this.showProfilePhotoPicker.set(false);
  }

  isProfilePhotoBusy(): boolean {
    return this.compressingNeighborPhoto() || this.uploadingNeighborPhoto();
  }

  onStaffLogsQuery(value: string): void {
    this.staffLogsQuery.set(value);
  }

  onNeighborLogsQuery(value: string): void {
    this.neighborLogsQuery.set(value);
  }

  pickStaffAccessPoint(value: number | null): void {
    this.staffAccessPointId.set(value);
    this.onStaffAccessPointFilterChange();
  }

  pickHourPreset(value: string): void {
    if (value !== 'today' && value !== 'yesterday' && value !== 'week') {
      return;
    }
    this.hourChartPreset.set(value);
    this.reloadHourIngresos();
  }

  formatLogTime(row: DashLogRow): string {
    const hour = String(row.hour_entrance ?? '').trim();
    if (hour) {
      return hour;
    }
    const raw = row.date_entry ?? row.created_at;
    if (!raw) {
      return '—';
    }
    const parsed = new Date(String(raw));
    if (Number.isNaN(parsed.getTime())) {
      return '—';
    }
    return parsed.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' });
  }

  private filterLogs(rows: DashLogRow[], query: string): DashLogRow[] {
    const q = query.trim().toLowerCase();
    if (!q) {
      return rows;
    }
    return rows.filter((row) =>
      [row.name, row.access_point_name, row.type, row.obs, row.hour_entrance, row.date_entry]
        .some((value) => String(value ?? '').toLowerCase().includes(q))
    );
  }

  ngOnInit() {

    const user = this.auth.getUser();
    if (user && this.auth.sessionUserId() > 0) {
      this.actualUser = user;
      this.isAdmin = (this.actualUser?.role_system || '').toUpperCase() === 'ADMINISTRADOR';
      if (this.isStaffView) {
        this.loadStaffAccessPointOptions();
      }
      this.loadDashboardData();
      if (this.showRegistrationStats) {
        this.loadRegistrationSummary();
      }
      this.realtimeSub = this.realtime.onAccessChanged(this.staffAccessPointId).subscribe(() => {
        this.reloadTodayMetrics(todayYmdInAppTimeZone(), true);
      });
    } else {
      // Sesión incompleta: cerrar sesión (si solo se navega a /login, el login ve la sesión y vuelve aquí en bucle).
      this.auth.logout();
    }
  }

  ngOnDestroy(): void {
    this.realtimeSub?.unsubscribe();
    this.realtimeSub = null;
  }

}
