/** Valores y labels canónicos para status_validated / status_system. */

export type StatusValidated = 'PERMITIDO' | 'OBSERVADO' | 'DENEGADO';
export type StatusSystem = 'ACTIVO' | 'INACTIVO';

export const STATUS_VALIDATED: StatusValidated[] = ['PERMITIDO', 'OBSERVADO', 'DENEGADO'];
export const STATUS_SYSTEM: StatusSystem[] = ['ACTIVO', 'INACTIVO'];

export const LABEL_STATUS_VALIDATED = 'Estado de validación';
export const LABEL_STATUS_SYSTEM = 'Estado del registro';

export const STATUS_VALIDATED_OPTIONS: { value: StatusValidated; label: string; color: string }[] = [
  { value: 'PERMITIDO', label: 'Permitido', color: 'green' },
  { value: 'OBSERVADO', label: 'Observado', color: 'orange' },
  { value: 'DENEGADO', label: 'Denegado', color: 'red' },
];

export function isRegistroActivo(value: string | null | undefined): boolean {
  return (value || 'ACTIVO').toUpperCase() === 'ACTIVO';
}

export function toggleRegistroValue(value: string | null | undefined): StatusSystem {
  return isRegistroActivo(value) ? 'INACTIVO' : 'ACTIVO';
}

export function normalizeStatusValidated(value: string | null | undefined): StatusValidated {
  const v = (value || '').toUpperCase();
  if (v === 'OBSERVADO' || v === 'DENEGADO' || v === 'PERMITIDO') return v;
  return 'PERMITIDO';
}

export function normalizeStatusSystem(value: string | null | undefined): StatusSystem {
  return isRegistroActivo(value) ? 'ACTIVO' : 'INACTIVO';
}
