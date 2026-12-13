import { Directive, inject } from '@angular/core';
import { Router } from '@angular/router';
import { ApiService } from './api.service';
import { AuthService } from './auth.service';
import { ToastService as ToastrService } from './ui/toast.service';
import { User } from './user';
import { UsersService } from './users.service';

/** Ancho desde el que el menú lateral queda fijo (Tailwind `lg`). Debajo es un drawer. */
export const SIDEBAR_FIXED_MIN_PX = 1024;

/**
 * Lógica compartida de shell (tema, avatar, logout, drawer móvil).
 * NavBar/SideNav NO deben extender AppComponent: eso crea dependencia circular
 * (App importa Nav/Side → Nav/Side extiende App) y en prod rompe el bootstrap
 * con "Class extends value undefined".
 */
@Directive()
export abstract class AppShellBase {
  protected readonly router = inject(Router);
  protected readonly auth = inject(AuthService);
  protected readonly usersService = inject(UsersService);
  protected readonly toastr = inject(ToastrService);
  protected readonly api = inject(ApiService);

  user: User = new User('', '', '', '', '', '', '', '', '', '', '', '', '', '', 0, '', '', '', '', '', '', '', '', '', '', 0, '', 0);
  logged: boolean | undefined;
  dropdownOpen = false;
  isDark = false;

  logout(): void {
    this.auth.deleteToken('user_id');
    this.auth.deleteToken('user_role');
    this.auth.deleteToken('userOnSes');
    this.auth.logout();
    this.logged = false;
  }

  toggleDropdown(): void {
    this.dropdownOpen = !this.dropdownOpen;
  }

  toggleTheme(): void {
    this.isDark = !this.isDark;
    this.applyTheme();
  }

  protected applyTheme(): void {
    const html = document.documentElement;
    if (this.isDark) {
      html.classList.add('dark');
      localStorage.setItem('theme', 'dark');
    } else {
      html.classList.remove('dark');
      localStorage.setItem('theme', 'light');
    }
  }

  protected isDesktopSidebar(): boolean {
    return window.innerWidth >= SIDEBAR_FIXED_MIN_PX;
  }

  protected initThemeFromStorage(): void {
    const saved = localStorage.getItem('theme');
    this.isDark = saved === 'dark';
    this.applyTheme();
  }

  onMobileSidebarToggle(event: Event): void {
    if (this.isDesktopSidebar()) {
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
    if (this.isDesktopSidebar()) {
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
    // Fondo oscuro + bloqueo de scroll del drawer móvil (ver .drawer-open en styles.css)
    document.body.classList.toggle('drawer-open', open);
  }

  protected isMobileSidebarOpen(): boolean {
    const sidebar = document.getElementById('logo-sidebar');
    return !this.isDesktopSidebar() && !!sidebar && !sidebar.classList.contains('-translate-x-full');
  }

  protected ensureMobileSidebarToggleVisible(): void {
    const toggleBtn = document.getElementById('mobile-sidebar-toggle');
    if (!toggleBtn) {
      return;
    }

    toggleBtn.classList.remove('hidden', 'invisible');
    (toggleBtn as HTMLElement).style.removeProperty('display');
    (toggleBtn as HTMLElement).style.removeProperty('visibility');
    toggleBtn.removeAttribute('hidden');
  }

  getUserAvatarUrl(user: User | null): string {
    if (!user) return 'assets/user-male.png';
    const url = (user as any).photo_url;
    if (url && typeof url === 'string' && url.trim().length > 0) {
      const full = this.api.getPhotoUrl(url);
      return full || 'assets/user-male.png';
    }
    const g = ((user as any).gender || '').toString().toUpperCase();
    return g === 'FEMENINO' || g === 'F' ? 'assets/user-female.png' : 'assets/user-male.png';
  }

  getUserDisplayName(user: User | null): string {
    if (!user) return '—';
    const first = (user as any).first_name ?? '';
    const paternal = (user as any).paternal_surname ?? '';
    const maternal = (user as any).maternal_surname ?? '';
    const parts = [first, paternal, maternal].filter(Boolean);
    return parts.length ? parts.join(' ') : '—';
  }

  getUserDomicilio(user: User | null): string {
    if (!user) return '—';
    const mz = (user as any).block_house ?? '—';
    const lt = (user as any).lot ?? '—';
    const apt = (user as any).apartment;
    const base = `Mz:${mz} Lt:${lt}`;
    return apt != null && String(apt).trim() !== '' ? `${base} Dpto:${apt}` : base;
  }
}
