import { Directive, OnDestroy, OnInit, inject } from '@angular/core';
import { ModalScrollLock } from './modal-scroll-lock.service';

/**
 * Estándar de overlay modal: bloquea scroll del documento mientras el host está en el DOM.
 * Usar en backdrops (`fixed inset-0 …`) o vía `hostDirectives` en componentes de modal.
 */
@Directive({
  selector: '[vcModalBackdrop]',
  standalone: true,
  host: {
    class: 'vc-modal-backdrop',
  },
})
export class ModalBackdropDirective implements OnInit, OnDestroy {
  private readonly scrollLock = inject(ModalScrollLock);

  ngOnInit(): void {
    this.scrollLock.acquire();
  }

  ngOnDestroy(): void {
    this.scrollLock.release();
  }
}
