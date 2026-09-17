/** Estado de licencia/pago Crearttech (solo admin). */
export type LicenseAlertKind = 'upcoming' | 'overdue' | 'none';

export interface LicensePaymentStatus {
  client_id: number;
  period_label: string;
  date_expire: string | null;
  status: string;
  alert: LicenseAlertKind;
  days_remaining: number | null;
}
