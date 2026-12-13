import { Injectable } from '@angular/core';

const CLASS = 'vc-modal-open';

/**
 * Bloqueo de scroll del documento mientras hay overlays.
 * Contador: varios modales apilados no liberan el scroll hasta el último close.
 */
@Injectable({ providedIn: 'root' })
export class ModalScrollLock {
  private depth = 0;

  acquire(): void {
    this.depth += 1;
    if (this.depth === 1) {
      document.documentElement.classList.add(CLASS);
    }
  }

  release(): void {
    if (this.depth === 0) return;
    this.depth -= 1;
    if (this.depth === 0) {
      document.documentElement.classList.remove(CLASS);
    }
  }
}
