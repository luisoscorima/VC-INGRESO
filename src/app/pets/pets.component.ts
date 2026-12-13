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
import { lucideEye, lucidePawPrint, lucidePencil, lucidePlus, lucideX } from '@ng-icons/lucide';
import { flexRenderComponent } from '@tanstack/angular-table';
import { ApiService } from '../api.service';
import { AuthService } from '../auth.service';
import { EntranceService } from '../entrance.service';
import { House } from '../house';
import { NavPermissionService } from '../nav-permission.service';
import { Pet } from '../pet';
import { PetsService } from '../pets.service';
import {
  LABEL_STATUS_SYSTEM,
  LABEL_STATUS_VALIDATED,
  STATUS_VALIDATED,
  isRegistroActivo as checkRegistroActivo,
  toggleRegistroValue,
} from '../shared/entity-status';
import { User } from '../user';
import { UsersService } from '../users.service';
import { DataTableComponent, TableActionsDirective, TableFiltersDirective } from '../ui/data-table.component';
import { FormSheetComponent } from '../ui/form-sheet.component';
import { PageShellComponent } from '../ui/page-shell.component';
import { SpartanSharedModule } from '../ui/spartan-shared.module';
import { createAppColumnHelper, injectAppTable, injectTableCellContext } from '../ui/table/app-table';
import { ToastService as ToastrService } from '../ui/toast.service';

const helper = createAppColumnHelper<Pet>();

import { ConfirmService } from '../ui/confirm.service';
import { PhotoPreviewService } from '../ui/photo-preview.service';
@Component({
  selector: 'app-pet-photo-cell',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgIcon],
  providers: [provideIcons({ lucidePawPrint })],
  template: `
    @if (src()) {
      <button type="button" class="block size-11 overflow-hidden rounded-full border border-border focus:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label="Ver foto" (click)="$event.stopPropagation(); preview.open(src())">
        <img [src]="src()" alt="" class="h-full w-full object-cover" />
      </button>
    } @else {
      <div class="flex h-10 w-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <ng-icon name="lucidePawPrint" size="1.15rem" />
      </div>
    }
  `,
})
export class PetPhotoCell {
  readonly preview = inject(PhotoPreviewService);
  private readonly cell = injectTableCellContext<unknown, Pet>();
  private readonly host = inject(PetsComponent);
  readonly src = computed(() => this.host.getPhotoUrl(this.cell().row.original.photo_url) ?? '');
}

@Component({
  selector: 'app-pet-status-cell',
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
export class PetStatusCell {
  private readonly cell = injectTableCellContext<unknown, Pet>();
  private readonly host = inject(PetsComponent);
  readonly active = computed(() => checkRegistroActivo(this.cell().row.original.status_system));
  readonly canManage = computed(() => this.host.canManagePetsCrud());

  toggle(): void {
    this.host.togglePetRegistro(this.cell().row.original);
  }
}

@Component({
  selector: 'app-pet-actions-cell',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgIcon, SpartanSharedModule],
  providers: [provideIcons({ lucideEye, lucidePencil })],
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
export class PetActionsCell {
  private readonly cell = injectTableCellContext<unknown, Pet>();
  private readonly host = inject(PetsComponent);
  readonly canManage = computed(() => this.host.canManagePetsCrud());
  readonly hasPhoto = computed(() => !!this.cell().row.original.photo_url);

  view(): void {
    this.host.openViewPhoto(this.cell().row.original);
  }

  edit(): void {
    this.host.editPet(this.cell().row.original);
  }
}

@Component({
  selector: 'app-pets',
  templateUrl: './pets.component.html',
  styleUrls: ['./pets.component.css'],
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
  providers: [provideIcons({ lucidePlus, lucideX })],
})
export class PetsComponent implements OnInit {
  private readonly photoPreview = inject(PhotoPreviewService);
  private readonly confirmDlg = inject(ConfirmService);
  private readonly api = inject(ApiService);
  private readonly petsService = inject(PetsService);
  private readonly usersService = inject(UsersService);
  private readonly entranceService = inject(EntranceService);
  private readonly toastr = inject(ToastrService);
  private readonly auth = inject(AuthService);
  private readonly navPerm = inject(NavPermissionService);

  readonly pets = signal<Pet[]>([]);
  readonly houses = signal<House[]>([]);
  readonly owners = signal<User[]>([]);
  readonly searchTerm = signal('');
  readonly selectedBlock = signal('');
  readonly selectedLot = signal('');
  readonly pagination = signal({ pageIndex: 0, pageSize: 10 });
  readonly sorting = signal<{ id: string; desc: boolean }[]>([]);

  readonly showViewPhotoDialog = signal(false);
  readonly viewPhotoUrl = signal<string | null>(null);
  readonly viewPhotoTitle = signal('');
  readonly showNewPetModal = signal(false);
  readonly showEditPetModal = signal(false);

  petToAdd: Partial<Pet> = { status_validated: 'PERMITIDO', status_system: 'ACTIVO' };
  petToEdit: Pet | null = null;
  statusValidatedOptions = [...STATUS_VALIDATED];
  readonly labelStatusValidated = LABEL_STATUS_VALIDATED;
  readonly labelStatusSystem = LABEL_STATUS_SYSTEM;
  readonly speciesOptions: { value: string; label: string }[] = [
    { value: 'PERRO', label: 'Perro' },
    { value: 'GATO', label: 'Gato' },
    { value: 'AVE', label: 'Ave' },
    { value: 'PEQUEÑO MAMÍFERO', label: 'Pequeño Mamífero' },
    { value: 'ACUÁTICO', label: 'Acuático' },
    { value: 'EXÓTICO', label: 'Exótico' },
    { value: 'OTRO', label: 'Otro' },
  ];

  readonly canManagePetsCrud = computed(() => this.navPerm.canManage('pets'));

  readonly uniqueBlocks = computed(() =>
    [...new Set(this.houses().map((h) => String(h.block_house ?? '')))].filter(Boolean).sort()
  );

  readonly uniqueLots = computed(() => {
    const block = this.selectedBlock();
    const source = block
      ? this.houses().filter((h) => String(h.block_house ?? '') === block)
      : this.houses();
    return [...new Set(source.map((h) => String(h.lot ?? '')))].filter(Boolean).sort(
      (a, b) => parseInt(a, 10) - parseInt(b, 10)
    );
  });

  readonly filteredPets = computed(() => {
    const houses = this.houses();
    const owners = this.owners();
    void owners;
    const searchTerm = this.searchTerm().trim();
    const search = searchTerm.toLowerCase();
    const block = this.selectedBlock();
    const lot = this.selectedLot();
    return this.pets().filter((p) => {
      const matchesSearch =
        !searchTerm ||
        (p.name || '').toLowerCase().includes(search) ||
        (p.species || '').toLowerCase().includes(search) ||
        (p.breed && p.breed.toLowerCase().includes(search));
      const house = houses.find((h) => h.house_id === p.house_id);
      const blockVal = (house?.block_house ?? '').toString();
      const lotVal = (house?.lot ?? '').toString();
      const matchesBlock = !block || blockVal === block;
      const matchesLot = !lot || lotVal === lot;
      return matchesSearch && matchesBlock && matchesLot;
    });
  });

  readonly emptyMessage = computed(() =>
    this.pets().length === 0 ? 'No hay mascotas' : 'No hay mascotas con estos filtros'
  );

  private readonly columns = helper.columns([
    helper.display({
      id: 'photo',
      header: 'Foto',
      cell: () => flexRenderComponent(PetPhotoCell),
      enableSorting: false,
    }),
    helper.accessor((row) => (row.name || '').toUpperCase(), {
      id: 'name',
      header: 'Nombre',
      enableSorting: true,
    }),
    helper.accessor((row) => (row.species || '').toUpperCase(), {
      id: 'species',
      header: 'Especie',
      enableSorting: true,
    }),
    helper.accessor((row) => (row.breed || '-').toUpperCase(), {
      id: 'breed',
      header: 'Raza',
      enableSorting: true,
    }),
    helper.accessor((row) => this.getHouseDisplay(row).toUpperCase(), {
      id: 'house',
      header: 'Casa',
      enableSorting: true,
    }),
    helper.accessor((row) => this.getOwnerName(row.owner_id).toUpperCase(), {
      id: 'owner',
      header: 'Propietario',
      enableSorting: true,
    }),
    helper.accessor((row) => (row.status_validated || 'PERMITIDO').toUpperCase(), {
      id: 'status_validated',
      header: LABEL_STATUS_VALIDATED,
      enableSorting: true,
    }),
    helper.display({
      id: 'status',
      header: LABEL_STATUS_SYSTEM,
      cell: () => flexRenderComponent(PetStatusCell),
      enableSorting: false,
    }),
    helper.display({
      id: 'actions',
      header: 'Acciones',
      cell: () => flexRenderComponent(PetActionsCell),
      enableSorting: false,
    }),
  ]);

  readonly table = injectAppTable(() => ({
    columns: this.columns,
    data: this.filteredPets(),
    getRowId: (row) => String(row.id ?? row.name),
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
    this.loadPets();
    this.loadHouses();
    this.loadOwners();
  }

  getPhotoUrl(url: string | null | undefined): string | null {
    return this.api.getPhotoUrl(url);
  }

  closePetModals(): void {
    this.showNewPetModal.set(false);
    this.showEditPetModal.set(false);
  }

  loadHouses(): void {
    this.entranceService.getAllHouses().subscribe({
      next: (res: unknown) => {
        this.houses.set(this.unwrapList<House>(res));
      },
      error: () => this.toastr.error('Error al cargar casas'),
    });
  }

  loadPets(): void {
    this.petsService.getPets().subscribe({
      next: (res) => {
        this.pets.set(this.unwrapList<Pet>(res));
      },
      error: (err) => {
        this.toastr.error('Error al cargar mascotas: ' + err.message);
      },
    });
  }

  loadOwners(): void {
    this.usersService.getPersons({}).subscribe({
      next: (res) => {
        this.owners.set(this.unwrapList<User>(res));
      },
      error: () => {
        this.toastr.error('Error al cargar propietarios');
      },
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

  newPet(): void {
    this.petToAdd = {
      name: '',
      species: 'PERRO',
      breed: '',
      color: '',
      house_id: 0,
      status_validated: 'PERMITIDO',
      status_system: 'ACTIVO',
    };
    this.showNewPetModal.set(true);
  }

  editPet(pet: Pet): void {
    this.petToEdit = { ...pet, status_system: pet.status_system || 'ACTIVO' };
    this.showEditPetModal.set(true);
  }

  isRegistroActivo(value: string | null | undefined): boolean {
    return checkRegistroActivo(value);
  }

  onRegistroToggleModel(target: { status_system?: string }, active: boolean): void {
    target.status_system = active ? 'ACTIVO' : 'INACTIVO';
  }

  togglePetRegistro(p: Pet): void {
    if (!this.canManagePetsCrud() || !p.id) return;
    const prev = p.status_system || 'ACTIVO';
    const next = toggleRegistroValue(prev);
    const id = p.id;
    this.pets.update((list) =>
      list.map((item) => (item.id === id ? { ...item, status_system: next } : item))
    );
    this.petsService.updatePet(id, { ...p, status_system: next }).subscribe({
      next: () => this.toastr.success(`${LABEL_STATUS_SYSTEM}: ${next}`),
      error: () => {
        this.pets.update((list) =>
          list.map((item) => (item.id === id ? { ...item, status_system: prev } : item))
        );
        this.toastr.error('Error al actualizar el estado del registro');
      },
    });
  }

  openViewPhoto(pet: Pet): void {
    this.viewPhotoUrl.set(this.api.getPhotoUrl(pet.photo_url));
    this.viewPhotoTitle.set(pet.name || 'Foto');
    this.photoPreview.open(this.viewPhotoUrl(), this.viewPhotoTitle());
  }

  closeViewPhoto(): void {
    this.showViewPhotoDialog.set(false);
    this.viewPhotoUrl.set(null);
  }

  createPet(): void {
    if (!this.validatePet(this.petToAdd)) {
      this.toastr.warning('Por favor complete los campos requeridos');
      return;
    }

    this.petsService.createPet(this.petToAdd).subscribe({
      next: () => {
        this.toastr.success('Mascota registrada exitosamente');
        this.handleSuccess();
      },
      error: (err) => {
        this.toastr.error('Error al crear mascota: ' + err.message);
      },
    });
  }

  updatePet(): void {
    if (!this.petToEdit?.id) return;

    if (!this.validatePet(this.petToEdit)) {
      this.toastr.warning('Por favor complete los campos requeridos');
      return;
    }

    this.petsService.updatePet(this.petToEdit.id, this.petToEdit).subscribe({
      next: () => {
        this.toastr.success('Mascota actualizada');
        this.handleSuccess();
      },
      error: (err) => {
        this.toastr.error('Error al actualizar: ' + err.message);
      },
    });
  }

  async deletePet(pet: Pet): Promise<void> {
    const ok = await this.confirmDlg.ask({ title: '¿Eliminar mascota?', description: `Se eliminará a ${pet.name}. Esta acción no se puede deshacer.`, confirmLabel: 'Eliminar', destructive: true });
    if (!ok) return;

    this.petsService.deletePet(pet.id!).subscribe({
      next: () => {
        this.toastr.success('Mascota eliminada');
        this.loadPets();
      },
      error: (err) => {
        this.toastr.error('Error al eliminar: ' + err.message);
      },
    });
  }

  validatePet(pet: Partial<Pet>): boolean {
    return !!(pet.name && pet.species && pet.house_id);
  }

  getHouseDisplay(pet: Pet): string {
    if (pet.block_house != null && pet.lot != null) {
      return `Mz:${pet.block_house} Lt:${pet.lot}`;
    }
    const house = this.houses().find((h) => h.house_id === pet.house_id);
    if (house) return `Mz:${house.block_house} Lt:${house.lot}`;
    return `Casa #${pet.house_id}`;
  }

  getOwnerName(ownerId: number | undefined): string {
    if (ownerId == null) return '-';
    const owner = this.owners().find((o) => (o as { id?: number }).id === ownerId || o.user_id === ownerId);
    return owner ? `${owner.first_name} ${owner.paternal_surname}` : 'Desconocido';
  }

  getPetIcon(_species: string): string {
    return 'lucidePawPrint';
  }

  clean(): void {
    this.petToAdd = { status_validated: 'PERMITIDO', status_system: 'ACTIVO' };
    this.petToEdit = null;
    this.closePetModals();
  }

  private handleSuccess(): void {
    this.clean();
    this.loadPets();
  }

  private unwrapList<T>(res: unknown): T[] {
    if (Array.isArray(res)) return res as T[];
    const data = (res as { data?: T[] } | null)?.data;
    return Array.isArray(data) ? data : [];
  }
}
