import { ApplicationRef, Injectable, inject } from '@angular/core';
import { SwUpdate, VersionReadyEvent } from '@angular/service-worker';
import { concat, filter, first, interval } from 'rxjs';
import { ToastService } from './toast.service';

/** Avisa y aplica actualizaciones del service worker en producción. */
@Injectable({ providedIn: 'root' })
export class SwUpdateService {
  private readonly updates = inject(SwUpdate, { optional: true });
  private readonly appRef = inject(ApplicationRef);
  private readonly toast = inject(ToastService);

  start(): void {
    if (!this.updates?.isEnabled) {
      return;
    }

    this.updates.versionUpdates
      .pipe(filter((e): e is VersionReadyEvent => e.type === 'VERSION_READY'))
      .subscribe(() => {
        this.toast.info('Hay una nueva versión. Recargando…');
        setTimeout(() => document.location.reload(), 1200);
      });

    // Poll cada 6 h tras estabilizar la app (evita checks en cada arranque caliente).
    const appStable$ = this.appRef.isStable.pipe(first((stable) => stable));
    concat(appStable$, interval(6 * 60 * 60 * 1000)).subscribe(() => {
      void this.updates?.checkForUpdate();
    });
  }
}
