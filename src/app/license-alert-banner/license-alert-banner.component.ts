import { Component, OnDestroy, OnInit } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideX } from '@ng-icons/lucide';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { EMPTY, Subscription } from 'rxjs';
import { switchMap, tap } from 'rxjs/operators';
import { AuthService } from '../auth.service';
import { LicensePaymentStatus } from '../license-payment';
import { LicensePaymentService } from '../license-payment.service';

@Component({
    selector: 'app-license-alert-banner',
    templateUrl: './license-alert-banner.component.html',
    styleUrls: ['./license-alert-banner.component.css'],
    standalone: true,
    imports: [NgIcon, ...HlmBadgeImports, ...HlmButtonImports],
    providers: [provideIcons({ lucideX })],
})
export class LicenseAlertBannerComponent implements OnInit, OnDestroy {
  static readonly DISMISS_KEY = 'license_alert_dismissed';

  status: LicensePaymentStatus | null = null;
  dismissed = false;
  private subs = new Subscription();

  constructor(
    private auth: AuthService,
    private licensePayment: LicensePaymentService
  ) {}

  ngOnInit(): void {
    this.dismissed = sessionStorage.getItem(LicenseAlertBannerComponent.DISMISS_KEY) === '1';

    this.subs.add(
      this.licensePayment.status$.subscribe((status) => {
        this.status = status;
        this.syncBannerOffset();
      })
    );

    this.subs.add(
      this.auth.user$
        .pipe(
          tap((user) => {
            if (!user) {
              sessionStorage.removeItem(LicenseAlertBannerComponent.DISMISS_KEY);
              this.dismissed = false;
              this.licensePayment.clear();
              this.syncBannerOffset();
            }
          }),
          switchMap((user) => {
            if (!user || !this.auth.isAdministratorRole()) {
              if (user) {
                this.licensePayment.clear();
                this.syncBannerOffset();
              }
              return EMPTY;
            }
            return this.licensePayment.load();
          })
        )
        .subscribe()
    );
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
    document.documentElement.style.setProperty('--license-banner-h', '0px');
  }

  get visible(): boolean {
    if (!this.auth.isAdministratorRole() || !this.status) {
      return false;
    }
    if (this.status.alert === 'none') {
      return false;
    }
    if (this.status.alert === 'upcoming' && this.dismissed) {
      return false;
    }
    return true;
  }

  get isOverdue(): boolean {
    return this.status?.alert === 'overdue';
  }

  get message(): string {
    if (!this.status) {
      return '';
    }
    const period = this.status.period_label || 'el período actual';
    const date = this.formatDateEs(this.status.date_expire);
    if (this.status.alert === 'overdue') {
      return `Su recibo correspondiente al mes de ${period} ha vencido el ${date}. Evite el corte del servicio`;
    }
    return `Su próximo recibo correspondiente al mes de ${period} vence el: ${date}`;
  }

  /** Versión corta para móvil (la barra tiene alto fijo de 2.5rem). */
  get shortMessage(): string {
    if (!this.status) {
      return '';
    }
    const date = this.formatDateEs(this.status.date_expire);
    return this.isOverdue ? `Recibo vencido el ${date}` : `Próximo recibo vence el ${date}`;
  }

  dismiss(): void {
    if (this.isOverdue) {
      return;
    }
    this.dismissed = true;
    sessionStorage.setItem(LicenseAlertBannerComponent.DISMISS_KEY, '1');
    this.syncBannerOffset();
  }

  private syncBannerOffset(): void {
    const height = this.visible ? '2.5rem' : '0px';
    document.documentElement.style.setProperty('--license-banner-h', height);
  }

  private formatDateEs(iso: string | null | undefined): string {
    if (!iso) {
      return '—';
    }
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
    if (!m) {
      return iso;
    }
    return `${m[3]}/${m[2]}/${m[1]}`;
  }
}
