import { CommonModule } from '@angular/common';
import { Component, HostListener, OnInit, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideAlertTriangle,
  lucideBuilding2,
  lucideCake,
  lucideCalendar,
  lucideCamera,
  lucideCar,
  lucideChevronDown,
  lucideCircle,
  lucideCirclePlay,
  lucideClipboardList,
  lucideDoorOpen,
  lucideFileText,
  lucideHistory,
  lucideHome,
  lucideLayoutDashboard,
  lucideMegaphone,
  lucidePawPrint,
  lucidePhone,
  lucideQrCode,
  lucideScanLine,
  lucideSettings,
  lucideTruck,
  lucideUser,
  lucideX,
} from '@ng-icons/lucide';
import { AppShellBase } from '../app-shell.base';
import { ModalBackdropDirective } from '../ui/modal-backdrop.directive';
import { NavPermissionService } from '../nav-permission.service';
import { NavModuleDef } from '../nav-modules.config';
import { User } from '../user';
import { compressImageFile, MOBILE_PHOTO_COMPRESS } from '../shared/compress-image';
import { PhotoSourcePickerComponent } from '../shared/photo-source-picker/photo-source-picker.component';

const NAV_ICONS: Record<string, string> = {
  qr_code_scanner: 'lucideScanLine',
  qr_code_2: 'lucideQrCode',
  dashboard: 'lucideLayoutDashboard',
  history: 'lucideHistory',
  cake: 'lucideCake',
  home: 'lucideHome',
  event: 'lucideCalendar',
  play_circle: 'lucideCirclePlay',
  description: 'lucideFileText',
  local_phone: 'lucidePhone',
  settings: 'lucideSettings',
  person: 'lucideUser',
  apartment: 'lucideBuilding2',
  directions_car: 'lucideCar',
  local_shipping: 'lucideTruck',
  pets: 'lucidePawPrint',
  campaign: 'lucideMegaphone',
  fact_check: 'lucideClipboardList',
  report_problem: 'lucideAlertTriangle',
  sensor_door: 'lucideDoorOpen',
  videocam: 'lucideCamera',
};

@Component({
    selector: 'app-side-nav',
    templateUrl: './side-nav.component.html',
    styleUrls: ['./side-nav.component.css'],
    standalone: true,
    imports: [CommonModule, RouterLink, RouterLinkActive, NgIcon, ModalBackdropDirective, PhotoSourcePickerComponent],
    providers: [
        provideIcons({
            lucideAlertTriangle,
            lucideBuilding2,
            lucideCake,
            lucideCalendar,
            lucideCamera,
            lucideCar,
            lucideChevronDown,
            lucideCircle,
            lucideCirclePlay,
            lucideClipboardList,
            lucideDoorOpen,
            lucideFileText,
            lucideHistory,
            lucideHome,
            lucideLayoutDashboard,
            lucideMegaphone,
            lucidePawPrint,
            lucidePhone,
            lucideQrCode,
            lucideScanLine,
            lucideSettings,
            lucideTruck,
            lucideUser,
            lucideX,
        }),
    ],
})
export class SideNavComponent extends AppShellBase implements OnInit {
  uploadingPhoto = false;
  compressingProfilePhoto = false;
  showProfilePhotoPicker = false;
  infoSectionExpanded = false;
  gestionModules: NavModuleDef[] = [];
  adminModules: NavModuleDef[] = [];

  private readonly navPerm = inject(NavPermissionService);

  ngOnInit(): void {
    this.syncUserFromAuth(this.auth.getUser());
    this.auth.user$.subscribe((u) => this.syncUserFromAuth(u));

    this.refreshNavModules();
    this.navPerm.permissions$.subscribe(() => this.refreshNavModules());
    if (this.auth.isAuthenticated()) {
      this.navPerm.load().subscribe();
    }
  }

  private syncUserFromAuth(u: User | null): void {
    if (u) {
      this.user = u;
      this.logged = true;
    }
  }

  private refreshNavModules(): void {
    if (!this.auth.isSessionRolePersonValid()) {
      this.gestionModules = [];
      this.adminModules = [];
      return;
    }
    this.gestionModules = this.navPerm.getVisibleModules('gestion');
    this.adminModules = this.navPerm.getVisibleModules('admin');
  }

  showGestionSection(): boolean {
    return this.gestionModules.length > 0;
  }

  showAdminSection(): boolean {
    return this.adminModules.length > 0;
  }

  onProfilePhotoClick(): void {
    this.showProfilePhotoPicker = true;
  }

  closeProfilePhotoPicker(): void {
    this.showProfilePhotoPicker = false;
  }

  isProfilePhotoBusy(): boolean {
    return this.compressingProfilePhoto || this.uploadingPhoto;
  }

  onProfilePhotoSelected(file: File): void {
    void this.uploadProfilePhoto(file);
  }

  private async uploadProfilePhoto(file: File): Promise<void> {
    if (!file?.type.startsWith('image/')) {
      this.toastr.warning('Seleccione una imagen (JPG, PNG o GIF).');
      return;
    }

    this.compressingProfilePhoto = true;
    let ready = file;
    try {
      ready = await compressImageFile(file, MOBILE_PHOTO_COMPRESS);
    } catch {
      this.toastr.warning('No se pudo optimizar la foto; se usará el original.');
    }
    this.compressingProfilePhoto = false;
    this.uploadingPhoto = true;
    this.api.uploadProfilePhoto(ready, { skipCompress: true }).subscribe({
      next: (res: any) => {
        this.uploadingPhoto = false;
        const user = res?.data;
        if (user) {
          this.auth.updateCurrentUser(user);
          this.syncUserFromAuth(user);
          this.toastr.success('Foto de perfil actualizada.');
          this.closeProfilePhotoPicker();
        }
      },
      error: () => {
        this.uploadingPhoto = false;
      }
    });
  }

  /** Drawer móvil: cerrar con Escape. */
  @HostListener('document:keydown.escape')
  onEscapeCloseDrawer(): void {
    if (this.isMobileSidebarOpen()) {
      this.setMobileSidebarOpen(false);
    }
  }

  /** Drawer móvil: cerrar al tocar fuera (el fondo oscuro). */
  @HostListener('document:click', ['$event'])
  onDocumentClickCloseDrawer(event: MouseEvent): void {
    if (!this.isMobileSidebarOpen()) {
      return;
    }
    const target = event.target as HTMLElement | null;
    if (target?.closest('#logo-sidebar, #mobile-sidebar-toggle')) {
      return;
    }
    this.setMobileSidebarOpen(false);
  }

  onNavPointerDown(event: Event): void {
    const target = event.target as HTMLElement | null;
    if (!target) {
      return;
    }

    const link = target.closest('a.nav-item') as HTMLElement | null;
    if (!link) {
      return;
    }

    link.blur();
  }

  onNavInteraction(event: Event): void {
    const target = event.target as HTMLElement | null;
    if (!target) {
      return;
    }

    const link = target.closest('a.nav-item') as HTMLElement | null;
    if (!link) {
      return;
    }

    link.blur();
    const main = document.querySelector('main') as HTMLElement | null;
    if (main) {
      const hadTabIndex = main.hasAttribute('tabindex');
      if (!hadTabIndex) {
        main.setAttribute('tabindex', '-1');
      }
      main.focus({ preventScroll: true });
      if (!hadTabIndex) {
        setTimeout(() => main.removeAttribute('tabindex'), 0);
      }
    }

    this.closeMobileSidebarSafely();
  }

  private closeMobileSidebarSafely(): void {
    if (this.isDesktopSidebar()) {
      return;
    }

    this.setMobileSidebarOpen(false);

    setTimeout(() => {
      this.setMobileSidebarOpen(false);
      document.body.classList.remove('overflow-hidden');
      this.removeMobileDrawerBackdrops();
    }, 0);

    document.body.classList.remove('overflow-hidden');
    this.removeMobileDrawerBackdrops();
  }

  isStaffUser(): boolean {
    return this.auth.isStaff();
  }

  showCodigoQrNav(): boolean {
    return this.auth.isStaff() || this.auth.canGenerateHouseAccessQr();
  }

  showReservationsNav(): boolean {
    return this.auth.canAccessReservationsPage();
  }

  showGestionNav(): boolean {
    return this.showGestionSection();
  }

  showAccessPointsNav(): boolean {
    return this.showAdminSection();
  }

  toggleInfoSection(): void {
    this.infoSectionExpanded = !this.infoSectionExpanded;
  }

  navIcon(materialName: string): string {
    return NAV_ICONS[materialName] ?? 'lucideCircle';
  }

  private removeMobileDrawerBackdrops(): void {
    const backdropSelectors = [
      '[drawer-backdrop]',
      '[data-drawer-backdrop]',
      '.drawer-backdrop',
      'div.fixed.inset-0.z-30.bg-black\\/50',
      'div.fixed.inset-0.z-30[class*=\"bg-black/\"]'
    ];

    backdropSelectors.forEach((selector) => {
      document.querySelectorAll(selector).forEach((el) => el.remove());
    });
  }
}