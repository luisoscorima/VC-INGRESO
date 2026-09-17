/** Frases fijas del sistema para chips de Nota en garita. */
export const OPERATOR_NOTE_SEED_PHRASES = [
  'Taxi',
  'Colectivo',
  'Mototaxi',
  'Motorizado',
  'Delivery',
  'Visita',
  'Proveedor',
  'Mudanza',
] as const;

/**
 * Chips de nota: solo frases del sistema (sin localStorage).
 */
export function getTopOperatorNotePhrases(limit = OPERATOR_NOTE_SEED_PHRASES.length): string[] {
  const max = Math.max(1, limit);
  return OPERATOR_NOTE_SEED_PHRASES.slice(0, max);
}

/**
 * Tap en chip: siempre reemplaza la nota por la frase.
 */
export function applyOperatorNoteChip(_current: string | null | undefined, phrase: string): string {
  return phrase;
}
