import { SpartanSharedModule } from '../../ui/spartan-shared.module';

import {
  Component,
  ElementRef,
  EventEmitter,
  Input,
  Output,
  ViewChild,
} from '@angular/core';

/**
 * Selector de foto unificado: dos acciones directas (cámara / galería),
 * estilo “attachment zone” inspirado en shadcn, adaptado a Angular + Tailwind.
 */
@Component({
    selector: 'app-photo-source-picker',
    imports: [SpartanSharedModule],
    template: `
    <div class="vc-photo-picker" [class.vc-photo-picker--compact]="compact">
      @if (label) {
        <label class="vc-photo-picker__label">
          {{ label }}
          @if (required) {
            <span class="text-red-600">*</span>
          }
          @if (optional) {
            <span class="text-xs font-normal text-muted-foreground">(opcional)</span>
          }
        </label>
      }
      @if (hint) {
        <p class="vc-photo-picker__hint">{{ hint }}</p>
      }
    
      @if (previewUrl) {
        <div class="vc-photo-picker__preview">
          <img [src]="previewUrl" [alt]="previewAlt" />
          @if (showClear) {
            <button
              type="button"
              class="vc-photo-picker__clear"
              [disabled]="busy"
              (click)="onClear()"
              >
              Quitar foto
            </button>
          }
        </div>
      }
    
      <div
        class="vc-photo-picker__zone"
        [class.vc-photo-picker__zone--busy]="busy"
        [class.vc-photo-picker__zone--has-preview]="!!previewUrl"
        >
        <ng-icon name="lucideImagePlus" class="vc-photo-picker__zone-icon" aria-hidden="true" />
        <p class="vc-photo-picker__zone-title">{{ zoneTitle }}</p>
        <p class="vc-photo-picker__zone-sub">JPG, PNG o WEBP</p>
    
        <div class="vc-photo-picker__actions" [class.vc-photo-picker__actions--single]="!showGallery">
          <button
            type="button"
            class="vc-photo-picker__btn vc-photo-picker__btn--camera"
            [disabled]="busy"
            (click)="openCamera()"
            >
            <ng-icon name="lucideCamera" aria-hidden="true" />
            <span>{{ cameraLabel }}</span>
          </button>
          @if (showGallery) {
            <button
              type="button"
              class="vc-photo-picker__btn vc-photo-picker__btn--gallery"
              [disabled]="busy"
              (click)="openGallery()"
              >
              <ng-icon name="lucideImages" aria-hidden="true" />
              <span>{{ galleryLabel }}</span>
            </button>
          }
        </div>
      </div>
    
      @if (busy) {
        <div class="vc-photo-picker__status" role="status" aria-live="polite">
          <span class="vc-photo-picker__spinner" aria-hidden="true"></span>
          <span>{{ compressing ? 'Procesando foto…' : 'Subiendo foto…' }}</span>
        </div>
      }
    
      @if (successText && !busy) {
        <p class="vc-photo-picker__success">{{ successText }}</p>
      }
    
      <input
        #cameraInput
        type="file"
        class="hidden"
        tabindex="-1"
        [accept]="accept"
        [attr.capture]="captureFacing"
        (change)="onInputChange($event)"
        />
        @if (showGallery) {
          <input
            #galleryInput
            type="file"
            class="hidden"
            tabindex="-1"
            [accept]="accept"
            (change)="onInputChange($event)"
            />
        }
      </div>
    `
})
export class PhotoSourcePickerComponent {
  @ViewChild('cameraInput') private cameraInput?: ElementRef<HTMLInputElement>;
  @ViewChild('galleryInput') private galleryInput?: ElementRef<HTMLInputElement>;

  @Input() label = '';
  @Input() hint = '';
  @Input() required = false;
  @Input() optional = false;
  @Input() previewUrl: string | null = null;
  @Input() previewAlt = 'Vista previa';
  @Input() compressing = false;
  @Input() uploading = false;
  @Input() disabled = false;
  @Input() showClear = false;
  @Input() successText = '';
  @Input() captureFacing: 'environment' | 'user' = 'environment';
  @Input() compact = false;
  @Input() zoneTitle = 'Añadir imagen';
  @Input() cameraLabel = 'Tomar foto';
  @Input() galleryLabel = 'Galería';
  @Input() showGallery = true;
  @Input() accept = 'image/jpeg,image/png,image/gif,image/webp';

  @Output() fileSelected = new EventEmitter<File>();
  @Output() cleared = new EventEmitter<void>();

  get busy(): boolean {
    return this.disabled || this.compressing || this.uploading;
  }

  openCamera(): void {
    if (this.busy) {
      return;
    }
    this.cameraInput?.nativeElement.click();
  }

  openGallery(): void {
    if (this.busy || !this.showGallery) {
      return;
    }
    this.galleryInput?.nativeElement.click();
  }

  onInputChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input?.files?.[0];
    if (!file || !file.type.startsWith('image/')) {
      input.value = '';
      return;
    }
    this.fileSelected.emit(file);
    input.value = '';
  }

  onClear(): void {
    if (this.busy) {
      return;
    }
    this.cleared.emit();
  }
}
