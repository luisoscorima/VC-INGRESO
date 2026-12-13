import { ApplicationRef, EnvironmentInjector, Injectable, createComponent, inject } from '@angular/core';
import { ConfirmDialogComponent } from './confirm-dialog.component';

export interface ConfirmOptions {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
}

/** Reemplazo de `window.confirm` con el diálogo de la app: `if (!(await confirm.ask({...}))) return;` */
@Injectable({ providedIn: 'root' })
export class ConfirmService {
  private readonly appRef = inject(ApplicationRef);
  private readonly injector = inject(EnvironmentInjector);

  ask(opts: ConfirmOptions): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      const ref = createComponent(ConfirmDialogComponent, { environmentInjector: this.injector });
      ref.setInput('title', opts.title);
      ref.setInput('description', opts.description ?? '');
      ref.setInput('confirmLabel', opts.confirmLabel ?? 'Confirmar');
      ref.setInput('cancelLabel', opts.cancelLabel ?? 'Cancelar');
      ref.setInput('destructive', !!opts.destructive);

      const host = ref.location.nativeElement as HTMLElement;
      const onKey = (e: KeyboardEvent) => e.key === 'Escape' && done(false);
      const onBackdrop = (e: MouseEvent) => e.target === host && done(false);
      let settled = false;
      const done = (value: boolean) => {
        if (settled) return;
        settled = true;
        document.removeEventListener('keydown', onKey);
        this.appRef.detachView(ref.hostView);
        ref.destroy();
        resolve(value);
      };
      ref.instance.confirmed.subscribe(() => done(true));
      ref.instance.cancelled.subscribe(() => done(false));
      host.addEventListener('click', onBackdrop);
      document.addEventListener('keydown', onKey);

      this.appRef.attachView(ref.hostView);
      document.body.appendChild(host);
      ref.changeDetectorRef.detectChanges();
      (host.querySelector('button') as HTMLButtonElement | null)?.focus();
    });
  }
}
