import { ModalUppercaseDirective } from './modal-uppercase.directive';
import { PhotoSourcePickerComponent } from '../shared/photo-source-picker/photo-source-picker.component';
import { FormSheetComponent } from '../ui/form-sheet.component';
import { SpartanSharedModule } from '../ui/spartan-shared.module';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  OnInit,
  computed,
  inject,
  signal,
  WritableSignal,
} from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideCamera,
  lucideCar,
  lucideKeyRound,
  lucideUserCheck,
  lucideUsers,
  lucideEye,
  lucideFolderArchive,
  lucideLoader,
  lucidePawPrint,
  lucidePencil,
  lucidePlus,
  lucideQrCode,
  lucideTruck,
  lucideUser,
  lucideX,
} from '@ng-icons/lucide';
import { flexRenderComponent } from '@tanstack/angular-table';
import { User } from '../user';
import { House } from '../house';
import { EntranceService } from '../entrance.service';
import { AuthService } from '../auth.service';
import { UsersService } from '../users.service';
import { ApiService } from '../api.service';
import { ExternalVehicle, EXTERNAL_VISIT_DURATION_OPTIONS, EXTERNAL_VISIT_MAX_PHOTOS, EXTERNAL_VISIT_TYPE_VALUES, buildExternalVisitLookupQuery, normalizeExternalVisitPhotoUrls, syncExternalVisitPhotoFields } from '../externalVehicle';
import { Vehicle } from '../vehicle';
import { ToastService as ToastrService } from '../ui/toast.service';
import { environment } from '../../environments/environment';
import { PetsService } from '../pets.service';
import { Pet } from '../pet';
import { PublicRegistrationService } from '../public-registration/public-registration.service';
import {
  VEHICLE_TYPE_VALUES,
  vehicleTypeRequiresLicensePlate,
  vehicleTypeRequiresVehiclePhoto
} from '../vehicle-types';
import { QrAccessService } from '../qr/qr-access.service';
import * as QRCode from 'qrcode';
import {
  ExpandableRowId,
  isExpandableRowOpen,
  toggleExpandableRow,
} from '../shared/expandable-row';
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
  normalizeIdentityDocumentType,
} from '../shared/identity-document';
import { compressImageFile, MOBILE_PHOTO_COMPRESS } from '../shared/compress-image';
import {
  LABEL_STATUS_VALIDATED,
  STATUS_VALIDATED,
  isRegistroActivo as checkRegistroActivo,
} from '../shared/entity-status';
import {
  DataTableComponent,
  TableActionsDirective,
} from '../ui/data-table.component';
import { PageShellComponent } from '../ui/page-shell.component';
import { createAppColumnHelper, injectAppTable, injectTableCellContext } from '../ui/table/app-table';

type MyHouseTableKey = 'residents' | 'tenants' | 'pets' | 'vehicles' | 'visits' | 'external';
type MyHouseTab = 'family' | 'tenants' | 'pets' | 'vehicles' | 'visits' | 'external';

const userHelper = createAppColumnHelper<User>();
const petHelper = createAppColumnHelper<Pet>();
const vehicleHelper = createAppColumnHelper<Vehicle>();
const externalHelper = createAppColumnHelper<ExternalVehicle>();

const actionIcons = {
  lucideCamera,
  lucideEye,
  lucideFolderArchive,
  lucideLoader,
  lucidePencil,
  lucideQrCode,
};

import { PhotoPreviewService } from '../ui/photo-preview.service';
import { finalize } from 'rxjs';
@Component({
  selector: 'app-my-house-person-photo',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgIcon, SpartanSharedModule],
  providers: [provideIcons({ lucideUser })],
  template: `
    @if (photo()) {
      <button type="button" class="block size-11 overflow-hidden rounded-full border border-border focus:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label="Ver foto" (click)="$event.stopPropagation(); preview.open(photo())">
        <img [src]="photo()" alt="" class="h-full w-full object-cover" />
      </button>
    } @else {
      <div class="flex h-10 w-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <ng-icon name="lucideUser" size="1.15rem" />
      </div>
    }
  `,
})
export class MyHousePersonPhotoCell {
  readonly preview = inject(PhotoPreviewService);
  private readonly cell = injectTableCellContext<unknown, User>();
  private readonly host = inject(MyHouseComponent);
  readonly photo = computed(() => {
    const url = this.cell().row.original.photo_url;
    return url ? this.host.api.getPhotoUrl(url) : '';
  });
}

@Component({
  selector: 'app-my-house-pet-photo',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgIcon, SpartanSharedModule],
  providers: [provideIcons({ lucidePawPrint })],
  template: `
    @if (photo()) {
      <button type="button" class="block size-11 overflow-hidden rounded-full border border-border focus:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label="Ver foto" (click)="$event.stopPropagation(); preview.open(photo())">
        <img [src]="photo()" alt="" class="h-full w-full object-cover" />
      </button>
    } @else {
      <div class="flex h-10 w-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <ng-icon name="lucidePawPrint" size="1.15rem" />
      </div>
    }
  `,
})
export class MyHousePetPhotoCell {
  readonly preview = inject(PhotoPreviewService);
  private readonly cell = injectTableCellContext<unknown, Pet>();
  private readonly host = inject(MyHouseComponent);
  readonly photo = computed(() => {
    const url = this.cell().row.original.photo_url;
    return url ? this.host.api.getPhotoUrl(url) : '';
  });
}

@Component({
  selector: 'app-my-house-vehicle-photo',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgIcon, SpartanSharedModule],
  providers: [provideIcons({ lucideCar })],
  template: `
    @if (photo()) {
      <button type="button" class="block size-11 overflow-hidden rounded-full border border-border focus:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label="Ver foto" (click)="$event.stopPropagation(); preview.open(photo())">
        <img [src]="photo()" alt="" class="h-full w-full object-cover" />
      </button>
    } @else {
      <div class="flex h-10 w-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <ng-icon name="lucideCar" size="1.15rem" />
      </div>
    }
  `,
})
export class MyHouseVehiclePhotoCell {
  readonly preview = inject(PhotoPreviewService);
  private readonly cell = injectTableCellContext<unknown, Vehicle>();
  private readonly host = inject(MyHouseComponent);
  readonly photo = computed(() => {
    const url = this.cell().row.original.photo_url;
    return url ? this.host.api.getPhotoUrl(url) : '';
  });
}

@Component({
  selector: 'app-my-house-external-photo',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgIcon, SpartanSharedModule],
  providers: [provideIcons({ lucideTruck })],
  template: `
    @if (photo()) {
      <button type="button" class="block size-11 overflow-hidden rounded-full border border-border focus:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label="Ver foto" (click)="$event.stopPropagation(); preview.open(photo())">
        <img [src]="photo()" alt="" class="h-full w-full object-cover" />
      </button>
    } @else {
      <div class="flex h-10 w-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <ng-icon name="lucideTruck" size="1.15rem" />
      </div>
    }
  `,
})
export class MyHouseExternalPhotoCell {
  readonly preview = inject(PhotoPreviewService);
  private readonly cell = injectTableCellContext<unknown, ExternalVehicle>();
  private readonly host = inject(MyHouseComponent);
  readonly photo = computed(() => {
    const url = this.cell().row.original.photo_url;
    return url ? this.host.api.getPhotoUrl(url) : '';
  });
}

@Component({
  selector: 'app-my-house-resident-actions',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgIcon, SpartanSharedModule],
  providers: [provideIcons(actionIcons)],
  template: `
    <div class="inline-flex flex-wrap items-center justify-end">
      @if (hasPhoto()) {
        <button hlmBtn variant="ghost" size="icon" type="button" class="h-11 w-11" aria-label="Ver foto" (click)="view()">
          <ng-icon name="lucideEye" size="1.1rem" />
        </button>
      }
      @if (canQr()) {
        <button hlmBtn variant="ghost" size="icon" type="button" class="h-11 w-11" aria-label="QR de ingreso" (click)="qr()">
          <ng-icon name="lucideQrCode" size="1.1rem" />
        </button>
      }
      @if (canEdit()) {
        <button hlmBtn variant="ghost" size="icon" type="button" class="h-11 w-11" aria-label="Editar" (click)="edit()">
          <ng-icon name="lucidePencil" size="1.1rem" />
        </button>
        <button hlmBtn variant="ghost" size="icon" type="button" class="h-11 w-11 text-destructive" aria-label="Dar de baja" (click)="archive()">
          <ng-icon name="lucideFolderArchive" size="1.1rem" />
        </button>
      }
    </div>
  `,
})
export class MyHouseResidentActionsCell {
  private readonly cell = injectTableCellContext<unknown, User>();
  private readonly host = inject(MyHouseComponent);
  readonly hasPhoto = computed(() => !!this.cell().row.original.photo_url);
  readonly canQr = computed(() => this.host.canShowQrForPersonRow(this.cell().row.original));
  readonly canEdit = computed(() => this.host.canEditResidentRow(this.cell().row.original));

  view(): void {
    const row = this.cell().row.original;
    this.host.openViewPhoto(row, 'Residente: ' + row.first_name + ' ' + row.paternal_surname);
  }

  qr(): void {
    const row = this.cell().row.original;
    this.host.openPersonAccessQr(row, 'QR ingreso — ' + (row.first_name || '') + ' ' + (row.paternal_surname || ''));
  }

  edit(): void {
    this.host.editUser(this.cell().row.original);
  }

  archive(): void {
    this.host.archivePerson(this.cell().row.original);
  }
}

@Component({
  selector: 'app-my-house-tenant-actions',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgIcon, SpartanSharedModule],
  providers: [provideIcons(actionIcons)],
  template: `
    <div class="inline-flex flex-wrap items-center justify-end">
      @if (hasPhoto()) {
        <button hlmBtn variant="ghost" size="icon" type="button" class="h-11 w-11" aria-label="Ver foto" (click)="view()">
          <ng-icon name="lucideEye" size="1.1rem" />
        </button>
      }
      @if (canQr()) {
        <button hlmBtn variant="ghost" size="icon" type="button" class="h-11 w-11" aria-label="QR de ingreso" (click)="qr()">
          <ng-icon name="lucideQrCode" size="1.1rem" />
        </button>
      }
      <button hlmBtn variant="ghost" size="icon" type="button" class="h-11 w-11" aria-label="Editar" (click)="edit()">
        <ng-icon name="lucidePencil" size="1.1rem" />
      </button>
      <button hlmBtn variant="ghost" size="icon" type="button" class="h-11 w-11 text-destructive" aria-label="Dar de baja" (click)="archive()">
        <ng-icon name="lucideFolderArchive" size="1.1rem" />
      </button>
    </div>
  `,
})
export class MyHouseTenantActionsCell {
  private readonly cell = injectTableCellContext<unknown, User>();
  private readonly host = inject(MyHouseComponent);
  readonly hasPhoto = computed(() => !!this.cell().row.original.photo_url);
  readonly canQr = computed(() => this.host.canShowQrForPersonRow(this.cell().row.original));

  view(): void {
    const row = this.cell().row.original;
    this.host.openViewPhoto(row, 'Inquilino: ' + row.first_name + ' ' + row.paternal_surname);
  }

  qr(): void {
    const row = this.cell().row.original;
    this.host.openPersonAccessQr(row, 'QR ingreso — ' + (row.first_name || '') + ' ' + (row.paternal_surname || ''));
  }

  edit(): void {
    this.host.editUser(this.cell().row.original);
  }

  archive(): void {
    this.host.archivePerson(this.cell().row.original);
  }
}

@Component({
  selector: 'app-my-house-pet-actions',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgIcon, SpartanSharedModule],
  providers: [provideIcons(actionIcons)],
  template: `
    <div class="inline-flex flex-wrap items-center justify-end">
      @if (canEdit()) {
        <button
          hlmBtn
          variant="ghost"
          size="icon"
          type="button"
          class="h-11 w-11"
          aria-label="Subir foto"
          [disabled]="busy()"
          (click)="upload()"
        >
          @if (busy()) {
            <ng-icon name="lucideLoader" size="1.1rem" class="animate-spin" />
          } @else {
            <ng-icon name="lucideCamera" size="1.1rem" />
          }
        </button>
      }
      @if (hasPhoto()) {
        <button hlmBtn variant="ghost" size="icon" type="button" class="h-11 w-11" aria-label="Ver foto" (click)="view()">
          <ng-icon name="lucideEye" size="1.1rem" />
        </button>
      }
      @if (canEdit()) {
        <button hlmBtn variant="ghost" size="icon" type="button" class="h-11 w-11" aria-label="Editar" (click)="edit()">
          <ng-icon name="lucidePencil" size="1.1rem" />
        </button>
        <button hlmBtn variant="ghost" size="icon" type="button" class="h-11 w-11 text-destructive" aria-label="Dar de baja" (click)="archive()">
          <ng-icon name="lucideFolderArchive" size="1.1rem" />
        </button>
      }
    </div>
  `,
})
export class MyHousePetActionsCell {
  private readonly cell = injectTableCellContext<unknown, Pet>();
  private readonly host = inject(MyHouseComponent);
  readonly hasPhoto = computed(() => !!this.cell().row.original.photo_url);
  readonly canEdit = computed(() => this.host.canTenantEditPet(this.cell().row.original));
  readonly busy = computed(() => {
    const index = this.host.myPets().indexOf(this.cell().row.original);
    return index >= 0 && this.host.isTablePhotoBusy('pet', index);
  });

  upload(): void {
    const index = this.host.myPets().indexOf(this.cell().row.original);
    if (index >= 0) {
      this.host.openTablePhotoPicker('pet', index);
    }
  }

  view(): void {
    const row = this.cell().row.original;
    this.host.openViewPhoto(row, 'Mascota: ' + (row.name || ''));
  }

  edit(): void {
    this.host.editPet(this.cell().row.original);
  }

  archive(): void {
    this.host.archivePet(this.cell().row.original);
  }
}

@Component({
  selector: 'app-my-house-vehicle-actions',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgIcon, SpartanSharedModule],
  providers: [provideIcons(actionIcons)],
  template: `
    <div class="inline-flex flex-wrap items-center justify-end">
      @if (canEdit()) {
        <button
          hlmBtn
          variant="ghost"
          size="icon"
          type="button"
          class="h-11 w-11"
          aria-label="Subir foto"
          [disabled]="busy()"
          (click)="upload()"
        >
          @if (busy()) {
            <ng-icon name="lucideLoader" size="1.1rem" class="animate-spin" />
          } @else {
            <ng-icon name="lucideCamera" size="1.1rem" />
          }
        </button>
      }
      @if (hasPhoto()) {
        <button hlmBtn variant="ghost" size="icon" type="button" class="h-11 w-11" aria-label="Ver foto" (click)="view()">
          <ng-icon name="lucideEye" size="1.1rem" />
        </button>
      }
      @if (canQr()) {
        <button hlmBtn variant="ghost" size="icon" type="button" class="h-11 w-11" aria-label="QR de ingreso" (click)="qr()">
          <ng-icon name="lucideQrCode" size="1.1rem" />
        </button>
      }
      @if (canEdit()) {
        <button hlmBtn variant="ghost" size="icon" type="button" class="h-11 w-11" aria-label="Editar" (click)="edit()">
          <ng-icon name="lucidePencil" size="1.1rem" />
        </button>
        <button hlmBtn variant="ghost" size="icon" type="button" class="h-11 w-11 text-destructive" aria-label="Dar de baja" (click)="archive()">
          <ng-icon name="lucideFolderArchive" size="1.1rem" />
        </button>
      }
    </div>
  `,
})
export class MyHouseVehicleActionsCell {
  private readonly cell = injectTableCellContext<unknown, Vehicle>();
  private readonly host = inject(MyHouseComponent);
  readonly hasPhoto = computed(() => !!this.cell().row.original.photo_url);
  readonly canEdit = computed(() => this.host.canTenantEditVehicle(this.cell().row.original));
  readonly canQr = computed(() => this.host.canShowQrForVehicleRow(this.cell().row.original));
  readonly busy = computed(() => {
    const index = this.host.myVehicles().indexOf(this.cell().row.original);
    return index >= 0 && this.host.isTablePhotoBusy('vehicle', index);
  });

  upload(): void {
    const index = this.host.myVehicles().indexOf(this.cell().row.original);
    if (index >= 0) {
      this.host.openTablePhotoPicker('vehicle', index);
    }
  }

  view(): void {
    const row = this.cell().row.original;
    this.host.openViewPhoto(row, 'Vehículo: ' + (row.license_plate || ''));
  }

  qr(): void {
    this.host.openVehicleAccessQr(this.cell().row.original);
  }

  edit(): void {
    this.host.editVehicle(this.cell().row.original);
  }

  archive(): void {
    this.host.archiveVehicle(this.cell().row.original);
  }
}

@Component({
  selector: 'app-my-house-visit-actions',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgIcon, SpartanSharedModule],
  providers: [provideIcons(actionIcons)],
  template: `
    <div class="inline-flex flex-wrap items-center justify-end">
      @if (canQr()) {
        <button hlmBtn variant="ghost" size="icon" type="button" class="h-11 w-11" aria-label="QR de ingreso" (click)="qr()">
          <ng-icon name="lucideQrCode" size="1.1rem" />
        </button>
      }
      <button hlmBtn variant="ghost" size="icon" type="button" class="h-11 w-11" aria-label="Editar" (click)="edit()">
        <ng-icon name="lucidePencil" size="1.1rem" />
      </button>
      <button hlmBtn variant="ghost" size="icon" type="button" class="h-11 w-11 text-destructive" aria-label="Dar de baja" (click)="archive()">
        <ng-icon name="lucideFolderArchive" size="1.1rem" />
      </button>
    </div>
  `,
})
export class MyHouseVisitActionsCell {
  private readonly cell = injectTableCellContext<unknown, User>();
  private readonly host = inject(MyHouseComponent);
  readonly canQr = computed(() => this.host.canShowQrForPersonRow(this.cell().row.original));

  qr(): void {
    const row = this.cell().row.original;
    this.host.openPersonAccessQr(row, 'QR ingreso — visita ' + (row.first_name || '') + ' ' + (row.paternal_surname || ''));
  }

  edit(): void {
    this.host.editVisit(this.cell().row.original);
  }

  archive(): void {
    this.host.archivePerson(this.cell().row.original);
  }
}

@Component({
  selector: 'app-my-house-external-actions',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgIcon, SpartanSharedModule],
  providers: [provideIcons(actionIcons)],
  template: `
    <div class="inline-flex flex-wrap items-center justify-end">
      @if (hasPhoto()) {
        <button hlmBtn variant="ghost" size="icon" type="button" class="h-11 w-11" aria-label="Ver foto" (click)="view()">
          <ng-icon name="lucideEye" size="1.1rem" />
        </button>
      }
      <button hlmBtn variant="ghost" size="icon" type="button" class="h-11 w-11" aria-label="Editar" (click)="edit()">
        <ng-icon name="lucidePencil" size="1.1rem" />
      </button>
      <button hlmBtn variant="ghost" size="icon" type="button" class="h-11 w-11 text-destructive" aria-label="Dar de baja" (click)="archive()">
        <ng-icon name="lucideFolderArchive" size="1.1rem" />
      </button>
    </div>
  `,
})
export class MyHouseExternalActionsCell {
  private readonly cell = injectTableCellContext<unknown, ExternalVehicle>();
  private readonly host = inject(MyHouseComponent);
  readonly hasPhoto = computed(() => !!this.cell().row.original.photo_url);

  view(): void {
    const row = this.cell().row.original;
    this.host.openViewPhoto(row, 'Visita externa: ' + (row.temp_visit_plate || row.temp_visit_name || ''));
  }

  edit(): void {
    this.host.editExternalVehicle(this.cell().row.original);
  }

  archive(): void {
    this.host.archiveExternalVehicle(this.cell().row.original);
  }
}

@Component({
    selector: 'app-my-house',
    templateUrl: './my-house.component.html',
    styleUrls: ['./my-house.component.css'],
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
      CommonModule,
      FormsModule,
      NgIcon,
      SpartanSharedModule,
      PhotoSourcePickerComponent,
      ModalUppercaseDirective,
      FormSheetComponent,
      PageShellComponent,
      DataTableComponent,
      TableActionsDirective,
    ],
    providers: [provideIcons({ lucidePlus, lucideX, lucideUsers, lucideKeyRound, lucidePawPrint, lucideCar, lucideUserCheck, lucideTruck })],
})
export class MyHouseComponent implements OnInit {
  /** Petición de guardado en curso: evita doble envío mientras el modal sigue abierto. */
  readonly myHouseSaving = signal(false);
  private readonly photoPreview = inject(PhotoPreviewService);

  private readonly cdr = inject(ChangeDetectorRef);

  document = document;
  readonly activeMyHouseTab = signal<MyHouseTab>('family');
  readonly showNewUserModal = signal(false);
  readonly showEditUserModal = signal(false);
  readonly showNewVisitModal = signal(false);
  readonly showEditVisitModal = signal(false);
  readonly showNewVehicleModal = signal(false);
  readonly showEditVehicleModal = signal(false);
  readonly showNewExternalModal = signal(false);
  readonly showEditExternalModal = signal(false);
  readonly showNewPetModal = signal(false);
  readonly showEditPetModal = signal(false);

  get currentMyHouseTab(): MyHouseTab {
    if (this.isTenantRestrictedInMyHouse && this.activeMyHouseTab() === 'family') {
      return 'tenants';
    }
    return this.activeMyHouseTab();
  }

  selectMyHouseTab(tab: string): void {
    const allowed: MyHouseTab[] = ['family', 'tenants', 'pets', 'vehicles', 'visits', 'external'];
    if (!allowed.includes(tab as MyHouseTab)) {
      return;
    }
    this.activeMyHouseTab.set(tab as MyHouseTab);
    this.onMyHouseTabChange();
  }

  onTableSearch(
    search: WritableSignal<string>,
    pagination: WritableSignal<{ pageIndex: number; pageSize: number }>,
    value: string,
  ): void {
    search.set(value);
    pagination.update((p) => ({ ...p, pageIndex: 0 }));
  }

  readonly identityDocumentTypes = IDENTITY_DOCUMENT_TYPES;

  users: User[] = [];
  userToAdd: User = User.empty();
  userToEdit: User = User.empty();

  readonly houses = signal<House[]>([]);
  houseToAdd: House = new House('',0,null,'',0);
  houseToEdit: House = new House('',0,null,'',0);

  readonly myFamily = signal<User[]>([]);
  readonly myResidents = signal<User[]>([]);
  readonly myTenants = signal<User[]>([]);
  readonly myVisits = signal<User[]>([]);
  readonly myVehicles = signal<Vehicle[]>([]);
  readonly myPets = signal<Pet[]>([]);
  readonly externalVehicles = signal<ExternalVehicle[]>([]);

  readonly residentsSearch = signal('');
  readonly tenantsSearch = signal('');
  readonly petsSearch = signal('');
  readonly vehiclesSearch = signal('');
  readonly visitsSearch = signal('');
  readonly externalSearch = signal('');
  readonly residentsPagination = signal({ pageIndex: 0, pageSize: 10 });
  readonly tenantsPagination = signal({ pageIndex: 0, pageSize: 10 });
  readonly petsPagination = signal({ pageIndex: 0, pageSize: 10 });
  readonly vehiclesPagination = signal({ pageIndex: 0, pageSize: 10 });
  readonly visitsPagination = signal({ pageIndex: 0, pageSize: 10 });
  readonly externalPagination = signal({ pageIndex: 0, pageSize: 10 });
  readonly residentsSorting = signal<{ id: string; desc: boolean }[]>([]);
  readonly tenantsSorting = signal<{ id: string; desc: boolean }[]>([]);
  readonly petsSorting = signal<{ id: string; desc: boolean }[]>([]);
  readonly vehiclesSorting = signal<{ id: string; desc: boolean }[]>([]);
  readonly visitsSorting = signal<{ id: string; desc: boolean }[]>([]);
  readonly externalSorting = signal<{ id: string; desc: boolean }[]>([]);

  readonly showViewPhotoDialog = signal(false);
  viewPhotoUrl: string | null = null;
  viewPhotoTitle = '';

  readonly showArchiveConfirmDialog = signal(false);
  archiveConfirmLabel = '';
  private archiveConfirmAction: (() => void) | null = null;
  readonly archiveConfirmBusy = signal(false);

  readonly showMyQrDialog = signal(false);
  readonly myQrDataUrl = signal<string | null>(null);
  readonly myQrLoading = signal(false);
  myQrDialogTitle = 'Mi QR de ingreso';

  user_id;
  readonly userOnSes = signal<User>(User.empty());

  typeDocs: string[] = ['DNI','CE'];
  genders: string[] = ['F', 'M'];
  roles: string[] = ['USUARIO','ADMINISTRADOR','OPERARIO'];
  status_validated: string[] = [...STATUS_VALIDATED];
  readonly labelStatusValidated = LABEL_STATUS_VALIDATED;
  categories: string[] = ['PROPIETARIO','RESIDENTE','INQUILINO'];
  residentCategories: string[] = ['PROPIETARIO','RESIDENTE'];
  tenantCategories: string[] = ['INQUILINO'];
  currentCategoryOptions: string[] = ['PROPIETARIO','RESIDENTE'];
  categories_visits: string[] = ['INVITADO'];
  types: string[] = [...VEHICLE_TYPE_VALUES];
  temp_visit_type: string[] = [...EXTERNAL_VISIT_TYPE_VALUES];
  readonly externalDurationOptions = EXTERNAL_VISIT_DURATION_OPTIONS;
  externalDurationMinutes = 120;
  externalLookupLoading = false;
  enableSystemAccessNew = false;
  enableSystemAccessEdit = false;
  
  // Colores para vehículos
  vehicleColors: string[] = ['Blanco', 'Negro', 'Plata', 'Gris', 'Rojo', 'Azul', 'Verde', 'Beige', 'Otro'];
  
  // Colores para mascotas
  petColors: string[] = ['Blanco', 'Negro', 'Café', 'Gris', 'Crema', 'Atigrado', 'Otro'];
  
  vehicleToAdd = new Vehicle('', 'AUTOMOVIL', 0, 'PERMITIDO', '', '', 'RESIDENTE', '', '', '');
  vehicleToEdit = new Vehicle('', 'AUTOMOVIL', 0, 'PERMITIDO', '', '', 'RESIDENTE', '', '', '');
  vehicles: Vehicle[] = [];
  externalVehicleToAdd = new ExternalVehicle('','','','','','','','',);
  externalVehicleToEdit = new ExternalVehicle('','','','','','','','',);

  petToAdd: Partial<Pet> = { name: '', species: 'PERRO', breed: '', color: '', age_years: undefined, house_id: 0, status_validated: 'PERMITIDO', status_system: 'ACTIVO', photo_url: undefined };
  petToEdit: Partial<Pet> & { id?: number } = {};
  petSpecies: { value: string; label: string }[] = [
    { value: 'PERRO', label: 'Perro' },
    { value: 'GATO', label: 'Gato' },
    { value: 'AVE', label: 'Ave' },
    { value: 'PEQUEÑO MAMÍFERO', label: 'Pequeño mamífero' },
    { value: 'ACUÁTICO', label: 'Acuático' },
    { value: 'EXÓTICO', label: 'Exótico' },
    { value: 'OTRO', label: 'Otros' }
  ];
  petStatusList = [...STATUS_VALIDATED];

  readonly showTablePhotoPicker = signal(false);
  tablePhotoPickerTarget: { kind: 'vehicle' | 'pet'; index: number } | null = null;
  readonly compressingTablePhotoKind = signal<'vehicle' | 'pet' | null>(null);
  readonly compressingTablePhotoIndex = signal(-1);

  /** Índice del vehículo cuya foto se está subiendo (-1 = ninguno) */
  readonly uploadingVehicleIndex = signal(-1);
  /** Foto del modal “nuevo vehículo” (antes de existir vehicle_id) */
  readonly uploadingNewVehiclePhoto = signal(false);
  readonly compressingNewVehiclePhoto = signal(false);
  /** Índice de la mascota cuya foto se está subiendo (-1 = ninguna) */
  readonly uploadingPetIndex = signal(-1);
  /** Foto del modal «nueva mascota» (opcional, antes de crear el registro) */
  readonly uploadingNewPetPhoto = signal(false);
  readonly compressingNewPetPhoto = signal(false);
  /** Foto del modal «nueva visita externa» */
  readonly uploadingNewExternalVehiclePhoto = signal(false);
  readonly compressingNewExternalVehiclePhoto = signal(false);
  /** Foto del modal «editar visita externa» */
  readonly uploadingEditExternalVehiclePhoto = signal(false);
  readonly compressingEditExternalVehiclePhoto = signal(false);
  readonly externalVisitMaxPhotos = EXTERNAL_VISIT_MAX_PHOTOS;
  readonly lookingUpExternalReniec = signal(false);

  expandedMyHouseRows: Record<MyHouseTableKey, ExpandableRowId> = {
    residents: null,
    tenants: null,
    pets: null,
    vehicles: null,
    visits: null,
    external: null,
  };

  readonly myHouseResidentsColspan = 8;
  readonly myHouseTenantsColspan = 7;
  readonly myHousePetsColspan = 7;
  readonly myHouseVehiclesColspan = 7;
  readonly myHouseVisitsColspan = 6;
  readonly myHouseExternalColspan = 7;

  private readonly filteredResidents = computed(() =>
    this.filterByQuery(this.myResidents(), this.residentsSearch(), (row) => [
      row.doc_number, row.first_name, row.paternal_surname, row.maternal_surname,
      row.property_category, row.person_type, row.cel_number, row.status_validated,
    ])
  );
  private readonly filteredTenants = computed(() =>
    this.filterByQuery(this.myTenants(), this.tenantsSearch(), (row) => [
      row.doc_number, row.first_name, row.paternal_surname, row.maternal_surname,
      row.cel_number, row.status_validated,
    ])
  );
  private readonly filteredPets = computed(() =>
    this.filterByQuery(this.myPets(), this.petsSearch(), (row) => [
      row.name, row.species, row.breed, row.status_validated,
    ])
  );
  private readonly filteredVehicles = computed(() =>
    this.filterByQuery(this.myVehicles(), this.vehiclesSearch(), (row) => [
      row.type_vehicle, row.license_plate, row.category_entry, row.status_validated,
    ])
  );
  private readonly filteredVisits = computed(() =>
    this.filterByQuery(this.myVisits(), this.visitsSearch(), (row) => [
      row.doc_number, row.first_name, row.paternal_surname, row.maternal_surname,
      row.property_category, row.person_type, row.status_validated,
    ])
  );
  private readonly filteredExternal = computed(() =>
    this.filterByQuery(this.externalVehicles(), this.externalSearch(), (row) => [
      row.temp_visit_type, row.temp_visit_doc, row.temp_visit_name, row.temp_visit_plate,
      row.temp_visit_company, row.temp_visit_cel, row.status_validated, row.valid_until,
    ])
  );

  private readonly residentColumns = userHelper.columns([
    userHelper.display({ id: 'photo', header: 'Foto', cell: () => flexRenderComponent(MyHousePersonPhotoCell), enableSorting: false }),
    userHelper.accessor((row) => (row.doc_number || '').toUpperCase(), { id: 'doc_number', header: 'Documento', enableSorting: true }),
    userHelper.accessor((row) => this.personLabel(row), { id: 'name', header: 'Nombre', enableSorting: true }),
    userHelper.accessor((row) => (row.property_category || row.person_type || '').toUpperCase(), { id: 'category', header: 'Categoria', enableSorting: true }),
    userHelper.accessor((row) => row.cel_number || '', { id: 'cel_number', header: 'Número', enableSorting: true }),
    userHelper.accessor((row) => (row.status_validated || 'PERMITIDO').toUpperCase(), { id: 'status_validated', header: LABEL_STATUS_VALIDATED, enableSorting: true }),
    userHelper.display({ id: 'actions', header: 'Acciones', cell: () => flexRenderComponent(MyHouseResidentActionsCell), enableSorting: false }),
  ]);

  private readonly tenantColumns = userHelper.columns([
    userHelper.display({ id: 'photo', header: 'Foto', cell: () => flexRenderComponent(MyHousePersonPhotoCell), enableSorting: false }),
    userHelper.accessor((row) => (row.doc_number || '').toUpperCase(), { id: 'doc_number', header: 'Documento', enableSorting: true }),
    userHelper.accessor((row) => this.personLabel(row), { id: 'name', header: 'Nombre', enableSorting: true }),
    userHelper.accessor((row) => row.cel_number || '', { id: 'cel_number', header: 'Celular', enableSorting: true }),
    userHelper.accessor((row) => (row.status_validated || 'PERMITIDO').toUpperCase(), { id: 'status_validated', header: LABEL_STATUS_VALIDATED, enableSorting: true }),
    userHelper.display({ id: 'actions', header: 'Acciones', cell: () => flexRenderComponent(MyHouseTenantActionsCell), enableSorting: false }),
  ]);

  private readonly petColumns = petHelper.columns([
    petHelper.display({ id: 'photo', header: 'Foto', cell: () => flexRenderComponent(MyHousePetPhotoCell), enableSorting: false }),
    petHelper.accessor((row) => row.name || '', { id: 'name', header: 'Nombre', enableSorting: true }),
    petHelper.accessor((row) => row.species || '', { id: 'species', header: 'Especie', enableSorting: true }),
    petHelper.accessor((row) => row.breed || '—', { id: 'breed', header: 'Raza', enableSorting: true }),
    petHelper.accessor((row) => (row.status_validated || 'PERMITIDO').toUpperCase(), { id: 'status_validated', header: LABEL_STATUS_VALIDATED, enableSorting: true }),
    petHelper.display({ id: 'actions', header: 'Acciones', cell: () => flexRenderComponent(MyHousePetActionsCell), enableSorting: false }),
  ]);

  private readonly vehicleColumns = vehicleHelper.columns([
    vehicleHelper.display({ id: 'photo', header: 'Foto', cell: () => flexRenderComponent(MyHouseVehiclePhotoCell), enableSorting: false }),
    vehicleHelper.accessor((row) => (row.type_vehicle || '').toUpperCase(), { id: 'type_vehicle', header: 'Tipo', enableSorting: true }),
    vehicleHelper.accessor((row) => ((row.license_plate || '').trim() ? row.license_plate : '—'), { id: 'license_plate', header: 'Placa', enableSorting: true }),
    vehicleHelper.accessor((row) => (row.category_entry || '').toUpperCase(), { id: 'category_entry', header: 'Categoria', enableSorting: true }),
    vehicleHelper.accessor((row) => (row.status_validated || 'PERMITIDO').toUpperCase(), { id: 'status_validated', header: LABEL_STATUS_VALIDATED, enableSorting: true }),
    vehicleHelper.display({ id: 'actions', header: 'Acciones', cell: () => flexRenderComponent(MyHouseVehicleActionsCell), enableSorting: false }),
  ]);

  private readonly visitColumns = userHelper.columns([
    userHelper.accessor((row) => (row.doc_number || '').toUpperCase(), { id: 'doc_number', header: 'DNI', enableSorting: true }),
    userHelper.accessor((row) => this.personLabel(row), { id: 'name', header: 'Nombre', enableSorting: true }),
    userHelper.accessor((row) => (row.property_category || row.person_type || '').toUpperCase(), { id: 'category', header: 'Categoria', enableSorting: true }),
    userHelper.accessor((row) => (row.status_validated || 'PERMITIDO').toUpperCase(), { id: 'status_validated', header: LABEL_STATUS_VALIDATED, enableSorting: true }),
    userHelper.display({ id: 'actions', header: 'Acciones', cell: () => flexRenderComponent(MyHouseVisitActionsCell), enableSorting: false }),
  ]);

  private readonly externalColumns = externalHelper.columns([
    externalHelper.display({ id: 'photo', header: 'Foto', cell: () => flexRenderComponent(MyHouseExternalPhotoCell), enableSorting: false }),
    externalHelper.accessor((row) => (row.temp_visit_type || '').toUpperCase(), { id: 'temp_visit_type', header: 'Categoría', enableSorting: true }),
    externalHelper.accessor((row) => (row.temp_visit_doc || '—').toUpperCase(), { id: 'temp_visit_doc', header: 'DNI conductor', enableSorting: true }),
    externalHelper.accessor((row) => (row.temp_visit_name || '').toUpperCase(), { id: 'temp_visit_name', header: 'Nombre conductor', enableSorting: true }),
    externalHelper.accessor((row) => (row.temp_visit_plate || '—').toUpperCase(), { id: 'temp_visit_plate', header: 'Placa', enableSorting: true }),
    externalHelper.accessor((row) => (row.temp_visit_company || '').toUpperCase(), { id: 'temp_visit_company', header: 'Empresa/Negocio', enableSorting: true }),
    externalHelper.accessor((row) => (row.temp_visit_cel || '').toUpperCase(), { id: 'temp_visit_cel', header: 'Celular', enableSorting: true }),
    externalHelper.accessor((row) => this.formatExternalValidUntil(row), { id: 'valid_until', header: 'Vigente hasta', enableSorting: true }),
    externalHelper.accessor((row) => (row.status_validated || 'PERMITIDO').toUpperCase(), { id: 'status_validated', header: LABEL_STATUS_VALIDATED, enableSorting: true }),
    externalHelper.display({ id: 'actions', header: 'Acciones', cell: () => flexRenderComponent(MyHouseExternalActionsCell), enableSorting: false }),
  ]);

  readonly residentsTable = injectAppTable(() => ({
    columns: this.residentColumns,
    data: this.filteredResidents(),
    getRowId: (row) => String(this.getMyHouseUserRowId(row)),
    state: { pagination: this.residentsPagination(), sorting: this.residentsSorting() },
    onPaginationChange: (updater) => {
      this.residentsPagination.update((prev) => (typeof updater === 'function' ? updater(prev) : updater));
    },
    onSortingChange: (updater) => {
      this.residentsSorting.update((prev) => (typeof updater === 'function' ? updater(prev) : updater));
    },
  }));

  readonly tenantsTable = injectAppTable(() => ({
    columns: this.tenantColumns,
    data: this.filteredTenants(),
    getRowId: (row) => String(this.getMyHouseUserRowId(row)),
    state: { pagination: this.tenantsPagination(), sorting: this.tenantsSorting() },
    onPaginationChange: (updater) => {
      this.tenantsPagination.update((prev) => (typeof updater === 'function' ? updater(prev) : updater));
    },
    onSortingChange: (updater) => {
      this.tenantsSorting.update((prev) => (typeof updater === 'function' ? updater(prev) : updater));
    },
  }));

  readonly petsTable = injectAppTable(() => ({
    columns: this.petColumns,
    data: this.filteredPets(),
    getRowId: (row) => String(this.getMyHousePetRowId(row)),
    state: { pagination: this.petsPagination(), sorting: this.petsSorting() },
    onPaginationChange: (updater) => {
      this.petsPagination.update((prev) => (typeof updater === 'function' ? updater(prev) : updater));
    },
    onSortingChange: (updater) => {
      this.petsSorting.update((prev) => (typeof updater === 'function' ? updater(prev) : updater));
    },
  }));

  readonly vehiclesTable = injectAppTable(() => ({
    columns: this.vehicleColumns,
    data: this.filteredVehicles(),
    getRowId: (row) => String(this.getMyHouseVehicleRowId(row)),
    state: { pagination: this.vehiclesPagination(), sorting: this.vehiclesSorting() },
    onPaginationChange: (updater) => {
      this.vehiclesPagination.update((prev) => (typeof updater === 'function' ? updater(prev) : updater));
    },
    onSortingChange: (updater) => {
      this.vehiclesSorting.update((prev) => (typeof updater === 'function' ? updater(prev) : updater));
    },
  }));

  readonly visitsTable = injectAppTable(() => ({
    columns: this.visitColumns,
    data: this.filteredVisits(),
    getRowId: (row) => String(this.getMyHouseUserRowId(row)),
    state: { pagination: this.visitsPagination(), sorting: this.visitsSorting() },
    onPaginationChange: (updater) => {
      this.visitsPagination.update((prev) => (typeof updater === 'function' ? updater(prev) : updater));
    },
    onSortingChange: (updater) => {
      this.visitsSorting.update((prev) => (typeof updater === 'function' ? updater(prev) : updater));
    },
  }));

  readonly externalTable = injectAppTable(() => ({
    columns: this.externalColumns,
    data: this.filteredExternal(),
    getRowId: (row) => String(this.getMyHouseExternalRowId(row)),
    state: { pagination: this.externalPagination(), sorting: this.externalSorting() },
    onPaginationChange: (updater) => {
      this.externalPagination.update((prev) => (typeof updater === 'function' ? updater(prev) : updater));
    },
    onSortingChange: (updater) => {
      this.externalSorting.update((prev) => (typeof updater === 'function' ? updater(prev) : updater));
    },
  }));

  constructor(
    private entranceService: EntranceService,
    private auth: AuthService,
    private usersService: UsersService,
    public api: ApiService,
    private toastr: ToastrService,
    private petsService: PetsService,
    private publicReg: PublicRegistrationService,
    private qrAccess: QrAccessService
  ){}

  private touch(): void {
    this.cdr.markForCheck();
  }

  private personLabel(row: User): string {
    return `${row.first_name || ''} ${row.paternal_surname || ''} ${row.maternal_surname || ''}`
      .replace(/\s+/g, ' ')
      .trim()
      .toUpperCase();
  }

  private filterByQuery<T>(
    rows: T[],
    query: string,
    pick: (row: T) => Array<string | number | null | undefined>,
  ): T[] {
    const q = query.trim().toLowerCase();
    if (!q) {
      return rows;
    }
    return rows.filter((row) =>
      pick(row).some((part) => (part ?? '').toString().toLowerCase().includes(q)),
    );
  }

  ngOnInit(): void {
    const userId = this.auth.sessionUserId();
    if (!userId || userId <= 0) {
      this.toastr.error('No se encontró usuario en sesión.');
      return;
    }

    this.usersService.getUserById(userId).subscribe({
      next: (os: User) => {
        this.userOnSes.set(os);
        const houseId = Number(os.house_id) || 0;

        if (houseId <= 0) {
          this.toastr.warning('El usuario no tiene casa asociada.');
          return;
        }

        this.loadHouseMembers(houseId);
        this.loadPets(houseId);
        this.loadVehicles(houseId);
        this.loadExternalVehicles(houseId);
        this.loadAllHouses();
      },
      error: () => {
        this.toastr.error('Error al cargar información del usuario.');
      }
    });
  }

  private normalizeCategory(value: any): string {
    return (value || '').toString().trim().toUpperCase();
  }

  /**
   * Persona INQUILINO (USUARIO u OPERARIO con casa): sin pestaña Residentes; gestión acotada.
   */
  get isTenantRestrictedInMyHouse(): boolean {
    const cat = this.normalizeCategory(
      (this.userOnSes() as any).property_category || (this.userOnSes() as any).person_type || ''
    );
    return cat === 'INQUILINO';
  }

  /** Solicitante RESIDENTE: no crea/edita PROPIETARIO (sí lista y QR según reglas). */
  get isResidentOnlyMyHouse(): boolean {
    return (
      this.normalizeCategory(
        (this.userOnSes() as any).property_category || (this.userOnSes() as any).person_type || ''
      ) === 'RESIDENTE'
    );
  }

  /** En pestaña Residentes: ocultar editar si el residente no puede modificar esa fila. */
  canEditResidentRow(row: any): boolean {
    if (this.isTenantRestrictedInMyHouse) {
      return false;
    }
    const cat = this.normalizeCategory(row?.property_category || row?.person_type || row?.relation_type);
    if (this.isResidentOnlyMyHouse && cat === 'PROPIETARIO') {
      return false;
    }
    return true;
  }

  private assertCanManageResidents(): boolean {
    if (this.isTenantRestrictedInMyHouse) {
      this.toastr.warning('Como inquilino no puedes gestionar la pestaña Residentes.');
      return false;
    }
    return true;
  }

  /** persons.id del usuario en sesión (JWT / getUserById). */
  personIdSession(): number {
    return Number((this.userOnSes() as any).person_id ?? 0) || 0;
  }

  /** USUARIO o administrador con persona vinculada (misma regla que API access-qr/generate). */
  canShowMyAccessQr(): boolean {
    return this.auth.canGenerateHouseAccessQr();
  }

  /** persons.id en filas de Mi casa (API house_members / persons). */
  personRowPersonId(row: any): number {
    return Number(row?.id ?? row?.person_id ?? 0) || 0;
  }

  /**
   * Reglas alineadas al backend: propietario/residente amplio; inquilino solo inquilino/visita.
   */
  canShowQrForPersonRow(row: any): boolean {
    if (!this.canShowMyAccessQr()) {
      return false;
    }
    if (this.personRowPersonId(row) <= 0) {
      return false;
    }
    const cat = this.normalizeCategory(row.property_category || row.person_type || row.relation_type);
    if (this.isTenantRestrictedInMyHouse) {
      return ['INQUILINO', 'INVITADO'].includes(cat);
    }
    return ['PROPIETARIO', 'RESIDENTE', 'INQUILINO', 'INVITADO'].includes(cat);
  }

  canShowQrForVehicleRow(v: Vehicle): boolean {
    return this.canShowMyAccessQr() && Number(v?.vehicle_id ?? 0) > 0;
  }

  openPersonAccessQr(row: any, title: string): void {
    if (!this.canShowQrForPersonRow(row)) {
      return;
    }
    const pid = this.personRowPersonId(row);
    if (pid <= 0) {
      this.toastr.error('No se pudo identificar a la persona.');
      return;
    }
    this.myQrDialogTitle = title.trim() || 'QR de ingreso';
    this.runGeneratePersonQr(pid);
  }

  openVehicleAccessQr(v: Vehicle): void {
    if (!this.canShowQrForVehicleRow(v)) {
      return;
    }
    const vid = Number(v.vehicle_id ?? 0);
    const pl = (v.license_plate ?? '').toString().trim();
    this.myQrDialogTitle = `QR ingreso — vehículo ${pl || v.type_vehicle || ''}`.trim();
    this.myQrLoading.set(true);
    this.qrAccess.generateVehicleQr(vid).subscribe({
      next: (res) => {
        QRCode.toDataURL(res.token, { width: 280, margin: 2, errorCorrectionLevel: 'M' })
          .then((url) => {
            this.myQrDataUrl.set(url);
            this.showMyQrDialog.set(true);
            this.myQrLoading.set(false);
          })
          .catch(() => {
            this.myQrLoading.set(false);
            this.toastr.error('No se pudo generar la imagen del QR.');
          });
      },
      error: (e: Error) => {
        this.myQrLoading.set(false);
        this.toastr.error(e?.message || 'No se pudo generar el código.');
      },
    });
  }

  private runGeneratePersonQr(personId: number): void {
    this.myQrLoading.set(true);
    this.qrAccess.generatePersonQr(personId).subscribe({
      next: (res) => {
        QRCode.toDataURL(res.token, { width: 280, margin: 2, errorCorrectionLevel: 'M' })
          .then((url) => {
            this.myQrDataUrl.set(url);
            this.showMyQrDialog.set(true);
            this.myQrLoading.set(false);
          })
          .catch(() => {
            this.myQrLoading.set(false);
            this.toastr.error('No se pudo generar la imagen del QR.');
          });
      },
      error: (e: Error) => {
        this.myQrLoading.set(false);
        this.toastr.error(e?.message || 'No se pudo generar el código.');
      },
    });
  }

  closeMyQrDialog(): void {
    this.showMyQrDialog.set(false);
    this.myQrDataUrl.set(null);
    this.myQrDialogTitle = 'Mi QR de ingreso';
  }

  /** Inquilino: solo vehículos propios con categoría INQUILINO. */
  canTenantEditVehicle(v: Vehicle): boolean {
    if (!this.isTenantRestrictedInMyHouse) {
      return true;
    }
    const pid = this.personIdSession();
    const cat = (v.category_entry ?? '').toString().trim().toUpperCase();
    const oid = Number((v as any).owner_id);
    return pid > 0 && cat === 'INQUILINO' && oid === pid;
  }

  /** Inquilino: solo mascotas donde es responsable. */
  canTenantEditPet(pt: Pet): boolean {
    if (!this.isTenantRestrictedInMyHouse) {
      return true;
    }
    const pid = this.personIdSession();
    const oid = Number((pt as any).owner_id);
    return pid > 0 && oid === pid;
  }

  /** Opciones de categoría de ingreso en modales de vehículo (inquilino: solo INQUILINO). */
  get vehicleCategoryOptions(): string[] {
    return this.isTenantRestrictedInMyHouse ? ['INQUILINO'] : this.categories;
  }

  private safeDataArray(res: any): any[] {
    if (!res) {
      return [];
    }
    if (Array.isArray(res)) {
      return res;
    }
    if (res.data && Array.isArray(res.data)) {
      return res.data;
    }
    return [];
  }

  private loadHouseMembers(houseId: number): void {
    this.entranceService.getPersonsByHouseId(houseId).subscribe({
      next: (res: any) => {
        const raw = this.safeDataArray(res);

        const list = raw.map((u: any) => {
          const property = this.normalizeCategory(u.property_category || u.person_type || u.relation_type);
          return {
            ...u,
            property_category: property,
            person_type: this.normalizeCategory(u.person_type),
            relation_type: this.normalizeCategory(u.relation_type)
          };
        });

        const active = list.filter((u: any) => checkRegistroActivo(u.status_system));
        this.myFamily.set(active.filter((u: any) => ['PROPIETARIO', 'RESIDENTE', 'INQUILINO'].includes(u.property_category)));
        this.myResidents.set(active.filter((u: any) => ['PROPIETARIO', 'RESIDENTE'].includes(u.property_category)));
        this.myTenants.set(active.filter((u: any) => u.property_category === 'INQUILINO'));
        this.myVisits.set(active.filter((u: any) =>
          ['INVITADO', 'VISITA'].includes(this.normalizeCategory(u.property_category || u.person_type || u.relation_type))
        ));

        // fallback a persons?house_id=... si no hay datos en house_members
        if (this.myFamily().length === 0) {
          this.usersService.getPersonsByHouseId(houseId).subscribe({
            next: (res2: any) => {
              const raw2 = this.safeDataArray(res2);
              const list2 = raw2.map((u: any) => {
                const property = this.normalizeCategory(u.property_category || u.person_type || u.relation_type);
                return {
                  ...u,
                  property_category: property,
                  person_type: this.normalizeCategory(u.person_type),
                  relation_type: this.normalizeCategory(u.relation_type)
                };
              });
              const active2 = list2.filter((u: any) => checkRegistroActivo(u.status_system));
              this.myFamily.set(active2.filter((u: any) => ['PROPIETARIO', 'RESIDENTE', 'INQUILINO'].includes(u.property_category)));
              this.myResidents.set(active2.filter((u: any) => ['PROPIETARIO', 'RESIDENTE'].includes(u.property_category)));
              this.myTenants.set(active2.filter((u: any) => u.property_category === 'INQUILINO'));
              this.myVisits.set(active2.filter((u: any) =>
                ['INVITADO', 'VISITA'].includes(this.normalizeCategory(u.property_category || u.person_type || u.relation_type))
              ));
            },
            error: () => {
              // no action
            }
          });
        }
      },
      error: () => {
        this.myFamily.set([]);
        this.myResidents.set([]);
        this.myTenants.set([]);
        this.myVisits.set([]);
      }
    });
  }

  private loadPets(houseId: number): void {
    this.petsService.getPets({ house_id: houseId }).subscribe({
      next: (res: any) => {
        this.myPets.set(this.safeDataArray(res).filter((p: Pet) => checkRegistroActivo(p.status_system)));
      },
      error: () => {
        this.myPets.set([]);
      }
    });
  }

  private loadVehicles(houseId: number): void {
    this.entranceService.getVehiclesByHouseId(houseId).subscribe({
      next: (res: any) => {
        this.myVehicles.set(this.safeDataArray(res).filter((v: Vehicle) => checkRegistroActivo(v.status_system)));
      },
      error: () => {
        this.myVehicles.set([]);
      }
    });
  }

  private loadExternalVehicles(houseId?: number): void {
    const hid = houseId ?? (Number(this.userOnSes()?.house_id) || 0);
    if (hid <= 0) {
      this.externalVehicles.set([]);
      return;
    }
    this.entranceService.getActiveExternalVehiclesByHouse(hid).subscribe({
      next: (res: any) => {
        this.externalVehicles.set(this.safeDataArray(res).filter((ev: ExternalVehicle) => checkRegistroActivo(ev.status_system)));
      },
      error: () => {
        this.externalVehicles.set([]);
      }
    });
  }

  formatExternalValidUntil(ev: ExternalVehicle): string {
    const raw = ev.valid_until;
    if (!raw) {
      return '—';
    }
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) {
      return raw;
    }
    return d.toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' });
  }

  lookupExternalVisitOnIdentifierBlur(): void {
    const query = buildExternalVisitLookupQuery(this.externalVehicleToAdd);
    if (!query) {
      return;
    }
    this.externalLookupLoading = true;
    this.entranceService.lookupExternalVisit(query).subscribe({
      next: (res: any) => {
        this.externalLookupLoading = false;
        const body = res?.data ?? res;
        if (!body?.found || !body?.profile) {
          return;
        }
        const p = body.profile;
        const hadPlate = !!query.plate;
        const hadDoc = !!query.doc;
        if (p.temp_visit_name) {
          this.externalVehicleToAdd.temp_visit_name = p.temp_visit_name;
        }
        if (p.temp_visit_company) {
          this.externalVehicleToAdd.temp_visit_company = p.temp_visit_company;
        }
        if (p.temp_visit_cel) {
          this.externalVehicleToAdd.temp_visit_cel = p.temp_visit_cel;
        }
        if (p.temp_visit_type) {
          this.externalVehicleToAdd.temp_visit_type = p.temp_visit_type;
        }
        if (p.temp_visit_plate && !hadPlate) {
          this.externalVehicleToAdd.temp_visit_plate = p.temp_visit_plate;
        }
        if (p.temp_visit_doc && !hadDoc) {
          this.externalVehicleToAdd.temp_visit_doc = p.temp_visit_doc;
        }
        if (p.photo_url || p.photo_urls) {
          this.externalVehicleToAdd.photo_url = p.photo_url;
          this.externalVehicleToAdd.photo_urls = p.photo_urls;
          this.touch();
          syncExternalVisitPhotoFields(this.externalVehicleToAdd);
        }
        this.toastr.info('Datos reutilizados del registro global');
        this.touch();
      },
      error: () => {
        this.externalLookupLoading = false;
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
          this.touch();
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

  private loadAllHouses(): void {
    this.entranceService.getAllHouses().subscribe({
      next: (res: any) => {
        this.houses.set(this.safeDataArray(res));
      },
      error: () => {
        this.houses.set([]);
      }
    });
  }

  onMyHouseTabChange(): void {
    (Object.keys(this.expandedMyHouseRows) as MyHouseTableKey[]).forEach((key) => {
      this.expandedMyHouseRows[key] = null;
    });
  }

  isMyHouseRowOpen(table: MyHouseTableKey, id: string | number): boolean {
    return isExpandableRowOpen(this.expandedMyHouseRows[table], id);
  }

  toggleMyHouseRow(table: MyHouseTableKey, id: string | number): void {
    this.expandedMyHouseRows[table] = toggleExpandableRow(this.expandedMyHouseRows[table], id);
  }

  getMyHouseUserRowId(u: User): string | number {
    const id = Number((u as { user_id?: number }).user_id || 0);
    return id > 0 ? id : u.doc_number;
  }

  getMyHousePetRowId(pt: Pet): string | number {
    return pt.id ?? pt.name ?? '';
  }

  getMyHouseVehicleRowId(vh: Vehicle): string | number {
    const id = Number((vh as { vehicle_id?: number }).vehicle_id || 0);
    return id > 0 ? id : (vh.license_plate || vh.type_vehicle || '');
  }

  getMyHouseExternalRowId(ev: ExternalVehicle): string | number {
    const id = Number((ev as { id?: number }).id || 0);
    return id > 0 ? id : `${ev.temp_visit_plate}-${ev.temp_visit_name}`;
  }

  openViewPhoto(item: { photo_url?: string }, title: string): void {
    const photoUrl = this.api.getPhotoUrl(item.photo_url || '');
    if (!photoUrl) {
      this.toastr.warning('No hay imagen disponible para mostrar.');
      return;
    }
    this.viewPhotoTitle = title;
    this.viewPhotoUrl = photoUrl;
    this.photoPreview.open(photoUrl, title);
  }

  closeViewPhoto(): void {
    this.showViewPhotoDialog.set(false);
    this.viewPhotoUrl = null;
    this.viewPhotoTitle = '';
  }

  private hasSystemAccess(user: Partial<User>): boolean {
    const role = (user.role_system || '').toString().trim().toUpperCase();
    return !!user.user_id && role !== '' && role !== 'SN' && role !== 'NINGUNO';
  }

  getSessionHouseLabel(): string {
    const houseId = Number(this.userOnSes().house_id) || 0;
    if (houseId <= 0) {
      return 'Sin domicilio asociado';
    }
    const houseFromList = this.houses().find((h) => Number(h.house_id) === houseId);
    const block = houseFromList?.block_house || this.userOnSes().block_house || '—';
    const lot = houseFromList?.lot ?? this.userOnSes().lot ?? '—';
    const apartment = houseFromList?.apartment ?? this.userOnSes().apartment ?? '—';
    return `Mz:${block} Lt:${lot} Dpt:${apartment}`;
  }

  onToggleSystemAccessNew(): void {
    if (this.enableSystemAccessNew) {
      this.userToAdd.force_password_change = 1;
      this.suggestUniqueUsernameFor(this.userToAdd, true);
      this.userToAdd.role_system = 'USUARIO';
    } else {
      this.userToAdd.username_system = '';
      this.userToAdd.role_system = '';
      this.userToAdd.password_system = '';
      this.userToAdd.force_password_change = 0;
    }
  }

  onToggleSystemAccessEdit(): void {
    if (this.enableSystemAccessEdit) {
      this.userToEdit.role_system = 'USUARIO';
      // Mismo criterio que users: al habilitar acceso se exige cambio en próximo inicio por defecto.
      this.userToEdit.force_password_change = 1;
      if (!this.userToEdit.username_system?.trim()) {
        this.suggestUniqueUsernameFor(this.userToEdit, false);
      }
    }
  }

  private normalizeUsernamePart(value: string): string {
    return (value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9]/g, '')
      .toLowerCase();
  }

  private suggestUniqueUsernameFor(targetUser: User, force = false): void {
    if (!force && targetUser.username_system?.trim()) {
      return;
    }
    const firstInitial = this.normalizeUsernamePart((targetUser.first_name || '').trim()).charAt(0);
    const lastName = this.normalizeUsernamePart((targetUser.paternal_surname || '').trim());
    const docFallback = this.normalizeUsernamePart((targetUser.doc_number || '').trim());
    let base = `${firstInitial}${lastName}`;
    if (!base) {
      base = docFallback || 'usuario';
    }

    this.reserveUsernameCandidate(base, targetUser, 0);
  }

  /** Busca el primer username libre usando GET check-username (sin descargar todos los usuarios). */
  private reserveUsernameCandidate(base: string, targetUser: User, suffix: number): void {
    if (suffix > 200) {
      targetUser.username_system = suffix === 0 ? base : `${base}${suffix}`;
      return;
    }
    const candidate = suffix === 0 ? base : `${base}${suffix}`;
    this.usersService.checkUsernameAvailable(candidate).subscribe({
      next: (raw: any) => {
        if (raw?.available === true) {
          targetUser.username_system = candidate;
          this.touch();
          return;
        }
        this.reserveUsernameCandidate(base, targetUser, suffix + 1);
      },
      error: () => {
        targetUser.username_system = candidate;
        this.touch();
      }
    });
  }

  searchUser(doc_number: string){
    const type = normalizeIdentityDocumentType(this.userToAdd.type_doc);
    if (!type || !isValidIdentityDocument(type, doc_number)) {
      this.toastr.warning(identityDocumentError(type));
      return;
    }
    const docTrimmed = normalizeIdentityDocument(type, doc_number);
    this.userToAdd.doc_number = docTrimmed;
    const isDni = canLookupReniec(type, docTrimmed);

    // Primero buscar en la base de datos
    this.usersService.getUserByDocNumber(docTrimmed).subscribe(
      (resExistentUser: User) => {
        if (resExistentUser?.user_id) {
          // Usuario existe en BD
          if (resExistentUser.role_system !== 'SN' && resExistentUser.role_system !== 'NINGUNO' && resExistentUser.role_system !== '') {
            this.clean();
            this.toastr.warning('El usuario ya existe en el sistema');
          } else {
            this.toastr.success('Datos obtenidos correctamente desde BD');
            this.userToAdd = resExistentUser;
            this.touch();
          }
        } else {
          // No existe en BD
          // Solo usar RENIEC si es DNI (8 dígitos)
          if (isDni) {
            this.fetchFromReniec(docTrimmed);
          } else {
            // Es Carné de Extranjería u otro documento: solo busca en BD
            this.toastr.info('No se encontraron datos en el sistema. Completa los datos manualmente.');
            this.clean();
          }
        }
      },
      (error: any) => {
        console.error('Error consultando BD:', error);
        // Fallback a RENIEC solo si es DNI (8 dígitos)
        if (isDni) {
          this.fetchFromReniec(docTrimmed);
        } else {
          this.toastr.error('Error consultando BD. Completa los datos manualmente.');
          this.clean();
        }
      }
    );
  }

  private fetchFromReniec(doc_number: string){
    this.usersService.getUserFromReniec(doc_number).subscribe(
      (resReniecUser: any) => {
        if (resReniecUser && resReniecUser['success'] && resReniecUser['data']) {
          this.toastr.success('Datos obtenidos desde RENIEC');
          this.userToAdd.type_doc = 'DNI';
          this.userToAdd.first_name = resReniecUser['data']['nombres'] || '';
          this.userToAdd.paternal_surname = resReniecUser['data']['apellido_paterno'] || '';
          this.userToAdd.maternal_surname = resReniecUser['data']['apellido_materno'] || '';
          
          const sexo = (resReniecUser['data']['sexo'] || '').toString().toUpperCase();
          this.userToAdd.gender = (sexo === 'FEMENINO' || sexo === 'F') ? 'F' : (sexo === 'MASCULINO' || sexo === 'M') ? 'M' : sexo || '';
          
          this.userToAdd.birth_date = resReniecUser['data']['fecha_nacimiento'] || '';
          this.userToAdd.civil_status = resReniecUser['data']['estado_civil'] || '';
          this.userToAdd.address_reniec = resReniecUser['data']['direccion_completa'] || '';
          this.userToAdd.district = resReniecUser['data']['distrito'] || '';
          this.userToAdd.province = resReniecUser['data']['provincia'] || '';
          this.userToAdd.region = resReniecUser['data']['departamento'] || '';
          this.touch();
        } else {
          this.noData();
        }
      },
      (error: any) => {
        console.error('Error consultando RENIEC:', error);
        this.toastr.error('Error consultando RENIEC. Completa los datos manualmente.');
        this.clean();
      }
    );
  }

  noData(){
    this.clean();
    this.toastr.info('No se encontraron datos');

  }

  newUser(){
    if (!this.assertCanManageResidents()) {
      return;
    }
    this.userToAdd = User.empty();
    this.enableSystemAccessNew = false;
    this.currentCategoryOptions = this.isResidentOnlyMyHouse ? ['RESIDENTE'] : [...this.residentCategories];
    this.userToAdd.property_category = 'RESIDENTE';
    this.userToAdd.role_system = 'USUARIO';
    this.userToAdd.house_id = this.userOnSes().house_id ?? 0;
    this.userToAdd.force_password_change = 1;
    this.showNewUserModal.set(true);
  }

  newTenant(){
    this.userToAdd = User.empty();
    this.enableSystemAccessNew = false;
    this.currentCategoryOptions = [...this.tenantCategories];
    this.userToAdd.property_category = 'INQUILINO';
    this.userToAdd.role_system = 'USUARIO';
    this.userToAdd.house_id = this.userOnSes().house_id ?? 0;
    this.userToAdd.force_password_change = 1;
    this.showNewUserModal.set(true);
  }

  editUser(user: User): void {
    const catEdit = this.normalizeCategory(
      (user as any).property_category || (user as any).person_type || (user as any).relation_type
    );
    if (this.isTenantRestrictedInMyHouse && ['PROPIETARIO', 'RESIDENTE'].includes(catEdit)) {
      this.toastr.warning('No tienes permiso para editar datos de propietarios o residentes.');
      return;
    }
    if (this.isResidentOnlyMyHouse && catEdit === 'PROPIETARIO') {
      this.toastr.warning('Como residente no puedes editar datos de propietarios.');
      return;
    }
    this.userToEdit = { ...user } as User;
    this.userToEdit.house_id = this.userOnSes().house_id ?? this.userToEdit.house_id;
    this.enableSystemAccessEdit = this.hasSystemAccess(this.userToEdit);
    this.currentCategoryOptions =
      ((this.userToEdit.property_category || '').toUpperCase() === 'INQUILINO')
        ? [...this.tenantCategories]
        : this.isResidentOnlyMyHouse
          ? ['RESIDENTE']
          : [...this.residentCategories];
    this.userToEdit.force_password_change = Number((this.userToEdit as any).force_password_change || 0);
    const g = (this.userToEdit.gender || '').toString().toUpperCase();
    this.userToEdit.gender = (g === 'FEMENINO' || g === 'F') ? 'F' : (g === 'MASCULINO' || g === 'M') ? 'M' : g || '';

    const normalizeFromDb = (resUser: any): void => {
      if (!resUser) {
        return;
      }
      if (resUser.user_id) {
        this.userToEdit.user_id = resUser.user_id;
        this.userToEdit.username_system = resUser.username_system || '';
        // En Mi casa solo se gestiona acceso de residente (rol fijo en UI).
        this.userToEdit.role_system = 'USUARIO';
        this.userToEdit.status_system = resUser.status_system || 'ACTIVO';
        this.userToEdit.status_validated = resUser.status_validated || this.userToEdit.status_validated;
        this.userToEdit.status_reason = resUser.status_reason || this.userToEdit.status_reason;
        this.userToEdit.force_password_change = Number((resUser as any).force_password_change || 0);
        this.enableSystemAccessEdit = true;
      } else {
        this.enableSystemAccessEdit = false;
        this.userToEdit.user_id = 0;
        this.userToEdit.username_system = '';
        this.userToEdit.role_system = '';
        this.userToEdit.force_password_change = 0;
      }
    };

    const userId = Number((user as any).user_id || 0);
    if (userId > 0) {
      this.usersService.getUserById(userId).subscribe({
        next: (dbUser: any) => {
          normalizeFromDb({ ...dbUser, user_id: dbUser?.user_id ?? userId });
        },
        error: () => {
          const doc = (this.userToEdit.doc_number || '').trim();
          if (doc) {
            this.usersService.getUserByDocNumber(doc).subscribe({
              next: (resUser: User) => normalizeFromDb(resUser as any),
              error: () => {}
            });
          }
        }
      });
    } else {
      const doc = (this.userToEdit.doc_number || '').trim();
      if (doc) {
        this.usersService.getUserByDocNumber(doc).subscribe({
          next: (resUser: User) => normalizeFromDb(resUser as any),
          error: () => {}
        });
      }
    }
    this.showEditUserModal.set(true);
  }
  newVisit(){
    this.userToAdd = User.empty();
    this.enableSystemAccessNew = false;
    this.userToAdd.property_category = 'INVITADO';
    this.userToAdd.role_system = '';
    this.userToAdd.username_system = '';
    this.userToAdd.force_password_change = 0;
    this.userToAdd.house_id = this.userOnSes().house_id ?? 0;
    this.userToAdd.status_validated = 'PERMITIDO';
    this.showNewVisitModal.set(true);
  }

  editVisit(user:User){
    this.userToEdit = { ...user } as User;
    this.enableSystemAccessEdit = false;
    this.userToEdit.property_category = 'INVITADO';
    this.userToEdit.role_system = '';
    this.userToEdit.username_system = '';
    this.userToEdit.force_password_change = 0;
    this.userToEdit.house_id = this.userOnSes().house_id ?? this.userToEdit.house_id;
    this.showEditVisitModal.set(true);
  }

  saveNewVisit() {
    if (!this.validateUser(this.userToAdd)) {
      this.toastr.error('Por favor, completa todos los campos requeridos correctamente.');
      this.clean();
      return;
    }

    const newVisitPerson: any = {
      type_doc: this.userToAdd.type_doc || 'DNI',
      doc_number: this.userToAdd.doc_number,
      first_name: this.userToAdd.first_name,
      paternal_surname: this.userToAdd.paternal_surname,
      maternal_surname: this.userToAdd.maternal_surname || '',
      gender: this.userToAdd.gender || undefined,
      birth_date: this.userToAdd.birth_date || undefined,
      cel_number: this.userToAdd.cel_number || undefined,
      email: this.userToAdd.email || undefined,
      address: this.userToAdd.address_reniec || undefined,
      district: this.userToAdd.district || undefined,
      province: this.userToAdd.province || undefined,
      region: this.userToAdd.region || undefined,
      civil_status: this.userToAdd.civil_status || undefined,
      house_id: this.userOnSes().house_id,
      person_type: 'INVITADO',
      status_system: 'ACTIVO',
      status_validated: this.userToAdd.status_validated || 'PERMITIDO',
      status_reason: this.userToAdd.status_reason || ''
    };

    this.myHouseSaving.set(true);
    this.usersService.createPerson(newVisitPerson).pipe(finalize(() => this.myHouseSaving.set(false))).subscribe({
      next: () => {
        this.toastr.success('Visita creada correctamente');
        this.handleSuccess();
      },
      error: (error) => {
        if (error?.error?.error && error.error.error.includes('documento')) {
          this.toastr.warning('Ya existe una persona con este documento');
        } else {
          this.toastr.error(error?.error?.error || 'Error al crear la visita.');
        }
        console.error(error);
      }
    });
  }

  saveEditVisit() {
    const personId = (this.userToEdit as any).person_id || (this.userToEdit as any).id;
    if (!personId) {
      this.toastr.error('No se puede editar la visita.');
      return;
    }

    const updateVisitPayload: any = {
      first_name: this.userToEdit.first_name,
      paternal_surname: this.userToEdit.paternal_surname,
      maternal_surname: this.userToEdit.maternal_surname,
      cel_number: this.userToEdit.cel_number,
      email: this.userToEdit.email,
      address: this.userToEdit.address_reniec,
      district: this.userToEdit.district,
      province: this.userToEdit.province,
      region: this.userToEdit.region,
      civil_status: this.userToEdit.civil_status,
      person_type: 'INVITADO',
      house_id: this.userOnSes().house_id,
      status_validated: this.userToEdit.status_validated || 'PERMITIDO',
      status_reason: this.userToEdit.status_reason || '',
      status_system: this.userToEdit.status_system || 'ACTIVO'
    };

    this.myHouseSaving.set(true);
    this.usersService.updatePerson(personId, updateVisitPayload).pipe(finalize(() => this.myHouseSaving.set(false))).subscribe({
      next: () => {
        this.toastr.success('Visita actualizada correctamente');
        this.handleSuccess();
      },
      error: (err) => {
        console.error(err);
        this.toastr.error('Error al actualizar la visita');
      }
    });
  }
  
  clean(){
    this.userToAdd = User.empty();
    this.userToEdit = User.empty();
    this.enableSystemAccessNew = false;
    this.enableSystemAccessEdit = false;
    this.currentCategoryOptions = [...this.residentCategories];
    this.vehicleToAdd = new Vehicle('', 'AUTOMOVIL', 0, 'PERMITIDO', '', '', 'RESIDENTE', '', '', '');
    this.vehicleToEdit = new Vehicle('', 'AUTOMOVIL', 0, 'PERMITIDO', '', '', 'RESIDENTE', '', '', '');
    this.externalVehicleToAdd = new ExternalVehicle('','','','','','','','',);
    this.externalVehicleToEdit = new ExternalVehicle('','','','','','','','',);
    this.petToAdd = { name: '', species: 'PERRO', breed: '', color: '', house_id: 0, status_validated: 'PERMITIDO', status_system: 'ACTIVO', photo_url: undefined };
    this.petToEdit = {};
  }

  newPet(){
    this.petToAdd = {
      name: '',
      species: 'PERRO',
      breed: '',
      color: '',
      house_id: this.userOnSes().house_id ?? 0,
      status_validated: 'PERMITIDO',
      photo_url: undefined
    };
    this.showNewPetModal.set(true);
  }

  onNewPetPhotoPick(file: File): void {
    void this.uploadNewPetPhoto(file);
  }

  private async uploadNewPetPhoto(file: File): Promise<void> {
    if (!file?.type.startsWith('image/')) {
      this.toastr.warning('Seleccione una imagen (JPG, PNG o GIF).');
      return;
    }
    this.compressingNewPetPhoto.set(true);
    let ready = file;
    try {
      ready = await compressImageFile(file, MOBILE_PHOTO_COMPRESS);
    } catch {
      this.toastr.warning('No se pudo optimizar la foto; se usará el original.');
    }
    this.compressingNewPetPhoto.set(false);
    this.uploadingNewPetPhoto.set(true);
    this.publicReg.uploadPetPhoto(ready, { skipCompress: true }).subscribe({
      next: (res) => {
        this.uploadingNewPetPhoto.set(false);
        if (res.success && res.photo_url) {
          this.petToAdd = { ...this.petToAdd, photo_url: res.photo_url };
          this.touch();
          this.toastr.success('Foto cargada.');
        } else {
          this.toastr.error(res.error || 'Error al subir la foto.');
        }
      },
      error: (err) => {
        this.uploadingNewPetPhoto.set(false);
        this.toastr.error(err?.error?.error || err?.message || 'Error al subir la foto.');
      }
    });
  }

  clearNewPetPhoto(): void {
    this.petToAdd = { ...this.petToAdd, photo_url: undefined };
  }

  editPet(pet: Pet){
    if (!this.canTenantEditPet(pet)) {
      this.toastr.warning('Solo puedes editar mascotas registradas como tuyas.');
      return;
    }
    this.petToEdit = { ...pet };
    this.showEditPetModal.set(true);
  }

  saveNewPet(){
    if (!this.petToAdd.name?.trim() || !this.petToAdd.species || !this.petToAdd.house_id) {
      this.toastr.error('Nombre, especie y casa son obligatorios.');
      return;
    }
    if (this.isTenantRestrictedInMyHouse) {
      const pid = this.personIdSession();
      if (!pid) {
        this.toastr.error('No se encontró tu persona en sesión.');
        return;
      }
      this.petToAdd.owner_id = pid;
    }
    const petPayload: Partial<Pet> = { ...this.petToAdd };
    if (!petPayload.photo_url?.trim()) {
      delete petPayload.photo_url;
    }
    this.myHouseSaving.set(true);
    this.petsService.createPet(petPayload).pipe(finalize(() => this.myHouseSaving.set(false))).subscribe({
      next: () => {
        this.toastr.success('Mascota registrada correctamente.');
        this.handleSuccess();
      },
      error: (err) => {
        this.toastr.error(err?.error?.error || 'Error al guardar la mascota.');
      }
    });
  }

  saveEditPet(){
    const id = this.petToEdit.id ?? (this.petToEdit as any).id;
    if (!id) {
      this.toastr.error('No se puede editar la mascota.');
      return;
    }
    if (!this.canTenantEditPet(this.petToEdit as Pet)) {
      this.toastr.warning('Solo puedes editar mascotas registradas como tuyas.');
      return;
    }
    if (!this.petToEdit.name?.trim() || !this.petToEdit.species) {
      this.toastr.error('Nombre y especie son obligatorios.');
      return;
    }
    if (this.isTenantRestrictedInMyHouse) {
      const pid = this.personIdSession();
      if (pid) {
        (this.petToEdit as any).owner_id = pid;
      }
    }
    this.myHouseSaving.set(true);
    this.petsService.updatePet(id, this.petToEdit).pipe(finalize(() => this.myHouseSaving.set(false))).subscribe({
      next: () => {
        this.toastr.success('Mascota actualizada correctamente.');
        this.handleSuccess();
      },
      error: (err) => {
        this.toastr.error(err?.error?.error || 'Error al actualizar la mascota.');
      }
    });
  }

  private handleSuccess() {
    // Cerrar solo cuando el servidor confirmó: ante un error el formulario conserva lo escrito.
    this.closeMyHouseModals();
    this.clean();
    this.ngOnInit();
  }

  /**
   * Misma regla que en Users: foto por defecto solo si hay género (F/M o FEMENINO/MASCULINO).
   */
  private optionalPhotoUrlByGender(gender: string | undefined | null): string | undefined {
    const g = (gender ?? '').toString().trim().toUpperCase();
    if (!g) {
      return undefined;
    }
    const origin = (environment.publicAppUrl || '').replace(/\/$/, '');
    const path = g === 'MASCULINO' || g === 'M' ? '/assets/user-male.png' : '/assets/user-female.png';
    return origin ? `${origin}${path}` : path;
  }

  saveNewUser() {
    if (!this.validateUser(this.userToAdd)) {
      this.toastr.error("Por favor, completa todos los campos requeridos correctamente.");
      this.clean();
      return;
    }
    const documentType = normalizeIdentityDocumentType(this.userToAdd.type_doc)!;
    this.userToAdd.type_doc = documentType;
    this.userToAdd.doc_number = normalizeIdentityDocument(documentType, this.userToAdd.doc_number);

    const newPerson: any = {
      type_doc: this.userToAdd.type_doc || 'DNI',
      doc_number: this.userToAdd.doc_number,
      first_name: this.userToAdd.first_name,
      paternal_surname: this.userToAdd.paternal_surname,
      maternal_surname: this.userToAdd.maternal_surname || '',
      gender: this.userToAdd.gender || undefined,
      birth_date: this.userToAdd.birth_date || undefined,
      cel_number: this.userToAdd.cel_number || undefined,
      email: this.userToAdd.email || undefined,
      address: this.userToAdd.address_reniec || undefined,
      district: this.userToAdd.district || undefined,
      province: this.userToAdd.province || undefined,
      region: this.userToAdd.region || undefined,
      civil_status: this.userToAdd.civil_status || undefined,
      house_id: this.userOnSes().house_id,
      person_type: ((this.userToAdd as any).property_category || (this.userToAdd as any).person_type || 'RESIDENTE').toUpperCase(),
      status_system: 'ACTIVO',
      status_validated: 'PERMITIDO'
    };
    const photoUrl = this.optionalPhotoUrlByGender(this.userToAdd.gender);
    if (photoUrl) {
      newPerson.photo_url = photoUrl;
    }

    if (this.enableSystemAccessNew) {
      this.userToAdd.role_system = 'USUARIO';
      if (!this.userToAdd.username_system?.trim()) {
        this.toastr.warning('Para acceso al sistema, completa Usuario.');
        return;
      }
    }

    this.myHouseSaving.set(true);
    this.usersService.createPerson(newPerson).pipe(finalize(() => this.myHouseSaving.set(false))).subscribe({
      next: (resCreate: any) => {
        const personId = Number(resCreate?.data?.id || resCreate?.id || 0);
        if (!this.enableSystemAccessNew) {
          this.toastr.success('Persona creada correctamente');
          this.handleSuccess();
          return;
        }

        if (!personId) {
          this.toastr.warning('Persona creada, pero no se pudo activar acceso al sistema.');
          this.handleSuccess();
          return;
        }

        this.usersService.createUserFromPerson({
          person_id: personId,
          username_system: this.userToAdd.username_system.trim(),
          password_system: this.userToAdd.doc_number.trim(),
          role_system: 'USUARIO',
          force_password_change: Number(this.userToAdd.force_password_change ? 1 : 0)
        }).subscribe({
          next: () => {
            this.toastr.success('Persona y acceso al sistema creados correctamente');
            this.handleSuccess();
          },
          error: (errUser) => {
            this.toastr.warning(errUser?.error?.error || 'Persona creada, pero no se pudo crear acceso al sistema.');
            this.handleSuccess();
          }
        });
      },
      error: (error) => {
        if (error?.error?.error && error.error.error.includes('documento')) {
          this.toastr.warning('Ya existe una persona con este documento');
        } else {
          this.toastr.error(error?.error?.error || 'Error al crear la persona.');
        }
        console.error(error);
      }
    });
  }
  
  private validateUser(user: User): boolean {
    const type = normalizeIdentityDocumentType(user.type_doc);
    if (!type || !isValidIdentityDocument(type, user.doc_number)) return false;
    if (!user.first_name) return false;
    if (this.enableSystemAccessNew) {
      if (!user.username_system || !user.username_system.trim()) return false;
    }
    // Agrega más validaciones según sea necesario.
    return true;
  }

  saveEditUser(){
    const personId = (this.userToEdit as any).person_id || (this.userToEdit as any).id;
    if (personId) {
      const updatePersonPayload: any = {
        first_name: this.userToEdit.first_name,
        paternal_surname: this.userToEdit.paternal_surname,
        maternal_surname: this.userToEdit.maternal_surname,
        cel_number: this.userToEdit.cel_number,
        email: this.userToEdit.email,
        address: this.userToEdit.address_reniec,
        district: this.userToEdit.district,
        province: this.userToEdit.province,
        region: this.userToEdit.region,
        civil_status: this.userToEdit.civil_status,
        person_type: ((this.userToEdit as any).property_category || (this.userToEdit as any).person_type || 'RESIDENTE').toUpperCase(),
        house_id: this.userOnSes().house_id,
        status_validated: this.userToEdit.status_validated || 'PERMITIDO',
        status_reason: this.userToEdit.status_reason || '',
        status_system: this.userToEdit.status_system || 'ACTIVO'
      };
      this.myHouseSaving.set(true);
      this.usersService.updatePerson(personId, updatePersonPayload).pipe(finalize(() => this.myHouseSaving.set(false))).subscribe({
        next: () => {
          if (!this.enableSystemAccessEdit) {
            this.toastr.success('Persona actualizada correctamente');
            this.handleSuccess();
            return;
          }

          if (!this.userToEdit.username_system?.trim() || !this.userToEdit.role_system?.trim()) {
            this.userToEdit.role_system = 'USUARIO';
          }

          if (!this.userToEdit.username_system?.trim()) {
            this.toastr.warning('Persona actualizada, pero falta Usuario para activar acceso.');
            this.handleSuccess();
            return;
          }

          if (this.userToEdit.user_id) {
            const forcePw = Number(this.userToEdit.force_password_change ? 1 : 0);
            const userPayload: any = {
              user_id: this.userToEdit.user_id,
              username_system: this.userToEdit.username_system.trim(),
              role_system: 'USUARIO',
              house_id: this.userOnSes().house_id,
              status_system: this.userToEdit.status_system || 'ACTIVO',
              status_validated: this.userToEdit.status_validated || 'PERMITIDO',
              status_reason: this.userToEdit.status_reason || '',
              force_password_change: forcePw
            };
            if (forcePw === 1) {
              userPayload.password_system = (this.userToEdit.doc_number || '').toString().trim();
            }
            this.usersService.updateUser(userPayload).subscribe({
              next: () => {
                this.toastr.success('Persona y acceso al sistema actualizados correctamente');
                this.handleSuccess();
              },
              error: () => {
                this.toastr.warning('Persona actualizada, pero no se pudo actualizar el acceso al sistema.');
                this.handleSuccess();
              }
            });
            return;
          }

          this.usersService.createUserFromPerson({
            person_id: Number(personId),
            username_system: this.userToEdit.username_system.trim(),
            password_system: this.userToEdit.doc_number.trim(),
            role_system: 'USUARIO',
            force_password_change: Number(this.userToEdit.force_password_change ? 1 : 0)
          }).subscribe({
            next: () => {
              this.toastr.success('Persona actualizada y acceso al sistema creado correctamente');
              this.handleSuccess();
            },
            error: () => {
              this.toastr.warning('Persona actualizada, pero no se pudo crear acceso al sistema.');
              this.handleSuccess();
            }
          });
        },
        error: (err) => {
          console.error(err);
          this.toastr.error('Error al actualizar la persona');
        }
      });
      return;
    }

    // Fallback: actualizar usuario si no tiene person_id
    this.myHouseSaving.set(true);
    this.usersService.updateUser(this.userToEdit).pipe(finalize(() => this.myHouseSaving.set(false))).subscribe(resUpdateUser=>{
      if(resUpdateUser){
        this.toastr.success('Usuario actualizado correctamente');
        this.handleSuccess();
      }
    })
  }
// VEHÍCULOS DE RESIDENTES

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
          this.touch();
          this.toastr.success('Foto del vehículo cargada.');
        } else {
          this.toastr.error(res.error || 'Error al subir la foto.');
        }
      },
      error: (err) => {
        this.uploadingNewVehiclePhoto.set(false);
        this.toastr.error(err?.error?.error || err?.message || 'Error al subir la foto.');
      }
    });
  }

  newVehicle(): void {
    const houseId = this.userOnSes().house_id ?? 0;
    this.vehicleToAdd.house_id = houseId;
    if (!this.vehicleToAdd.type_vehicle) this.vehicleToAdd.type_vehicle = 'AUTOMOVIL';
    if (this.isTenantRestrictedInMyHouse) {
      this.vehicleToAdd.category_entry = 'INQUILINO';
      const pid = this.personIdSession();
      if (pid) {
        (this.vehicleToAdd as any).owner_id = pid;
      }
    } else {
      const pid = this.personIdSession();
      if (pid) {
        (this.vehicleToAdd as any).owner_id = pid;
      }
      if (!this.vehicleToAdd.category_entry) {
        this.vehicleToAdd.category_entry = 'RESIDENTE';
      }
    }
    if (!this.vehicleToAdd.status_validated) this.vehicleToAdd.status_validated = 'PERMITIDO';
    if (this.houses().length === 0 && houseId) {
      this.houses.set([{ house_id: houseId, block_house: '—', lot: null, apartment: null } as House]);
    }
    this.showNewVehicleModal.set(true);
  }

editVehicle(vehicle:Vehicle){
  if (!this.canTenantEditVehicle(vehicle)) {
    this.toastr.warning('Solo puedes editar vehículos de categoría INQUILINO registrados a tu nombre.');
    return;
  }
  this.vehicleToEdit = vehicle;
  this.showEditVehicleModal.set(true);
}

saveEditVehicle(){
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
  if (!this.canTenantEditVehicle(this.vehicleToEdit)) {
    this.toastr.warning('Solo puedes editar vehículos de categoría INQUILINO registrados a tu nombre.');
    return;
  }
  if (this.isTenantRestrictedInMyHouse) {
    const pid = this.personIdSession();
    if (pid) {
      (this.vehicleToEdit as any).owner_id = pid;
    }
    this.vehicleToEdit.category_entry = 'INQUILINO';
  }
  const payloadEdit = { ...this.vehicleToEdit } as Vehicle;
  if (vehicleTypeRequiresLicensePlate(t)) {
    payloadEdit.license_plate = normalizePeruvianLicensePlate(payloadEdit.license_plate);
  } else {
    (payloadEdit as any).license_plate = null;
  }
  this.myHouseSaving.set(true);
  this.entranceService.updateVehicle(payloadEdit).pipe(finalize(() => this.myHouseSaving.set(false))).subscribe({
    next:(resUpdate:any)=>{
      if(resUpdate.success){
        this.toastr.success(resUpdate.message);
        this.toastr.success('Vehículo actualizado correctamente');
        this.handleSuccess();
      }
      else{
        this.toastr.error('Error al actualizar el vehículo');
      }
    },
    error:()=>{
      this.toastr.error('Error al actualizar el vehículo')
    },
  })
}

saveNewVehicle(): void {
  const houseId = this.userOnSes().house_id ?? 0;
  this.vehicleToAdd.house_id = houseId;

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
  if (this.isTenantRestrictedInMyHouse) {
    const pid = this.personIdSession();
    if (!pid) {
      this.toastr.error('No se encontró tu persona en sesión.');
      return;
    }
    this.vehicleToAdd.category_entry = 'INQUILINO';
    (this.vehicleToAdd as any).owner_id = pid;
  } else {
    const pid = this.personIdSession();
    if (pid) {
      (this.vehicleToAdd as any).owner_id = pid;
    }
  }
  //HASTA AQUÍ
  this.vehicleToAdd.status_system='ACTIVO'
  if (!this.vehicleToAdd.status_validated){
    this.vehicleToAdd.status_validated='PERMITIDO'
  }
  const payloadNew = { ...this.vehicleToAdd } as Vehicle;
  if (vehicleTypeRequiresLicensePlate(tv)) {
    payloadNew.license_plate = normalizePeruvianLicensePlate(payloadNew.license_plate);
  } else {
    (payloadNew as any).license_plate = null;
  }
  this.myHouseSaving.set(true);
  this.entranceService.addVehicle(payloadNew).pipe(finalize(() => this.myHouseSaving.set(false))).subscribe({
    next:(res:any)=>{
      if(res.success){
        this.toastr.success(res.message);
        this.toastr.success('Vehículo guardado correctamente');
        this.handleSuccess();
      } else {
        this.toastr.error('Error al guardar el vehículo');
      }
    },
    error:(err)=>{
      console.error(err);
      this.toastr.error('Error al guardar el vehículo')
    }
  });
}


  //EXTERNAL VEHICLE
  onNewExternalVisitPhotoPick(file: File): void {
    void this.uploadExternalVisitPhoto(file, 'add');
  }

  onEditExternalVisitPhotoPick(file: File): void {
    void this.uploadExternalVisitPhoto(file, 'edit');
  }

  clearExternalVisitPhoto(mode: 'add' | 'edit'): void {
    const target = mode === 'add' ? this.externalVehicleToAdd : this.externalVehicleToEdit;
    target.photo_url = undefined;
    target.photo_urls = [];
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

  private async uploadExternalVisitPhoto(file: File, mode: 'add' | 'edit'): Promise<void> {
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
          this.touch();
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

  newExternalVehicle(){
    this.externalDurationMinutes = 120;
    this.externalVehicleToAdd = new ExternalVehicle('','','','','DELIVERY','PERMITIDO','','ACTIVO');
    this.showNewExternalModal.set(true);
  }

  editExternalVehicle(externalVehicle: ExternalVehicle) {
    this.externalVehicleToEdit = { ...externalVehicle } as ExternalVehicle;
    syncExternalVisitPhotoFields(this.externalVehicleToEdit);
    const tid = (externalVehicle as any).temp_visit_id ?? (externalVehicle as any).id;
    if (tid) {
      (this.externalVehicleToEdit as any).id = tid;
    }
    this.showEditExternalModal.set(true);
  }

  closeMyHouseModals(): void {
    this.showNewUserModal.set(false);
    this.showEditUserModal.set(false);
    this.showNewVisitModal.set(false);
    this.showEditVisitModal.set(false);
    this.showNewVehicleModal.set(false);
    this.showEditVehicleModal.set(false);
    this.showNewExternalModal.set(false);
    this.showEditExternalModal.set(false);
    this.showNewPetModal.set(false);
    this.showEditPetModal.set(false);
  }

  saveEditExternalVehicle(){
    // Validar campos obligatorios
    if (!this.externalVehicleToEdit.temp_visit_name?.trim() || !this.normalizeExternalVisitIdentity(this.externalVehicleToEdit)) {
      this.toastr.error('Los campos obligatorios no pueden estar vacíos');
      return;
    }
  
    this.myHouseSaving.set(true);
    this.entranceService.updateExternalVehicle(this.externalVehicleToEdit).pipe(finalize(() => this.myHouseSaving.set(false))).subscribe({
      next: (resUpdateExternalVehicle: any) => {
        if (resUpdateExternalVehicle.success) {
          this.toastr.success(resUpdateExternalVehicle.message);
          this.toastr.success('Visita externa actualizada correctamente');
          this.handleSuccess();
        } else {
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
    // Validar campos obligatorios
    if (!this.externalVehicleToAdd.temp_visit_name?.trim() || !this.normalizeExternalVisitIdentity(this.externalVehicleToAdd)) {
      this.toastr.error('Los campos obligatorios no pueden estar vacíos');
      return;
    }
  
    this.externalVehicleToAdd.status_system = 'ACTIVO';

    if (!this.externalVehicleToAdd.status_validated) {
      this.externalVehicleToAdd.status_validated = 'PERMITIDO';
    }

    const houseId = Number(this.userOnSes().house_id) || 0;
    const payload = {
      ...this.externalVehicleToAdd,
      house_id: houseId,
      duration_minutes: this.externalDurationMinutes,
    } as ExternalVehicle;

    this.myHouseSaving.set(true);
    this.entranceService.addExternalVehicle(payload).pipe(finalize(() => this.myHouseSaving.set(false))).subscribe({
      next: (res: any) => {
        if (res.success) {
          this.toastr.success(res.message);
          this.handleSuccess();
        } else {
          this.toastr.error('Error al guardar la visita externa');
        }
      },
      error: (err) => {
        console.error(err);
        this.toastr.error('Error al guardar la visita externa');
      },
    });
  }

  private normalizeExternalVisitIdentity(target: ExternalVehicle): boolean {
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
  


 
  private personRecordId(row: any): number {
    return Number(row?.id || row?.person_id || 0);
  }

  private openArchiveConfirm(label: string, action: () => void): void {
    this.archiveConfirmLabel = label;
    this.archiveConfirmAction = action;
    this.archiveConfirmBusy.set(false);
    this.showArchiveConfirmDialog.set(true);
  }

  closeArchiveConfirm(): void {
    if (this.archiveConfirmBusy()) return;
    this.showArchiveConfirmDialog.set(false);
    this.archiveConfirmLabel = '';
    this.archiveConfirmAction = null;
  }

  confirmArchive(): void {
    if (!this.archiveConfirmAction || this.archiveConfirmBusy()) return;
    this.archiveConfirmBusy.set(true);
    this.archiveConfirmAction();
  }

  private finishArchiveConfirm(ok: boolean, successMsg: string, errorMsg: string): void {
    this.archiveConfirmBusy.set(false);
    this.showArchiveConfirmDialog.set(false);
    this.archiveConfirmAction = null;
    this.archiveConfirmLabel = '';
    if (ok) this.toastr.success(successMsg);
    else this.toastr.error(errorMsg);
  }

  private removePersonFromLists(row: any): void {
    const id = this.personRecordId(row);
    const match = (u: any) => this.personRecordId(u) === id;
    this.myResidents.update((list) => list.filter((u) => !match(u)));
    this.myTenants.update((list) => list.filter((u) => !match(u)));
    this.myVisits.update((list) => list.filter((u) => !match(u)));
    this.myFamily.update((list) => list.filter((u) => !match(u)));
  }

  archivePerson(row: any): void {
    const personId = this.personRecordId(row);
    if (!personId) {
      this.toastr.error('No se encontró el ID de la persona.');
      return;
    }
    const label = `${row.first_name || ''} ${row.paternal_surname || ''}`.trim() || 'este registro';
    this.openArchiveConfirm(label, () => {
      this.usersService.updatePerson(personId, { status_system: 'INACTIVO' }).subscribe({
        next: () => {
          this.removePersonFromLists(row);
          this.finishArchiveConfirm(true, 'Registro dado de baja', '');
        },
        error: () => this.finishArchiveConfirm(false, '', 'No se pudo dar de baja el registro')
      });
    });
  }

  archiveVehicle(vehicle: Vehicle): void {
    if (!this.canTenantEditVehicle(vehicle)) return;
    const label = (vehicle.license_plate || '').trim() || vehicle.type_vehicle || 'este vehículo';
    this.openArchiveConfirm(label, () => {
      const payload = { ...vehicle, status_system: 'INACTIVO' } as Vehicle;
      this.entranceService.updateVehicle(payload).subscribe({
        next: (res: any) => {
          if (res?.success === false) {
            this.finishArchiveConfirm(false, '', 'No se pudo dar de baja el vehículo');
            return;
          }
          this.myVehicles.update((list) => list.filter((v) => v !== vehicle && v.vehicle_id !== vehicle.vehicle_id));
          this.finishArchiveConfirm(true, 'Vehículo dado de baja', '');
        },
        error: () => this.finishArchiveConfirm(false, '', 'No se pudo dar de baja el vehículo')
      });
    });
  }

  archiveExternalVehicle(ev: ExternalVehicle): void {
    const label = (ev.temp_visit_plate || ev.temp_visit_name || 'esta visita externa').toString();
    this.openArchiveConfirm(label, () => {
      const payload = { ...ev, status_system: 'INACTIVO' } as ExternalVehicle;
      this.entranceService.updateExternalVehicle(payload).subscribe({
        next: (res: any) => {
          if (res?.success === false) {
            this.finishArchiveConfirm(false, '', 'No se pudo dar de baja la visita externa');
            return;
          }
          this.externalVehicles.update((list) => list.filter((x) => x !== ev && (x as any).temp_visit_id !== (ev as any).temp_visit_id));
          this.finishArchiveConfirm(true, 'Visita externa dada de baja', '');
        },
        error: () => this.finishArchiveConfirm(false, '', 'No se pudo dar de baja la visita externa')
      });
    });
  }

  archivePet(pet: Pet): void {
    if (!this.canTenantEditPet(pet)) return;
    const id = Number(pet?.id || 0);
    if (!id) return;
    this.openArchiveConfirm(pet.name || 'esta mascota', () => {
      this.petsService.updatePet(id, { ...pet, status_system: 'INACTIVO' }).subscribe({
        next: () => {
          this.myPets.update((list) => list.filter((p) => p.id !== id));
          this.finishArchiveConfirm(true, 'Mascota dada de baja', '');
        },
        error: () => this.finishArchiveConfirm(false, '', 'No se pudo dar de baja la mascota')
      });
    });
  }

  openTablePhotoPicker(kind: 'vehicle' | 'pet', index: number): void {
    this.tablePhotoPickerTarget = { kind, index };
    this.showTablePhotoPicker.set(true);
  }

  closeTablePhotoPicker(): void {
    this.showTablePhotoPicker.set(false);
    this.tablePhotoPickerTarget = null;
  }

  isTablePhotoBusy(kind: 'vehicle' | 'pet', index: number): boolean {
    if (kind === 'vehicle') {
      return this.uploadingVehicleIndex() === index
        || (this.compressingTablePhotoKind() === 'vehicle' && this.compressingTablePhotoIndex() === index);
    }
    return this.uploadingPetIndex() === index
      || (this.compressingTablePhotoKind() === 'pet' && this.compressingTablePhotoIndex() === index);
  }

  isTablePhotoPickerBusy(): boolean {
    const target = this.tablePhotoPickerTarget;
    if (!target) {
      return false;
    }
    return this.isTablePhotoBusy(target.kind, target.index);
  }

  get tablePhotoCompressing(): boolean {
    const target = this.tablePhotoPickerTarget;
    if (!target) {
      return false;
    }
    return this.compressingTablePhotoKind() === target.kind && this.compressingTablePhotoIndex() === target.index;
  }

  get tablePhotoUploading(): boolean {
    const target = this.tablePhotoPickerTarget;
    if (!target) {
      return false;
    }
    if (target.kind === 'vehicle') {
      return this.uploadingVehicleIndex() === target.index;
    }
    return this.uploadingPetIndex() === target.index;
  }

  onTablePhotoPick(file: File): void {
    void this.handleTablePhotoPick(file);
  }

  private async handleTablePhotoPick(file: File): Promise<void> {
    const target = this.tablePhotoPickerTarget;
    if (!target) {
      return;
    }

    if (!file?.type.startsWith('image/')) {
      this.toastr.warning('Seleccione una imagen (JPG, PNG o GIF).');
      return;
    }

    this.compressingTablePhotoKind.set(target.kind);
    this.compressingTablePhotoIndex.set(target.index);
    let ready = file;
    try {
      ready = await compressImageFile(file, MOBILE_PHOTO_COMPRESS);
    } catch {
      this.toastr.warning('No se pudo optimizar la foto; se usará el original.');
    }
    this.compressingTablePhotoKind.set(null);
    this.compressingTablePhotoIndex.set(-1);

    if (target.kind === 'vehicle') {
      await this.uploadVehicleTablePhoto(target.index, ready);
    } else {
      await this.uploadPetTablePhoto(target.index, ready);
    }
  }

  private uploadVehicleTablePhoto(vehicleIndex: number, file: File): Promise<void> {
    if (!file || !file.type.startsWith('image/')) {
      this.toastr.warning('Seleccione una imagen (JPG, PNG o GIF).');
      return Promise.resolve();
    }

    const vehicle = this.myVehicles()[vehicleIndex];
    if (!vehicle) {
      this.toastr.error('Vehículo no encontrado.');
      return Promise.resolve();
    }
    if (!this.canTenantEditVehicle(vehicle)) {
      this.toastr.warning('No puedes actualizar la foto de este vehículo.');
      return Promise.resolve();
    }

    this.uploadingVehicleIndex.set(vehicleIndex);
    return new Promise((resolve) => {
      this.publicReg.uploadVehiclePhoto(file, { skipCompress: true }).subscribe({
        next: (res) => {
          this.uploadingVehicleIndex.set(-1);
          if (res.success && res.photo_url) {
            vehicle.photo_url = res.photo_url;
            this.myVehicles.update((list) => [...list]);
            this.entranceService.updateVehicle(vehicle).subscribe({
              next: (updateRes: any) => {
                if (updateRes.success) {
                  this.toastr.success('Foto del vehículo cargada correctamente.');
                  this.closeTablePhotoPicker();
                } else {
                  this.toastr.warning('Foto subida pero error al guardar.');
                }
                resolve();
              },
              error: () => {
                this.toastr.warning('Foto subida pero error al guardar.');
                resolve();
              }
            });
          } else {
            this.toastr.error(res.error || 'Error al subir la foto.');
            resolve();
          }
        },
        error: (err) => {
          this.uploadingVehicleIndex.set(-1);
          this.toastr.error(err?.error?.error || err?.message || 'Error al subir la foto.');
          resolve();
        }
      });
    });
  }

  private uploadPetTablePhoto(petIndex: number, file: File): Promise<void> {
    if (!file || !file.type.startsWith('image/')) {
      this.toastr.warning('Seleccione una imagen (JPG, PNG o GIF).');
      return Promise.resolve();
    }

    const pet = this.myPets()[petIndex];
    if (!pet) {
      this.toastr.error('Mascota no encontrada.');
      return Promise.resolve();
    }
    if (!this.canTenantEditPet(pet)) {
      this.toastr.warning('No puedes actualizar la foto de esta mascota.');
      return Promise.resolve();
    }

    this.uploadingPetIndex.set(petIndex);
    return new Promise((resolve) => {
      this.publicReg.uploadPetPhoto(file, { skipCompress: true }).subscribe({
        next: (res) => {
          this.uploadingPetIndex.set(-1);
          if (res.success && res.photo_url) {
            pet.photo_url = res.photo_url;
            this.myPets.update((list) => [...list]);
            this.petsService.updatePet(pet.id || (pet as any).id, pet).subscribe({
              next: (updateRes: any) => {
                if (updateRes.success || updateRes.message) {
                  this.toastr.success('Foto de la mascota cargada correctamente.');
                  this.closeTablePhotoPicker();
                } else {
                  this.toastr.warning('Foto subida pero error al guardar.');
                }
                resolve();
              },
              error: () => {
                this.toastr.warning('Foto subida pero error al guardar.');
                resolve();
              }
            });
          } else {
            this.toastr.error(res.error || 'Error al subir la foto.');
            resolve();
          }
        },
        error: (err) => {
          this.uploadingPetIndex.set(-1);
          this.toastr.error(err?.error?.error || err?.message || 'Error al subir la foto.');
          resolve();
        }
      });
    });
  }

}



