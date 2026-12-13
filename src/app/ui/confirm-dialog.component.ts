import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { ModalBackdropDirective } from './modal-backdrop.directive';

@Component({
  selector: 'app-confirm-dialog',
  standalone: true,
  imports: [...HlmButtonImports, ...HlmCardImports],
  hostDirectives: [ModalBackdropDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4',
  },
  template: `
    <div hlmCard class="w-full max-w-md" (click)="$event.stopPropagation()" role="dialog" aria-modal="true">
      <header hlmCardHeader>
        <h2 hlmCardTitle>{{ title() }}</h2>
        <p hlmCardDescription>{{ description() }}</p>
      </header>
      <div hlmCardFooter class="justify-end gap-2">
        <button hlmBtn variant="outline" type="button" (click)="cancelled.emit()">
          {{ cancelLabel() }}
        </button>
        <button
          hlmBtn
          type="button"
          [variant]="destructive() ? 'destructive' : 'default'"
          (click)="confirmed.emit()">
          {{ confirmLabel() }}
        </button>
      </div>
    </div>
  `,
})
export class ConfirmDialogComponent {
  readonly title = input('Confirmar');
  readonly description = input('');
  readonly confirmLabel = input('Confirmar');
  readonly cancelLabel = input('Cancelar');
  readonly destructive = input(false);
  readonly confirmed = output<void>();
  readonly cancelled = output<void>();
}
