import { ChangeDetectionStrategy, Component, HostListener, input, output } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideX } from '@ng-icons/lucide';
import { ModalBackdropDirective } from './modal-backdrop.directive';

/**
 * Vista previa de foto a pantalla completa con caja de tamaño fijo:
 * cualquier relación de aspecto se ajusta (object-contain) sin deformar el modal.
 */
@Component({
  selector: 'app-photo-preview',
  standalone: true,
  imports: [NgIcon],
  providers: [provideIcons({ lucideX })],
  hostDirectives: [ModalBackdropDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4',
    role: 'dialog',
    'aria-modal': 'true',
    '[attr.aria-label]': 'alt() || "Vista previa de foto"',
    '(click)': 'closed.emit()',
  },
  template: `
    <figure class="relative flex flex-col overflow-hidden rounded-xl bg-neutral-950 shadow-2xl" (click)="$event.stopPropagation()">
      <div class="flex h-[min(70dvh,36rem)] w-[min(92vw,36rem)] items-center justify-center">
        @if (src()) {
          <img [src]="src()" [alt]="alt()" class="max-h-full max-w-full object-contain" />
        }
      </div>
      @if (caption()) {
        <figcaption class="truncate border-t border-white/10 px-4 py-3 text-sm text-white/90">{{ caption() }}</figcaption>
      }
      <button
        type="button"
        class="absolute right-2 top-2 inline-flex size-11 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
        aria-label="Cerrar vista previa"
        (click)="closed.emit()"
      >
        <ng-icon name="lucideX" size="1.25rem" />
      </button>
    </figure>
  `,
})
export class PhotoPreviewComponent {
  readonly src = input<string | null | undefined>(null);
  readonly alt = input('');
  readonly caption = input('');
  readonly closed = output<void>();

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.closed.emit();
  }
}
