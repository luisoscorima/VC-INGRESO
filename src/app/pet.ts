/**
 * Modelo de Mascota para VC-INGRESO
 */
export interface Pet {
  id?: number;
  name: string;
  species: 'PERRO' | 'GATO' | 'AVE' | 'OTRO';
  breed: string;
  color: string;
  age_years?: number;
  /** Casa a la que pertenece la mascota (gestión principal) */
  house_id: number;
  /** Dueño opcional (persona: residente, inquilino, visita) */
  owner_id?: number;
  block_house?: string;
  lot?: number;
  apartment?: string;
  photo_url?: string;
  status_validated: 'PERMITIDO' | 'OBSERVADO' | 'DENEGADO';
  status_reason?: string;
  status_system?: 'ACTIVO' | 'INACTIVO';
  microchip_id?: string;
  created_at?: string;
  updated_at?: string;
}

/**
 * Especie de mascota
 */
export const PET_SPECIES = [
  { value: 'PERRO', label: 'Perro' },
  { value: 'GATO', label: 'Gato' },
  { value: 'AVE', label: 'Ave' },
  { value: 'OTRO', label: 'Otro' }
];

/** @deprecated Prefer STATUS_VALIDATED_OPTIONS from shared/entity-status */
export { STATUS_VALIDATED_OPTIONS as PET_STATUS } from './shared/entity-status';
