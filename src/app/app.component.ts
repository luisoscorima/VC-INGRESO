import { AfterViewInit, Component, OnDestroy, OnInit, inject } from '@angular/core';
import { NgClass } from '@angular/common';
import { NavigationEnd, NavigationStart, RouterOutlet } from '@angular/router';
import { AppShellBase } from './app-shell.base';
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
export class AppComponent extends AppShellBase implements OnInit, AfterViewInit, OnDestroy {

  title = 'web-app';
  user_id: string | undefined;

  private focusGuardObserver: MutationObserver | null = null;
  private readonly swUpdate = inject(SwUpdateService);
  private readonly versionCheck = inject(VersionCheckService);

  ngOnInit() {
    this.versionCheck.start();
    this.swUpdate.start();
    this.initThemeFromStorage();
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
}
