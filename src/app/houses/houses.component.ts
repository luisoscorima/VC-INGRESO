import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCheck, lucideDownload, lucidePencil, lucidePlus, lucideX } from '@ng-icons/lucide';
import { flexRenderComponent } from '@tanstack/angular-table';
import { AuthService } from '../auth.service';
import { EntranceService } from '../entrance.service';
import { House } from '../house';
import { NavPermissionService } from '../nav-permission.service';
import {
  LABEL_STATUS_SYSTEM,
  isRegistroActivo as checkRegistroActivo,
  toggleRegistroValue,
} from '../shared/entity-status';
import {
  DataTableComponent,
  TableActionsDirective,
  TableFiltersDirective,
  TableMetaDirective,
} from '../ui/data-table.component';
import { FormSheetComponent } from '../ui/form-sheet.component';
import { PageShellComponent } from '../ui/page-shell.component';
import { SpartanSharedModule } from '../ui/spartan-shared.module';
import { createAppColumnHelper, injectAppTable, injectTableCellContext } from '../ui/table/app-table';
import { ToastService as ToastrService } from '../ui/toast.service';

const helper = createAppColumnHelper<House>();

@Component({
  selector: 'app-house-registered-cell',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (registered()) {
      <span class="inline-flex text-emerald-600 dark:text-emerald-400" title="Registrada" aria-label="Sí">
        <ng-icon name="lucideCheck" size="1.25rem" />
      </span>
    } @else {
      <span class="inline-flex text-destructive" title="Sin propietario" aria-label="No">
        <ng-icon name="lucideX" size="1.25rem" />
      </span>
    }
  `,
  imports: [NgIcon],
  providers: [provideIcons({ lucideCheck, lucideX })],
})
export class HouseRegisteredCell {
  private readonly cell = injectTableCellContext<unknown, House>();
  readonly registered = computed(() => {
    const v = this.cell().row.original.owner_registered as unknown;
    return v === true || v === 1 || v === '1';
  });
}

@Component({
  selector: 'app-house-status-cell',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <label
      class="inline-flex min-h-11 items-center gap-2"
      [class.opacity-50]="!canManage()"
      [class.pointer-events-none]="!canManage()"
    >
      <input
        type="checkbox"
        class="sr-only peer"
        [checked]="active()"
        [disabled]="!canManage()"
        (change)="toggle()"
      />
      <div
        class="relative h-6 w-11 rounded-full bg-muted peer-checked:bg-primary after:absolute after:start-[2px] after:top-[2px] after:h-5 after:w-5 after:rounded-full after:border after:bg-background after:transition-all peer-checked:after:translate-x-full"
      ></div>
      <span class="text-xs font-medium">{{ active() ? 'ACTIVO' : 'INACTIVO' }}</span>
    </label>
  `,
})
export class HouseStatusCell {
  private readonly cell = injectTableCellContext<unknown, House>();
  private readonly host = inject(HousesComponent);
  readonly active = computed(() => checkRegistroActivo(this.cell().row.original.status_system));
  readonly canManage = computed(() => this.host.canManageHousesCrud());

  toggle(): void {
    this.host.toggleHouseRegistro(this.cell().row.original);
  }
}

@Component({
  selector: 'app-house-actions-cell',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgIcon, SpartanSharedModule],
  providers: [provideIcons({ lucidePencil })],
  template: `
    @if (canManage()) {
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
    }
  `,
})
export class HouseActionsCell {
  private readonly cell = injectTableCellContext<unknown, House>();
  private readonly host = inject(HousesComponent);
  readonly canManage = computed(() => this.host.canManageHousesCrud());

  edit(): void {
    this.host.editHouse(this.cell().row.original);
  }
}

@Component({
  selector: 'app-houses',
  templateUrl: './houses.component.html',
  styleUrls: ['./houses.component.css'],
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    FormsModule,
    NgIcon,
    PageShellComponent,
    FormSheetComponent,
    DataTableComponent,
    TableFiltersDirective,
    TableActionsDirective,
    SpartanSharedModule,
  ],
  providers: [provideIcons({ lucidePlus, lucideDownload })],
})
export class HousesComponent implements OnInit {
  private readonly entranceService = inject(EntranceService);
  private readonly toastr = inject(ToastrService);
  private readonly auth = inject(AuthService);
  private readonly navPerm = inject(NavPermissionService);

  readonly houses = signal<House[]>([]);
  readonly searchTerm = signal('');
  readonly selectedBlock = signal('');
  readonly selectedLot = signal('');
  readonly selectedRegistered = signal<'' | 'yes' | 'no'>('');
  readonly pagination = signal({ pageIndex: 0, pageSize: 10 });
  readonly sorting = signal<{ id: string; desc: boolean }[]>([]);

  readonly showNewModal = signal(false);
  readonly showEditModal = signal(false);
  houseToAdd: House = new House('', 0, null, '', 0);
  houseToEdit: House = new House('', 0, null, '', 0);

  readonly labelStatusSystem = LABEL_STATUS_SYSTEM;

  readonly canManageHousesCrud = computed(() => this.navPerm.canManage('houses'));

  readonly uniqueBlocks = computed(() =>
    [...new Set(this.houses().map((h) => h.block_house.toString()))].sort()
  );

  readonly uniqueLots = computed(() => {
    const block = this.selectedBlock();
    const source = block
      ? this.houses().filter((h) => h.block_house.toString() === block)
      : this.houses();
    return [...new Set(source.map((h) => h.lot.toString()))].sort(
      (a, b) => parseInt(a, 10) - parseInt(b, 10)
    );
  });

  readonly filteredHouses = computed(() => {
    const search = this.searchTerm().trim().toLowerCase();
    const block = this.selectedBlock();
    const lot = this.selectedLot();
    const registered = this.selectedRegistered();
    return this.houses().filter((h) => {
      const matchesSearch =
        !search ||
        h.block_house.toString().toLowerCase().includes(search) ||
        h.lot.toString().toLowerCase().includes(search) ||
        (h.apartment && h.apartment.toLowerCase().includes(search));
      const matchesBlock = !block || h.block_house.toString() === block;
      const matchesLot = !lot || h.lot.toString() === lot;
      const reg = this.isOwnerRegistered(h);
      const matchesRegistered =
        !registered ||
        (registered === 'yes' && reg) ||
        (registered === 'no' && !reg);
      return matchesSearch && matchesBlock && matchesLot && matchesRegistered;
    });
  });

  readonly filteredRegisteredCount = computed(
    () => this.filteredHouses().filter((h) => this.isOwnerRegistered(h)).length
  );

  private readonly columns = helper.columns([
    helper.accessor('block_house', { header: 'Manzana', enableSorting: true }),
    helper.accessor('lot', { header: 'Lote', enableSorting: true }),
    helper.accessor((row) => row.apartment || '—', {
      id: 'apartment',
      header: 'Departamento',
      enableSorting: true,
    }),
    helper.display({
      id: 'status',
      header: LABEL_STATUS_SYSTEM,
      cell: () => flexRenderComponent(HouseStatusCell),
    }),
    helper.display({
      id: 'registered',
      header: 'Registrada',
      cell: () => flexRenderComponent(HouseRegisteredCell),
    }),
    helper.display({
      id: 'actions',
      header: 'Acciones',
      cell: () => flexRenderComponent(HouseActionsCell),
      enableSorting: false,
    }),
  ]);

  readonly table = injectAppTable(() => ({
    columns: this.columns,
    data: this.filteredHouses(),
    getRowId: (row) =>
      String(row.house_id ?? `${row.block_house}-${row.lot}-${row.apartment ?? ''}`),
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

  reload(): void {
    this.entranceService.getAllHouses().subscribe((res: unknown) => {
      const list = Array.isArray(res)
        ? res
        : ((res as { data?: House[] })?.data ?? []);
      this.houses.set(list as House[]);
    });
  }

  onSearchChange(value: string): void {
    this.searchTerm.set(value);
    this.pagination.update((p) => ({ ...p, pageIndex: 0 }));
  }

  onBlockChange(value: string): void {
    this.selectedBlock.set(value);
    this.selectedLot.set('');
    this.pagination.update((p) => ({ ...p, pageIndex: 0 }));
  }

  onLotChange(value: string): void {
    this.selectedLot.set(value);
    this.pagination.update((p) => ({ ...p, pageIndex: 0 }));
  }

  onRegisteredChange(value: '' | 'yes' | 'no'): void {
    this.selectedRegistered.set(value);
    this.pagination.update((p) => ({ ...p, pageIndex: 0 }));
  }

  newHouse(): void {
    this.houseToAdd = new House('', 0, null, 'ACTIVO', 0);
    this.showNewModal.set(true);
  }

  editHouse(house: House): void {
    this.houseToEdit = { ...house, status_system: house.status_system || 'ACTIVO' };
    this.showEditModal.set(true);
  }

  closeHouseModals(): void {
    this.showNewModal.set(false);
    this.showEditModal.set(false);
  }

  saveNewHouse(): void {
    if (!this.houseToAdd.block_house || !this.houseToAdd.lot) {
      this.toastr.error('Los campos obligatorios no pueden estar vacíos');
      return;
    }
    this.houseToAdd.status_system = this.houseToAdd.status_system || 'ACTIVO';
    this.entranceService.addHouse(this.houseToAdd).subscribe({
      next: (res: { success?: boolean; message?: string }) => {
        if (res.success) {
          this.toastr.success(res.message ?? 'Guardado');
          this.handleSuccess();
        } else {
          this.toastr.error(res.message ?? 'Error');
        }
      },
      error: () => this.toastr.error('Error al guardar la casa'),
    });
  }

  saveEditHouse(): void {
    if (!this.houseToEdit.block_house || !this.houseToEdit.lot) {
      this.toastr.error('Los campos obligatorios no pueden estar vacíos');
      return;
    }
    this.entranceService.updateHouse(this.houseToEdit).subscribe({
      next: (res: { success?: boolean; message?: string }) => {
        if (res.success) {
          this.toastr.success(res.message ?? 'Actualizado');
          this.handleSuccess();
        } else {
          this.toastr.error(res.message ?? 'Error');
        }
      },
      error: () => this.toastr.error('Error al actualizar la casa'),
    });
  }

  private handleSuccess(): void {
    this.clean();
    this.closeHouseModals();
    this.reload();
  }

  isOwnerRegistered(h: House): boolean {
    const v = h.owner_registered as unknown;
    return v === true || v === 1 || v === '1';
  }

  async exportHousesExcel(): Promise<void> {
    const rows = this.filteredHouses().map((h) => ({
      Manzana: h.block_house,
      Lote: h.lot,
      Departamento: h.apartment ?? '',
      [LABEL_STATUS_SYSTEM]: (h.status_system || 'ACTIVO').toString().toUpperCase(),
      'Tipo vivienda': h.house_type ?? '',
      Registrada: this.isOwnerRegistered(h) ? 'Sí' : 'No',
    }));
    if (rows.length === 0) {
      this.toastr.warning('No hay viviendas para exportar con el filtro actual');
      return;
    }
    const XLSX = await import('xlsx');
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Viviendas');
    const stamp = new Date()
      .toISOString()
      .slice(0, 19)
      .replace(/[-:]/g, '')
      .replace(/T/g, '')
      .slice(0, 14);
    XLSX.writeFile(wb, `viviendas_${stamp}.xlsx`);
  }

  clean(): void {
    this.houseToAdd = new House('', 0, null, '', 0);
    this.houseToEdit = new House('', 0, null, '', 0);
  }

  isRegistroActivo(value: string | null | undefined): boolean {
    return checkRegistroActivo(value);
  }

  onRegistroToggleModel(target: { status_system?: string }, active: boolean): void {
    target.status_system = active ? 'ACTIVO' : 'INACTIVO';
  }

  toggleHouseRegistro(h: House): void {
    if (!this.canManageHousesCrud()) return;
    const prev = h.status_system || 'ACTIVO';
    const next = toggleRegistroValue(prev);
    h.status_system = next;
    this.houses.update((list) => [...list]);
    this.entranceService.updateHouse(h).subscribe({
      next: (res: { success?: boolean }) => {
        if (res?.success !== false) {
          this.toastr.success(`${LABEL_STATUS_SYSTEM}: ${next}`);
        } else {
          h.status_system = prev;
          this.houses.update((list) => [...list]);
          this.toastr.error('Error al actualizar el estado del registro');
        }
      },
      error: () => {
        h.status_system = prev;
        this.houses.update((list) => [...list]);
        this.toastr.error('Error al actualizar el estado del registro');
      },
    });
  }
}
