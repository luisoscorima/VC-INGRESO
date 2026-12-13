import { PhotoSourcePickerComponent } from '../shared/photo-source-picker/photo-source-picker.component';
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
import { ActivatedRoute } from '@angular/router';
import { flexRenderComponent } from '@tanstack/angular-table';
import { Vehicle } from '../vehicle';
import { House } from '../house';
import { EntranceService } from '../entrance.service';
import {
  ExternalVehicle,
  EXTERNAL_VISIT_DURATION_OPTIONS,
  EXTERNAL_VISIT_MAX_PHOTOS,
  EXTERNAL_VISIT_TYPE_VALUES,
  ExternalVisitCatalogAssignment,
  buildExternalVisitLookupQuery,
  normalizeExternalVisitPhotoUrls,
  syncExternalVisitPhotoFields,
} from '../externalVehicle';
import { ToastService as ToastrService } from '../ui/toast.service';
import { ApiService } from '../api.service';
import { NavPermissionService } from '../nav-permission.service';
import { ExpandableRowId, isExpandableRowOpen, toggleExpandableRow } from '../shared/expandable-row';
import { PublicRegistrationService } from '../public-registration/public-registration.service';
import {
  VEHICLE_TYPE_VALUES,
  vehicleTypeRequiresLicensePlate,
  vehicleTypeRequiresVehiclePhoto,
} from '../vehicle-types';
import {
  PERUVIAN_LICENSE_PLATE_ERROR,
  isValidPeruvianLicensePlate,
  normalizePeruvianLicensePlate,
} from '../shared/license-plate';
import {
  IDENTITY_DOCUMENT_TYPES,
  canLookupReniec,
  identityDocumentError,
  isValidIdentityDocument,
  normalizeIdentityDocument,
} from '../shared/identity-document';
import { compressImageFile, MOBILE_PHOTO_COMPRESS } from '../shared/compress-image';
import { UsersService } from '../users.service';
import {
  LABEL_STATUS_SYSTEM,
  LABEL_STATUS_VALIDATED,
  STATUS_VALIDATED,
  isRegistroActivo as checkRegistroActivo,
  toggleRegistroValue,
} from '../shared/entity-status';
import {
  DataTableComponent,
  TableActionsDirective,
  TableFiltersDirective,
} from '../ui/data-table.component';
import { PageShellComponent } from '../ui/page-shell.component';
import { FormSheetComponent } from '../ui/form-sheet.component';
import { createAppColumnHelper, injectAppTable, injectTableCellContext } from '../ui/table/app-table';

type VehiclesPageSection = 'residents' | 'external';

const residentHelper = createAppColumnHelper<Vehicle>();
const externalHelper = createAppColumnHelper<ExternalVehicle>();

import { PhotoPreviewService } from '../ui/photo-preview.service';
@Component({
  selector: 'app-vehicle-photo-cell',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgIcon, SpartanSharedModule],
  template: `
    @if (photo()) {
      <button type="button" class="block size-11 overflow-hidden rounded-full border border-border focus:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label="Ver foto" (click)="$event.stopPropagation(); preview.open(photo())">
        <img [src]="photo()" alt="" class="h-full w-full object-cover" />
      </button>
    } @else {
      <div class="flex h-10 w-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <ng-icon [name]="icon()" size="1.15rem" />
      </div>
    }
  `,
})
export class VehiclePhotoCell {
  readonly preview = inject(PhotoPreviewService);
  private readonly cell = injectTableCellContext<unknown, Vehicle>();
  private readonly host = inject(VehiclesComponent);
  readonly photo = computed(() => {
    const url = this.cell().row.original.photo_url;
    return url ? this.host.getPhotoUrl(url) : '';
  });
  readonly icon = computed(() => this.host.getVehicleIcon(this.cell().row.original.type_vehicle));
}

@Component({
  selector: 'app-vehicle-status-cell',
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
export class VehicleStatusCell {
  private readonly cell = injectTableCellContext<unknown, Vehicle>();
  private readonly host = inject(VehiclesComponent);
  readonly active = computed(() => checkRegistroActivo(this.cell().row.original.status_system));
  readonly canManage = computed(() => this.host.canManageVehiclesCrud());

  toggle(): void {
    this.host.toggleVehicleRegistro(this.cell().row.original);
  }
}

@Component({
  selector: 'app-vehicle-actions-cell',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgIcon, SpartanSharedModule],
  template: `
    <div class="inline-flex items-center gap-1">
      @if (hasPhoto()) {
        <button
          hlmBtn
          variant="ghost"
          size="icon"
          type="button"
          class="h-11 w-11"
          aria-label="Ver foto"
          (click)="view()"
        >
          <ng-icon name="lucideEye" size="1.1rem" />
        </button>
      }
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
    </div>
  `,
})
export class VehicleActionsCell {
  private readonly cell = injectTableCellContext<unknown, Vehicle>();
  private readonly host = inject(VehiclesComponent);
  readonly hasPhoto = computed(() => !!this.cell().row.original.photo_url);
  readonly canManage = computed(() => this.host.canManageVehiclesCrud());

  view(): void {
    this.host.openViewPhoto(this.cell().row.original);
  }

  edit(): void {
    this.host.editVehicle(this.cell().row.original);
  }
}

@Component({
  selector: 'app-external-photo-cell',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgIcon, SpartanSharedModule],
  template: `
    @if (photo()) {
      <button type="button" class="block size-11 overflow-hidden rounded-full border border-border focus:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label="Ver foto" (click)="$event.stopPropagation(); preview.open(photo())">
        <img [src]="photo()" alt="" class="h-full w-full object-cover" />
      </button>
    } @else {
      <div class="flex h-10 w-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <ng-icon [name]="icon()" size="1.15rem" />
      </div>
    }
  `,
})
export class ExternalPhotoCell {
  readonly preview = inject(PhotoPreviewService);
  private readonly cell = injectTableCellContext<unknown, ExternalVehicle>();
  private readonly host = inject(VehiclesComponent);
  readonly photo = computed(() => {
    const url = this.cell().row.original.photo_url;
    return url ? this.host.getPhotoUrl(url) : '';
  });
  readonly icon = computed(() => this.host.getExternalVehicleIcon(this.cell().row.original.temp_visit_type));
}

@Component({
  selector: 'app-external-status-cell',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <label
      class="inline-flex min-h-11 items-center gap-2"
      [class.opacity-50]="!canEdit()"
      [class.pointer-events-none]="!canEdit()"
    >
      <input
        type="checkbox"
        class="sr-only peer"
        [checked]="active()"
        [disabled]="!canEdit()"
        (change)="toggle()"
      />
      <div
        class="relative h-6 w-11 rounded-full bg-muted peer-checked:bg-primary after:absolute after:start-[2px] after:top-[2px] after:h-5 after:w-5 after:rounded-full after:border after:bg-background after:transition-all peer-checked:after:translate-x-full"
      ></div>
      <span class="text-xs font-medium">{{ active() ? 'ACTIVO' : 'INACTIVO' }}</span>
    </label>
  `,
})
export class ExternalStatusCell {
  private readonly cell = injectTableCellContext<unknown, ExternalVehicle>();
  private readonly host = inject(VehiclesComponent);
  readonly active = computed(() => checkRegistroActivo(this.cell().row.original.status_system));
  readonly canEdit = computed(() => this.host.canEditExternalVisits());

  toggle(): void {
    this.host.toggleExternalVehicleRegistro(this.cell().row.original);
  }
}

@Component({
  selector: 'app-external-actions-cell',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgIcon, SpartanSharedModule],
  template: `
    <div class="inline-flex items-center gap-1">
      @if (hasPhoto()) {
        <button
          hlmBtn
          variant="ghost"
          size="icon"
          type="button"
          class="h-11 w-11"
          aria-label="Ver foto"
          (click)="view()"
        >
          <ng-icon name="lucideEye" size="1.1rem" />
        </button>
      }
      @if (canEdit()) {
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
    </div>
  `,
})
export class ExternalActionsCell {
  private readonly cell = injectTableCellContext<unknown, ExternalVehicle>();
  private readonly host = inject(VehiclesComponent);
  readonly hasPhoto = computed(() => !!this.cell().row.original.photo_url);
  readonly canEdit = computed(() => this.host.canEditExternalVisits());

  view(): void {
    this.host.openExternalVisitPhoto(this.cell().row.original);
  }

  edit(): void {
    this.host.editExternalVehicle(this.cell().row.original);
  }
}

@Component({
  selector: 'app-external-assignments-cell',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgIcon, SpartanSharedModule],
  template: `
    <button type="button" class="inline-flex min-h-11 items-center gap-2 text-left" (click)="toggle()">
      @if (activeCount() > 0) {
        <span class="inline-flex items-center rounded-md bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200">
          {{ activeCount() }} activa{{ activeCount() === 1 ? '' : 's' }}
        </span>
      } @else if (assignments().length > 0) {
        <span class="text-xs text-muted-foreground">
          {{ assignments().length }} reciente{{ assignments().length === 1 ? '' : 's' }}
        </span>
      } @else {
        <span class="text-xs text-muted-foreground">—</span>
      }
      <ng-icon [name]="open() ? 'lucideChevronUp' : 'lucideChevronDown'" size="1rem" />
    </button>
    @if (open()) {
      <div class="mt-2 min-w-56 text-sm">
        @if (assignments().length === 0) {
          <p class="text-muted-foreground">Sin convocatorias recientes. El perfil está solo en el padrón.</p>
        } @else {
          <ul class="space-y-2">
            @for (a of assignments(); track a.assignment_id) {
              <li class="border-b border-border pb-2 last:border-0 last:pb-0">
                <div class="font-medium">{{ a.house_label || ('Casa #' + a.house_id) }}</div>
                <div class="text-xs text-muted-foreground">{{ a.registered_by_label || '—' }}</div>
                <div class="text-xs text-muted-foreground">
                  Hasta {{ until(a) }}
                  <span
                    class="ml-1 font-medium"
                    [class.text-emerald-700]="!!a.is_active"
                    [class.text-muted-foreground]="!a.is_active"
                  >
                    {{ remaining(a) }}
                  </span>
                </div>
              </li>
            }
          </ul>
        }
      </div>
    }
  `,
})
export class ExternalAssignmentsCell {
  private readonly cell = injectTableCellContext<unknown, ExternalVehicle>();
  private readonly host = inject(VehiclesComponent);
  readonly assignments = computed(() => this.host.getExternalAssignments(this.cell().row.original));
  readonly activeCount = computed(() => this.host.countActiveExternalAssignments(this.cell().row.original));
  readonly open = computed(() => this.host.isExternalRowOpen(this.cell().row.original));

  toggle(): void {
    this.host.toggleExternalRow(this.cell().row.original);
  }

  until(a: ExternalVisitCatalogAssignment): string {
    return this.host.formatExternalAssignmentUntil(a);
  }

  remaining(a: ExternalVisitCatalogAssignment): string {
    return this.host.formatExternalMinutesRemaining(a);
  }
}

@Component({
  selector: 'app-vehicles',
  templateUrl: './vehicles.component.html',
  styleUrls: ['./vehicles.component.css'],
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    NgIcon,
    PageShellComponent,
    DataTableComponent,
    TableFiltersDirective,
    TableActionsDirective,
    SpartanSharedModule,
    FormSheetComponent,
    PhotoSourcePickerComponent,
  ],
})
export class VehiclesComponent implements OnInit {
  private readonly photoPreview = inject(PhotoPreviewService);
  private readonly entranceService = inject(EntranceService);
  private readonly toastr = inject(ToastrService);
  private readonly api = inject(ApiService);
  private readonly publicReg = inject(PublicRegistrationService);
  private readonly navPerm = inject(NavPermissionService);
  private readonly route = inject(ActivatedRoute);
  private readonly usersService = inject(UsersService);

  private readonly permTick = signal(0);
  private routeDefault: VehiclesPageSection = 'residents';

  readonly vehicles = signal<Vehicle[]>([]);
  readonly houses = signal<House[]>([]);
  readonly externalVehicles = signal<ExternalVehicle[]>([]);

  readonly searchTerm = signal('');
  readonly externalSearchTerm = signal('');
  readonly selectedBlock = signal('');
  readonly selectedLot = signal('');
  readonly residentPagination = signal({ pageIndex: 0, pageSize: 10 });
  readonly residentSorting = signal<{ id: string; desc: boolean }[]>([]);
  readonly externalPagination = signal({ pageIndex: 0, pageSize: 10 });
  readonly externalSorting = signal<{ id: string; desc: boolean }[]>([]);
  readonly expandedExternalRowId = signal<ExpandableRowId>(null);

  readonly showNewVehicleModal = signal(false);
  readonly showEditVehicleModal = signal(false);
  readonly showNewExternalVehicleModal = signal(false);
  readonly showEditExternalVehicleModal = signal(false);
  readonly showViewPhotoDialog = signal(false);
  readonly viewPhotoUrl = signal<string | null>(null);
  readonly viewPhotoTitle = signal('');
  readonly currentSection = signal<VehiclesPageSection>('residents');

  readonly uploadingNewVehiclePhoto = signal(false);
  readonly compressingNewVehiclePhoto = signal(false);
  readonly uploadingNewExternalVehiclePhoto = signal(false);
  readonly uploadingEditExternalVehiclePhoto = signal(false);
  readonly compressingNewExternalVehiclePhoto = signal(false);
  readonly compressingEditExternalVehiclePhoto = signal(false);
  readonly lookingUpExternalReniec = signal(false);
  /** Fuerza el repintado del formulario cuando un lookup async muta el modelo. */
  readonly formTick = signal(0);

  vehicleToAdd: Vehicle = new Vehicle('', 'AUTOMOVIL', 0, 'PERMITIDO', '', '', 'PROPIETARIO', '', '', '');
  vehicleToEdit: Vehicle = new Vehicle('', 'AUTOMOVIL', 0, 'PERMITIDO', '', '', 'PROPIETARIO', '', '', '');
  externalVehicleToAdd: ExternalVehicle = new ExternalVehicle('', '', '', '', '', '', '', '');
  externalVehicleToEdit: ExternalVehicle = new ExternalVehicle('', '', '', '', '', '', '', '');
  externalDurationMinutes: number | null = null;
  externalStaffHouseId = 0;

  readonly types: string[] = [...VEHICLE_TYPE_VALUES];
  readonly categories: string[] = ['PROPIETARIO', 'RESIDENTE', 'INVITADO', 'INQUILINO'];
  readonly status: string[] = [...STATUS_VALIDATED];
  readonly labelStatusValidated = LABEL_STATUS_VALIDATED;
  readonly labelStatusSystem = LABEL_STATUS_SYSTEM;
  readonly externalVisitMaxPhotos = EXTERNAL_VISIT_MAX_PHOTOS;
  readonly externalDocumentTypes = IDENTITY_DOCUMENT_TYPES;
  readonly externalDurationOptions = EXTERNAL_VISIT_DURATION_OPTIONS;
  readonly temp_visit_type: string[] = [...EXTERNAL_VISIT_TYPE_VALUES];

  private readonly vehicleTypeIcons: { [key: string]: string } = {
    MOTOCICLETA: 'lucideBike',
    MOTOTAXI: 'lucideBike',
    'MOTO ELECTRICA': 'lucideBike',
    AUTOMOVIL: 'lucideCar',
    CAMIONETA: 'lucideTruck',
    CAMION: 'lucideTruck',
    MINIVAN: 'lucideBus',
    'MINI BUS': 'lucideBus',
    BICICLETA: 'lucideBike',
    FURGONETA: 'lucideTruck',
  };

  private readonly externalVehicleTypeIcons: { [key: string]: string } = {
    TAXI: 'lucideCar',
    COLECTIVO: 'lucideBus',
    MOTOTAXI: 'lucideBike',
    MOTORIZADO: 'lucideBike',
    DELIVERY: 'lucideTruck',
    VISITA: 'lucideUser',
    PROVEEDOR: 'lucideStore',
    MUDANZA: 'lucideLuggage',
  };

  readonly showResidentVehiclesTab = computed(() => {
    this.permTick();
    return this.navPerm.canView('vehicles');
  });

  readonly showStaffExternalVehiclesTab = computed(() => {
    this.permTick();
    return this.navPerm.canView('external_visits');
  });

  readonly canEditExternalVisits = computed(() => {
    this.permTick();
    return this.navPerm.canManage('external_visits');
  });

  readonly canManageVehiclesCrud = computed(() => {
    this.permTick();
    return this.navPerm.canManage('vehicles');
  });

  readonly pageTitle = computed(() =>
    this.currentSection() === 'external' ? 'Visitas externas' : 'Vehiculos'
  );

  readonly pageDescription = computed(() =>
    this.currentSection() === 'external'
      ? 'Padrón global de visitas externas (vecinos y staff), con sus convocatorias a casas.'
      : 'Gestiona los vehículos residentes registrados en el condominio.'
  );

  readonly showResidentVehiclesView = computed(
    () => this.currentSection() === 'residents' && this.showResidentVehiclesTab()
  );

  readonly showExternalVehiclesView = computed(
    () => this.currentSection() === 'external' && this.showStaffExternalVehiclesTab()
  );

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

  readonly filteredVehicles = computed(() => {
    const search = this.searchTerm().trim().toLowerCase();
    const block = this.selectedBlock();
    const lot = this.selectedLot();
    const houses = this.houses();
    if (!search && !block && !lot) {
      return this.vehicles();
    }
    return this.vehicles().filter((v) => {
      const matchesSearch =
        !search ||
        v.type_vehicle.toLowerCase().includes(search) ||
        (v.license_plate ?? '').toString().toLowerCase().includes(search);
      const house = houses.find((h) => h.house_id === v.house_id);
      const blockVal = (house?.block_house ?? '').toString();
      const lotVal = (house?.lot ?? '').toString();
      const matchesBlock = !block || blockVal === block;
      const matchesLot = !lot || lotVal === lot;
      return matchesSearch && matchesBlock && matchesLot;
    });
  });

  readonly filteredExternalVehicles = computed(() => {
    const search = this.externalSearchTerm().trim().toLowerCase();
    if (!search) {
      return this.externalVehicles();
    }
    return this.externalVehicles().filter(
      (ev) =>
        (ev.temp_visit_type || '').toLowerCase().includes(search) ||
        (ev.temp_visit_plate || '').toLowerCase().includes(search) ||
        (ev.temp_visit_name && ev.temp_visit_name.toLowerCase().includes(search)) ||
        (ev.temp_visit_company && ev.temp_visit_company.toLowerCase().includes(search)) ||
        (ev.temp_visit_doc && ev.temp_visit_doc.toLowerCase().includes(search))
    );
  });

  private readonly residentColumns = residentHelper.columns([
    residentHelper.display({
      id: 'photo',
      header: 'Foto',
      cell: () => flexRenderComponent(VehiclePhotoCell),
      enableSorting: false,
    }),
    residentHelper.accessor((row) => (row.type_vehicle || '').toUpperCase(), {
      id: 'type_vehicle',
      header: 'Tipo',
      enableSorting: true,
    }),
    residentHelper.accessor((row) => {
      const plate = (row.license_plate ?? '').toString().trim();
      return plate ? plate.toUpperCase() : '—';
    }, {
      id: 'license_plate',
      header: 'Placa',
      enableSorting: true,
    }),
    residentHelper.accessor((row) => this.getHouseLocation(row), {
      id: 'house',
      header: 'Domicilio',
      enableSorting: true,
    }),
    residentHelper.accessor((row) => (row.status_validated || 'PERMITIDO').toUpperCase(), {
      id: 'status_validated',
      header: LABEL_STATUS_VALIDATED,
      enableSorting: true,
    }),
    residentHelper.display({
      id: 'status',
      header: LABEL_STATUS_SYSTEM,
      cell: () => flexRenderComponent(VehicleStatusCell),
      enableSorting: false,
    }),
    residentHelper.display({
      id: 'actions',
      header: 'Acciones',
      cell: () => flexRenderComponent(VehicleActionsCell),
      enableSorting: false,
    }),
  ]);

  private readonly externalColumns = externalHelper.columns([
    externalHelper.display({
      id: 'photo',
      header: 'Foto',
      cell: () => flexRenderComponent(ExternalPhotoCell),
      enableSorting: false,
    }),
    externalHelper.accessor((row) => (row.temp_visit_type || '').toUpperCase(), {
      id: 'temp_visit_type',
      header: 'Categoría',
      enableSorting: true,
    }),
    externalHelper.accessor((row) => (row.temp_visit_doc || '—').toUpperCase(), {
      id: 'temp_visit_doc',
      header: 'DNI conductor',
      enableSorting: true,
    }),
    externalHelper.accessor((row) => (row.temp_visit_name || '—').toUpperCase(), {
      id: 'temp_visit_name',
      header: 'Nombre conductor',
      enableSorting: true,
    }),
    externalHelper.accessor((row) => (row.temp_visit_plate || '—').toUpperCase(), {
      id: 'temp_visit_plate',
      header: 'Placa',
      enableSorting: true,
    }),
    externalHelper.accessor((row) => (row.temp_visit_company || '—').toUpperCase(), {
      id: 'temp_visit_company',
      header: 'Empresa/Negocio',
      enableSorting: true,
    }),
    externalHelper.display({
      id: 'assignments',
      header: 'Convocatorias',
      cell: () => flexRenderComponent(ExternalAssignmentsCell),
      enableSorting: false,
    }),
    externalHelper.accessor((row) => (row.status_validated || 'PERMITIDO').toUpperCase(), {
      id: 'status_validated',
      header: LABEL_STATUS_VALIDATED,
      enableSorting: true,
    }),
    externalHelper.display({
      id: 'status',
      header: LABEL_STATUS_SYSTEM,
      cell: () => flexRenderComponent(ExternalStatusCell),
      enableSorting: false,
    }),
    externalHelper.display({
      id: 'actions',
      header: 'Acciones',
      cell: () => flexRenderComponent(ExternalActionsCell),
      enableSorting: false,
    }),
  ]);

  readonly residentTable = injectAppTable(() => ({
    columns: this.residentColumns,
    data: this.filteredVehicles(),
    getRowId: (row) =>
      String(row.vehicle_id ?? `${row.type_vehicle}-${row.license_plate}-${row.house_id}`),
    state: {
      pagination: this.residentPagination(),
      sorting: this.residentSorting(),
    },
    onPaginationChange: (updater) => {
      this.residentPagination.update((prev) =>
        typeof updater === 'function' ? updater(prev) : updater
      );
    },
    onSortingChange: (updater) => {
      this.residentSorting.update((prev) =>
        typeof updater === 'function' ? updater(prev) : updater
      );
    },
  }));

  readonly externalTable = injectAppTable(() => ({
    columns: this.externalColumns,
    data: this.filteredExternalVehicles(),
    getRowId: (row) =>
      String(row.id ?? row.temp_visit_id ?? `${row.temp_visit_plate}-${row.temp_visit_name}-${row.temp_visit_doc}`),
    state: {
      pagination: this.externalPagination(),
      sorting: this.externalSorting(),
    },
    onPaginationChange: (updater) => {
      const prev = this.externalPagination();
      const next = typeof updater === 'function' ? updater(prev) : updater;
      if (next.pageIndex !== prev.pageIndex || next.pageSize !== prev.pageSize) {
        this.expandedExternalRowId.set(null);
      }
      this.externalPagination.set(next);
    },
    onSortingChange: (updater) => {
      this.externalSorting.update((prev) =>
        typeof updater === 'function' ? updater(prev) : updater
      );
    },
  }));

  ngOnInit(): void {
    this.route.data.subscribe((data) => {
      this.routeDefault = (data['defaultTab'] as VehiclesPageSection | undefined) ?? 'residents';
      this.resolveCurrentSection(this.routeDefault);
    });
    this.navPerm.load().subscribe(() => {
      this.permTick.update((n) => n + 1);
      this.resolveCurrentSection(this.routeDefault);
      this.loadResidentVehicles();
      this.reloadExternalVehicles();
    });
    this.entranceService.getAllHouses().subscribe({
      next: (res: any) => {
        this.houses.set(Array.isArray(res) ? res : (res?.data ?? []));
      },
      error: (err) => {
        console.error('Error obteniendo casas:', err);
      },
    });
  }

  private resolveCurrentSection(routeDefault: VehiclesPageSection = 'residents'): void {
    if (routeDefault === 'external' && this.showStaffExternalVehiclesTab()) {
      this.currentSection.set('external');
      return;
    }
    if (routeDefault === 'residents' && this.showResidentVehiclesTab()) {
      this.currentSection.set('residents');
      return;
    }
    if (this.showStaffExternalVehiclesTab()) {
      this.currentSection.set('external');
      return;
    }
    this.currentSection.set('residents');
  }

  private loadResidentVehicles(): void {
    if (!this.showResidentVehiclesTab()) {
      return;
    }
    this.entranceService.getAllVehicles().subscribe({
      next: (res: any) => {
        this.vehicles.set(Array.isArray(res) ? res : (res?.data ?? []));
      },
      error: (err) => {
        console.error('Error obteniendo vehículos:', err);
      },
    });
  }

  private reloadExternalVehicles(): void {
    if (!this.showStaffExternalVehiclesTab()) {
      this.externalVehicles.set([]);
      return;
    }
    this.entranceService.getAllExternalVehicles().subscribe({
      next: (res: any) => {
        this.externalVehicles.set(Array.isArray(res) ? res : (res?.data ?? []));
      },
      error: (err) => {
        console.error('Error obteniendo vehículos externos:', err);
      },
    });
  }

  requiresVehiclePlateType(type: string | undefined): boolean {
    return vehicleTypeRequiresLicensePlate(type);
  }

  requiresVehiclePhotoType(type: string | undefined): boolean {
    return vehicleTypeRequiresVehiclePhoto(type);
  }

  onNewVehicleTypeChange(): void {
    if (vehicleTypeRequiresLicensePlate(this.vehicleToAdd.type_vehicle)) {
      return;
    }
    this.vehicleToAdd.license_plate = '';
  }

  onEditVehicleTypeChange(): void {
    if (vehicleTypeRequiresLicensePlate(this.vehicleToEdit.type_vehicle)) {
      return;
    }
    this.vehicleToEdit.license_plate = '';
  }

  onSearchChange(value: string): void {
    this.searchTerm.set(value);
    this.residentPagination.update((p) => ({ ...p, pageIndex: 0 }));
  }

  onExternalSearchChange(value: string): void {
    this.externalSearchTerm.set(value);
    this.externalPagination.update((p) => ({ ...p, pageIndex: 0 }));
    this.expandedExternalRowId.set(null);
  }

  onBlockChange(value: string): void {
    this.selectedBlock.set(value);
    this.residentPagination.update((p) => ({ ...p, pageIndex: 0 }));
  }

  onLotChange(value: string): void {
    this.selectedLot.set(value);
    this.residentPagination.update((p) => ({ ...p, pageIndex: 0 }));
  }

  onNewVehiclePhotoPick(file: File): void {
    void this.uploadNewVehiclePhoto(file);
  }

  private async uploadNewVehiclePhoto(file: File): Promise<void> {
    if (!file?.type.startsWith('image/')) {
      this.toastr.warning('Seleccione una imagen (JPG, PNG o GIF).');
      return;
    }
    this.compressingNewVehiclePhoto.set(true);
    let ready = file;
    try {
      ready = await compressImageFile(file, MOBILE_PHOTO_COMPRESS);
    } catch {
      this.toastr.warning('No se pudo optimizar la foto; se usará el original.');
    }
    this.compressingNewVehiclePhoto.set(false);
    this.uploadingNewVehiclePhoto.set(true);
    this.publicReg.uploadVehiclePhoto(ready, { skipCompress: true }).subscribe({
      next: (res) => {
        this.uploadingNewVehiclePhoto.set(false);
        if (res.success && res.photo_url) {
          this.vehicleToAdd.photo_url = res.photo_url;
          this.toastr.success('Foto del vehículo cargada.');
        } else {
          this.toastr.error(res.error || 'Error al subir la foto.');
        }
      },
      error: (err) => {
        this.uploadingNewVehiclePhoto.set(false);
        this.toastr.error(err?.error?.error || err?.message || 'Error al subir la foto.');
      },
    });
  }

  onNewExternalVehiclePhotoPick(file: File): void {
    void this.uploadExternalVehiclePhoto(file, 'add');
  }

  onEditExternalVehiclePhotoPick(file: File): void {
    void this.uploadExternalVehiclePhoto(file, 'edit');
  }

  private async uploadExternalVehiclePhoto(file: File, mode: 'add' | 'edit'): Promise<void> {
    if (!file?.type.startsWith('image/')) {
      this.toastr.warning('Seleccione una imagen (JPG, PNG o GIF).');
      return;
    }
    const target = mode === 'add' ? this.externalVehicleToAdd : this.externalVehicleToEdit;
    syncExternalVisitPhotoFields(target);
    if ((target.photo_urls?.length ?? 0) >= this.externalVisitMaxPhotos) {
      this.toastr.warning(`Máximo ${this.externalVisitMaxPhotos} fotos.`);
      return;
    }
    if (mode === 'add') {
      this.compressingNewExternalVehiclePhoto.set(true);
    } else {
      this.compressingEditExternalVehiclePhoto.set(true);
    }

    let ready = file;
    try {
      ready = await compressImageFile(file, MOBILE_PHOTO_COMPRESS);
    } catch {
      this.toastr.warning('No se pudo optimizar la foto; se usará el original.');
    }

    if (mode === 'add') {
      this.compressingNewExternalVehiclePhoto.set(false);
      this.uploadingNewExternalVehiclePhoto.set(true);
    } else {
      this.compressingEditExternalVehiclePhoto.set(false);
      this.uploadingEditExternalVehiclePhoto.set(true);
    }

    this.publicReg.uploadVehiclePhoto(ready, { skipCompress: true }).subscribe({
      next: (res) => {
        if (mode === 'add') {
          this.uploadingNewExternalVehiclePhoto.set(false);
        } else {
          this.uploadingEditExternalVehiclePhoto.set(false);
        }
        if (res.success && res.photo_url) {
          const urls = normalizeExternalVisitPhotoUrls(target);
          urls.push(res.photo_url);
          target.photo_urls = urls.slice(0, this.externalVisitMaxPhotos);
          target.photo_url = target.photo_urls[0];
          this.toastr.success('Foto de la visita cargada.');
        } else {
          this.toastr.error(res.error || 'Error al subir la foto.');
        }
      },
      error: (err) => {
        if (mode === 'add') {
          this.uploadingNewExternalVehiclePhoto.set(false);
        } else {
          this.uploadingEditExternalVehiclePhoto.set(false);
        }
        this.toastr.error(err?.error?.error || err?.message || 'Error al subir la foto.');
      },
    });
  }

  externalVehiclePhotoUrls(mode: 'add' | 'edit'): string[] {
    const target = mode === 'add' ? this.externalVehicleToAdd : this.externalVehicleToEdit;
    return normalizeExternalVisitPhotoUrls(target);
  }

  canAddExternalVehiclePhoto(mode: 'add' | 'edit'): boolean {
    return this.externalVehiclePhotoUrls(mode).length < this.externalVisitMaxPhotos;
  }

  removeExternalVehiclePhoto(mode: 'add' | 'edit', index: number): void {
    const target = mode === 'add' ? this.externalVehicleToAdd : this.externalVehicleToEdit;
    const urls = normalizeExternalVisitPhotoUrls(target);
    urls.splice(index, 1);
    target.photo_urls = urls;
    target.photo_url = urls[0];
  }

  clearExternalVehiclePhoto(mode: 'add' | 'edit'): void {
    const target = mode === 'add' ? this.externalVehicleToAdd : this.externalVehicleToEdit;
    target.photo_url = undefined;
    target.photo_urls = [];
  }

  newVehicle(): void {
    this.vehicleToAdd = new Vehicle('', 'AUTOMOVIL', 0, 'PERMITIDO', '', '', 'PROPIETARIO', '', '', '');
    this.showNewVehicleModal.set(true);
  }

  editVehicle(vehicle: Vehicle): void {
    this.vehicleToEdit = vehicle;
    this.showEditVehicleModal.set(true);
  }

  closeVehicleModals(): void {
    this.showNewVehicleModal.set(false);
    this.showEditVehicleModal.set(false);
    this.showNewExternalVehicleModal.set(false);
    this.showEditExternalVehicleModal.set(false);
  }

  getExternalRowId(ev: ExternalVehicle): string | number {
    return ev.id ?? ev.temp_visit_id ?? `${ev.temp_visit_plate}-${ev.temp_visit_name}`;
  }

  isExternalRowOpen(ev: ExternalVehicle): boolean {
    return isExpandableRowOpen(this.expandedExternalRowId(), this.getExternalRowId(ev));
  }

  toggleExternalRow(ev: ExternalVehicle): void {
    this.expandedExternalRowId.set(
      toggleExpandableRow(this.expandedExternalRowId(), this.getExternalRowId(ev))
    );
  }

  openViewPhoto(vehicle: Vehicle): void {
    this.viewPhotoUrl.set(this.api.getPhotoUrl(vehicle.photo_url!));
    const pl = (vehicle.license_plate ?? '').toString().trim();
    this.viewPhotoTitle.set(pl ? `Vehículo ${pl}` : `Vehículo (${vehicle.type_vehicle || '—'})`);
    this.photoPreview.open(this.viewPhotoUrl(), this.viewPhotoTitle());
  }

  openExternalVisitPhoto(ev: ExternalVehicle): void {
    if (!ev.photo_url) {
      return;
    }
    this.viewPhotoUrl.set(this.api.getPhotoUrl(ev.photo_url));
    const plate = (ev.temp_visit_plate || '').trim();
    const name = (ev.temp_visit_name || '').trim();
    this.viewPhotoTitle.set(
      plate ? `Visita externa ${plate}` : name ? `Visita externa — ${name}` : 'Visita externa'
    );
    this.photoPreview.open(this.viewPhotoUrl(), this.viewPhotoTitle());
  }

  closeViewPhoto(): void {
    this.showViewPhotoDialog.set(false);
    this.viewPhotoUrl.set(null);
  }

  getPhotoUrl(photoUrl?: string | null): string {
    return this.api.getPhotoUrl(photoUrl || '') || '';
  }

  getVehicleIcon(vehicleType: string): string {
    return this.vehicleTypeIcons[vehicleType] || 'lucideCar';
  }

  getExternalVehicleIcon(vehicleType: string): string {
    return this.externalVehicleTypeIcons[vehicleType] || 'lucideTruck';
  }

  getHouseLocation(v: Vehicle): string {
    const house = this.houses().find((h) => h.house_id === v.house_id);
    const block = (house?.block_house ?? v.block_house ?? '-').toString().toUpperCase();
    const lot = (house?.lot ?? v.lot ?? '-').toString().toUpperCase();
    const apt = (house?.apartment ?? v.apartment ?? '').toString().trim();
    let result = `MZ:${block} LT:${lot}`;
    if (apt !== '') {
      result += ` DPTO:${apt.toUpperCase()}`;
    }
    return result;
  }

  saveEditVehicle(): void {
    if (!this.vehicleToEdit.house_id || !this.vehicleToEdit.type_vehicle) {
      this.toastr.error('Los campos obligatorios no pueden estar vacíos');
      this.clean();
      return;
    }
    const t = this.vehicleToEdit.type_vehicle;
    if (vehicleTypeRequiresLicensePlate(t)) {
      if (!isValidPeruvianLicensePlate(this.vehicleToEdit.license_plate)) {
        this.toastr.error(PERUVIAN_LICENSE_PLATE_ERROR);
        return;
      }
    } else if (!(this.vehicleToEdit.photo_url ?? '').toString().trim()) {
      this.toastr.error('Para bicicleta y moto eléctrica debe tener foto del vehículo.');
      return;
    }
    const payloadEdit = { ...this.vehicleToEdit } as Vehicle;
    if (vehicleTypeRequiresLicensePlate(t)) {
      payloadEdit.license_plate = normalizePeruvianLicensePlate(payloadEdit.license_plate);
    } else {
      (payloadEdit as any).license_plate = null;
    }
    this.entranceService.updateVehicle(payloadEdit).subscribe({
      next: (resUpdate: any) => {
        if (resUpdate.success) {
          this.toastr.success(resUpdate.message);
          this.handleSuccess();
        } else {
          console.log(resUpdate.message);
          this.toastr.error('Error al actualizar el vehículo');
        }
      },
      error: (err) => {
        console.log(err);
        this.toastr.error('Error al actualizar el vehículo');
      },
    });
  }

  saveNewVehicle(): void {
    if (!this.vehicleToAdd.house_id || !this.vehicleToAdd.type_vehicle) {
      this.toastr.error('Los campos obligatorios no pueden estar vacíos');
      this.clean();
      return;
    }
    const tv = this.vehicleToAdd.type_vehicle;
    if (vehicleTypeRequiresLicensePlate(tv)) {
      if (!isValidPeruvianLicensePlate(this.vehicleToAdd.license_plate)) {
        this.toastr.error(PERUVIAN_LICENSE_PLATE_ERROR);
        return;
      }
    } else if (!(this.vehicleToAdd.photo_url ?? '').toString().trim()) {
      this.toastr.error('Para bicicleta y moto eléctrica debe subir una foto del vehículo.');
      return;
    }
    this.vehicleToAdd.status_system = 'ACTIVO';
    if (!this.vehicleToAdd.status_validated) {
      this.vehicleToAdd.status_validated = 'PERMITIDO';
    }
    const payloadNew = { ...this.vehicleToAdd } as Vehicle;
    if (vehicleTypeRequiresLicensePlate(tv)) {
      payloadNew.license_plate = normalizePeruvianLicensePlate(payloadNew.license_plate);
    } else {
      (payloadNew as any).license_plate = null;
    }
    this.entranceService.addVehicle(payloadNew).subscribe({
      next: (res: any) => {
        if (res.success) {
          this.toastr.success(res.message);
          this.handleSuccess();
        } else {
          console.log(res.message);
          this.toastr.error('Error al guardar el vehículo');
        }
      },
      error: (err) => {
        console.error(err);
        this.toastr.error('Error al guardar el vehículo');
      },
    });
  }

  newExternalVehicle(): void {
    this.externalDurationMinutes = null;
    this.externalStaffHouseId = 0;
    this.externalVehicleToAdd = new ExternalVehicle('', '', '', '', 'DELIVERY', 'PERMITIDO', '', 'ACTIVO');
    this.showNewExternalVehicleModal.set(true);
  }

  lookupExternalVisitOnIdentifierBlur(forEdit = false): void {
    const target = forEdit ? this.externalVehicleToEdit : this.externalVehicleToAdd;
    const query = buildExternalVisitLookupQuery(target);
    if (!query) {
      return;
    }
    this.entranceService.lookupExternalVisit(query).subscribe({
      next: (res: any) => {
        const body = res?.data ?? res;
        if (!body?.found || !body?.profile) {
          return;
        }
        const p = body.profile;
        const hadPlate = !!query.plate;
        const hadDoc = !!query.doc;
        if (p.temp_visit_name) target.temp_visit_name = p.temp_visit_name;
        if (p.temp_visit_company) target.temp_visit_company = p.temp_visit_company;
        if (p.temp_visit_cel) target.temp_visit_cel = p.temp_visit_cel;
        if (p.temp_visit_type) target.temp_visit_type = p.temp_visit_type;
        if (p.temp_visit_plate && !hadPlate) target.temp_visit_plate = p.temp_visit_plate;
        if (p.temp_visit_doc && !hadDoc) target.temp_visit_doc = p.temp_visit_doc;
        if (p.photo_url || p.photo_urls) {
          target.photo_url = p.photo_url;
          target.photo_urls = p.photo_urls;
          syncExternalVisitPhotoFields(target);
        }
        if (forEdit && p.operator_notes) target.operator_notes = p.operator_notes;
        this.formTick.update((n) => n + 1);
        this.toastr.info('Datos reutilizados del registro global');
      },
      error: () => {
        /* incompleto / sin coincidencia: no ensuciar consola ni toast */
      },
    });
  }

  lookupExternalVisitReniec(mode: 'add' | 'edit' = 'add'): void {
    const target = mode === 'edit' ? this.externalVehicleToEdit : this.externalVehicleToAdd;
    const type = target.temp_visit_doc_type || 'DNI';
    const doc = normalizeIdentityDocument(type, target.temp_visit_doc || '');
    target.temp_visit_doc = doc;
    if (!canLookupReniec(type, doc)) {
      this.toastr.warning('RENIEC solo aplica a DNI de 8 dígitos.');
      return;
    }
    if (this.lookingUpExternalReniec()) {
      return;
    }
    this.lookingUpExternalReniec.set(true);
    this.usersService.getUserFromReniec(doc).subscribe({
      next: (res: any) => {
        this.lookingUpExternalReniec.set(false);
        if (res?.success && res?.data) {
          const d = res.data;
          const fullName = [d.nombres, d.apellido_paterno, d.apellido_materno]
            .map((p: unknown) => String(p ?? '').trim())
            .filter(Boolean)
            .join(' ');
          if (fullName) {
            target.temp_visit_name = fullName;
          }
          this.toastr.success('Datos obtenidos desde RENIEC');
          return;
        }
        this.toastr.warning(res?.error || 'No se encontró el DNI en RENIEC.');
      },
      error: (err) => {
        this.lookingUpExternalReniec.set(false);
        this.toastr.error(err?.error?.error || err?.message || 'Error consultando RENIEC.');
      },
    });
  }

  editExternalVehicle(externalVehicle: ExternalVehicle): void {
    this.externalVehicleToEdit = { ...externalVehicle } as ExternalVehicle;
    syncExternalVisitPhotoFields(this.externalVehicleToEdit);
    const tid = (externalVehicle as any).temp_visit_id ?? (externalVehicle as any).id;
    if (tid) {
      (this.externalVehicleToEdit as any).id = tid;
    }
    this.showEditExternalVehicleModal.set(true);
  }

  saveEditExternalVehicle(): void {
    if (!this.externalVehicleToEdit.temp_visit_name?.trim() || !this.normalizeExternalIdentity(this.externalVehicleToEdit)) {
      this.toastr.error('Los campos obligatorios no pueden estar vacíos');
      this.clean();
      return;
    }

    this.entranceService.updateExternalVehicle(this.externalVehicleToEdit).subscribe({
      next: (resUpdateExternalVehicle: any) => {
        if (resUpdateExternalVehicle.success) {
          this.toastr.success(resUpdateExternalVehicle.message);
          this.handleSuccess();
        } else {
          console.log(resUpdateExternalVehicle.message);
          this.toastr.error('Error al actualizar la visita externa');
        }
      },
      error: (err) => {
        console.error(err);
        this.toastr.error('Error al actualizar la visita externa');
      },
    });
  }

  saveNewExternalVehicle(): void {
    if (!this.externalVehicleToAdd.temp_visit_name?.trim() || !this.normalizeExternalIdentity(this.externalVehicleToAdd)) {
      this.toastr.error('Los campos obligatorios no pueden estar vacíos');
      this.clean();
      return;
    }

    this.externalVehicleToAdd.status_system = 'ACTIVO';

    if (!this.externalVehicleToAdd.status_validated) {
      this.externalVehicleToAdd.status_validated = 'PERMITIDO';
    }

    const hasHouse = !!this.externalStaffHouseId;
    const hasDuration = this.externalDurationMinutes != null && this.externalDurationMinutes > 0;
    if (hasHouse !== hasDuration) {
      this.toastr.error('Para autorizar el ingreso complete casa destino y duración, o deje ambos vacíos (solo padrón).');
      return;
    }

    const payload: ExternalVehicle = {
      ...this.externalVehicleToAdd,
    } as ExternalVehicle;

    if (hasHouse && hasDuration) {
      (payload as any).house_id = this.externalStaffHouseId;
      (payload as any).duration_minutes = this.externalDurationMinutes;
    }

    this.entranceService.addExternalVehicle(payload).subscribe({
      next: (res: any) => {
        if (res.success) {
          this.toastr.success(res.message);
          this.handleSuccess();
        } else {
          console.log(res.message);
          this.toastr.error('Error al guardar la visita externa');
        }
      },
      error: (err) => {
        console.error(err);
        this.toastr.error('Error al guardar la visita externa');
      },
    });
  }

  getExternalAssignments(ev: ExternalVehicle): ExternalVisitCatalogAssignment[] {
    return Array.isArray(ev.assignments) ? ev.assignments : [];
  }

  countActiveExternalAssignments(ev: ExternalVehicle): number {
    return this.getExternalAssignments(ev).filter((a) => a.is_active).length;
  }

  formatExternalAssignmentUntil(a: ExternalVisitCatalogAssignment): string {
    if (!a.valid_until) {
      return '—';
    }
    const d = new Date(a.valid_until);
    if (Number.isNaN(d.getTime())) {
      return String(a.valid_until);
    }
    return d.toLocaleString('es-PE', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  formatExternalMinutesRemaining(a: ExternalVisitCatalogAssignment): string {
    if (!a.is_active || a.minutes_remaining == null) {
      return a.status === 'CANCELADA' ? 'Cancelada' : 'Vencida';
    }
    const m = a.minutes_remaining;
    if (m < 60) {
      return `${m} min`;
    }
    const h = Math.floor(m / 60);
    const rem = m % 60;
    return rem > 0 ? `${h} h ${rem} min` : `${h} h`;
  }

  private normalizeExternalIdentity(target: ExternalVehicle): boolean {
    const plateRaw = (target.temp_visit_plate || '').trim();
    const doc = (target.temp_visit_doc || '').trim();
    if (!plateRaw && !doc) {
      this.toastr.error('Indique placa o documento del conductor');
      return false;
    }
    if (plateRaw) {
      if (!isValidPeruvianLicensePlate(plateRaw)) {
        this.toastr.error(PERUVIAN_LICENSE_PLATE_ERROR);
        return false;
      }
      target.temp_visit_plate = normalizePeruvianLicensePlate(plateRaw);
    } else {
      target.temp_visit_plate = '';
    }
    if (doc) {
      const type = target.temp_visit_doc_type || 'DNI';
      if (!isValidIdentityDocument(type, doc)) {
        this.toastr.error(identityDocumentError(type));
        return false;
      }
      target.temp_visit_doc = normalizeIdentityDocument(type, doc);
    } else {
      target.temp_visit_doc = '';
    }
    return true;
  }

  private handleSuccess(): void {
    this.clean();
    this.closeVehicleModals();
    this.loadResidentVehicles();
    this.reloadExternalVehicles();
  }

  public clean(): void {
    this.vehicleToAdd = new Vehicle('', 'AUTOMOVIL', 0, 'PERMITIDO', '', '', 'PROPIETARIO', '', '', '');
    this.vehicleToEdit = new Vehicle('', 'AUTOMOVIL', 0, 'PERMITIDO', '', '', 'PROPIETARIO', '', '', '');
    this.externalVehicleToAdd = new ExternalVehicle('', '', '', '', '', '', '', '');
    this.externalVehicleToEdit = new ExternalVehicle('', '', '', '', '', '', '', '');
    this.externalStaffHouseId = 0;
    this.externalDurationMinutes = null;
    this.closeVehicleModals();
  }

  isRegistroActivo(value: string | null | undefined): boolean {
    return checkRegistroActivo(value);
  }

  onRegistroToggleModel(target: { status_system?: string }, active: boolean): void {
    target.status_system = active ? 'ACTIVO' : 'INACTIVO';
  }

  toggleVehicleRegistro(vehicle: Vehicle): void {
    if (!this.canManageVehiclesCrud()) return;
    const prev = vehicle.status_system || 'ACTIVO';
    const next = toggleRegistroValue(prev);
    vehicle.status_system = next;
    this.vehicles.update((list) => [...list]);
    this.entranceService.updateVehicle(vehicle).subscribe({
      next: (res: any) => {
        if (res?.success !== false) {
          this.toastr.success(`${LABEL_STATUS_SYSTEM}: ${next}`);
        } else {
          vehicle.status_system = prev;
          this.vehicles.update((list) => [...list]);
          this.toastr.error('Error al actualizar el estado del registro');
        }
      },
      error: () => {
        vehicle.status_system = prev;
        this.vehicles.update((list) => [...list]);
        this.toastr.error('Error al actualizar el estado del registro');
      },
    });
  }

  toggleExternalVehicleRegistro(ev: ExternalVehicle): void {
    if (!this.canEditExternalVisits()) return;
    const prev = ev.status_system || 'ACTIVO';
    const next = toggleRegistroValue(prev);
    ev.status_system = next;
    this.externalVehicles.update((list) => [...list]);
    this.entranceService.updateExternalVehicle(ev).subscribe({
      next: (res: any) => {
        if (res?.success !== false) {
          this.toastr.success(`${LABEL_STATUS_SYSTEM}: ${next}`);
        } else {
          ev.status_system = prev;
          this.externalVehicles.update((list) => [...list]);
          this.toastr.error('Error al actualizar el estado del registro');
        }
      },
      error: () => {
        ev.status_system = prev;
        this.externalVehicles.update((list) => [...list]);
        this.toastr.error('Error al actualizar el estado del registro');
      },
    });
  }
}
