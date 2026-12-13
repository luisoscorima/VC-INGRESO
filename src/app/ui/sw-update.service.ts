import { ApplicationRef, Injectable, inject } from '@angular/core';
import { SwUpdate, VersionReadyEvent } from '@angular/service-worker';
import { concat, filter, first, interval } from 'rxjs';
import { VersionCheckService } from '../version-check.service';

/** Avisa y aplica actualizaciones del service worker en producción. */
@Injectable({ providedIn: 'root' })
export class SwUpdateService {
  private readonly updates = inject(SwUpdate, { optional: true });
  private readonly appRef = inject(ApplicationRef);
  private readonly version = inject(VersionCheckService);

  start(): void {
    if (!this.updates?.isEnabled) {
      this.version.start();
      return;
    }

    this.updates.versionUpdates
      .pipe(filter((e): e is VersionReadyEvent => e.type === 'VERSION_READY'))
      .subscribe(() => this.version.notifyUpdate());

    // Poll cada 6 h tras estabilizar la app (evita checks en cada arranque caliente).
    const appStable$ = this.appRef.isStable.pipe(first((stable) => stable));
    concat(appStable$, interval(6 * 60 * 60 * 1000)).subscribe(() => {
      void this.updates?.checkForUpdate().catch(() => { /* Sin conexión. */ });
    });
  }
}
