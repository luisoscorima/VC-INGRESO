import { SpartanSharedModule } from '../ui/spartan-shared.module';
import { Component, EventEmitter, Input, OnDestroy, OnInit, Output } from '@angular/core';

import { FormsModule } from '@angular/forms';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideAlertTriangle, lucideX } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { ToastService as ToastrService } from '../ui/toast.service';
import { ApiService } from '../api.service';
import { AccessLogService } from '../access-log.service';
import { compressImageFile, MOBILE_PHOTO_COMPRESS } from '../shared/compress-image';
import { PhotoSourcePickerComponent } from '../shared/photo-source-picker/photo-source-picker.component';
import {
  OPERATOR_DECISION_OPTIONS,
  OperatorDecision,
  isNoHouseDecision,
  normalizeOperatorDecisionForForm,
  shouldShowOperatorDecision,
} from '../shared/operator-decision';
import { IncidentFormDialogComponent } from '../incidents/incident-form-dialog.component';
import { IncidentFormDialogData, IncidentScanContext } from '../incidents/access-incident.service';
import {
  canOfferAuthorizeEntry,
  formatHouseSummary,
  requiresHouseForAuthorizeEntry,
} from '../shared/access-details.util';
import {
  applyOperatorNoteChip,
  getTopOperatorNotePhrases,
} from '../shared/operator-note-suggestions';
import { schedulePhotoOcr } from '../shared/photo-ocr';
import { catchError, of, switchMap } from 'rxjs';

/** Antes era panelClass de MatDialog. Se conserva para no romper imports. */
export const ACCESS_DETAILS_DIALOG_PANEL_CLASS = '';

export interface AccessDetailsDialogData {
  logRef: number;
  scanStatus: string;
  accessPointId: number;
  movementMode: 'INGRESO' | 'EGRESO';
  incidentContext: IncidentScanContext;
  canReportIncident: boolean;
  initialNotes?: string | null;
  initialDecision?: OperatorDecision | '' | null;
  initialHouseId?: number | null;
  rowLabel?: string;
  /** Si ya hay ingreso efectivo en este mismo registro. */
  effectiveEntryAt?: string | null;
}

interface HouseOption {
  house_id: number;
  block_house: string;
  lot: string;
  apartment: string | null;
}

interface PendingPhoto {
  id: number;
  file: File;
  preview: string;
}

@Component({
    selector: 'app-access-details-dialog',
    imports: [SpartanSharedModule, 
        FormsModule,
        NgIcon,
        ...HlmButtonImports,
        ...HlmCardImports,
        PhotoSourcePickerComponent,
        IncidentFormDialogComponent,
    ],
    providers: [provideIcons({ lucideX, lucideAlertTriangle })],
    host: {
        class: 'fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4',
    },
    template: `
    <div
      hlmCard
      class="flex max-h-[90vh] w-full max-w-lg flex-col"
      (click)="$event.stopPropagation()"
      role="dialog"
      aria-modal="true"
      aria-labelledby="access-details-title">
    <header hlmCardHeader class="flex flex-row items-start justify-between gap-3">
      <div>
        <h2 id="access-details-title" hlmCardTitle>Detalles del acceso</h2>
        @if (data.rowLabel) {
          <p hlmCardDescription>{{ data.rowLabel }}</p>
        }
      </div>
      <button type="button" hlmBtn variant="ghost" size="icon" (click)="close()" [disabled]="saving" aria-label="Cerrar">
        <ng-icon name="lucideX" size="1.1rem" />
      </button>
    </header>
    <div hlmCardContent class="overflow-y-auto">
      <div class="space-y-3">
        @if (showOperatorDecisionSelect) {
          <div>
            <label class="vc-incident-dialog__label mb-1 block text-xs font-medium text-gray-700 dark:text-gray-300">
              Qué hizo el operario
            </label>
            <select [(ngModel)]="operatorDecision" class="vc-select-sm w-full" (ngModelChange)="onDecisionChange($event)">
              @for (opt of operatorDecisionOptions; track opt) {
                <option [ngValue]="opt.value">{{ opt.label }}</option>
              }
            </select>
          </div>
        }
    
        @if (showAuthorizeEntryCheckbox) {
          <label
            class="flex cursor-pointer items-start gap-2 rounded-lg border border-teal-200 bg-teal-50/80 p-2.5 text-xs text-gray-800 dark:border-teal-900 dark:bg-teal-950/30 dark:text-gray-200">
            <input
              type="checkbox"
              class="mt-0.5"
              [(ngModel)]="personEnteredNow"
              [disabled]="saving || compressingPhoto" />
              <span>
                <span class="font-semibold">Persona ingresó ahora</span>
                <span class="mt-0.5 block text-[11px] font-normal text-gray-600 dark:text-gray-400">
                  Empieza a contar el tiempo dentro.
                </span>
              </span>
            </label>
          }
          @if (!showAuthorizeEntryCheckbox && effectiveEntryAt) {
            <p
              class="rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-2 text-xs text-teal-900 dark:border-teal-900 dark:bg-teal-950/40 dark:text-teal-100">
              Ingreso ya registrado.
            </p>
          }
    
          <div class="space-y-2">
            @if (showHouseSummary) {
              <p
                class="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-gray-800 dark:text-gray-200">
                <span>{{ houseSummary }}</span>
                <button
                  type="button"
                  class="text-xs font-medium text-teal-700 hover:underline dark:text-teal-300"
                  (click)="houseEditing = true">
                  Cambiar
                </button>
              </p>
            }
            @if (!showHouseSummary) {
              <label class="flex items-center gap-2 text-xs text-gray-700 dark:text-gray-300">
                <input type="checkbox" [(ngModel)]="noHouse" (ngModelChange)="onNoHouseChange($event)" />
                Sin domicilio / no aplica
              </label>
              @if (showHouseSelectors) {
                <div class="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  <div>
                    <label class="mb-1 block text-xs text-gray-600 dark:text-gray-400">Manzana</label>
                    <select [(ngModel)]="block" class="vc-select-sm w-full">
                      <option value="">—</option>
                      @for (b of blocks; track b) {
                        <option [value]="b">{{ b }}</option>
                      }
                    </select>
                  </div>
                  <div>
                    <label class="mb-1 block text-xs text-gray-600 dark:text-gray-400">Lote</label>
                    <select [(ngModel)]="lot" class="vc-select-sm w-full">
                      <option value="">—</option>
                      @for (l of lots; track l) {
                        <option [value]="l">{{ l }}</option>
                      }
                    </select>
                  </div>
                  @if (apartments.length) {
                    <div>
                      <label class="mb-1 block text-xs text-gray-600 dark:text-gray-400">Dpto</label>
                      <select [(ngModel)]="apartment" class="vc-select-sm w-full">
                        <option value="">—</option>
                        @for (a of apartments; track a) {
                          <option [value]="a">{{ a }}</option>
                        }
                      </select>
                    </div>
                  }
                </div>
              }
            }
          </div>
    
          <div>
            <label class="vc-incident-dialog__label mb-1 block text-xs font-medium text-gray-700 dark:text-gray-300">
              Nota (opcional)
            </label>
            @if (noteSuggestionPhrases.length) {
              <div class="mb-1.5 flex flex-wrap gap-1.5">
                @for (phrase of noteSuggestionPhrases; track phrase) {
                  <button
                    type="button"
                    class="rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors"
                    [class.border-teal-500]="operatorNotes.trim() === phrase"
                    [class.bg-teal-50]="operatorNotes.trim() === phrase"
                    [class.text-teal-800]="operatorNotes.trim() === phrase"
                    [class.dark:bg-teal-950]="operatorNotes.trim() === phrase"
                    [class.dark:text-teal-100]="operatorNotes.trim() === phrase"
                    [class.border-gray-300]="operatorNotes.trim() !== phrase"
                    [class.bg-white]="operatorNotes.trim() !== phrase"
                    [class.text-muted-foreground]="operatorNotes.trim() !== phrase"
                    [class.dark:border-gray-600]="operatorNotes.trim() !== phrase"
                    [class.dark:bg-gray-800]="operatorNotes.trim() !== phrase"
                    [class.dark:text-gray-200]="operatorNotes.trim() !== phrase"
                    [disabled]="saving"
                    (click)="applyNoteSuggestion(phrase)">
                    {{ phrase }}
                  </button>
                }
              </div>
            }
            <textarea
              [(ngModel)]="operatorNotes"
              rows="3"
              maxlength="2000"
              placeholder="Observaciones…"
            class="vc-field w-full resize-y"></textarea>
          </div>
    
          <div>
            <label class="mb-1 block text-xs font-medium text-gray-700 dark:text-gray-300">
              Fotos (opcional, máx. {{ maxPhotos }})
            </label>
            @if (photos.length) {
              <div class="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                @for (ph of photos; track ph; let i = $index) {
                  <div
                    class="relative overflow-hidden rounded-lg border border-gray-200 dark:border-gray-600">
                    <img [src]="ph.preview" [alt]="'Foto ' + (i + 1)" class="h-28 w-full object-cover" />
                    <button
                      type="button"
                      class="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-white hover:bg-black/80"
                      [disabled]="compressingPhoto || saving"
                      (click)="removePhoto(i)"
                      title="Quitar foto"
                      aria-label="Quitar foto">
                      <ng-icon name="lucideX" size="0.9rem" />
                    </button>
                  </div>
                }
              </div>
            }
            @if (canAddPhoto) {
              <app-photo-source-picker
                [showGallery]="true"
                [zoneTitle]="photos.length ? 'Añadir otra foto' : 'Añadir foto'"
                [cameraLabel]="photos.length ? 'Tomar otra' : 'Tomar foto'"
                [galleryLabel]="photos.length ? 'Subir otra' : 'Subir foto'"
                [compressing]="compressingPhoto"
                [disabled]="saving"
                (fileSelected)="onPhotoSelected($event)"
                />
            }
          </div>
        </div>
    </div>
      <div hlmCardFooter class="flex-col items-center gap-2">
        <div class="flex justify-center gap-2">
          <button type="button" hlmBtn variant="outline" (click)="close()" [disabled]="saving">Cancelar</button>
          <button
            type="button"
            hlmBtn
            (click)="submit()"
            [disabled]="saving || compressingPhoto">
            {{ primaryLabel }}
          </button>
        </div>
        @if (data.canReportIncident) {
          <button
            type="button"
            class="inline-flex items-center gap-1 text-xs font-medium text-amber-800 hover:underline disabled:opacity-50 dark:text-amber-200"
            [disabled]="saving"
            (click)="openReportDialog()">
            <ng-icon name="lucideAlertTriangle" size="0.95rem" />
            Reportar problema
          </button>
        }
      </div>
    </div>
    @if (incidentFormOpen && incidentFormData) {
      <app-incident-form-dialog
        [data]="incidentFormData"
        (closed)="incidentFormOpen = false"
        (saved)="incidentFormOpen = false" />
    }
    `
})
export class AccessDetailsDialogComponent implements OnInit, OnDestroy {
  readonly maxPhotos = 5;
  readonly operatorDecisionOptions = OPERATOR_DECISION_OPTIONS;

  operatorNotes = '';
  noteSuggestionPhrases: string[] = [];
  operatorDecision: OperatorDecision | '' = '';
  noHouse = false;
  houseEditing = false;
  block = '';
  lot = '';
  apartment = '';
  photos: PendingPhoto[] = [];
  houses: HouseOption[] = [];
  saving = false;
  compressingPhoto = false;
  personEnteredNow = false;
  effectiveEntryAt: string | null = null;

  private photoPickSeq = 0;
  private nextPhotoId = 1;
  incidentFormOpen = false;
  incidentFormData: IncidentFormDialogData | null = null;

  @Input({ required: true }) data!: AccessDetailsDialogData;
  @Output() closed = new EventEmitter<boolean>();
  @Output() saved = new EventEmitter<void>();

  constructor(
    private readonly accessLogService: AccessLogService,
    private readonly api: ApiService,
    private readonly toastr: ToastrService
  ) {}

  ngOnInit(): void {
    this.noteSuggestionPhrases = getTopOperatorNotePhrases(8);
    this.operatorNotes = String(this.data.initialNotes ?? '').trim();
    this.effectiveEntryAt = String(this.data.effectiveEntryAt ?? '').trim() || null;
    const rawDecision = String(this.data.initialDecision ?? '').trim();
    if (isNoHouseDecision(rawDecision) && !this.data.initialHouseId) {
      this.noHouse = true;
      this.operatorDecision = '';
    } else {
      this.operatorDecision = normalizeOperatorDecisionForForm(rawDecision);
    }
    this.loadHouses();
  }

  ngOnDestroy(): void {
    this.photoPickSeq++;
    this.clearAllPhotos();
  }

  get canAddPhoto(): boolean {
    return this.photos.length < this.maxPhotos;
  }

  get blocks(): string[] {
    return [...new Set(this.houses.map((h) => h.block_house).filter(Boolean))].sort((a, b) =>
      a.localeCompare(b, 'es', { numeric: true })
    );
  }

  get lots(): string[] {
    if (!this.block) {
      return [];
    }
    return this.houses
      .filter((h) => h.block_house === this.block)
      .map((h) => h.lot)
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
  }

  get apartments(): string[] {
    if (!this.block || !this.lot) {
      return [];
    }
    return this.houses
      .filter((h) => h.block_house === this.block && h.lot === this.lot && h.apartment)
      .map((h) => h.apartment as string)
      .sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
  }

  get primaryLabel(): string {
    return this.saving ? 'Guardando…' : 'Guardar detalles';
  }

  get showOperatorDecisionSelect(): boolean {
    return shouldShowOperatorDecision(this.data.scanStatus);
  }

  get hasKnownHouse(): boolean {
    return !!this.block.trim() && !!this.lot.trim();
  }

  get houseSummary(): string {
    return formatHouseSummary(this.block, this.lot, this.apartment);
  }

  get showHouseSummary(): boolean {
    return !this.noHouse && this.hasKnownHouse && !this.houseEditing;
  }

  get showHouseSelectors(): boolean {
    return !this.noHouse && (!this.hasKnownHouse || this.houseEditing);
  }

  get showAuthorizeEntryCheckbox(): boolean {
    return canOfferAuthorizeEntry({
      scanStatus: this.data.scanStatus,
      operatorDecision: this.operatorDecision,
      effectiveEntryAt: this.effectiveEntryAt,
    });
  }

  get requiresHouseForAuthorize(): boolean {
    return requiresHouseForAuthorizeEntry(this.data.logRef);
  }

  onDecisionChange(value: OperatorDecision | ''): void {
    if (value === 'AUTORIZADO_POR_PROPIETARIO' && !this.effectiveEntryAt) {
      this.personEnteredNow = true;
      return;
    }
    this.personEnteredNow = false;
  }

  onNoHouseChange(checked: boolean): void {
    if (checked) {
      this.houseEditing = false;
    }
  }

  onPhotoSelected(file: File): void {
    void this.addPhoto(file);
  }

  removePhoto(index: number): void {
    const [removed] = this.photos.splice(index, 1);
    if (removed?.preview) {
      URL.revokeObjectURL(removed.preview);
    }
  }

  openReportDialog(): void {
    this.incidentFormData = {
      mode: 'scan',
      accessPointId: this.data.accessPointId,
      lockAccessPoint: true,
      scanContext: this.data.incidentContext,
    };
    this.incidentFormOpen = true;
  }

  submit(): void {
    this.saveDetails();
  }

  close(): void {
    this.closed.emit(false);
  }

  applyNoteSuggestion(phrase: string): void {
    this.operatorNotes = applyOperatorNoteChip(this.operatorNotes, phrase);
  }

  private loadHouses(): void {
    this.api.getRaw('api/v1/houses').subscribe({
      next: (res) => {
        const list = Array.isArray(res?.data) ? res.data : Array.isArray(res) ? res : [];
        this.houses = (list as any[])
          .map((h) => ({
            house_id: Number(h.house_id),
            block_house: String(h.block_house ?? '').trim(),
            lot: String(h.lot ?? '').trim(),
            apartment: h.apartment != null && String(h.apartment).trim() !== '' ? String(h.apartment).trim() : null,
          }))
          .filter((h) => h.house_id > 0 && h.block_house !== '');
        this.prefillHouse(this.data.initialHouseId ?? null);
      },
      error: () => {
        this.houses = [];
      },
    });
  }

  private prefillHouse(houseId: number | null): void {
    if (!houseId) {
      return;
    }
    const match = this.houses.find((h) => h.house_id === houseId);
    if (!match) {
      return;
    }
    this.block = match.block_house;
    this.lot = match.lot;
    this.apartment = match.apartment ?? '';
  }

  private resolveHouseId(): number | null {
    if (this.noHouse || !this.block || !this.lot) {
      return null;
    }
    const matches = this.houses.filter((h) => h.block_house === this.block && h.lot === this.lot);
    if (!matches.length) {
      return null;
    }
    if (this.apartment) {
      const byApt = matches.find((h) => h.apartment === this.apartment);
      if (byApt) {
        return byApt.house_id;
      }
    }
    const noApt = matches.find((h) => !h.apartment);
    return (noApt ?? matches[0]).house_id;
  }

  private buildFormData(): FormData {
    const form = new FormData();
    form.append('operator_notes', this.operatorNotes.trim());
    form.append('operator_decision', this.decisionToPersist());
    const houseId = this.noHouse ? 0 : this.resolveHouseId();
    form.append('house_id', houseId != null ? String(houseId) : '0');
    for (const ph of this.photos) {
      form.append('photos[]', ph.file, ph.file.name || 'access.jpg');
    }
    return form;
  }

  private decisionToPersist(): string {
    if (this.showOperatorDecisionSelect) {
      return this.operatorDecision || '';
    }
    return normalizeOperatorDecisionForForm(this.data.initialDecision);
  }

  private saveDetails(): void {
    const shouldAuthorize = this.showAuthorizeEntryCheckbox && this.personEnteredNow;
    const houseId = this.noHouse ? null : this.resolveHouseId();

    if (shouldAuthorize && this.operatorDecision !== 'AUTORIZADO_POR_PROPIETARIO') {
      this.toastr.warning('Seleccione «Autorizado por propietario» para registrar el ingreso.');
      return;
    }
    if (shouldAuthorize && this.requiresHouseForAuthorize && !houseId) {
      this.toastr.warning('Indique el domicilio de destino para registrar el ingreso autorizado.');
      return;
    }

    this.saving = true;
    const logRef = this.data.logRef;
    const ocrPhotoFiles = this.photos.map((ph) => ph.file);
    this.accessLogService
      .patchAccessDetails(logRef, this.buildFormData())
      .pipe(
        switchMap(() => {
          if (!shouldAuthorize) {
            return of(null);
          }
          return this.accessLogService.authorizeFromAttempt(logRef, houseId).pipe(
            catchError((err: Error) => {
              const msg = err?.message || 'No se pudo registrar el ingreso efectivo.';
              return of({ authorizeFailed: true, message: msg });
            })
          );
        })
      )
      .subscribe({
        next: (authRes) => {
          this.saving = false;
          this.enqueuePhotoOcr(logRef, ocrPhotoFiles);
          if (authRes && (authRes as { authorizeFailed?: boolean }).authorizeFailed) {
            this.toastr.warning(
              `Detalles guardados. ${(authRes as { message?: string }).message || 'No se pudo registrar el ingreso efectivo.'}`
            );
            this.saved.emit();
            return;
          }
          const effectiveAt = String((authRes as { data?: { effective_entry_at?: string } })?.data?.effective_entry_at ?? '').trim();
          if (effectiveAt) {
            this.effectiveEntryAt = effectiveAt;
            this.personEnteredNow = false;
            this.toastr.success('Detalles guardados e ingreso efectivo registrado');
          } else if (shouldAuthorize && authRes) {
            this.toastr.success('Detalles guardados e ingreso efectivo registrado');
          } else {
            this.toastr.success('Detalles guardados');
          }
          this.saved.emit();
        },
        error: (err) => {
          this.saving = false;
          this.toastr.error(err?.error?.error || err?.message || 'No se pudieron guardar los detalles');
        },
      });
  }

  private enqueuePhotoOcr(logRef: number, files: File[]): void {
    if (!logRef || !files.length) {
      return;
    }
    schedulePhotoOcr(files, (result) => {
      this.accessLogService
        .patchPhotoOcr(logRef, {
          photo_doc_number: result.photo_doc_number,
          photo_license_plate: result.photo_license_plate,
          photo_first_names: result.photo_first_names,
          photo_last_names: result.photo_last_names,
          photo_ocr_status: result.photo_ocr_status,
        })
        .subscribe({
          error: (err) => console.warn('[photo-ocr] patch failed', err),
        });
    });
  }

  private clearAllPhotos(): void {
    for (const ph of this.photos) {
      URL.revokeObjectURL(ph.preview);
    }
    this.photos = [];
  }

  private async addPhoto(file: File): Promise<void> {
    if (!this.canAddPhoto) {
      this.toastr.warning(`Máximo ${this.maxPhotos} fotos.`);
      return;
    }
    const seq = ++this.photoPickSeq;
    this.compressingPhoto = true;
    try {
      let ready = file;
      try {
        ready = await compressImageFile(file, MOBILE_PHOTO_COMPRESS);
      } catch {
        this.toastr.warning('No se pudo comprimir la foto; se usará el original.');
      }
      if (seq !== this.photoPickSeq || this.photos.length >= this.maxPhotos) {
        return;
      }
      this.photos = [
        ...this.photos,
        { id: this.nextPhotoId++, file: ready, preview: URL.createObjectURL(ready) },
      ];
    } finally {
      if (seq === this.photoPickSeq) {
        this.compressingPhoto = false;
      }
    }
  }
}
