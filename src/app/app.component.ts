import { Component, OnInit, OnDestroy, AfterViewInit, inject } from '@angular/core';
import { NgClass } from '@angular/common';
import { NavigationEnd, NavigationStart, Router, RouterOutlet } from '@angular/router';
import { AuthService } from './auth.service';
import { User } from './user';
import { UsersService } from './users.service';
import { ToastService as ToastrService } from './ui/toast.service';
import { ApiService } from './api.service';
import { VersionCheckService } from './version-check.service';
import { NavBarComponent } from './nav-bar/nav-bar.component';
import { SideNavComponent } from './side-nav/side-nav.component';
import { LicenseAlertBannerComponent } from './license-alert-banner/license-alert-banner.component';
import { AppToasterComponent } from './ui/app-toaster.component';
import { AppSharedModule } from './app-shared.module';
import { SwUpdateService } from './ui/sw-update.service';

import {
  currentInternalPath,
  isPublicGuestPath,
} from './public-route.utils';

@Component({
    selector: 'app-root',
    templateUrl: './app.component.html',
    styleUrls: ['./app.component.css'],
    standalone: true,
    imports: [
        NgClass,
        RouterOutlet,
        NavBarComponent,
        SideNavComponent,
        LicenseAlertBannerComponent,
        AppToasterComponent,
        AppSharedModule,
    ],
})
export class AppComponent implements OnInit, AfterViewInit, OnDestroy {

  title = 'web-app';

  //user: User = new User('','','','','','',0,0,'','');

  user: User = new User('','','','','','','','','','','','','','',0,'','','','','','','','','','',0,'',0);

  user_id;
  logged;

  private focusGuardObserver: MutationObserver | null = null;
  private readonly swUpdate = inject(SwUpdateService);

  constructor(
    private router: Router,
    protected auth: AuthService,
    private usersService: UsersService,
    protected toastr: ToastrService,
    protected api: ApiService,
    private versionCheck: VersionCheckService,
  ){}

  logout(){
    this.auth.deleteToken('user_id');
    this.auth.deleteToken('user_role');
    this.auth.deleteToken('userOnSes');
    this.auth.logout();
    this.logged = false;
  }

  ngOnInit() {
    this.versionCheck.start();
    this.swUpdate.start();
    const saved = localStorage.getItem('theme');
    this.isDark = saved === 'dark';
    this.applyTheme();
    // Reflect auth state changes (login/logout) without reload
    this.auth.user$.subscribe((user) => {
      this.logged = !!user;
      if (user) {
        this.user = user;
        this.usersService.setUsr(user);
      }
    });

    // Antes de cada cambio de ruta, libera foco si está dentro del sidebar.
    this.router.events.subscribe((event) => {
      if (event instanceof NavigationStart) {
        this.blurActiveInSidebar();
      }
      if (event instanceof NavigationEnd) {
        this.cleanupMobileDrawerArtifacts();
      }
    });

    const bootPath = currentInternalPath(this.router);

    if (isPublicGuestPath(bootPath)) {
      const storedUser = this.auth.getUser();
      this.logged = !!storedUser;
      if (storedUser) {
        this.user = storedUser;
        this.usersService.setUsr(storedUser);
      }
      return;
    }

    const storedUser = this.auth.getUser();
    if (!storedUser || !this.auth.isAuthenticated()) {
      this.logged = false;
      this.router.navigateByUrl('/login');
      return;
    }

    this.logged = true;
    this.user = storedUser;
    this.usersService.setUsr(storedUser);
  }

  ngAfterViewInit(): void {
    document.addEventListener('click', this.onPotentialOverlayToggle, true);

    this.focusGuardObserver = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (!(mutation.target instanceof HTMLElement)) {
          continue;
        }

        const target = mutation.target;
        const becameAriaHidden = mutation.attributeName === 'aria-hidden' && target.getAttribute('aria-hidden') === 'true';
        const becameClassHidden = mutation.attributeName === 'class' && target.classList.contains('hidden');

        if (becameAriaHidden || becameClassHidden) {
          this.releaseFocusIfHidden();
        }
      }
    });

    this.focusGuardObserver.observe(document.body, {
      attributes: true,
      subtree: true,
      attributeFilter: ['aria-hidden', 'class']
    });
  }

  ngOnDestroy(): void {
    document.removeEventListener('click', this.onPotentialOverlayToggle, true);
    if (this.focusGuardObserver) {
      this.focusGuardObserver.disconnect();
      this.focusGuardObserver = null;
    }
  }

  private readonly onPotentialOverlayToggle = (event: Event): void => {
    const target = event.target as HTMLElement | null;
    if (!target) {
      return;
    }

    if (target.closest('#logo-sidebar a, #logo-sidebar button')) {
      this.blurActiveInSidebar();
    }
  };

  private blurActiveInSidebar(): void {
    const active = document.activeElement as HTMLElement | null;
    if (!active) {
      return;
    }

    if (active.closest('#logo-sidebar')) {
      active.blur();
      this.focusMainContent();
    }
  }

  private releaseFocusIfHidden(): void {
    const active = document.activeElement as HTMLElement | null;
    if (!active || active === document.body) {
      return;
    }

    const hiddenAncestor = active.closest('[aria-hidden="true"], .hidden');
    if (!hiddenAncestor) {
      return;
    }

    active.blur();
    this.focusMainContent();
  }

  private focusMainContent(): void {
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
      return;
    }

    (document.body as HTMLElement).focus();
  }

  private cleanupMobileDrawerArtifacts(): void {
    if (window.innerWidth >= 640) {
      return;
    }

    this.setMobileSidebarOpen(false);
    this.ensureMobileSidebarToggleVisible();
  }

  onMobileSidebarToggle(event: Event): void {
    if (window.innerWidth >= 640) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();

    const sidebar = document.getElementById('logo-sidebar');
    const isOpen = !!sidebar && !sidebar.classList.contains('-translate-x-full');
    this.setMobileSidebarOpen(!isOpen);
    this.ensureMobileSidebarToggleVisible();
  }

  protected setMobileSidebarOpen(open: boolean): void {
    if (window.innerWidth >= 640) {
      return;
    }

    const sidebar = document.getElementById('logo-sidebar');
    if (sidebar) {
      if (open) {
        sidebar.classList.remove('-translate-x-full');
        sidebar.classList.add('translate-x-0');
        sidebar.setAttribute('aria-hidden', 'false');
      } else {
        sidebar.classList.remove('translate-x-0');
        sidebar.classList.remove('transform-none');
        sidebar.classList.add('-translate-x-full');
        sidebar.setAttribute('aria-hidden', 'true');
      }
    }

    document.body.classList.remove('overflow-hidden');
  }

  private ensureMobileSidebarToggleVisible(): void {
    const toggleBtn = document.getElementById('mobile-sidebar-toggle');
    if (!toggleBtn) {
      return;
    }

    toggleBtn.classList.remove('hidden', 'invisible');
    (toggleBtn as HTMLElement).style.removeProperty('display');
    (toggleBtn as HTMLElement).style.removeProperty('visibility');
    toggleBtn.removeAttribute('hidden');
  }

  dropdownOpen = false;

  toggleDropdown() {
    this.dropdownOpen = !this.dropdownOpen;
  }

  /** Tema claro/oscuro: se aplica con clase 'dark' en <html> para Tailwind dark: */
  isDark = false;

  toggleTheme(): void {
    this.isDark = !this.isDark;
    this.applyTheme();
  }

  private applyTheme(): void {
    const html = document.documentElement;
    if (this.isDark) {
      html.classList.add('dark');
      localStorage.setItem('theme', 'dark');
    } else {
      html.classList.remove('dark');
      localStorage.setItem('theme', 'light');
    }
  }

  /** URL del avatar del usuario: photo_url (con baseUrl si es ruta) si existe, o asset por género. */
  getUserAvatarUrl(user: User | null): string {
    if (!user) return 'assets/user-male.png';
    const url = (user as any).photo_url;
    if (url && typeof url === 'string' && url.trim().length > 0) {
      const full = this.api.getPhotoUrl(url);
      return full || 'assets/user-male.png';
    }
    const g = ((user as any).gender || '').toString().toUpperCase();
    return (g === 'FEMENINO' || g === 'F') ? 'assets/user-female.png' : 'assets/user-male.png';
  }

  /** Nombre completo para mostrar (maneja undefined). */
  getUserDisplayName(user: User | null): string {
    if (!user) return '—';
    const first = (user as any).first_name ?? '';
    const paternal = (user as any).paternal_surname ?? '';
    const maternal = (user as any).maternal_surname ?? '';
    const parts = [first, paternal, maternal].filter(Boolean);
    return parts.length ? parts.join(' ') : '—';
  }

  /** Domicilio Mz/Lt (y Dpto si aplica) para mostrar en side-nav y nav-bar. */
  getUserDomicilio(user: User | null): string {
    if (!user) return '—';
    const mz = (user as any).block_house ?? '—';
    const lt = (user as any).lot ?? '—';
    const apt = (user as any).apartment;
    const base = `Mz:${mz} Lt:${lt}`;
    return apt != null && String(apt).trim() !== '' ? `${base} Dpto:${apt}` : base;
  }
}
