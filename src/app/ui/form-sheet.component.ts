import { ChangeDetectionStrategy, Component, HostListener, input, output } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideX } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { ModalBackdropDirective } from './modal-backdrop.directive';

/**
 * Contenedor estándar para formularios de crear/editar.
 * - Móvil: hoja inferior a pantalla casi completa; escritorio: diálogo centrado.
 * - Cuerpo con scroll; pie fijo con las acciones (`[sheetFooter]`) siempre visibles.
 * - Orden de botones en el pie: secundario (Cancelar) a la izquierda, principal a la derecha.
 * - Cierra con Escape o tocando fuera (emite `closed`; el padre decide ocultarlo).
 */
@Component({
  selector: 'app-form-sheet',
  standalone: true,
  imports: [NgIcon, ...HlmButtonImports, ...HlmCardImports],
  providers: [provideIcons({ lucideX })],
  hostDirectives: [ModalBackdropDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4',
    '(click)': 'closed.emit()',
  },
  template: `
    <div
      hlmCard
      class="flex max-h-[92dvh] w-full flex-col gap-0 overflow-hidden rounded-b-none py-0 sm:max-h-[88dvh] sm:rounded-xl"
      [class.sm:max-w-lg]="size() === 'md'"
      [class.sm:max-w-2xl]="size() === 'lg'"
      role="dialog"
      aria-modal="true"
      [attr.aria-label]="title()"
      (click)="$event.stopPropagation()"
    >
      <header class="flex shrink-0 items-start justify-between gap-3 border-b border-border px-4 py-3 sm:px-6 sm:py-4">
        <div class="min-w-0">
          <h2 class="text-lg font-semibold text-foreground">{{ title() }}</h2>
          @if (description()) {
            <p class="mt-0.5 text-sm text-muted-foreground">{{ description() }}</p>
          }
        </div>
        <button hlmBtn variant="ghost" size="icon" type="button" class="-mr-2 size-11 shrink-0" aria-label="Cerrar" (click)="closed.emit()">
          <ng-icon name="lucideX" size="1.15rem" />
        </button>
      </header>
      <div class="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6">
        <ng-content />
      </div>
      <footer
        class="grid shrink-0 grid-cols-2 gap-2 border-t border-border bg-card px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:flex sm:justify-end sm:px-6 sm:pb-4"
      >
        <ng-content select="[sheetFooter]" />
      </footer>
    </div>
  `,
})
export class FormSheetComponent {
  readonly title = input('');
  readonly description = input('');
  readonly size = input<'md' | 'lg'>('lg');
  readonly closed = output<void>();

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.closed.emit();
  }
}
