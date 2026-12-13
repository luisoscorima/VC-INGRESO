import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucidePencil, lucidePlus, lucideSearch, lucideUser } from '@ng-icons/lucide';
import { flexRenderComponent } from '@tanstack/angular-table';
import { environment } from '../../environments/environment';
import { AuthService } from '../auth.service';
import { EntranceService } from '../entrance.service';
import { House } from '../house';
import { NavPermissionService } from '../nav-permission.service';
import {
  IDENTITY_DOCUMENT_TYPES,
  IdentityDocumentType,
  canLookupReniec,
  identityDocumentError,
  isValidIdentityDocument,
  normalizeIdentityDocument,
  normalizeIdentityDocumentType,
} from '../shared/identity-document';
import {
  LABEL_STATUS_SYSTEM,
  LABEL_STATUS_VALIDATED,
  STATUS_SYSTEM,
  STATUS_VALIDATED,
  isRegistroActivo as checkRegistroActivo,
  toggleRegistroValue,
} from '../shared/entity-status';
import { isStaffRoleSystemValue } from '../system-roles';
import { User } from '../user';
import { UsersService } from '../users.service';
import {
  DataTableComponent,
  TableActionsDirective,
  TableFiltersDirective,
} from '../ui/data-table.component';
import { FormSheetComponent } from '../ui/form-sheet.component';
import { PageShellComponent } from '../ui/page-shell.component';
import { SpartanSharedModule } from '../ui/spartan-shared.module';
import { createAppColumnHelper, injectAppTable, injectTableCellContext } from '../ui/table/app-table';
import { ToastService as ToastrService } from '../ui/toast.service';

type PersonRow = {
  id?: number;
  person_id?: number;
  user_id?: number;
  doc_number?: string;
  first_name?: string;
  paternal_surname?: string;
  maternal_surname?: string;
  photo_url?: string;
  house_id?: number | null;
  block_house?: string | number | null;
  lot?: string | number | null;
  apartment?: string | null;
  property_category?: string;
  person_type?: string;
  status_validated?: string;
  status_reason?: string;
  status_system?: string;
  cel_number?: string;
  email?: string;
  gender?: string;
  birth_date?: string;
  type_doc?: string;
  role_system?: string;
  username_system?: string;
  force_password_change?: number | boolean;
};

type HouseRef = {
  house_id?: number | null;
  block_house?: string | number | null;
  lot?: string | number | null;
  apartment?: string | null;
};

const userHelper = createAppColumnHelper<User>();
const personHelper = createAppColumnHelper<PersonRow>();

import { PhotoPreviewService } from '../ui/photo-preview.service';
@Component({
  selector: 'app-user-avatar-cell',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgIcon],
  providers: [provideIcons({ lucideUser })],
  template: `
    @if (src()) {
      <button type="button" class="block size-11 overflow-hidden rounded-full border border-border focus:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label="Ver foto" (click)="$event.stopPropagation(); preview.open(src())">
        <img [src]="src()" alt="" class="h-full w-full object-cover" />
      </button>
    } @else {
      <div class="flex h-10 w-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <ng-icon name="lucideUser" size="1.15rem" />
      </div>
    }
  `,
})
export class UserAvatarCell {
  readonly preview = inject(PhotoPreviewService);
  private readonly cell = injectTableCellContext<unknown, { photo_url?: string }>();
  private readonly host = inject(UsersComponent);
  readonly src = computed(() => {
    const url = this.cell().row.original.photo_url;
    return url ? this.host.getPhotoUrl(url) : '';
  });
}

@Component({
  selector: 'app-user-status-cell',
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
export class UserStatusCell {
  private readonly cell = injectTableCellContext<unknown, User>();
  private readonly host = inject(UsersComponent);
  readonly active = computed(() => checkRegistroActivo(this.cell().row.original.status_system));
  readonly canManage = computed(() => this.host.canManageUsers());

  toggle(): void {
    this.host.toggleUserRegistro(this.cell().row.original);
  }
}

@Component({
  selector: 'app-user-actions-cell',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgIcon, SpartanSharedModule],
  providers: [provideIcons({ lucidePencil })],
  template: `
    @if (canManage()) {
      <button hlmBtn variant="ghost" size="icon" type="button" class="h-11 w-11" aria-label="Editar" (click)="edit()">
        <ng-icon name="lucidePencil" size="1.1rem" />
      </button>
    }
  `,
})
export class UserActionsCell {
  private readonly cell = injectTableCellContext<unknown, User>();
  private readonly host = inject(UsersComponent);
  readonly canManage = computed(() => this.host.canManageUsers());

  edit(): void {
    this.host.editUser(this.cell().row.original);
  }
}

@Component({
  selector: 'app-person-status-cell',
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
export class PersonStatusCell {
  private readonly cell = injectTableCellContext<unknown, PersonRow>();
  private readonly host = inject(UsersComponent);
  readonly active = computed(() => checkRegistroActivo(this.cell().row.original.status_system));
  readonly canManage = computed(() => this.host.canManageUsers());

  toggle(): void {
    this.host.togglePersonRegistro(this.cell().row.original);
  }
}

@Component({
  selector: 'app-person-actions-cell',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgIcon, SpartanSharedModule],
  providers: [provideIcons({ lucidePencil })],
  template: `
    @if (canManage()) {
      <button hlmBtn variant="ghost" size="icon" type="button" class="h-11 w-11" aria-label="Editar" (click)="edit()">
        <ng-icon name="lucidePencil" size="1.1rem" />
      </button>
    }
  `,
})
export class PersonActionsCell {
  private readonly cell = injectTableCellContext<unknown, PersonRow>();
  private readonly host = inject(UsersComponent);
  readonly canManage = computed(() => this.host.canManageUsers());

  edit(): void {
    this.host.editPerson(this.cell().row.original);
  }
}

@Component({
  selector: 'app-users',
  templateUrl: './users.component.html',
  styleUrls: ['./users.component.css'],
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
  providers: [provideIcons({ lucidePlus, lucideSearch })],
})
export class UsersComponent implements OnInit {
  private readonly usersService = inject(UsersService);
  private readonly entranceService = inject(EntranceService);
  private readonly toastr = inject(ToastrService);
  private readonly auth = inject(AuthService);
  private readonly navPerm = inject(NavPermissionService);
  private readonly cdr = inject(ChangeDetectorRef);

  readonly users = signal<User[]>([]);
  readonly houses = signal<House[]>([]);
  readonly personsWithoutUser = signal<PersonRow[]>([]);
  readonly searchTerm = signal('');
  readonly selectedBlock = signal('');
  readonly selectedLot = signal('');
  readonly selectedUserCategory = signal('');
  readonly personsSearchTerm = signal('');
  readonly personsSelectedBlock = signal('');
  readonly personsSelectedLot = signal('');
  readonly personsSelectedCategory = signal('');
  readonly usersPagination = signal({ pageIndex: 0, pageSize: 10 });
  readonly usersSorting = signal<{ id: string; desc: boolean }[]>([]);
  readonly personsPagination = signal({ pageIndex: 0, pageSize: 10 });
  readonly personsSorting = signal<{ id: string; desc: boolean }[]>([]);

  readonly showNewUserModal = signal(false);
  readonly showEditUserModal = signal(false);
  readonly showGiveAccessModal = signal(false);
  readonly activeTab = signal<'users' | 'persons'>('users');
  readonly loadingPersonsWithoutUser = signal(false);
  readonly hasLoadedPersonsWithoutUser = signal(false);
  readonly savingGiveAccess = signal(false);

  userToAdd: User = User.empty();
  userToEdit: User = User.empty();
  modalMode: 'users' | 'persons' = 'users';
  enableSystemAccessNew = true;
  enableSystemAccessEdit = true;
  giveAccessPerson: PersonRow | null = null;
  giveAccessUsername = '';
  giveAccessPassword = '';
  giveAccessRole = 'USUARIO';

  typeDocs: readonly IdentityDocumentType[] = IDENTITY_DOCUMENT_TYPES;
  genders: string[] = ['MASCULINO', 'FEMENINO'];
  roles: string[] = ['USUARIO', 'ADMINISTRADOR', 'OPERARIO'];
  status: string[] = [...STATUS_SYSTEM];
  status_validated: string[] = [...STATUS_VALIDATED];
  readonly labelStatusValidated = LABEL_STATUS_VALIDATED;
  readonly labelStatusSystem = LABEL_STATUS_SYSTEM;
  categories: string[] = ['PROPIETARIO', 'RESIDENTE', 'INVITADO', 'INQUILINO'];
  categoriesNewUser: string[] = ['PROPIETARIO', 'RESIDENTE', 'INQUILINO'];
  categoriesPersonsFilter: string[] = ['PROPIETARIO', 'RESIDENTE', 'INQUILINO', 'INVITADO'];

  readonly canManageUsers = computed(() => this.navPerm.canManage('users'));
  readonly isStaffReadOnlyUsers = computed(
    () => this.navPerm.canView('users') && !this.navPerm.canManage('users')
  );

  readonly uniqueBlocks = computed(() =>
    [...new Set(this.houses().map((h) => String(h.block_house ?? '')))].filter(Boolean).sort()
  );

  readonly uniqueLots = computed(() => this.lotsForBlock(this.selectedBlock()));
  readonly personsUniqueLots = computed(() => this.lotsForBlock(this.personsSelectedBlock()));

  readonly filteredUsers = computed(() => {
    const houses = this.houses();
    const searchTerm = this.searchTerm().trim();
    const selectedBlock = this.selectedBlock();
    const selectedLot = this.selectedLot();
    const selectedUserCategory = this.selectedUserCategory();
    const search = searchTerm.toLowerCase();
    return this.users().filter((u) => {
      const matchesSearch =
        !searchTerm ||
        `${u.paternal_surname} ${u.maternal_surname} ${u.first_name}`.toLowerCase().includes(search) ||
        (u.username_system || '').toLowerCase().includes(search) ||
        (u.cel_number && u.cel_number.toLowerCase().includes(search));
      const house = houses.find((h) => h.house_id === u.house_id);
      const blockVal = (house?.block_house ?? u.block_house ?? '').toString();
      const lotVal = (house?.lot ?? u.lot ?? '').toString();
      const matchesBlock = !selectedBlock || blockVal === selectedBlock;
      const matchesLot = !selectedLot || lotVal === selectedLot;
      const cat = this.listCategoryLabel(u);
      const matchesCategory =
        !selectedUserCategory || (cat !== '-' && cat === selectedUserCategory);
      return matchesSearch && matchesBlock && matchesLot && matchesCategory;
    });
  });

  readonly filteredPersonsWithoutUser = computed(() => {
    const houses = this.houses();
    const searchTerm = this.personsSearchTerm().trim();
    const selectedBlock = this.personsSelectedBlock();
    const selectedLot = this.personsSelectedLot();
    const selectedCategory = this.personsSelectedCategory();
    const search = searchTerm.toLowerCase();
    return this.personsWithoutUser().filter((p) => {
      const fullName = `${p.paternal_surname || ''} ${p.maternal_surname || ''} ${p.first_name || ''}`.toLowerCase();
      const doc = (p.doc_number || '').toString().toLowerCase();
      const cel = (p.cel_number || '').toString().toLowerCase();
      const email = (p.email || '').toString().toLowerCase();
      const matchesSearch =
        !searchTerm ||
        fullName.includes(search) ||
        doc.includes(search) ||
        cel.includes(search) ||
        email.includes(search);
      const house = houses.find((h) => Number(h.house_id) === Number(p.house_id));
      const blockVal = (house?.block_house ?? p.block_house ?? '').toString();
      const lotVal = (house?.lot ?? p.lot ?? '').toString();
      const matchesBlock = !selectedBlock || blockVal === selectedBlock;
      const matchesLot = !selectedLot || lotVal === selectedLot;
      const cat = this.listCategoryLabel(p);
      const matchesCategory = !selectedCategory || (cat !== '-' && cat === selectedCategory);
      return matchesSearch && matchesBlock && matchesLot && matchesCategory;
    });
  });

  readonly usersEmptyMessage = computed(() =>
    this.users().length === 0 ? 'No hay usuarios' : 'No hay usuarios con estos filtros'
  );

  readonly personsEmptyMessage = computed(() =>
    this.personsWithoutUser().length === 0
      ? 'No hay personas sin acceso.'
      : 'No hay personas con estos filtros'
  );

  private readonly userColumns = userHelper.columns([
    userHelper.display({
      id: 'photo',
      header: 'Foto',
      cell: () => flexRenderComponent(UserAvatarCell),
      enableSorting: false,
    }),
    userHelper.accessor(
      (row) => `${row.paternal_surname || ''} ${row.maternal_surname || ''} ${row.first_name || ''}`.trim().toUpperCase(),
      { id: 'name', header: 'Nombre', enableSorting: true }
    ),
    userHelper.accessor((row) => (row.username_system || '').toUpperCase(), {
      id: 'username',
      header: 'Usuario',
      enableSorting: true,
    }),
    userHelper.accessor((row) => this.getHouseLocation(row), {
      id: 'house',
      header: 'Domicilio',
      enableSorting: true,
    }),
    userHelper.accessor((row) => this.listCategoryLabel(row), {
      id: 'category',
      header: 'Categoría',
      enableSorting: true,
    }),
    userHelper.accessor((row) => (row.status_validated || 'PERMITIDO').toUpperCase(), {
      id: 'status_validated',
      header: LABEL_STATUS_VALIDATED,
      enableSorting: true,
    }),
    userHelper.display({
      id: 'status',
      header: LABEL_STATUS_SYSTEM,
      cell: () => flexRenderComponent(UserStatusCell),
      enableSorting: false,
    }),
    userHelper.accessor((row) => row.cel_number || '-', {
      id: 'cel',
      header: 'Número',
      enableSorting: true,
    }),
    userHelper.display({
      id: 'actions',
      header: 'Acciones',
      cell: () => flexRenderComponent(UserActionsCell),
      enableSorting: false,
    }),
  ]);

  private readonly personColumns = personHelper.columns([
    personHelper.display({
      id: 'photo',
      header: 'Foto',
      cell: () => flexRenderComponent(UserAvatarCell),
      enableSorting: false,
    }),
    personHelper.accessor((row) => row.doc_number || '-', {
      id: 'doc',
      header: 'Documento',
      enableSorting: true,
    }),
    personHelper.accessor(
      (row) => `${row.paternal_surname || ''} ${row.maternal_surname || ''} ${row.first_name || ''}`.trim(),
      { id: 'name', header: 'Nombre', enableSorting: true }
    ),
    personHelper.accessor((row) => this.getHouseLocation(row), {
      id: 'house',
      header: 'Domicilio',
      enableSorting: true,
    }),
    personHelper.accessor((row) => this.listCategoryLabel(row), {
      id: 'category',
      header: 'Categoría',
      enableSorting: true,
    }),
    personHelper.accessor((row) => (row.status_validated || 'PERMITIDO').toUpperCase(), {
      id: 'status_validated',
      header: LABEL_STATUS_VALIDATED,
      enableSorting: true,
    }),
    personHelper.display({
      id: 'status',
      header: LABEL_STATUS_SYSTEM,
      cell: () => flexRenderComponent(PersonStatusCell),
      enableSorting: false,
    }),
    personHelper.accessor((row) => `${row.cel_number || '-'} / ${row.email || '-'}`, {
      id: 'contact',
      header: 'Cel / Email',
      enableSorting: true,
    }),
    personHelper.display({
      id: 'actions',
      header: 'Acciones',
      cell: () => flexRenderComponent(PersonActionsCell),
      enableSorting: false,
    }),
  ]);

  readonly usersTable = injectAppTable(() => ({
    columns: this.userColumns,
    data: this.filteredUsers(),
    getRowId: (row) => String(row.user_id || row.doc_number || ''),
    state: {
      pagination: this.usersPagination(),
      sorting: this.usersSorting(),
    },
    onPaginationChange: (updater) => {
      this.usersPagination.update((prev) =>
        typeof updater === 'function' ? updater(prev) : updater
      );
    },
    onSortingChange: (updater) => {
      this.usersSorting.update((prev) =>
        typeof updater === 'function' ? updater(prev) : updater
      );
    },
  }));

  readonly personsTable = injectAppTable(() => ({
    columns: this.personColumns,
    data: this.filteredPersonsWithoutUser(),
    getRowId: (row) => String(row.id || row.person_id || row.doc_number || ''),
    state: {
      pagination: this.personsPagination(),
      sorting: this.personsSorting(),
    },
    onPaginationChange: (updater) => {
      this.personsPagination.update((prev) =>
        typeof updater === 'function' ? updater(prev) : updater
      );
    },
    onSortingChange: (updater) => {
      this.personsSorting.update((prev) =>
        typeof updater === 'function' ? updater(prev) : updater
      );
    },
  }));

  ngOnInit(): void {
    this.usersService.getAllUsers().subscribe((res: unknown) => {
      this.users.set(this.unwrapList<User>(res));
    });
    this.entranceService.getAllHouses().subscribe((resHouses: unknown) => {
      this.houses.set(this.unwrapList<House>(resHouses));
    });
  }

  setActiveTab(tab: 'users' | 'persons'): void {
    this.activeTab.set(tab);
    if (tab === 'persons') {
      this.loadPersonsWithoutUser();
    }
  }

  onUsersSearchChange(value: string): void {
    this.searchTerm.set(value);
    this.resetUsersPage();
  }

  onUsersBlockChange(value: string): void {
    this.selectedBlock.set(value);
    this.selectedLot.set('');
    this.resetUsersPage();
  }

  onUsersLotChange(value: string): void {
    this.selectedLot.set(value);
    this.resetUsersPage();
  }

  onUsersCategoryChange(value: string): void {
    this.selectedUserCategory.set(value);
    this.resetUsersPage();
  }

  onPersonsSearchChange(value: string): void {
    this.personsSearchTerm.set(value);
    this.resetPersonsPage();
  }

  onPersonsBlockChange(value: string): void {
    this.personsSelectedBlock.set(value);
    this.personsSelectedLot.set('');
    this.resetPersonsPage();
  }

  onPersonsLotChange(value: string): void {
    this.personsSelectedLot.set(value);
    this.resetPersonsPage();
  }

  onPersonsCategoryChange(value: string): void {
    this.personsSelectedCategory.set(value);
    this.resetPersonsPage();
  }

  listCategoryLabel(u: { property_category?: string | null; person_type?: string | null }): string {
    const raw = (u?.property_category ?? u?.person_type ?? '').toString().trim().toUpperCase();
    return raw || '-';
  }

  getHouseLocation(u: HouseRef): string {
    const house = this.houses().find((h) => h.house_id === u.house_id);
    const mz = (house?.block_house ?? u.block_house ?? '-').toString().toUpperCase();
    const lt = (house?.lot ?? u.lot ?? '-').toString().toUpperCase();
    const apt = (house?.apartment ?? u.apartment ?? '').toString().trim();
    let output = `MZ:${mz} LT:${lt}`;
    if (apt !== '') {
      output += ` DPTO:${apt.toUpperCase()}`;
    }
    return output;
  }

  getPhotoUrl(photoUrl: string): string {
    if (!photoUrl) return '';
    if (photoUrl.startsWith('http://') || photoUrl.startsWith('https://')) {
      const pub = (environment.publicAppUrl || '').replace(/\/$/, '');
      if (pub) {
        try {
          const parsed = new URL(photoUrl);
          if (parsed.pathname.startsWith('/assets/')) {
            const apiOrigin = new URL(
              environment.baseUrl.endsWith('/') ? environment.baseUrl : `${environment.baseUrl}/`
            ).origin;
            if (parsed.origin === apiOrigin) {
              return `${pub}${parsed.pathname}${parsed.search}`;
            }
          }
        } catch {
          /* seguir */
        }
      }
      return photoUrl;
    }
    if (photoUrl.startsWith('/assets/')) {
      const origin = (environment.publicAppUrl || '').replace(/\/$/, '');
      return origin ? `${origin}${photoUrl}` : photoUrl;
    }
    if (photoUrl.startsWith('/')) {
      return environment.baseUrl + photoUrl;
    }
    return photoUrl;
  }

  searchUser(doc_number: string): void {
    const type = normalizeIdentityDocumentType(this.userToAdd.type_doc);
    if (!type || !isValidIdentityDocument(type, doc_number)) {
      this.toastr.warning(identityDocumentError(type));
      return;
    }
    const normalizedDoc = normalizeIdentityDocument(type, doc_number);
    this.userToAdd.doc_number = normalizedDoc;
    this.usersService.getUserByDocNumber(normalizedDoc).subscribe((resExistentUser: User) => {
      if (resExistentUser.user_id) {
        if (resExistentUser.role_system != 'SN' && resExistentUser.role_system != 'NINGUNO' && resExistentUser.role_system != '') {
          this.clean();
          this.toastr.warning('El usuario ya existe');
        } else {
          this.toastr.success('Datos obtenidos correctamente');
          this.userToAdd = resExistentUser;
          this.cdr.markForCheck();
        }
      } else if (canLookupReniec(type, normalizedDoc)) {
        this.usersService.getUserFromReniec(normalizedDoc).subscribe((resReniecUser: any) => {
          if (resReniecUser && resReniecUser['success']) {
            this.toastr.success('Datos obtenidos correctamente');
            this.userToAdd.type_doc = 'DNI';
            this.userToAdd.first_name = resReniecUser['data']['nombres'];
            this.userToAdd.paternal_surname = resReniecUser['data']['apellido_paterno'];
            this.userToAdd.maternal_surname = resReniecUser['data']['apellido_materno'];
            this.userToAdd.gender = resReniecUser['data']['sexo'];
            this.userToAdd.birth_date = resReniecUser['data']['fecha_nacimiento'];
            this.userToAdd.civil_status = resReniecUser['data']['estado_civil'];
            this.userToAdd.address_reniec = resReniecUser['data']['direccion_completa'];
            this.userToAdd.district = resReniecUser['data']['distrito'];
            this.userToAdd.province = resReniecUser['data']['provincia'];
            this.userToAdd.region = resReniecUser['data']['departamento'];
            this.onNewUserNameFieldsChange();
            this.cdr.markForCheck();
          } else {
            this.noData();
          }
        }, () => {
          this.noData();
        });
      } else {
        this.noData();
      }
    });
  }

  normalizeNewDocument(): void {
    const type = normalizeIdentityDocumentType(this.userToAdd.type_doc);
    if (type) this.userToAdd.doc_number = normalizeIdentityDocument(type, this.userToAdd.doc_number);
  }

  noData(): void {
    this.userToAdd = User.empty();
    this.toastr.info('No se encontraron datos');
    this.cdr.markForCheck();
  }

  clean(): void {
    this.userToAdd = User.empty();
    this.userToEdit = User.empty();
    this.closeUserModals();
  }

  newUser(): void {
    this.modalMode = 'users';
    this.userToAdd = User.empty();
    this.userToAdd.force_password_change = 1;
    this.userToAdd.username_system = '';
    this.userToAdd.role_system = this.roles[0] || 'USUARIO';
    this.userToAdd.status_validated = 'PERMITIDO';
    this.userToAdd.status_system = 'ACTIVO';
    this.enableSystemAccessNew = true;
    this.showNewUserModal.set(true);
  }

  newPerson(): void {
    this.modalMode = 'persons';
    this.userToAdd = User.empty();
    this.userToAdd.type_doc = 'DNI';
    this.userToAdd.status_validated = 'PERMITIDO';
    this.userToAdd.status_system = 'ACTIVO';
    this.userToAdd.property_category = '';
    this.userToAdd.house_id = null as any;
    this.userToAdd.force_password_change = 0;
    this.userToAdd.role_system = '';
    this.userToAdd.username_system = '';
    this.enableSystemAccessNew = false;
    this.showNewUserModal.set(true);
  }

  private normalizeUsernamePart(value: string): string {
    return (value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9]/g, '')
      .toLowerCase();
  }

  private buildSuggestedUsername(firstName: string, paternalSurname: string): string {
    const initial = this.normalizeUsernamePart((firstName || '').trim()).charAt(0);
    const lastName = this.normalizeUsernamePart((paternalSurname || '').trim());
    return `${initial}${lastName}`;
  }

  private buildIncrementalUsername(base: string): string {
    const normalizedBase = (base || '').trim().toLowerCase();
    if (!normalizedBase) {
      return '';
    }

    const existing = new Set(
      (this.users() || [])
        .map((u: any) => (u?.username_system || '').toString().trim().toLowerCase())
        .filter((u: string) => !!u)
    );

    let candidate = normalizedBase;
    let i = 2;
    while (existing.has(candidate)) {
      candidate = `${normalizedBase}${i}`;
      i += 1;
    }
    return candidate;
  }

  onNewUserNameFieldsChange(): void {
    if (this.modalMode === 'persons' && !this.enableSystemAccessNew) {
      return;
    }
    const base = this.buildSuggestedUsername(this.userToAdd.first_name, this.userToAdd.paternal_surname);
    this.userToAdd.username_system = this.buildIncrementalUsername(base);
  }

  private ensureSuggestedUsernameFor(target: User): void {
    if ((target.username_system || '').toString().trim()) {
      return;
    }
    const base = this.buildSuggestedUsername(target.first_name || '', target.paternal_surname || '');
    target.username_system = this.buildIncrementalUsername(base);
  }

  onToggleSystemAccessNew(): void {
    if (!this.enableSystemAccessNew) {
      this.userToAdd.username_system = '';
      this.userToAdd.role_system = '';
      this.userToAdd.force_password_change = 0;
      return;
    }
    this.userToAdd.role_system = this.roles[0] || 'USUARIO';
    this.userToAdd.force_password_change = 1;
    this.ensureSuggestedUsernameFor(this.userToAdd);
  }

  onToggleSystemAccessEdit(): void {
    if (this.enableSystemAccessEdit) {
      this.userToEdit.role_system = this.userToEdit.role_system || 'USUARIO';
      this.userToEdit.force_password_change = Number(this.userToEdit.force_password_change ? 1 : 0) || 1;
      this.ensureSuggestedUsernameFor(this.userToEdit);
    }
  }

  editUser(user: User): void {
    this.modalMode = 'users';
    this.enableSystemAccessEdit = true;
    this.userToEdit = { ...user };
    this.userToEdit.force_password_change = Number((this.userToEdit as any).force_password_change || 0);

    const normalizeGender = (value: any): string => {
      const g = (value || '').toString().trim().toUpperCase();
      if (g === 'M' || g === 'MASCULINO') return 'MASCULINO';
      if (g === 'F' || g === 'FEMENINO') return 'FEMENINO';
      return g;
    };

    this.userToEdit.gender = normalizeGender(this.userToEdit.gender);

    const userId = Number((user as any).user_id || 0);
    if (userId > 0) {
      this.usersService.getUserById(userId).subscribe({
        next: (dbUser: any) => {
          if (!dbUser) return;
          this.userToEdit = {
            ...this.userToEdit,
            ...dbUser,
            gender: normalizeGender(dbUser.gender ?? this.userToEdit.gender),
            cel_number: dbUser.cel_number ?? this.userToEdit.cel_number,
            property_category: dbUser.property_category ?? this.userToEdit.property_category,
            force_password_change: Number((dbUser as any).force_password_change || this.userToEdit.force_password_change || 0),
          } as User;
          this.cdr.markForCheck();
        },
        error: () => {
          // Mantener datos locales si falla la recarga puntual desde BD.
        },
      });
    }
    this.showEditUserModal.set(true);
  }

  editPerson(person: PersonRow): void {
    this.modalMode = 'persons';
    this.enableSystemAccessEdit = false;
    this.userToEdit = { ...(person as any) } as User;
    this.userToEdit.property_category = (person.property_category || person.person_type || this.userToEdit.property_category || 'RESIDENTE').toString().toUpperCase();
    this.userToEdit.user_id = Number(person.user_id || 0);
    this.userToEdit.force_password_change = Number((this.userToEdit as any).force_password_change || 0);
    if (!this.userToEdit.role_system) this.userToEdit.role_system = 'USUARIO';
    if (!this.userToEdit.status_validated) this.userToEdit.status_validated = 'PERMITIDO';
    if (!this.userToEdit.status_system) this.userToEdit.status_system = 'ACTIVO';
    this.showEditUserModal.set(true);
  }

  closeUserModals(): void {
    this.showNewUserModal.set(false);
    this.showEditUserModal.set(false);
    this.showGiveAccessModal.set(false);
  }

  isRegistroActivo(value: string | null | undefined): boolean {
    return checkRegistroActivo(value);
  }

  onRegistroToggleModel(target: { status_system?: string }, active: boolean): void {
    target.status_system = active ? 'ACTIVO' : 'INACTIVO';
  }

  toggleUserRegistro(u: User): void {
    if (!this.canManageUsers()) return;
    const prev = u.status_system || 'ACTIVO';
    const next = toggleRegistroValue(prev);
    u.status_system = next;
    this.users.update((list) => [...list]);
    const payload = { ...u, status_system: next } as any;
    delete payload.password_system;
    this.usersService.updateUser(payload).subscribe({
      next: (res) => {
        if (res) {
          this.toastr.success(`${LABEL_STATUS_SYSTEM}: ${next}`);
        } else {
          u.status_system = prev;
          this.users.update((list) => [...list]);
          this.toastr.error('Error al actualizar el estado del registro');
        }
      },
      error: () => {
        u.status_system = prev;
        this.users.update((list) => [...list]);
        this.toastr.error('Error al actualizar el estado del registro');
      },
    });
  }

  togglePersonRegistro(p: PersonRow): void {
    if (!this.canManageUsers()) return;
    const personId = Number(p?.id || p?.person_id || 0);
    if (!personId) {
      this.toastr.error('No se encontró el ID de la persona.');
      return;
    }
    const prev = p.status_system || 'ACTIVO';
    const next = toggleRegistroValue(prev);
    p.status_system = next;
    this.personsWithoutUser.update((list) => [...list]);
    this.usersService.updatePerson(personId, { status_system: next }).subscribe({
      next: () => this.toastr.success(`${LABEL_STATUS_SYSTEM}: ${next}`),
      error: () => {
        p.status_system = prev;
        this.personsWithoutUser.update((list) => [...list]);
        this.toastr.error('Error al actualizar el estado del registro');
      },
    });
  }

  isStaffRole(role: string | undefined | null): boolean {
    return isStaffRoleSystemValue(role);
  }

  hasSelectedHouseId(u: User): boolean {
    const hid = Number(u?.house_id) || 0;
    return hid > 0;
  }

  saveNewUser(): void {
    if (this.modalMode === 'persons') {
      this.saveNewPerson();
      return;
    }

    const validationMsg = this.validateNewUserAdminModal();
    if (validationMsg) {
      this.toastr.error(validationMsg);
      return;
    }
    this.userToAdd.password_system = this.userToAdd.doc_number;
    const photoNew = this.optionalPhotoUrlByGender(this.userToAdd.gender);
    if (photoNew) {
      this.userToAdd.photo_url = photoNew;
    } else {
      delete (this.userToAdd as any).photo_url;
    }
    this.userToAdd.status_system = 'ACTIVO';
    this.userToAdd.force_password_change = Number(this.userToAdd.force_password_change ? 1 : 0);

    const hid = Number(this.userToAdd.house_id) || 0;
    if (hid <= 0 && isStaffRoleSystemValue(this.userToAdd.role_system)) {
      this.userToAdd.property_category = '';
      (this.userToAdd as any).person_type = null;
    }

    this.usersService.getUserByDocNumber(this.userToAdd.doc_number).subscribe((resExistentUser: User) => {
      const existingId = Number((resExistentUser as any)?.user_id || 0);
      if (existingId) {
        this.userToAdd.user_id = existingId;

        if (
          resExistentUser.role_system &&
          resExistentUser.role_system !== 'NINGUNO' &&
          resExistentUser.role_system !== 'SN'
        ) {
          this.toastr.warning('El usuario ya existe');
          return;
        }
      }

      if (this.userToAdd.user_id && this.userToAdd.user_id !== 0) {
        this.usersService.updateUser(this.userToAdd).subscribe({
          next: (resUpdateUser) => {
            if (resUpdateUser) {
              this.handleSuccess();
            }
          },
          error: (error) => {
            this.toastr.error('Error al guardar el usuario. Inténtalo nuevamente.');
            console.error(error);
          },
          complete: () => {},
        });
      } else {
        this.usersService.addUser(this.userToAdd).subscribe({
          next: (resAddUser) => {
            if (resAddUser) {
              this.handleSuccess();
            }
          },
          error: (error) => {
            this.toastr.error('Error al guardar el usuario. Inténtalo nuevamente.');
            console.error(error);
          },
          complete: () => {},
        });
      }
    });
  }

  private saveNewPerson(): void {
    const validationMsg = this.validateNewPersonModal();
    if (validationMsg) {
      this.toastr.error(validationMsg);
      return;
    }

    const hid = Number(this.userToAdd.house_id) || 0;
    let personType = this.trim(this.userToAdd.property_category) || 'RESIDENTE';
    if (hid <= 0 && isStaffRoleSystemValue(this.userToAdd.role_system)) {
      personType = '';
    }
    const personPayload: any = {
      type_doc: this.userToAdd.type_doc || 'DNI',
      doc_number: this.userToAdd.doc_number,
      first_name: this.userToAdd.first_name,
      paternal_surname: this.userToAdd.paternal_surname,
      maternal_surname: this.userToAdd.maternal_surname || '',
      gender: this.userToAdd.gender || undefined,
      birth_date: this.userToAdd.birth_date || undefined,
      cel_number: this.userToAdd.cel_number || undefined,
      email: this.userToAdd.email || undefined,
      house_id: hid > 0 ? hid : undefined,
      person_type: (personType || null) as string | null,
      status_validated: this.userToAdd.status_validated || 'PERMITIDO',
      status_reason: this.userToAdd.status_reason || '',
      status_system: this.userToAdd.status_system || 'ACTIVO',
    };
    const photoPerson = this.optionalPhotoUrlByGender(this.userToAdd.gender);
    if (photoPerson) {
      personPayload.photo_url = photoPerson;
    }

    this.usersService.createPerson(personPayload).subscribe({
      next: (res: any) => {
        const personId = Number(res?.data?.id || res?.id || 0);
        if (this.enableSystemAccessNew && personId) {
          this.ensureSuggestedUsernameFor(this.userToAdd);
          if (!(this.userToAdd.username_system || '').trim()) {
            this.toastr.warning('No se pudo generar un usuario automáticamente. Completa el campo Usuario.');
            return;
          }
          this.usersService.createUserFromPerson({
            person_id: personId,
            username_system: (this.userToAdd.username_system || '').trim(),
            password_system: (this.userToAdd.doc_number || '').trim(),
            role_system: this.userToAdd.role_system || 'USUARIO',
            force_password_change: Number(this.userToAdd.force_password_change ? 1 : 0),
          }).subscribe({
            next: () => {
              this.toastr.success('Persona creada y acceso habilitado.');
              this.afterPersonAccessChange('new');
            },
            error: (err) => {
              this.toastr.warning(err?.error?.error || 'Persona creada, pero no se pudo dar acceso al sistema.');
              this.afterPersonOnlyChange('new');
            },
          });
          return;
        }

        this.toastr.success('Persona creada correctamente.');
        this.afterPersonOnlyChange('new');
      },
      error: (err) => {
        this.toastr.error(err?.error?.error || 'Error al crear la persona.');
      },
    });
  }

  private trim(v: string | undefined | null): string {
    return (v ?? '').toString().trim();
  }

  private optionalPhotoUrlByGender(gender: string | undefined | null): string | undefined {
    const g = (gender ?? '').toString().trim().toUpperCase();
    if (!g) {
      return undefined;
    }
    const origin = (environment.publicAppUrl || '').replace(/\/$/, '');
    const path = g === 'MASCULINO' || g === 'M' ? '/assets/user-male.png' : '/assets/user-female.png';
    return origin ? `${origin}${path}` : path;
  }

  private validatePersonCoreRequired(u: User): string | null {
    const type = normalizeIdentityDocumentType(u.type_doc);
    if (!type) {
      return 'Seleccione el tipo de documento.';
    }
    if (!isValidIdentityDocument(type, u.doc_number)) {
      return identityDocumentError(type);
    }
    u.type_doc = type;
    u.doc_number = normalizeIdentityDocument(type, u.doc_number);
    if (!this.trim(u.paternal_surname)) {
      return 'El apellido paterno es obligatorio.';
    }
    if (!this.trim(u.maternal_surname)) {
      return 'El apellido materno es obligatorio.';
    }
    if (!this.trim(u.first_name)) {
      return 'Los nombres son obligatorios.';
    }
    if (!this.trim(u.status_validated)) {
      return 'Seleccione el estado de validación.';
    }
    return null;
  }

  private validateNewUserAdminModal(): string | null {
    const core = this.validatePersonCoreRequired(this.userToAdd);
    if (core) {
      return core;
    }
    const hid = Number(this.userToAdd.house_id) || 0;
    if (hid <= 0 && !isStaffRoleSystemValue(this.userToAdd.role_system)) {
      return 'Seleccione el domicilio (obligatorio para rol USUARIO / vecinos).';
    }
    if (hid > 0 && !this.trim(this.userToAdd.property_category)) {
      return 'Seleccione la categoría en el domicilio.';
    }
    if (!this.trim(this.userToAdd.username_system)) {
      return 'Indique el usuario de acceso al sistema.';
    }
    if (!this.trim(this.userToAdd.role_system)) {
      return 'Seleccione el rol en el sistema.';
    }
    if (this.trim(this.userToAdd.property_category).toUpperCase() === 'INVITADO') {
      return 'INVITADO no puede tener usuario de sistema. Use PROPIETARIO, RESIDENTE o INQUILINO.';
    }
    return null;
  }

  private validateNewPersonModal(): string | null {
    const u = this.userToAdd;
    const type = normalizeIdentityDocumentType(u.type_doc);
    if (!type) {
      return 'Seleccione el tipo de documento.';
    }
    if (!isValidIdentityDocument(type, u.doc_number)) {
      return identityDocumentError(type);
    }
    u.type_doc = type;
    u.doc_number = normalizeIdentityDocument(type, u.doc_number);
    if (!this.trim(u.paternal_surname)) {
      return 'El apellido paterno es obligatorio.';
    }
    if (!this.trim(u.maternal_surname)) {
      return 'El apellido materno es obligatorio.';
    }
    if (!this.trim(u.first_name)) {
      return 'Los nombres son obligatorios.';
    }
    const hid = Number(u.house_id) || 0;
    if (hid > 0 && !this.trim(u.property_category)) {
      return 'Si selecciona domicilio, indique la categoría.';
    }
    if (!this.trim(u.status_validated)) {
      return 'Seleccione el estado de validación.';
    }
    if (this.enableSystemAccessNew) {
      if (this.trim(this.userToAdd.property_category).toUpperCase() === 'INVITADO') {
        return 'No se puede dar acceso al sistema a INVITADO. Cambie primero el tipo a PROPIETARIO, RESIDENTE o INQUILINO.';
      }
      if (!this.trim(this.userToAdd.username_system)) {
        return 'Indique el usuario de acceso al sistema.';
      }
      if (!this.trim(this.userToAdd.role_system)) {
        return 'Seleccione el rol en el sistema.';
      }
    }
    return null;
  }

  private handleSuccess(): void {
    this.closeUserModals();
    this.clean();
    this.usersService.getAllUsers().subscribe((res: unknown) => {
      this.users.set(this.unwrapList<User>(res));
      this.toastr.success('Usuario guardado correctamente');
    });
  }

  saveEditUser(): void {
    if (this.modalMode === 'persons') {
      this.saveEditPerson();
      return;
    }
    const documentType = normalizeIdentityDocumentType(this.userToEdit.type_doc);
    if (!documentType || !isValidIdentityDocument(documentType, this.userToEdit.doc_number)) {
      this.toastr.error(identityDocumentError(documentType));
      return;
    }
    this.userToEdit.type_doc = documentType;
    this.userToEdit.doc_number = normalizeIdentityDocument(documentType, this.userToEdit.doc_number);

    this.userToEdit.force_password_change = Number(this.userToEdit.force_password_change ? 1 : 0);
    const userUpdatePayload = { ...this.userToEdit } as any;
    if (userUpdatePayload.force_password_change === 1) {
      userUpdatePayload.password_system = (this.userToEdit.doc_number || '').toString().trim();
    } else {
      delete userUpdatePayload.password_system;
    }
    this.usersService.updateUser(userUpdatePayload).subscribe((resUpdateUser) => {
      if (resUpdateUser) {
        this.handleSuccess();
      }
    });
  }

  private saveEditPerson(): void {
    const personId = Number((this.userToEdit as any).id || (this.userToEdit as any).person_id || 0);
    if (!personId) {
      this.toastr.error('No se encontró el ID de la persona para editar.');
      return;
    }
    if (
      this.enableSystemAccessEdit &&
      this.trim(this.userToEdit.property_category).toUpperCase() === 'INVITADO'
    ) {
      this.toastr.error(
        'No se puede dar acceso al sistema a INVITADO. Cambie primero el tipo a PROPIETARIO, RESIDENTE o INQUILINO.'
      );
      return;
    }

    const personPayload: any = {
      first_name: this.userToEdit.first_name,
      paternal_surname: this.userToEdit.paternal_surname,
      maternal_surname: this.userToEdit.maternal_surname,
      gender: this.userToEdit.gender,
      birth_date: this.userToEdit.birth_date,
      cel_number: this.userToEdit.cel_number,
      email: this.userToEdit.email,
      house_id: this.userToEdit.house_id,
      person_type: this.userToEdit.property_category || 'RESIDENTE',
      status_validated: this.userToEdit.status_validated || 'PERMITIDO',
      status_reason: this.userToEdit.status_reason || '',
      status_system: this.userToEdit.status_system || 'ACTIVO',
    };

    this.usersService.updatePerson(personId, personPayload).subscribe({
      next: () => {
        const existingUserId = Number((this.userToEdit as any).user_id || 0);

        if (this.enableSystemAccessEdit && existingUserId) {
          this.userToEdit.force_password_change = Number(this.userToEdit.force_password_change ? 1 : 0);
          const userUpdatePayload = { ...this.userToEdit } as any;
          if (userUpdatePayload.force_password_change === 1) {
            userUpdatePayload.password_system = (this.userToEdit.doc_number || '').toString().trim();
          } else {
            delete userUpdatePayload.password_system;
          }
          this.usersService.updateUser(userUpdatePayload).subscribe({
            next: () => {
              this.toastr.success('Persona y acceso al sistema actualizados correctamente.');
              this.afterPersonAccessChange('edit');
            },
            error: (err) => {
              this.toastr.warning(err?.error?.error || 'Persona actualizada, pero no se pudo actualizar el acceso al sistema.');
              this.afterPersonOnlyChange('edit');
            },
          });
          return;
        }

        if (this.enableSystemAccessEdit && !existingUserId) {
          this.ensureSuggestedUsernameFor(this.userToEdit);
          if (!(this.userToEdit.username_system || '').trim()) {
            this.toastr.warning('No se pudo generar un usuario automáticamente. Completa el campo Usuario.');
            return;
          }
          this.usersService.createUserFromPerson({
            person_id: personId,
            username_system: (this.userToEdit.username_system || '').trim(),
            password_system: (this.userToEdit.doc_number || '').trim(),
            role_system: this.userToEdit.role_system || 'USUARIO',
            force_password_change: Number(this.userToEdit.force_password_change ? 1 : 0),
          }).subscribe({
            next: () => {
              this.toastr.success('Persona actualizada y acceso habilitado.');
              this.afterPersonAccessChange('edit');
            },
            error: (err) => {
              this.toastr.warning(err?.error?.error || 'Persona actualizada, pero no se pudo dar acceso al sistema.');
              this.afterPersonOnlyChange('edit');
            },
          });
          return;
        }

        this.toastr.success('Persona actualizada correctamente.');
        this.afterPersonOnlyChange('edit');
      },
      error: (err) => {
        this.toastr.error(err?.error?.error || 'Error al actualizar la persona.');
      },
    });
  }

  private afterPersonOnlyChange(_which: 'new' | 'edit' = 'edit'): void {
    this.closeUserModals();
    this.clean();
    this.loadPersonsWithoutUser();
    this.usersService.getAllUsers().subscribe((res: unknown) => {
      this.users.set(this.unwrapList<User>(res));
    });
    this.activeTab.set('persons');
  }

  private afterPersonAccessChange(_which: 'new' | 'edit' = 'edit'): void {
    this.closeUserModals();
    this.clean();
    this.loadPersonsWithoutUser();
    this.usersService.getAllUsers().subscribe((res: unknown) => {
      this.users.set(this.unwrapList<User>(res));
    });
    this.activeTab.set('users');
  }

  loadPersonsWithoutUser(): void {
    this.loadingPersonsWithoutUser.set(true);
    this.usersService.getPersons({ without_user: 1 }).subscribe({
      next: (res: any) => {
        this.loadingPersonsWithoutUser.set(false);
        this.hasLoadedPersonsWithoutUser.set(true);
        const raw = res && res.data ? res.data : Array.isArray(res) ? res : [];
        this.personsWithoutUser.set(
          (raw || []).map((p: any) => ({
            ...p,
            property_category: (p?.property_category || p?.person_type || 'RESIDENTE').toString().toUpperCase(),
          }))
        );
        this.resetPersonsPage();
      },
      error: () => {
        this.loadingPersonsWithoutUser.set(false);
        this.toastr.error('No se pudo cargar la lista de personas sin acceso.');
      },
    });
  }

  openGiveAccessModal(person: PersonRow): void {
    this.giveAccessPerson = person;
    this.giveAccessUsername = '';
    this.giveAccessPassword = '';
    this.giveAccessRole = 'USUARIO';
    this.showGiveAccessModal.set(true);
  }

  saveGiveAccess(): void {
    if (!this.giveAccessPerson || !this.giveAccessUsername?.trim() || !this.giveAccessPassword?.trim()) {
      this.toastr.error('Complete usuario y contraseña.');
      return;
    }
    const pt = String(this.giveAccessPerson?.property_category || this.giveAccessPerson?.person_type || '')
      .trim()
      .toUpperCase();
    if (pt === 'INVITADO') {
      this.toastr.error(
        'No se puede dar acceso a INVITADO. Edite la persona y cambie el tipo a PROPIETARIO, RESIDENTE o INQUILINO.'
      );
      return;
    }
    this.savingGiveAccess.set(true);
    this.usersService.createUserFromPerson({
      person_id: this.giveAccessPerson.id,
      username_system: this.giveAccessUsername.trim(),
      password_system: this.giveAccessPassword,
      role_system: this.giveAccessRole,
    }).subscribe({
      next: () => {
        this.savingGiveAccess.set(false);
        this.toastr.success('Usuario creado. La persona ya puede iniciar sesión.');
        this.closeUserModals();
        this.loadPersonsWithoutUser();
        this.usersService.getAllUsers().subscribe((res: unknown) => {
          this.users.set(this.unwrapList<User>(res));
        });
      },
      error: (err) => {
        this.savingGiveAccess.set(false);
        this.toastr.error(err?.error?.error || err?.message || 'Error al crear usuario.');
      },
    });
  }

  private lotsForBlock(block: string): string[] {
    const source = block
      ? this.houses().filter((h) => String(h.block_house ?? '') === block)
      : this.houses();
    return [...new Set(source.map((h) => String(h.lot ?? '')))].filter(Boolean).sort(
      (a, b) => parseInt(a, 10) - parseInt(b, 10)
    );
  }

  private resetUsersPage(): void {
    this.usersPagination.update((p) => ({ ...p, pageIndex: 0 }));
  }

  private resetPersonsPage(): void {
    this.personsPagination.update((p) => ({ ...p, pageIndex: 0 }));
  }

  private unwrapList<T>(res: unknown): T[] {
    if (Array.isArray(res)) return res as T[];
    const data = (res as { data?: T[] } | null)?.data;
    return Array.isArray(data) ? data : [];
  }
}
