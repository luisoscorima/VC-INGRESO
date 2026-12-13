import { Injectable, OnDestroy, isDevMode } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { toast } from '@spartan-ng/brain/sonner';
import { Subscription, interval } from 'rxjs';

const STORAGE_KEY = 'vc_app_deploy_version';
const CHECK_INTERVAL_MS = 5 * 60 * 1000;

interface DeployVersionInfo {
  version: string;
  builtAt?: string;
}

/**
 * Respaldo para navegadores sin service worker. La recarga siempre es voluntaria.
 */
@Injectable({ providedIn: 'root' })
export class VersionCheckService implements OnDestroy {
  private pollSub: Subscription | null = null;
  private started = false;
  private notified = false;
  private readonly onFocus = () => this.checkNow();

  constructor(private http: HttpClient) {}

  start(): void {
    if (isDevMode() || typeof window === 'undefined' || this.started) {
      return;
    }
    this.started = true;
    this.checkNow();
    this.pollSub = interval(CHECK_INTERVAL_MS).subscribe(() => this.checkNow());
    window.addEventListener('focus', this.onFocus);
  }

  ngOnDestroy(): void {
    this.pollSub?.unsubscribe();
    this.pollSub = null;
    this.started = false;
    if (typeof window !== 'undefined') {
      window.removeEventListener('focus', this.onFocus);
    }
  }

  private checkNow(): void {
    const url = `version.json?_=${Date.now()}`;
    this.http.get<DeployVersionInfo>(url, { responseType: 'json' as 'json' }).subscribe({
      next: (info) => this.handleVersion(info?.version),
      error: () => {
        /* En dev local puede no existir version.json */
      },
    });
  }

  private handleVersion(remoteVersion: string | undefined): void {
    if (!remoteVersion || remoteVersion === 'dev') {
      return;
    }
    const stored = sessionStorage.getItem(STORAGE_KEY);
    if (!stored) {
      sessionStorage.setItem(STORAGE_KEY, remoteVersion);
      return;
    }
    if (stored !== remoteVersion) this.notifyUpdate();
  }

  notifyUpdate(): void {
    if (this.notified) return;
    this.notified = true;
    toast.info('Actualización disponible. Guarda tus cambios antes de recargar.', {
      duration: Number.POSITIVE_INFINITY,
      action: {
        label: 'Recargar',
        onClick: () => this.reloadApp(),
      },
      onDismiss: () => {
        this.notified = false;
      },
    });
  }

  private reloadApp(): void {
    sessionStorage.removeItem(STORAGE_KEY);
    window.location.reload();
  }
}
