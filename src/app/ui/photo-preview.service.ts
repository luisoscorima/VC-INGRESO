import { ApplicationRef, ComponentRef, EnvironmentInjector, Injectable, createComponent, inject } from '@angular/core';
import { PhotoPreviewComponent } from './photo-preview.component';

/** Abre la vista previa de foto (caja fija, object-contain) desde cualquier parte: `preview.open(url, 'Título')`. */
@Injectable({ providedIn: 'root' })
export class PhotoPreviewService {
  private readonly appRef = inject(ApplicationRef);
  private readonly injector = inject(EnvironmentInjector);
  private current: ComponentRef<PhotoPreviewComponent> | null = null;

  open(src: string | null | undefined, caption = ''): void {
    if (!src) return;
    this.close();
    const ref = createComponent(PhotoPreviewComponent, { environmentInjector: this.injector });
    ref.setInput('src', src);
    ref.setInput('alt', caption || 'Foto');
    ref.setInput('caption', caption);
    ref.instance.closed.subscribe(() => this.close());
    this.appRef.attachView(ref.hostView);
    document.body.appendChild(ref.location.nativeElement);
    ref.changeDetectorRef.detectChanges();
    (ref.location.nativeElement as HTMLElement).querySelector('button')?.focus();
    this.current = ref;
  }

  close(): void {
    const ref = this.current;
    if (!ref) return;
    this.current = null;
    this.appRef.detachView(ref.hostView);
    ref.destroy();
  }
}
