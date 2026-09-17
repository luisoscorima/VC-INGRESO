import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable, of } from 'rxjs';
import { catchError, map, tap } from 'rxjs/operators';
import { ApiService } from './api.service';
import { LicensePaymentStatus } from './license-payment';

@Injectable({
  providedIn: 'root',
})
export class LicensePaymentService {
  private readonly statusSubject = new BehaviorSubject<LicensePaymentStatus | null>(null);
  readonly status$ = this.statusSubject.asObservable();

  constructor(private api: ApiService) {}

  get current(): LicensePaymentStatus | null {
    return this.statusSubject.value;
  }

  /** Carga el estado de licencia (solo útil para ADMINISTRADOR). */
  load(): Observable<LicensePaymentStatus> {
    return this.api.get<LicensePaymentStatus>('api/v1/license/payment-status').pipe(
      map((res) => {
        const data = res?.data;
        if (!data || typeof data !== 'object') {
          return this.noneStatus();
        }
        return {
          client_id: Number(data.client_id) || 0,
          period_label: String(data.period_label ?? ''),
          date_expire: data.date_expire ? String(data.date_expire) : null,
          status: String(data.status ?? ''),
          alert: this.normalizeAlert(data.alert),
          days_remaining:
            data.days_remaining === null || data.days_remaining === undefined
              ? null
              : Number(data.days_remaining),
        };
      }),
      catchError(() => of(this.noneStatus())),
      tap((status) => this.statusSubject.next(status))
    );
  }

  clear(): void {
    this.statusSubject.next(null);
  }

  private normalizeAlert(value: unknown): LicensePaymentStatus['alert'] {
    const v = String(value ?? '').toLowerCase();
    if (v === 'upcoming' || v === 'overdue' || v === 'none') {
      return v;
    }
    return 'none';
  }

  private noneStatus(): LicensePaymentStatus {
    return {
      client_id: 0,
      period_label: '',
      date_expire: null,
      status: '',
      alert: 'none',
      days_remaining: null,
    };
  }
}
