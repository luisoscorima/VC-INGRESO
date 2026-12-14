import { SpartanSharedModule } from '../ui/spartan-shared.module';
import {
  Component,
  OnInit,
  OnDestroy,
  AfterViewInit,
  ViewChild,
  ElementRef,
  Output,
  EventEmitter,
} from '@angular/core';
import { BrowserCodeReader, BrowserMultiFormatReader } from '@zxing/browser';
import type { IScannerControls } from '@zxing/browser';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { ToastService as ToastrService } from '../ui/toast.service';
import { Subject, of, throwError } from 'rxjs';
import { catchError, switchMap, takeUntil, timeout } from 'rxjs/operators';
import { ApiService } from '../api.service';
import { AccessLogService } from '../access-log.service';
import { QrAccessService, AccessQrScanResult } from './qr-access.service';
import { ExternalVisitAssignmentOption } from '../externalVehicle';
import { NavPermissionService } from '../nav-permission.service';
import { IdentityDocumentType, inferIdentityDocumentType, normalizeIdentityDocument } from '../shared/identity-document';
import { parsePeruvianLicensePlate } from '../shared/license-plate';
import { IncidentFormDialogComponent } from '../incidents/incident-form-dialog.component';
import { AccessDetailsDialogComponent, AccessDetailsDialogData } from './access-details-dialog.component';
import {
  IncidentFormDialogData,
  IncidentScanContext,
  buildScanContextFromHistoryRow,
} from '../incidents/access-incident.service';
import { todayYmdInAppTimeZone } from '../app-date.util';
import { PhotoSourcePickerComponent } from '../shared/photo-source-picker/photo-source-picker.component';
import {
  OPERATOR_DECISION_OPTIONS,
  OperatorDecision,
  isAttentionScanStatus,
  operatorDecisionLabel,
  shouldShowOperatorDecision,
} from '../shared/operator-decision';
import { compressImageFile, MOBILE_PHOTO_COMPRESS } from '../shared/compress-image';
import {
  applyOperatorNoteChip,
  getTopOperatorNotePhrases,
} from '../shared/operator-note-suggestions';
import { schedulePhotoOcr } from '../shared/photo-ocr';

/** Preferencia: último punto elegido (persiste al actualizar la página). */
const ACCESS_POINT_STORAGE_KEY = 'vc_scanner_access_point_id';
const MOVEMENT_MODE_STORAGE_KEY = 'vc_scanner_movement_mode';
/** Pulso en borde del input tras registrar (ms). */
const INPUT_PULSE_MS = 300;
function scanTimeout<T>() {
  return timeout<T, ReturnType<typeof throwError>>({
    first: 30_000,
    with: () => throwError(() => new Error('El servidor no respondió en 30 segundos.')),
  });
}
/** Últimos accesos visibles en garita para incidencia tardía. */
const RECENT_HISTORY_LIMIT = 10;
/** Cámara QR oculta de forma temporal: la garita usa DNI/placa. Poner en true para reactivar. */
const CAMERA_SCANNER_ENABLED = false;

type MovementMode = 'INGRESO' | 'EGRESO';

interface AccessPointOption {
  id: number;
  name: string;
}

interface DetailHouseOption {
  house_id: number;
  block_house: string;
  lot: string;
  apartment: string | null;
}

interface PendingDetailPhoto {
  id: number;
  file: File;
  preview: string;
}

type ScannerRecentRow = Record<string, unknown>;

type ResultTone = 'ok' | 'warn' | 'deny' | 'info' | 'error';

import {
  accessDetailsActionLabel,
  accessLogRowLabel,
  canOfferAuthorizeEntry,
  formatHouseSummary,
  hasAccessLogDetails,
  parseAccessLogScanStatus,
  requiresHouseForAuthorizeEntry,
} from '../shared/access-details.util';

@Component({
    selector: 'app-qr-scanner',
    imports: [SpartanSharedModule, 
        CommonModule,
        FormsModule,
        RouterModule,
        PhotoSourcePickerComponent,
        IncidentFormDialogComponent,
        AccessDetailsDialogComponent,
    ],
    template: `
    <div class="w-full px-0 py-2 sm:py-3">
      <div
        class="overflow-hidden rounded-xl border-2 border-dashed border-border bg-card shadow-lg"
        [class.border-amber-400]="movementMode === 'EGRESO'"
        [class.bg-amber-50]="movementMode === 'EGRESO'"
        [class.scanner-exit-mode]="movementMode === 'EGRESO'">
        <div class="border-b border-border px-4 py-4 text-center">
          <h2 class="m-0 flex items-center justify-center gap-2 text-lg font-semibold text-foreground">
            <ng-icon [name]="cameraScannerEnabled ? 'lucideScanLine' : 'lucideIdCard'" class="!h-7 !w-7 text-teal-600 dark:text-teal-400" />
            {{ cameraScannerEnabled ? 'Escáner / QR' : 'Lectura DNI / placa' }}
          </h2>
        </div>
        <div class="p-4">
          @if (cameraScannerEnabled && scanEngineHint) {
            <p
              class="mb-3 rounded-lg border border-indigo-100 bg-indigo-50 p-2 text-xs text-indigo-800 dark:border-indigo-900 dark:bg-indigo-950/50 dark:text-indigo-200">
              {{ scanEngineHint }}
            </p>
          }
    
          <div
            class="scanner-controls mb-3"
            [class.scanner-controls--solo]="!accessPoints.length">
            @if (accessPoints.length) {
              <div class="scanner-controls__point">
                <label class="scanner-controls__label" for="scanner-access-point">Punto de acceso</label>
                <select
                  id="scanner-access-point"
                  [(ngModel)]="selectedAccessPointId"
                  (ngModelChange)="onAccessPointChange($event)"
                  [disabled]="loadingPoints || scannerBusy"
                  class="scanner-controls__select">
                  <option [ngValue]="null">— Seleccione —</option>
                  @for (p of accessPoints; track trackAccessPoint($index, p)) {
                    <option [ngValue]="p.id">{{ p.name }}</option>
                  }
                </select>
              </div>
            }
            <div class="scanner-controls__movement">
              <span class="scanner-controls__label" id="scanner-movement-label">Movimiento</span>
              <div
                class="movement-toggle"
                role="group"
                aria-labelledby="scanner-movement-label">
                <button
                  type="button"
                  class="movement-toggle__btn"
                  [class.movement-toggle__btn--active-in]="movementMode === 'INGRESO'"
                  [attr.aria-pressed]="movementMode === 'INGRESO'"
                  [disabled]="scannerBusy"
                  (click)="setMovementMode('INGRESO')">
                  <ng-icon name="lucideLogIn" class="movement-toggle__icon" aria-hidden="true" />
                  <span class="movement-toggle__text">Entrada</span>
                </button>
                <button
                  type="button"
                  class="movement-toggle__btn"
                  [class.movement-toggle__btn--active-out]="movementMode === 'EGRESO'"
                  [attr.aria-pressed]="movementMode === 'EGRESO'"
                  [disabled]="scannerBusy"
                  (click)="setMovementMode('EGRESO')">
                  <ng-icon name="lucideLogOut" class="movement-toggle__icon" aria-hidden="true" />
                  <span class="movement-toggle__text">Salida</span>
                </button>
              </div>
            </div>
          </div>
    
          @if (selectedAccessPointName) {
            <p
              class="mb-3 rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-sm font-medium text-teal-900 dark:border-teal-800 dark:bg-teal-950/40 dark:text-teal-100"
              role="status">
              Registrando en: <strong>{{ selectedAccessPointName }}</strong>
              · {{ movementLabel() }}
            </p>
          }
          @if (accessPoints.length && !selectedAccessPointId && !loadingPoints) {
            <p
              class="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100"
              role="status">
              Seleccione el punto de acceso antes de registrar.
            </p>
          }
          @if (!accessPoints.length && !loadingPoints) {
            <p class="mb-3 text-sm text-amber-700 dark:text-amber-400">
              No hay puntos de acceso configurados.
            </p>
          }
    
          <div class="manual-input mt-1" (click)="onManualInputZoneTap($event)">
            <label for="scanner-manual-code" class="mb-1 block text-xs font-medium text-foreground">
              DNI, placa o doc. responsable
            </label>
            <div class="flex gap-2">
              <input
                #manualInput
                id="scanner-manual-code"
                type="text"
                inputmode="text"
                autocomplete="off"
                autocapitalize="characters"
                enterkeyhint="go"
                [(ngModel)]="manualCode"
                (keyup.enter)="submitManualCode()"
                placeholder="DNI, placa o documento"
                class="scan-input block min-w-0 flex-1 rounded-lg border border-input bg-background p-2.5 text-base text-foreground focus:border-teal-500 focus:ring-teal-500 md:text-sm"
                [class.scan-input--pulse-ok]="inputPulseTone === 'ok'"
                [class.scan-input--pulse-warn]="inputPulseTone === 'warn'"
                [class.scan-input--pulse-deny]="inputPulseTone === 'deny'" />
                <button
                  type="button"
                  (click)="submitManualCode()"
                  [disabled]="scannerBusy || !manualCode.trim()"
                  title="Registrar"
                  class="inline-flex shrink-0 items-center justify-center rounded-lg border border-teal-800/30 !bg-teal-600 p-2.5 shadow-sm hover:!bg-teal-700 disabled:cursor-not-allowed disabled:opacity-50 dark:!bg-teal-500 dark:hover:!bg-teal-600">
                  @if (!registrationInProgress) {
                    <ng-icon name="lucideSend" class="!text-white" />
                  }
                  @if (registrationInProgress) {
                    <svg
                      class="h-5 w-5 animate-spin text-white"
                      xmlns="http://www.w3.org/2000/svg"
                      fill="none"
                      viewBox="0 0 24 24"
                      aria-hidden="true">
                      <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                      <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
                    </svg>
                  }
                </button>
              </div>
              @if (manualInputHint; as hint) {
                <p class="mt-1 text-[11px] text-muted-foreground" role="status">
                  {{ hint }}
                </p>
              }
            </div>
    
            @if (registrationInProgress) {
              <p class="scan-result scan-result--info mt-3" role="status">{{ resultHeadline ? "Registrando movimiento…" : "Consultando…" }}</p>
            } @else if (resultHeadline) {
              <div
                class="scan-result mt-3"
                [ngClass]="'scan-result--' + resultTone"
                role="status"
                aria-live="polite">
                <div class="scan-result__inner">
                  <ng-icon [name]="resultIcon" class="scan-result__icon" aria-hidden="true" />
                  <div class="scan-result__text min-w-0 flex-1">
                    <p class="scan-result__headline">{{ resultHeadline }}</p>
                    @if (resultSubline) {
                      <p class="scan-result__subline">{{ resultSubline }}</p>
                    }
                    @for (line of resultDetailLines; track line) {
                      <p class="scan-result__detail">{{ line }}</p>
                    }
                    @if (resultTimestamp) {
                      <p class="scan-result__time">{{ resultTimestamp }}</p>
                    }
                  </div>
                  @if (resultThumbUrl) {
                    <img
                      [src]="resultThumbUrl"
                      alt=""
                      class="scan-result__thumb shrink-0 rounded-md object-cover" />
                  }
                </div>
              </div>
            }
    
            @if (cameraScannerEnabled) {
              <div
                class="scanner-viewport mt-4 w-full md:mx-auto md:max-w-[340px] lg:max-w-[380px]"
                #scannerViewport
                [class.dimmed]="registrationInProgress">
                <video #videoElement autoplay playsinline muted></video>
                <canvas #scanCanvas hidden></canvas>
                @if (isScanning && !registrationInProgress) {
                  <div class="scan-frame" aria-hidden="true"></div>
                }
                @if (isScanning && !registrationInProgress) {
                  <div class="scan-overlay">
                    <div class="scan-line"></div>
                  </div>
                }
              </div>
              <div class="mt-4 flex flex-wrap justify-center gap-2">
                @if (!isScanning) {
                  <button
                    type="button"
                    (click)="startScanning()"
                    [disabled]="registrationInProgress || !selectedAccessPointId"
                    class="inline-flex items-center gap-1 rounded-lg bg-gradient-to-r from-teal-400 via-teal-500 to-teal-600 px-4 py-2.5 text-sm font-medium text-white shadow-lg shadow-teal-500/50 hover:bg-gradient-to-br focus:outline-none focus:ring-4 focus:ring-teal-300 disabled:cursor-not-allowed disabled:opacity-50 dark:shadow-teal-800/80 dark:focus:ring-teal-800">
                    <ng-icon name="lucidePlay" class="!h-5 !w-5" />
                    Iniciar escáner
                  </button>
                }
                @if (isScanning) {
                  <button
                    type="button"
                    (click)="stopScanning()"
                    class="inline-flex items-center gap-1 rounded-lg bg-red-600 px-4 py-2.5 text-sm font-medium text-white shadow hover:bg-red-700 focus:outline-none focus:ring-4 focus:ring-red-300 dark:focus:ring-red-900">
                    <ng-icon name="lucideSquare" class="!h-5 !w-5" />
                    Detener
                  </button>
                }
                @if (isScanning && hasFlash && !registrationInProgress) {
                  <button
                    type="button"
                    (click)="toggleFlash()"
                    class="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-4 py-2.5 text-sm font-medium text-foreground hover:bg-muted">
                    <ng-icon [name]="hasFlashOn ? 'lucideZapOff' : 'lucideZap'" class="!h-5 !w-5" />
                    {{ hasFlashOn ? 'Apagar flash' : 'Flash' }}
                  </button>
                }
              </div>
            }
    
            @if (lastLogRef && incidentLogReady && !pendingHouseSelection) {
              <div
                class="access-details mt-4 overflow-hidden rounded-lg border border-border bg-card"
                [class.access-details--expanded]="detailsPanelOpen">
                <button
                  type="button"
                  class="access-details__toggle flex w-full items-center justify-between gap-2 px-4 py-3 text-left"
                  (click)="detailsPanelOpen = !detailsPanelOpen">
                  <span class="text-sm font-semibold text-foreground">
                    Detalles del acceso
                  </span>
                  <ng-icon [name]="detailsPanelOpen ? 'lucideChevronUp' : 'lucideChevronDown'" class="!h-5 !w-5 text-muted-foreground" />
                </button>
                @if (detailsPanelOpen) {
                  <div class="access-details__body space-y-3 border-t border-border px-4 py-3">
                    @if (showOperatorDecisionSelect) {
                      <div>
                        <label class="mb-1 block text-xs font-medium text-foreground">Qué hizo el operario</label>
                        <select
                          [(ngModel)]="detailsOperatorDecision"
                          (ngModelChange)="onDetailsOperatorDecisionChange($event)"
                          class="scanner-controls__select w-full">
                          @for (opt of operatorDecisionOptions; track opt) {
                            <option [ngValue]="opt.value">{{ opt.label }}</option>
                          }
                        </select>
                      </div>
                    }
                    @if (showAuthorizeEntryCheckbox) {
                      <label
                        class="flex cursor-pointer items-start gap-2 rounded-lg border border-teal-200 bg-teal-50/80 p-2.5 text-xs text-foreground dark:border-teal-900 dark:bg-teal-950/30">
                        <input
                          type="checkbox"
                          class="mt-0.5"
                          [(ngModel)]="detailsPersonEnteredNow"
                          [disabled]="savingDetails || compressingDetailPhotos" />
                          <span>
                            <span class="font-semibold">Persona ingresó ahora</span>
                            <span class="mt-0.5 block text-[11px] font-normal text-muted-foreground">
                              Empieza a contar el tiempo dentro.
                            </span>
                          </span>
                        </label>
                      }
                      @if (!showAuthorizeEntryCheckbox && attemptEffectiveEntryAt) {
                        <p
                          class="rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-2 text-xs text-teal-900 dark:border-teal-900 dark:bg-teal-950/40 dark:text-teal-100">
                          Ingreso ya registrado.
                        </p>
                      }
                      <div class="space-y-2">
                        @if (showDetailsHouseSummary) {
                          <p
                            class="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-foreground">
                            <span>{{ detailsHouseSummary }}</span>
                            <button
                              type="button"
                              class="text-xs font-medium text-teal-700 hover:underline dark:text-teal-300"
                              (click)="detailsHouseEditing = true">
                              Cambiar
                            </button>
                          </p>
                        }
                        @if (!showDetailsHouseSummary) {
                          <label class="flex items-center gap-2 text-xs text-foreground">
                            <input type="checkbox" [(ngModel)]="detailsNoHouse" (ngModelChange)="onDetailsNoHouseChange($event)" />
                            Sin domicilio / no aplica
                          </label>
                          @if (showDetailsHouseSelectors) {
                            <div class="grid grid-cols-2 gap-2 sm:grid-cols-3">
                              <div>
                                <label class="mb-1 block text-xs text-muted-foreground">Manzana</label>
                                <select [(ngModel)]="detailsBlock" class="scanner-controls__select w-full">
                                  <option value="">—</option>
                                  @for (b of detailBlocks; track b) {
                                    <option [value]="b">{{ b }}</option>
                                  }
                                </select>
                              </div>
                              <div>
                                <label class="mb-1 block text-xs text-muted-foreground">Lote</label>
                                <select [(ngModel)]="detailsLot" class="scanner-controls__select w-full">
                                  <option value="">—</option>
                                  @for (l of detailLots; track l) {
                                    <option [value]="l">{{ l }}</option>
                                  }
                                </select>
                              </div>
                              @if (detailApartments.length) {
                                <div>
                                  <label class="mb-1 block text-xs text-muted-foreground">Dpto</label>
                                  <select [(ngModel)]="detailsApartment" class="scanner-controls__select w-full">
                                    <option value="">—</option>
                                    @for (a of detailApartments; track a) {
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
                        <label class="mb-1 block text-xs font-medium text-foreground">Nota (opcional)</label>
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
                                [class.border-border]="operatorNotes.trim() !== phrase"
                                [class.bg-background]="operatorNotes.trim() !== phrase"
                                [class.text-muted-foreground]="operatorNotes.trim() !== phrase"
                                (click)="applyNoteSuggestion(phrase)">
                                {{ phrase }}
                              </button>
                            }
                          </div>
                        }
                        <textarea
                          [(ngModel)]="operatorNotes"
                          rows="2"
                          maxlength="2000"
                          placeholder="Observaciones…"
                        class="vc-field w-full resize-y"></textarea>
                      </div>
                      <div>
                        <label class="mb-1 block text-xs font-medium text-foreground">
                          Fotos (opcional, máx. {{ maxDetailPhotos }})
                        </label>
                        @if (detailPhotos.length) {
                          <div class="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                            @for (ph of detailPhotos; track ph; let i = $index) {
                              <div
                                class="relative overflow-hidden rounded-lg border border-border">
                                <img [src]="ph.preview" [alt]="'Foto ' + (i + 1)" class="h-28 w-full object-cover" />
                                <button
                                  type="button"
                                  class="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-white hover:bg-black/80"
                                  [disabled]="compressingDetailPhotos || savingDetails"
                                  (click)="removeDetailPhoto(i)"
                                  title="Quitar foto"
                                  aria-label="Quitar foto">
                                  <ng-icon name="lucideX" class="!h-4 !w-4 !text-base" />
                                </button>
                                <span class="absolute bottom-1 left-1 rounded bg-black/50 px-1.5 py-0.5 text-[10px] text-white">
                                  {{ i + 1 }}/{{ detailPhotos.length }}
                                </span>
                              </div>
                            }
                          </div>
                        }
                        @if (canAddDetailPhoto) {
                          <app-photo-source-picker
                            [compact]="true"
                            [showGallery]="true"
                            [zoneTitle]="detailPhotos.length ? 'Añadir otra foto' : 'Añadir foto'"
                            [cameraLabel]="detailPhotos.length ? 'Tomar otra' : 'Tomar foto'"
                            [galleryLabel]="detailPhotos.length ? 'Subir otra' : 'Subir foto'"
                            [compressing]="compressingDetailPhotos"
                            [disabled]="savingDetails"
                            (fileSelected)="onDetailPhotoSelected($event)"
                            />
                        }
                        @if (detailPhotos.length >= maxDetailPhotos) {
                          <p class="mt-1 text-xs text-muted-foreground">
                            Límite de {{ maxDetailPhotos }} fotos alcanzado.
                          </p>
                        }
                      </div>
                      <div class="flex justify-center pt-1">
                        <button
                          type="button"
                          (click)="saveAccessDetails()"
                          [disabled]="savingDetails || compressingDetailPhotos"
                          class="access-details__btn-save inline-flex items-center justify-center gap-1 rounded-lg px-5 py-2.5 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50">
                          {{ savingDetails ? 'Guardando…' : 'Guardar detalles' }}
                        </button>
                      </div>
                      @if (canAddIncident && lastIncidentContext) {
                        <div class="border-t border-border pt-2">
                          <button
                            type="button"
                            (click)="openIncidentDialog()"
                            class="access-details__escalate inline-flex items-center gap-1 text-xs font-medium text-amber-800 hover:underline dark:text-amber-200">
                            <ng-icon name="lucideAlertTriangle" class="!h-4 !w-4" />
                            Reportar problema
                          </button>
                        </div>
                      }
                    </div>
                  }
                  @if (!detailsPanelOpen && canAddIncident && lastIncidentContext && showEscalateWhenCollapsed) {
                    <div
                      class="border-t border-border px-4 py-2">
                      <button
                        type="button"
                        (click)="openIncidentDialog()"
                        class="access-details__escalate inline-flex items-center gap-1 text-xs font-medium text-amber-800 hover:underline dark:text-amber-200">
                        <ng-icon name="lucideAlertTriangle" class="!h-4 !w-4" />
                        Reportar problema
                      </button>
                    </div>
                  }
                </div>
              }
    
              @if (pendingHouseSelection && pendingAssignments.length) {
                <div
                  class="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/40">
                  <p class="mb-3 text-sm font-medium text-amber-900 dark:text-amber-100">
                    Varias casas autorizadas. Seleccione destino:
                  </p>
                  <div class="flex flex-col gap-2">
                    @for (a of pendingAssignments; track a) {
                      <button
                        type="button"
                        [disabled]="scannerBusy"
                        (click)="confirmAssignmentSelection(a)"
                        class="rounded-lg border border-border bg-card px-3 py-2 text-left text-sm hover:bg-teal-50 dark:hover:bg-teal-950/40">
                        <span class="font-medium">{{ a.house_label || ('Casa #' + a.house_id) }}</span>
                        @if (a.valid_until) {
                          <span class="block text-xs text-muted-foreground">
                            Vigente hasta {{ a.valid_until }}
                          </span>
                        }
                      </button>
                    }
                  </div>
                </div>
              }
    
              @if (errorMessage) {
                <div
                  class="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
                  <ng-icon name="lucideCircleAlert" class="shrink-0 text-red-600" />
                  <span>{{ errorMessage }}</span>
                </div>
              }
            </div>
          </div>
    
          @if (showRecentHistoryPanel) {
            <div
              class="recent-history mt-4 overflow-hidden rounded-xl border-2 border-dashed border-border bg-card shadow-lg">
              <div class="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
                <div>
                  <h3 class="m-0 text-sm font-semibold text-foreground">Últimos accesos de hoy</h3>
                  <p class="m-0 mt-0.5 text-xs text-muted-foreground">
                    {{ selectedAccessPointName }} · hasta {{ recentHistoryLimit }} registros
                  </p>
                </div>
                <a
                  routerLink="/history"
                  class="recent-history__full-link inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline dark:text-teal-300">
                  Historial completo
                  <ng-icon name="lucideExternalLink" />
                </a>
              </div>
              <div class="p-3">
                @if (loadingRecentHistory) {
                  <div class="py-4 text-center text-xs text-muted-foreground">Cargando…</div>
                }
                @if (!loadingRecentHistory && !recentHistoryRows.length) {
                  <p class="py-3 text-center text-xs text-muted-foreground">
                    Sin registros hoy en este punto.
                  </p>
                }
                @if (!loadingRecentHistory && recentHistoryRows.length) {
                  <ul class="recent-history__list m-0 list-none p-0">
                    @for (row of recentHistoryRows; track trackRecentRow($index, row)) {
                      <li
                        class="recent-history__item"
                        [class.recent-history__item--current]="isCurrentRecentRow(row)">
                        <div class="recent-history__main">
                          <span class="recent-history__time">{{ recentRowTime(row) }}</span>
                          <span class="recent-history__name">{{ recentRowLabel(row) }}</span>
                          <span class="recent-history__meta">{{ recentRowMeta(row) }}</span>
                          @if (recentRowDecision(row); as dec) {
                            <span class="recent-history__decision">{{ dec }}</span>
                          }
                        </div>
                        <div class="recent-history__actions">
                          @if (canViewIncidents && recentRowIncidentCount(row) > 0) {
                            <span
                              class="recent-history__inc-badge"
                              [title]="recentRowIncidentCount(row) + ' incidencia(s)'">
                              <ng-icon name="lucideAlertTriangle" />
                              {{ recentRowIncidentCount(row) }}
                            </span>
                          }
                          <button
                            type="button"
                            class="recent-history__detail-btn"
                            [class.recent-history__detail-btn--saved]="hasAccessLogDetails(row)"
                            [title]="hasAccessLogDetails(row) ? 'Editar nota, decisión o fotos de garita' : 'Agregar nota, decisión o fotos de garita'"
                            (click)="openAccessDetailsDialogForRow(row)">
                            <ng-icon [name]="hasAccessLogDetails(row) ? 'lucideCircleCheck' : 'lucideFilePen'" class="!h-4 !w-4" />
                            {{ accessDetailsActionLabel(row) }}
                          </button>
                        </div>
                      </li>
                    }
                  </ul>
                }
              </div>
            </div>
          }
        </div>
      @if (incidentFormOpen && incidentFormData) {
        <app-incident-form-dialog
          [data]="incidentFormData"
          (closed)="closeIncidentForm()"
          (saved)="onIncidentFormSaved()" />
      }
      @if (accessDetailsOpen && accessDetailsData) {
        <app-access-details-dialog
          [data]="accessDetailsData"
          (closed)="closeAccessDetailsDialog()"
          (saved)="onAccessDetailsSaved()" />
      }
    `,
    styles: [
        `
      .scanner-viewport {
        position: relative;
        width: 100%;
        aspect-ratio: 4/3;
        background: #000;
        border-radius: 8px;
        overflow: hidden;
      }
      .scanner-viewport.dimmed {
        opacity: 0.45;
        pointer-events: none;
      }
      video {
        width: 100%;
        height: 100%;
        object-fit: cover;
      }
      .scan-overlay {
        position: absolute;
        top: 0;
        left: 0;
        right: 0;
        bottom: 0;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      .scan-line {
        width: 80%;
        height: 2px;
        background: #4caf50;
        box-shadow: 0 0 10px #4caf50;
        animation: scan 2s linear infinite;
      }
      @keyframes scan {
        0% {
          transform: translateY(-100px);
        }
        100% {
          transform: translateY(100px);
        }
      }
      .scan-frame {
        position: absolute;
        inset: 12% 10%;
        border: 2px solid rgba(76, 175, 80, 0.85);
        border-radius: 12px;
        box-shadow: 0 0 0 9999px rgba(0, 0, 0, 0.35);
        pointer-events: none;
        z-index: 2;
      }
      @media (prefers-color-scheme: dark) {
        .scanner-exit-mode {
          background-color: rgb(69 26 3 / 0.35) !important;
        }
      }
      .movement-toggle {
        display: inline-flex;
        gap: 2px;
        padding: 3px;
        border-radius: 10px;
        border: 1px solid #d1d5db;
        background-color: #f3f4f6;
        box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.04);
      }
      .scanner-controls {
        display: flex;
        flex-direction: row;
        align-items: flex-end;
        gap: 0.625rem;
      }
      .scanner-controls--solo {
        justify-content: flex-end;
      }
      .scanner-controls__point {
        flex: 1 1 0;
        min-width: 0;
      }
      .scanner-controls__movement {
        flex: 0 0 auto;
      }
      @media (max-width: 539px) {
        .scanner-controls {
          flex-direction: column;
          align-items: stretch;
        }
        .scanner-controls__point { flex: auto; }
        .scanner-controls .movement-toggle { display: flex; width: 100%; }
        .scanner-controls .movement-toggle__btn { flex: 1; min-height: 44px; font-size: .875rem; }
        .scanner-controls .scanner-controls__select { min-height: 44px; font-size: 1rem; }
      }
      .scanner-controls__label {
        display: block;
        margin-bottom: 0.25rem;
        font-size: 0.75rem;
        font-weight: 500;
        line-height: 1.25;
        color: #374151;
      }
      :host-context(.dark) .scanner-controls__label {
        color: #d1d5db;
      }
      .scanner-controls__select {
        display: block;
        width: 100%;
        min-width: 0;
        border-radius: 0.5rem;
        border: 1px solid #d1d5db;
        background-color: #f9fafb;
        padding: 0.5rem 0.625rem;
        font-size: 0.8125rem;
        line-height: 1.25;
        color: #111827;
      }
      .scanner-controls__select:focus {
        outline: none;
        border-color: #14b8a6;
        box-shadow: 0 0 0 2px rgba(20, 184, 166, 0.25);
      }
      .scanner-controls__select:disabled {
        opacity: 0.6;
      }
      :host-context(.dark) .scanner-controls__select {
        border-color: #4b5563;
        background-color: #374151;
        color: #ffffff;
      }
      :host-context(.dark) .movement-toggle {
        border-color: #4b5563;
        background-color: #1f2937;
        box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.2);
      }
      .movement-toggle__btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 4px;
        min-width: 4.75rem;
        padding: 0.5rem 0.5rem;
        border: none;
        border-radius: 7px;
        background-color: transparent;
        color: #4b5563;
        font-size: 0.75rem;
        font-weight: 600;
        line-height: 1.25;
        cursor: pointer;
        transition:
          background-color 0.15s ease,
          color 0.15s ease,
          box-shadow 0.15s ease;
      }
      @media (min-width: 380px) {
        .movement-toggle__btn {
          gap: 6px;
          min-width: 5.75rem;
          padding: 0.5rem 0.75rem;
          font-size: 0.8125rem;
        }
      }
      @media (min-width: 480px) {
        .movement-toggle__btn {
          min-width: 6.75rem;
          padding: 0.5rem 0.875rem;
        }
      }
      :host-context(.dark) .movement-toggle__btn:not(.movement-toggle__btn--active-in):not(.movement-toggle__btn--active-out) {
        color: #9ca3af;
      }
      .movement-toggle__btn:hover:not(.movement-toggle__btn--active-in):not(.movement-toggle__btn--active-out) {
        background-color: rgba(0, 0, 0, 0.05);
        color: #374151;
      }
      :host-context(.dark)
        .movement-toggle__btn:hover:not(.movement-toggle__btn--active-in):not(.movement-toggle__btn--active-out) {
        background-color: rgba(255, 255, 255, 0.06);
        color: #e5e7eb;
      }
      .movement-toggle__btn--active-in {
        background-color: #0f766e;
        color: #ffffff;
        box-shadow: 0 1px 3px rgba(13, 148, 136, 0.35);
      }
      .movement-toggle__btn--active-out {
        background-color: #aa480c;
        color: #ffffff;
        box-shadow: 0 1px 3px rgba(217, 119, 6, 0.35);
      }
      .movement-toggle__btn--active-in:hover,
      .movement-toggle__btn--active-out:hover {
        color: #ffffff;
      }
      .movement-toggle__icon {
        width: 1rem !important;
        height: 1rem !important;
        font-size: 1rem !important;
      }
      @media (min-width: 380px) {
        .movement-toggle__icon {
          width: 1.125rem !important;
          height: 1.125rem !important;
          font-size: 1.125rem !important;
        }
      }
      .movement-toggle__text {
        white-space: nowrap;
      }
      .recent-history__list {
        display: flex;
        flex-direction: column;
        gap: 0.5rem;
      }
      .recent-history__item {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 0.75rem;
        border: 1px solid #e5e7eb;
        border-radius: 0.5rem;
        padding: 0.5rem 0.625rem;
        background: #f9fafb;
      }
      :host-context(.dark) .recent-history__item {
        border-color: #374151;
        background: rgba(17, 24, 39, 0.45);
      }
      .recent-history__item--current {
        border-color: #5eead4;
        background: #f0fdfa;
        box-shadow: 0 0 0 1px rgba(13, 148, 136, 0.25);
      }
      :host-context(.dark) .recent-history__item--current {
        border-color: #0d9488;
        background: rgba(13, 148, 136, 0.18);
        box-shadow: 0 0 0 1px rgba(45, 212, 191, 0.2);
      }
      .recent-history__main {
        min-width: 0;
        flex: 1;
      }
      .recent-history__time {
        display: block;
        font-size: 0.6875rem;
        font-weight: 600;
        color: #6b7280;
      }
      :host-context(.dark) .recent-history__time {
        color: #9ca3af;
      }
      .recent-history__name {
        display: block;
        font-size: 0.8125rem;
        font-weight: 600;
        color: #111827;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      :host-context(.dark) .recent-history__name {
        color: #f3f4f6;
      }
      .recent-history__meta {
        display: block;
        font-size: 0.6875rem;
        color: #6b7280;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      :host-context(.dark) .recent-history__meta {
        color: #9ca3af;
      }
      .recent-history__actions {
        display: flex;
        flex-shrink: 0;
        align-items: center;
        gap: 0.375rem;
      }
      .recent-history__inc-badge {
        display: inline-flex;
        align-items: center;
        gap: 0.125rem;
        border-radius: 9999px;
        background: #fef3c7;
        padding: 0.125rem 0.375rem;
        font-size: 0.625rem;
        font-weight: 600;
        color: #92400e;
        line-height: 1;
      }
      .recent-history__inc-badge ng-icon {
        width: 0.75rem !important;
        height: 0.75rem !important;
        font-size: 0.75rem !important;
        line-height: 0.75rem !important;
      }
      .recent-history__full-link ng-icon {
        width: 0.875rem !important;
        height: 0.875rem !important;
        font-size: 0.875rem !important;
        line-height: 0.875rem !important;
      }
      :host-context(.dark) .recent-history__inc-badge {
        background: rgba(120, 53, 15, 0.35);
        color: #fcd34d;
      }
      .recent-history__detail-btn {
        display: inline-flex;
        align-items: center;
        gap: 0.25rem;
        border: 1px solid #99f6e4;
        border-radius: 0.375rem;
        background: #f0fdfa;
        padding: 0.25rem 0.5rem;
        font-size: 0.6875rem;
        font-weight: 600;
        color: #0f766e;
        cursor: pointer;
      }
      .recent-history__detail-btn:hover {
        background: #ccfbf1;
      }
      .recent-history__detail-btn--saved {
        border-color: #6ee7b7;
        background: #ecfdf5;
        color: #047857;
      }
      .recent-history__detail-btn--saved:hover {
        background: #d1fae5;
      }
      :host-context(.dark) .recent-history__detail-btn {
        border-color: #115e59;
        background: rgba(15, 118, 110, 0.2);
        color: #5eead4;
      }
      :host-context(.dark) .recent-history__detail-btn--saved {
        border-color: #059669;
        background: rgba(6, 95, 70, 0.35);
        color: #6ee7b7;
      }
      .access-details__toggle {
        background: transparent;
        border: none;
        cursor: pointer;
      }
      .access-details--expanded {
        border-color: #fcd34d;
      }
      .access-details__escalate {
        background: none;
        border: none;
        cursor: pointer;
        padding: 0;
      }
      .access-details__btn-save {
        background-color: #0d9488;
        color: #ffffff;
      }
      .access-details__btn-save:hover:not(:disabled) {
        background-color: #0f766e;
        color: #ffffff;
      }
      :host-context(.dark) .access-details__btn-save {
        background-color: #14b8a6;
        color: #ffffff;
      }
      :host-context(.dark) .access-details__btn-save:hover:not(:disabled) {
        background-color: #0d9488;
      }
      .recent-history__decision {
        display: block;
        font-size: 0.625rem;
        color: #0f766e;
        margin-top: 0.125rem;
      }
      :host-context(.dark) .recent-history__decision {
        color: #5eead4;
      }
      .scan-result {
        border-radius: 0.625rem;
        border-width: 2px;
        border-style: solid;
        padding: 0.75rem 0.875rem;
        transition: opacity 0.4s ease;
      }
      .scan-result--ok {
        border-color: #6ee7b7;
        background: #ecfdf5;
        color: #065f46;
      }
      .scan-result--warn {
        border-color: #fcd34d;
        background: #fffbeb;
        color: #92400e;
      }
      .scan-result--deny {
        border-color: #fca5a5;
        background: #fef2f2;
        color: #991b1b;
      }
      .scan-result--info {
        border-color: #93c5fd;
        background: #eff6ff;
        color: #1e40af;
      }
      .scan-result--error {
        border-color: #fca5a5;
        background: #fef2f2;
        color: #991b1b;
      }
      :host-context(.dark) .scan-result--ok {
        border-color: #047857;
        background: rgba(6, 78, 59, 0.35);
        color: #a7f3d0;
      }
      :host-context(.dark) .scan-result--warn {
        border-color: #b45309;
        background: rgba(120, 53, 15, 0.35);
        color: #fde68a;
      }
      :host-context(.dark) .scan-result--deny,
      :host-context(.dark) .scan-result--error {
        border-color: #991b1b;
        background: rgba(127, 29, 29, 0.35);
        color: #fecaca;
      }
      :host-context(.dark) .scan-result--info {
        border-color: #1d4ed8;
        background: rgba(30, 58, 138, 0.35);
        color: #bfdbfe;
      }
      .scan-result__inner {
        display: flex;
        align-items: flex-start;
        gap: 0.625rem;
      }
      .scan-result__icon {
        font-size: 1.75rem !important;
        width: 1.75rem !important;
        height: 1.75rem !important;
        flex-shrink: 0;
        margin-top: 0.0625rem;
      }
      .scan-result__headline {
        margin: 0;
        font-size: 0.9375rem;
        font-weight: 700;
        line-height: 1.3;
      }
      .scan-result__subline {
        margin: 0.25rem 0 0;
        font-size: 0.875rem;
        font-weight: 500;
        line-height: 1.35;
      }
      .scan-result__detail {
        margin: 0.125rem 0 0;
        font-size: 0.75rem;
        line-height: 1.35;
        opacity: 0.92;
      }
      .scan-result__time {
        margin: 0.375rem 0 0;
        font-size: 0.6875rem;
        opacity: 0.75;
      }
      .scan-result__thumb {
        width: 2.75rem;
        height: 2.75rem;
      }
      .scan-input {
        font-size: 1rem;
        transition: box-shadow 0.15s ease, border-color 0.15s ease;
      }
      @media (min-width: 768px) {
        .scan-input {
          font-size: 0.875rem;
        }
      }
      .manual-input {
        cursor: text;
      }
      .scan-input--pulse-ok {
        animation: scan-input-pulse-ok 0.3s ease;
      }
      .scan-input--pulse-warn {
        animation: scan-input-pulse-warn 0.3s ease;
      }
      .scan-input--pulse-deny {
        animation: scan-input-pulse-deny 0.3s ease;
      }
      @keyframes scan-input-pulse-ok {
        0%, 100% { box-shadow: 0 0 0 0 transparent; border-color: #d1d5db; }
        50% { box-shadow: 0 0 0 3px rgba(16, 185, 129, 0.35); border-color: #10b981; }
      }
      @keyframes scan-input-pulse-warn {
        0%, 100% { box-shadow: 0 0 0 0 transparent; border-color: #d1d5db; }
        50% { box-shadow: 0 0 0 3px rgba(245, 158, 11, 0.35); border-color: #f59e0b; }
      }
      @keyframes scan-input-pulse-deny {
        0%, 100% { box-shadow: 0 0 0 0 transparent; border-color: #d1d5db; }
        50% { box-shadow: 0 0 0 3px rgba(239, 68, 68, 0.35); border-color: #ef4444; }
      }
    `,
    ]
})
export class QrScannerComponent implements OnInit, AfterViewInit, OnDestroy {
  readonly hasAccessLogDetails = hasAccessLogDetails;
  readonly accessDetailsActionLabel = accessDetailsActionLabel;

  @ViewChild('manualInput') manualInput?: ElementRef<HTMLInputElement>;
  @ViewChild('videoElement') videoElement?: ElementRef<HTMLVideoElement>;
  @ViewChild('scannerViewport') scannerViewport?: ElementRef;
  @Output() codeScanned = new EventEmitter<string>();

  isScanning = false;
  hasFlash = false;
  hasFlashOn = false;
  scannedResult: string | null = null;
  errorMessage: string | null = null;
  manualCode = '';

  /** Texto informativo: BarcodeDetector vs ZXing. */
  scanEngineHint = '';

  accessPoints: AccessPointOption[] = [];
  selectedAccessPointId: number | null = null;
  movementMode: MovementMode = 'INGRESO';
  loadingPoints = true;
  /** Notas opcionales del operario (se guardan en operator_notes, no en observation). */
  operatorNotes = '';
  /** Chips de frases frecuentes para rellenar Nota en 1 tap. */
  noteSuggestionPhrases: string[] = [];

  lastLogRef: number | null = null;
  lastScanStatus = '';
  /** Último scan: visita externa reconocida que requiere Mz/Lt + decisión. */
  lastNeedsOperatorAuthorization = false;
  detailsPanelOpen = false;
  detailsOperatorDecision: OperatorDecision | '' = '';
  detailsNoHouse = false;
  detailsHouseEditing = false;
  detailsBlock = '';
  detailsLot = '';
  detailsApartment = '';
  detailHouses: DetailHouseOption[] = [];
  readonly maxDetailPhotos = 5;
  detailPhotos: PendingDetailPhoto[] = [];
  compressingDetailPhotos = false;
  private detailPhotoPickSeq = 0;
  private nextDetailPhotoId = 1;
  savingDetails = false;
  detailsPersonEnteredNow = false;
  attemptEffectiveEntryAt: string | null = null;
  readonly operatorDecisionOptions = OPERATOR_DECISION_OPTIONS;

  registrationInProgress = false;
  resultTone: ResultTone = 'info';
  resultHeadline: string | null = null;
  resultSubline: string | null = null;
  resultDetailLines: string[] = [];
  resultTimestamp: string | null = null;
  resultThumbUrl: string | null = null;
  /** Resultado del último scan (para restaurar si cambia la decisión del operario). */
  private baselineResultTone: ResultTone = 'info';
  private baselineResultHeadline: string | null = null;
  inputPulseTone: ResultTone | null = null;

  pendingHouseSelection = false;
  pendingAssignments: ExternalVisitAssignmentOption[] = [];
  pendingTempVisitId: number | null = null;

  incidentLogReady = false;
  lastIncidentContext: IncidentScanContext | null = null;
  incidentFormOpen = false;
  incidentFormData: IncidentFormDialogData | null = null;
  accessDetailsOpen = false;
  accessDetailsData: AccessDetailsDialogData | null = null;
  readonly cameraScannerEnabled = CAMERA_SCANNER_ENABLED;
  readonly recentHistoryLimit = RECENT_HISTORY_LIMIT;

  recentHistoryRows: ScannerRecentRow[] = [];
  loadingRecentHistory = false;

  private useNativeBarcode = false;
  private mediaStream: MediaStream | null = null;
  private animationFrameId: number | null = null;
  private barcodeDetector: any = null;
  private zxingReader: BrowserMultiFormatReader | null = null;
  private zxingControls: IScannerControls | null = null;
  private destroy$ = new Subject<void>();
  private inputPulseTimer: ReturnType<typeof setTimeout> | null = null;
  /** Evita detectar en cada frame (RAM alta en Android). */
  private lastDetectAt = 0;
  private readonly detectIntervalMs = 200;
  /** Tras un escaneo, mantener cámara y reanudar sin pulsar «Iniciar». */
  private continuousScan = false;
  private detectionPaused = false;
  private readonly onVisibilityChange = (): void => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden' && this.isScanning) {
      this.stopScanning();
    }
  };

  /** Resolución baja: suficiente para QR y evita OOM en móviles. */
  private readonly cameraConstraints: MediaTrackConstraints = {
    facingMode: { ideal: 'environment' },
    width: { ideal: 640, max: 1280 },
    height: { ideal: 480, max: 720 },
    frameRate: { ideal: 15, max: 24 },
  };

  constructor(
    private toastr: ToastrService,
    private api: ApiService,
    private qrAccess: QrAccessService,
    private accessLogService: AccessLogService,
    private navPerm: NavPermissionService
  ) {}

  get resultIcon(): string {
    switch (this.resultTone) {
      case 'ok':
        return 'lucideCircleCheck';
      case 'deny':
        return 'lucideBan';
      case 'warn':
        return 'lucideTriangleAlert';
      case 'error':
        return 'lucideCircleAlert';
      default:
        return 'lucideInfo';
    }
  }

  get showEscalateWhenCollapsed(): boolean {
    return !isAttentionScanStatus(this.lastScanStatus);
  }

  get detailBlocks(): string[] {
    return [...new Set(this.detailHouses.map((h) => h.block_house).filter(Boolean))].sort((a, b) =>
      a.localeCompare(b, 'es')
    );
  }

  get detailLots(): string[] {
    if (!this.detailsBlock) {
      return [];
    }
    return this.detailHouses
      .filter((h) => h.block_house === this.detailsBlock)
      .map((h) => h.lot)
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
  }

  get detailApartments(): string[] {
    if (!this.detailsBlock || !this.detailsLot) {
      return [];
    }
    return this.detailHouses
      .filter((h) => h.block_house === this.detailsBlock && h.lot === this.detailsLot && h.apartment)
      .map((h) => h.apartment as string)
      .sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
  }

  get canAddIncident(): boolean {
    return this.navPerm.canManage('incidents');
  }

  get canViewIncidents(): boolean {
    return this.navPerm.canView('incidents');
  }

  get showOperatorDecisionSelect(): boolean {
    return shouldShowOperatorDecision(this.lastScanStatus);
  }

  get hasKnownDetailsHouse(): boolean {
    return !!this.detailsBlock.trim() && !!this.detailsLot.trim();
  }

  get detailsHouseSummary(): string {
    return formatHouseSummary(this.detailsBlock, this.detailsLot, this.detailsApartment);
  }

  get showDetailsHouseSummary(): boolean {
    return !this.detailsNoHouse && this.hasKnownDetailsHouse && !this.detailsHouseEditing;
  }

  get showDetailsHouseSelectors(): boolean {
    return !this.detailsNoHouse && (!this.hasKnownDetailsHouse || this.detailsHouseEditing);
  }

  get showAuthorizeEntryCheckbox(): boolean {
    if (!this.lastLogRef) {
      return false;
    }
    return canOfferAuthorizeEntry({
      scanStatus: this.lastScanStatus,
      operatorDecision: this.detailsOperatorDecision,
      effectiveEntryAt: this.attemptEffectiveEntryAt,
      needsOperatorAuthorization: this.lastNeedsOperatorAuthorization,
    });
  }

  get requiresHouseForAuthorize(): boolean {
    return this.lastLogRef != null && requiresHouseForAuthorizeEntry(this.lastLogRef);
  }

  get showRecentHistoryPanel(): boolean {
    return this.selectedAccessPointId != null && this.selectedAccessPointId > 0;
  }

  get selectedAccessPointName(): string | null {
    if (this.selectedAccessPointId == null) {
      return null;
    }
    const found = this.accessPoints.find((p) => p.id === this.selectedAccessPointId);
    return found?.name ?? null;
  }

  trackAccessPoint(_index: number, p: AccessPointOption): number {
    return p.id;
  }

  ngOnInit(): void {
    if (this.cameraScannerEnabled) {
      this.checkBarcodeSupport();
    }
    this.refreshNoteSuggestions();
    this.loadMovementMode();
    this.loadAccessPoints();
    this.loadDetailHouses();
    this.navPerm.load().pipe(takeUntil(this.destroy$)).subscribe();
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibilityChange);
    }
  }

  applyNoteSuggestion(phrase: string): void {
    this.operatorNotes = applyOperatorNoteChip(this.operatorNotes, phrase);
  }

  /** Pista en vivo: DNI / placa / CE según lo digitado. */
  get manualInputHint(): string | null {
    const t = this.manualCode.trim();
    if (!t) {
      return null;
    }
    const plate = parsePeruvianLicensePlate(t);
    if (plate.valid) {
      return `Placa ${plate.canonical}`;
    }
    const docType = inferIdentityDocumentType(t);
    if (docType === 'DNI') {
      return 'DNI';
    }
    if (docType === 'CE') {
      return 'Carnet de extranjería';
    }
    if (/^\d{1,7}$/.test(t)) {
      return 'DNI incompleto…';
    }
    const compact = t.replace(/[ -]+/g, '');
    if (/^[A-Za-z0-9]{1,5}$/.test(compact) && /[A-Za-z]/i.test(compact)) {
      return 'Placa incompleta…';
    }
    if (/^[A-Za-z0-9]{1,8}$/.test(compact) && /[A-Za-z]/i.test(compact) && compact.length >= 6) {
      return 'CE incompleto…';
    }
    return 'No reconocido';
  }

  isCurrentRecentRow(row: ScannerRecentRow): boolean {
    if (this.lastLogRef == null) {
      return false;
    }
    return Number(row['id'] ?? 0) === this.lastLogRef;
  }

  private refreshNoteSuggestions(): void {
    this.noteSuggestionPhrases = getTopOperatorNotePhrases(8);
  }

  ngAfterViewInit(): void {
    this.focusManualInput();
  }

  /** Tap en la zona de lectura: en iOS el focus programático no abre teclado; el gesto del usuario sí. */
  onManualInputZoneTap(event: MouseEvent): void {
    const target = event.target as HTMLElement | null;
    if (target?.closest('button')) {
      return;
    }
    this.focusManualInput(true);
  }

  private focusManualInput(fromUserGesture = false): void {
    const el = this.manualInput?.nativeElement;
    if (!el) {
      return;
    }
    const run = (): void => {
      el.focus({ preventScroll: !fromUserGesture });
      if (fromUserGesture && typeof el.setSelectionRange === 'function') {
        const len = el.value.length;
        el.setSelectionRange(len, len);
      }
    };
    if (fromUserGesture) {
      run();
      return;
    }
    requestAnimationFrame(run);
  }

  get scannerBusy(): boolean {
    return this.registrationInProgress || this.savingDetails || this.compressingDetailPhotos;
  }

  setMovementMode(mode: MovementMode): void {
    if (this.scannerBusy || mode === this.movementMode) return;
    this.resetReading();
    const previous = this.movementMode;
    this.movementMode = mode;
    localStorage.setItem(MOVEMENT_MODE_STORAGE_KEY, mode);
    if (mode === 'EGRESO' && previous === 'INGRESO') {
      this.toastr.info('Modo Salida: los próximos registros serán salidas.', '', { timeOut: 2200 });
    }
  }

  private loadMovementMode(): void {
    const saved = localStorage.getItem(MOVEMENT_MODE_STORAGE_KEY);
    if (saved === 'INGRESO' || saved === 'EGRESO') {
      this.movementMode = saved;
    }
  }

  private isExitMode(): boolean {
    return this.movementMode === 'EGRESO';
  }

  /** Visible en la nota de “Registrando en…”. */
  movementLabel(): string {
    return this.isExitMode() ? 'Salida' : 'Entrada';
  }

  ngOnDestroy(): void {
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
    }
    this.stopScanning();
    this.clearInputPulseTimer();
    this.clearAllDetailPhotos();
    this.destroy$.next();
    this.destroy$.complete();
  }

  get canAddDetailPhoto(): boolean {
    return this.detailPhotos.length < this.maxDetailPhotos;
  }

  onAccessPointChange(id: number | null): void {
    this.resetReading();
    this.recentHistoryRows = [];
    this.persistAccessPointId(id);
    this.refreshRecentHistory();
  }

  private persistAccessPointId(id: number | null): void {
    if (id != null && !isNaN(Number(id)) && Number(id) > 0) {
      const value = String(Number(id));
      localStorage.setItem(ACCESS_POINT_STORAGE_KEY, value);
      // Limpia la clave antigua en sessionStorage si existía.
      sessionStorage.removeItem(ACCESS_POINT_STORAGE_KEY);
    } else {
      localStorage.removeItem(ACCESS_POINT_STORAGE_KEY);
      sessionStorage.removeItem(ACCESS_POINT_STORAGE_KEY);
    }
  }

  /** localStorage primero; migra valor viejo de sessionStorage si hace falta. */
  private readSavedAccessPointId(): number | null {
    const fromLocal = localStorage.getItem(ACCESS_POINT_STORAGE_KEY);
    const fromSession = sessionStorage.getItem(ACCESS_POINT_STORAGE_KEY);
    const raw = fromLocal || fromSession;
    if (!raw) {
      return null;
    }
    const id = parseInt(raw, 10);
    if (!Number.isFinite(id) || id <= 0) {
      return null;
    }
    if (!fromLocal && fromSession) {
      localStorage.setItem(ACCESS_POINT_STORAGE_KEY, String(id));
      sessionStorage.removeItem(ACCESS_POINT_STORAGE_KEY);
    }
    return id;
  }

  private loadAccessPoints(): void {
    this.loadingPoints = true;
    this.api
      .get<AccessPointOption[]>('api/v1/access-logs/access-points', { for_registro: 1 })
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res) => {
          this.loadingPoints = false;
          const rows = (res.data ?? []) as AccessPointOption[];
          this.accessPoints = rows
            .filter(
              (r: any) =>
                Number(r?.is_active ?? 1) === 1 && Number(r?.permite_registro ?? 0) === 1
            )
            .map((r: any) => ({
              id: Number(r.id),
              name: String(r.name ?? 'Punto'),
            }));
          const savedId = this.readSavedAccessPointId();
          if (savedId != null && this.accessPoints.some((p) => p.id === savedId)) {
            this.selectedAccessPointId = savedId;
            this.persistAccessPointId(savedId);
          } else if (this.accessPoints.length === 1) {
            this.selectedAccessPointId = this.accessPoints[0].id;
            this.persistAccessPointId(this.selectedAccessPointId);
          } else {
            this.selectedAccessPointId = null;
          }
          this.refreshRecentHistory();
        },
        error: () => {
          this.loadingPoints = false;
          this.toastr.error('No se pudieron cargar los puntos de acceso');
        },
      });
  }

  private checkBarcodeSupport(): void {
    this.useNativeBarcode = typeof window !== 'undefined' && 'BarcodeDetector' in window;
    if (this.useNativeBarcode) {
      void this.initBarcodeDetector();
      this.scanEngineHint =
        'Lector nativo del navegador.';
    } else {
      this.scanEngineHint =
        'Lector ZXing (compatible con Chrome y otros navegadores).';
    }
  }

  private async initBarcodeDetector(): Promise<void> {
    try {
      this.barcodeDetector = new (window as any).BarcodeDetector({
        formats: ['qr_code', 'ean_13', 'ean_8', 'code_128', 'code_39'],
      });
    } catch (e) {
      console.warn('BarcodeDetector init failed:', e);
      this.barcodeDetector = null;
      this.useNativeBarcode = false;
      this.scanEngineHint =
        'Lector ZXing (compatible con Chrome y otros navegadores). También puede usar la entrada manual.';
    }
  }

  async startScanning(): Promise<void> {
    if (!this.cameraScannerEnabled || this.registrationInProgress) {
      return;
    }
    if (!this.selectedAccessPointId) {
      this.toastr.warning('Seleccione un punto de acceso');
      return;
    }
    this.errorMessage = null;
    this.scannedResult = null;

    const videoEl = this.videoElement?.nativeElement;
    if (!videoEl) {
      return;
    }
    const useNative = this.useNativeBarcode && this.barcodeDetector;

    try {
      if (useNative) {
        this.mediaStream = await this.openCameraStream();
        videoEl.srcObject = this.mediaStream;
        this.isScanning = true;
        this.continuousScan = true;
        this.detectionPaused = false;
        this.lastDetectAt = 0;
        const track = this.mediaStream.getVideoTracks()[0];
        const capabilities = track.getCapabilities() as any;
        this.hasFlash = !!capabilities?.torch;
        void this.detectBarcode();
      } else {
        this.isScanning = true;
        this.continuousScan = true;
        this.detectionPaused = false;
        this.hasFlash = false;
        await this.startZxingScan(videoEl);
      }
    } catch (error: any) {
      console.error('Error starting scanner:', error);
      this.errorMessage = this.cameraErrorMessage(error);
      this.toastr.error(this.errorMessage);
      this.isScanning = false;
      this.continuousScan = false;
      this.detectionPaused = false;
      this.stopZxing();
      if (this.mediaStream) {
        this.mediaStream.getTracks().forEach((t) => t.stop());
        this.mediaStream = null;
      }
    }
  }

  /** Abre la cámara con resolución limitada; reintenta sin constraints si el dispositivo no las soporta. */
  private async openCameraStream(): Promise<MediaStream> {
    try {
      return await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: this.cameraConstraints,
      });
    } catch (first: any) {
      if (first?.name === 'OverconstrainedError' || first?.name === 'ConstraintNotSatisfiedError') {
        return navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: 'environment' } },
        });
      }
      throw first;
    }
  }

  private cameraErrorMessage(error: unknown): string {
    const err = error as { name?: string; message?: string } | null;
    const rawMsg = String(err?.message || '');
    const msg = rawMsg.toLowerCase();
    const name = String(err?.name || '');
    if (
      msg.includes('memoria') ||
      msg.includes('memory') ||
      msg.includes('out of memory') ||
      (name === 'AbortError' && (msg.includes('memoria') || msg.includes('memory')))
    ) {
      return 'Memoria insuficiente en el dispositivo para abrir la cámara. Cierre otras apps, reinicie el navegador e intente de nuevo, o use la entrada manual.';
    }
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      return 'Permiso de cámara denegado. Habilítelo en el navegador o use la entrada manual.';
    }
    if (name === 'NotReadableError' || name === 'TrackStartError') {
      return 'La cámara está ocupada por otra app. Ciérrela e intente de nuevo, o use la entrada manual.';
    }
    // Android a veces muestra este texto del sistema sin un name estándar.
    if (rawMsg.includes('Memoria insuficiente') || rawMsg.includes('operación anterior')) {
      return 'Memoria insuficiente en el dispositivo para abrir la cámara. Cierre otras apps, reinicie el navegador e intente de nuevo, o use la entrada manual.';
    }
    return 'No se pudo acceder a la cámara. Verifique los permisos o use entrada manual.';
  }

  private async startZxingScan(videoEl: HTMLVideoElement): Promise<void> {
    this.stopZxing();
    const reader = new BrowserMultiFormatReader();
    this.zxingReader = reader;
    try {
      const decodeCb = (result: { getText(): string } | undefined): void => {
        if (this.scannerBusy || this.detectionPaused) {
          return;
        }
        const text = result?.getText();
        if (text) {
          this.onCodeDetected(text);
        }
      };
      let controls: IScannerControls;
      if (typeof (reader as any).decodeFromConstraints === 'function') {
        controls = await (reader as any).decodeFromConstraints(
          { audio: false, video: this.cameraConstraints },
          videoEl,
          decodeCb
        );
      } else {
        this.mediaStream = await this.openCameraStream();
        controls = await (reader as any).decodeFromStream(this.mediaStream, videoEl, decodeCb);
      }
      this.zxingControls = controls;
      const stream = (videoEl.srcObject as MediaStream | null) ?? this.mediaStream;
      if (stream && BrowserCodeReader.mediaStreamIsTorchCompatible(stream)) {
        this.hasFlash = true;
      }
    } catch (e) {
      console.error('ZXing scan failed:', e);
      this.isScanning = false;
      this.continuousScan = false;
      this.detectionPaused = false;
      this.errorMessage = this.cameraErrorMessage(e);
      this.toastr.error(this.errorMessage);
    }
  }

  private stopZxing(): void {
    if (this.zxingControls) {
      try {
        this.zxingControls.stop();
      } catch {
        /* ignore */
      }
      this.zxingControls = null;
    }
    this.zxingReader = null;
    const v = this.videoElement?.nativeElement;
    if (v?.srcObject) {
      const ms = v.srcObject as MediaStream;
      ms.getTracks().forEach((t) => t.stop());
      v.srcObject = null;
    }
  }

  stopScanning(): void {
    this.continuousScan = false;
    this.detectionPaused = false;
    this.stopZxing();
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((track) => track.stop());
      this.mediaStream = null;
    }
    if (this.animationFrameId) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }
    const v = this.videoElement?.nativeElement;
    if (v) {
      v.srcObject = null;
    }
    this.isScanning = false;
    this.hasFlashOn = false;
  }

  /** Pausa la detección sin soltar la cámara (más rápido entre lecturas). */
  private pauseDetection(): void {
    this.detectionPaused = true;
    if (this.animationFrameId) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }
  }

  private resumeDetection(): void {
    if (!this.continuousScan || this.registrationInProgress) {
      return;
    }
    this.detectionPaused = false;
    this.lastDetectAt = 0;
    const useNative = this.useNativeBarcode && this.barcodeDetector && this.mediaStream;
    if (useNative) {
      this.isScanning = true;
      void this.detectBarcode();
      return;
    }
    if (this.zxingControls || this.zxingReader) {
      this.isScanning = true;
      return;
    }
    // Stream perdido: reabrir cámara.
    void this.startScanning();
  }

  private async detectBarcode(): Promise<void> {
    if (!this.isScanning || this.detectionPaused || this.registrationInProgress || !this.videoElement?.nativeElement) {
      return;
    }

    const now = performance.now();
    if (now - this.lastDetectAt >= this.detectIntervalMs) {
      this.lastDetectAt = now;
      try {
        if (this.barcodeDetector) {
          const barcodes = await this.barcodeDetector.detect(this.videoElement.nativeElement);
          if (barcodes.length > 0) {
            const result = barcodes[0].rawValue;
            this.onCodeDetected(result);
            return;
          }
        }
      } catch (error) {
        console.warn('Barcode detection error:', error);
        const msg = String((error as any)?.message || '').toLowerCase();
        if (msg.includes('memoria') || msg.includes('memory')) {
          this.stopScanning();
          this.errorMessage = this.cameraErrorMessage(error);
          this.toastr.error(this.errorMessage);
          return;
        }
      }
    }

    this.animationFrameId = requestAnimationFrame(() => this.detectBarcode());
  }

  private onCodeDetected(code: string): void {
    if (this.registrationInProgress || this.detectionPaused) {
      return;
    }
    this.scannedResult = code;
    this.codeScanned.emit(code);
    this.pauseDetection();
    this.processInput(code);
  }

  submitManualCode(): void {
    const t = this.manualCode.trim();
    if (!t || this.scannerBusy) {
      return;
    }
    const plate = parsePeruvianLicensePlate(t);
    if (plate.valid) {
      this.processInput(plate.canonical, 'PLATE');
      return;
    }
    const documentType = inferIdentityDocumentType(t);
    if (documentType) {
      this.processInput(normalizeIdentityDocument(documentType, t), 'DOCUMENT', documentType);
      return;
    }
    this.toastr.warning('Entrada inválida. Use placa peruana, DNI o CE.');
  }

  private resetReading(): void {
    this.operatorNotes = '';
    this.clearInputPulseTimer();
    this.clearResultDisplay();
    this.errorMessage = null;
    this.pendingHouseSelection = false;
    this.pendingAssignments = [];
    this.pendingTempVisitId = null;
    this.incidentLogReady = false;
    this.lastIncidentContext = null;
    this.lastLogRef = null;
    this.lastScanStatus = '';
    this.lastNeedsOperatorAuthorization = false;
    this.detailsPanelOpen = false;
    this.resetAccessDetailsFields();
  }

  private processInput(
    raw: string,
    inputKind?: 'PLATE' | 'DOCUMENT',
    documentType?: IdentityDocumentType
  ): void {
    if (!this.selectedAccessPointId) {
      this.toastr.warning('Seleccione un punto de acceso');
      return;
    }
    if (this.scannerBusy) {
      return;
    }

    // Evita lecturas duplicadas mientras responde la API.
    if (this.isScanning || this.continuousScan) {
      this.pauseDetection();
    }

    const submittedCode = this.manualCode;
    this.registrationInProgress = true;
    this.resetReading();

    this.qrAccess.scan(raw, inputKind, documentType).pipe(scanTimeout(), takeUntil(this.destroy$)).subscribe({
      next: (data) => {
        if (inputKind && this.manualCode === submittedCode) {
          this.manualCode = '';
        }
        this.handleScanResult(data);
      },
      error: (err) => {
        const msg = err?.error?.error || err?.message || 'Error al procesar la lectura';
        this.setResultDisplay('error', 'Error al procesar', msg, [], null);
        this.lastIncidentContext = {
          doc_number: inputKind === 'DOCUMENT' ? raw : null,
          license_plate: inputKind === 'PLATE' ? raw : null,
        };
        this.registrationInProgress = false;
        this.resumeDetection();
        this.focusManualInput();
        this.toastr.error(msg);
      },
    });
  }

  confirmAssignmentSelection(assignment: ExternalVisitAssignmentOption): void {
    const tid = this.pendingTempVisitId;
    if (this.scannerBusy || !this.pendingHouseSelection || !tid || !assignment?.assignment_id) {
      return;
    }
    this.registrationInProgress = true;
    this.errorMessage = null;
    this.qrAccess.scanConfirm(tid, assignment.assignment_id).pipe(scanTimeout(), takeUntil(this.destroy$)).subscribe({
      next: (data) => {
        this.pendingHouseSelection = false;
        this.pendingAssignments = [];
        this.pendingTempVisitId = null;
        this.handleScanResult(data);
      },
      error: (err) => {
        this.registrationInProgress = false;
        const msg = err?.error?.error || err?.message || 'Error al confirmar casa';
        this.errorMessage = msg;
        this.toastr.error(msg);
      },
    });
  }

  private handleScanResult(data: AccessQrScanResult): void {
    // En salida no pedir casa: se cierra la sesión abierta de la visita.
    if (data.pending_house_selection && data.active_assignments?.length && !this.isExitMode()) {
      this.pendingHouseSelection = true;
      this.pendingAssignments = data.active_assignments;
      this.pendingTempVisitId = data.temp_visit_id ?? null;
      this.applyScanUi(data);
      this.registrationInProgress = false;
      this.incidentLogReady = true;
      this.focusManualInput();
      return;
    }

    this.pendingHouseSelection = false;
    this.pendingAssignments = [];
    this.pendingTempVisitId = null;
    this.applyScanUi(data);
    this.postAccessLog(data);
  }

  openIncidentDialog(): void {
    if (!this.incidentLogReady || !this.lastIncidentContext || !this.selectedAccessPointId) {
      return;
    }
    this.openIncidentDialogForContext(this.lastIncidentContext, this.selectedAccessPointId);
  }

  openIncidentDialogForRow(row: ScannerRecentRow): void {
    const accessPointId = Number(row['access_point_id'] ?? this.selectedAccessPointId ?? 0);
    if (!accessPointId || !this.canAddIncident) {
      return;
    }
    this.openIncidentDialogForContext(buildScanContextFromHistoryRow(row), accessPointId);
  }

  openAccessDetailsDialogForRow(row: ScannerRecentRow): void {
    const logRef = Number(row['id'] ?? 0);
    if (!logRef) {
      return;
    }
    const accessPointId = Number(row['access_point_id'] ?? this.selectedAccessPointId ?? 0);
    if (!accessPointId) {
      return;
    }
    const movementRaw = String(row['movement_type'] ?? 'INGRESO').toUpperCase();
    this.accessDetailsData = {
      logRef,
      scanStatus: parseAccessLogScanStatus(row),
      accessPointId,
      movementMode: movementRaw === 'EGRESO' ? 'EGRESO' : 'INGRESO',
      incidentContext: buildScanContextFromHistoryRow(row),
      canReportIncident: this.canAddIncident,
      initialNotes: String(row['operator_notes'] ?? '').trim() || null,
      initialDecision: (String(row['operator_decision'] ?? '').trim() as OperatorDecision) || '',
      initialHouseId: Number(row['house_id'] ?? 0) > 0 ? Number(row['house_id']) : null,
      effectiveEntryAt: String(row['effective_entry_at'] ?? '').trim() || null,
      rowLabel: this.recentRowLabel(row),
    };
    this.accessDetailsOpen = true;
  }

  closeAccessDetailsDialog(): void {
    this.accessDetailsOpen = false;
    this.accessDetailsData = null;
  }

  onAccessDetailsSaved(): void {
    this.closeAccessDetailsDialog();
    this.refreshRecentHistory();
  }

  closeIncidentForm(): void {
    this.incidentFormOpen = false;
    this.incidentFormData = null;
    this.focusManualInput();
  }

  onIncidentFormSaved(): void {
    this.closeIncidentForm();
    this.refreshRecentHistory();
  }

  private openIncidentDialogForContext(scanContext: IncidentScanContext, accessPointId: number): void {
    this.incidentFormData = {
      mode: 'scan',
      accessPointId,
      lockAccessPoint: true,
      scanContext,
    };
    this.incidentFormOpen = true;
  }

  trackRecentRow(_index: number, row: ScannerRecentRow): number {
    return Number(row['id'] ?? _index);
  }

  recentRowTime(row: ScannerRecentRow): string {
    const raw = row['date_entry'] ?? row['created_at'];
    if (raw == null || raw === '') {
      return '—';
    }
    const d = raw instanceof Date ? raw : new Date(String(raw));
    if (Number.isNaN(d.getTime())) {
      return String(raw);
    }
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  recentRowLabel(row: ScannerRecentRow): string {
    const name = String(row['name'] ?? row['display_name_snapshot'] ?? '').trim();
    if (name && name !== '—') {
      return name;
    }
    const plate = String(row['license_plate_snapshot'] ?? row['vehicle_plate'] ?? '').trim();
    if (plate && plate !== '—') {
      return plate.toUpperCase();
    }
    const doc = String(row['doc_number'] ?? '').trim();
    return doc || 'Sin identificar';
  }

  recentRowMeta(row: ScannerRecentRow): string {
    const status = parseAccessLogScanStatus(row);
    const movement = String(row['movement_type'] ?? 'INGRESO').toUpperCase();
    const parts = [status !== '—' ? status : null, movement === 'EGRESO' ? 'Salida' : 'Entrada'];
    const doc = String(row['doc_number'] ?? '').trim();
    if (doc && doc !== '—') {
      parts.push(doc);
    }
    return parts.filter(Boolean).join(' · ');
  }

  recentRowIncidentCount(row: ScannerRecentRow): number {
    return Number(row['incident_count'] ?? 0) || 0;
  }

  recentRowDecision(row: ScannerRecentRow): string | null {
    const label = operatorDecisionLabel(String(row['operator_decision'] ?? ''));
    return label !== '—' ? label : null;
  }

  onDetailsNoHouseChange(checked: boolean): void {
    if (checked) {
      this.detailsHouseEditing = false;
    }
  }

  onDetailsOperatorDecisionChange(value: OperatorDecision | ''): void {
    if (value === 'AUTORIZADO_POR_PROPIETARIO' && !this.attemptEffectiveEntryAt) {
      this.detailsPersonEnteredNow = true;
      return;
    }
    this.restoreScanResultVisualFeedback();
    this.detailsPersonEnteredNow = false;
  }

  /** Solo UI tras guardar: el intento sigue denegado hasta persistir + «Persona ingresó ahora». */
  private applyOwnerAuthorizedVisualFeedback(): void {
    this.resultTone = 'ok';
    this.resultHeadline = 'Autorizado por propietario';
  }

  private restoreScanResultVisualFeedback(): void {
    this.resultTone = this.baselineResultTone;
    this.resultHeadline = this.baselineResultHeadline;
  }

  onDetailPhotoSelected(file: File): void {
    void this.addDetailPhoto(file);
  }

  removeDetailPhoto(index: number): void {
    const [removed] = this.detailPhotos.splice(index, 1);
    if (removed?.preview) {
      URL.revokeObjectURL(removed.preview);
    }
  }

  private clearAllDetailPhotos(): void {
    this.detailPhotoPickSeq++;
    for (const ph of this.detailPhotos) {
      URL.revokeObjectURL(ph.preview);
    }
    this.detailPhotos = [];
  }

  private async addDetailPhoto(file: File): Promise<void> {
    if (!this.canAddDetailPhoto) {
      this.toastr.warning(`Máximo ${this.maxDetailPhotos} fotos.`);
      return;
    }

    const seq = ++this.detailPhotoPickSeq;
    this.compressingDetailPhotos = true;

    try {
      let ready = file;
      try {
        ready = await compressImageFile(file, MOBILE_PHOTO_COMPRESS);
      } catch {
        this.toastr.warning('No se pudo comprimir la foto; se usará el original.');
      }
      if (seq !== this.detailPhotoPickSeq) {
        return;
      }
      if (this.detailPhotos.length >= this.maxDetailPhotos) {
        return;
      }
      this.detailPhotos = [
        ...this.detailPhotos,
        {
          id: this.nextDetailPhotoId++,
          file: ready,
          preview: URL.createObjectURL(ready),
        },
      ];
    } finally {
      if (seq === this.detailPhotoPickSeq) {
        this.compressingDetailPhotos = false;
      }
    }
  }

  private resetAccessDetailsFields(): void {
    this.detailsOperatorDecision = '';
    this.detailsNoHouse = false;
    this.detailsHouseEditing = false;
    this.detailsBlock = '';
    this.detailsLot = '';
    this.detailsApartment = '';
    this.detailsPersonEnteredNow = false;
    this.attemptEffectiveEntryAt = null;
    this.clearAllDetailPhotos();
  }

  private loadDetailHouses(): void {
    this.api
      .getRaw('api/v1/houses')
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res) => {
          const list = Array.isArray(res?.data) ? res.data : Array.isArray(res) ? res : [];
          this.detailHouses = (list as any[])
            .map((h) => ({
              house_id: Number(h.house_id),
              block_house: String(h.block_house ?? '').trim(),
              lot: String(h.lot ?? '').trim(),
              apartment: h.apartment != null && String(h.apartment).trim() !== '' ? String(h.apartment).trim() : null,
            }))
            .filter((h) => h.house_id > 0 && h.block_house !== '');
        },
        error: () => {
          this.detailHouses = [];
        },
      });
  }

  private resolveDetailsHouseId(): number | null {
    if (this.detailsNoHouse || !this.detailsBlock || !this.detailsLot) {
      return null;
    }
    const matches = this.detailHouses.filter(
      (h) => h.block_house === this.detailsBlock && h.lot === this.detailsLot
    );
    if (!matches.length) {
      return null;
    }
    if (this.detailsApartment) {
      const byApt = matches.find((h) => h.apartment === this.detailsApartment);
      if (byApt) {
        return byApt.house_id;
      }
    }
    const noApt = matches.find((h) => !h.apartment);
    return (noApt ?? matches[0]).house_id;
  }

  private buildDetailsFormData(): FormData {
    const form = new FormData();
    const notes = this.operatorNotes.trim();
    form.append('operator_notes', notes);
    if (this.showOperatorDecisionSelect && this.detailsOperatorDecision) {
      form.append('operator_decision', this.detailsOperatorDecision);
    } else {
      form.append('operator_decision', '');
    }
    if (this.detailsNoHouse) {
      form.append('house_id', '0');
    } else {
      const houseId = this.resolveDetailsHouseId();
      form.append('house_id', houseId != null ? String(houseId) : '0');
    }
    if (this.detailPhotos.length) {
      for (const ph of this.detailPhotos) {
        form.append('photos[]', ph.file, ph.file.name || 'access.jpg');
      }
    }
    return form;
  }

  saveAccessDetails(): void {
    if (!this.lastLogRef || this.scannerBusy) {
      return;
    }
    const logRef = this.lastLogRef;
    const shouldAuthorize = this.showAuthorizeEntryCheckbox && this.detailsPersonEnteredNow;
    const houseId = this.detailsNoHouse ? null : this.resolveDetailsHouseId();

    if (shouldAuthorize && this.detailsOperatorDecision !== 'AUTORIZADO_POR_PROPIETARIO') {
      this.toastr.warning('Seleccione «Autorizado por propietario» para registrar el ingreso.');
      return;
    }
    if (shouldAuthorize && this.requiresHouseForAuthorize && !houseId) {
      this.toastr.warning('Indique el domicilio de destino para registrar el ingreso autorizado.');
      return;
    }

    this.savingDetails = true;
    const ocrPhotoFiles = this.detailPhotos.map((ph) => ph.file);
    this.accessLogService
      .patchAccessDetails(logRef, this.buildDetailsFormData())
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
          this.savingDetails = false;
          this.detailsHouseEditing = false;
          this.clearAllDetailPhotos();
          this.enqueuePhotoOcr(logRef, ocrPhotoFiles);
          if (authRes && (authRes as { authorizeFailed?: boolean }).authorizeFailed) {
            this.toastr.warning(
              `Detalles guardados. ${(authRes as { message?: string }).message || 'No se pudo registrar el ingreso efectivo.'}`
            );
            this.refreshRecentHistory();
            return;
          }
          if (this.detailsOperatorDecision === 'AUTORIZADO_POR_PROPIETARIO') {
            this.applyOwnerAuthorizedVisualFeedback();
          }
          const effectiveAt = String((authRes as { data?: { effective_entry_at?: string } })?.data?.effective_entry_at ?? '').trim();
          if (effectiveAt) {
            this.attemptEffectiveEntryAt = effectiveAt;
            this.detailsPersonEnteredNow = false;
            this.toastr.success('Detalles guardados e ingreso efectivo registrado');
          } else if (shouldAuthorize && authRes) {
            this.toastr.success('Detalles guardados e ingreso efectivo registrado');
          } else {
            this.toastr.success('Detalles guardados');
          }
          this.refreshRecentHistory();
        },
        error: (err) => {
          this.savingDetails = false;
          this.toastr.error(err?.error?.error || err?.message || 'No se pudieron guardar los detalles');
        },
      });
  }

  /** OCR en idle tras guardar; no bloquea ni muestra spinner. */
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

  private applyLogRefFromScan(data: AccessQrScanResult, logRef: number): void {
    this.lastLogRef = logRef;
    this.lastScanStatus = data.status_validated;
    this.lastNeedsOperatorAuthorization = !!data.needs_operator_authorization;
    this.detailsPanelOpen =
      isAttentionScanStatus(data.status_validated) || !!data.needs_operator_authorization;
    this.resetAccessDetailsFields();
    if (data.house_id) {
      const house = this.detailHouses.find((h) => h.house_id === data.house_id);
      if (house) {
        this.detailsBlock = house.block_house;
        this.detailsLot = house.lot;
        this.detailsApartment = house.apartment ?? '';
      }
    }
  }

  private historyRequest = 0;

  private refreshRecentHistory(): void {
    const request = ++this.historyRequest;
    const apId = this.selectedAccessPointId;
    if (!apId || apId <= 0) {
      this.recentHistoryRows = [];
      this.loadingRecentHistory = false;
      return;
    }
    const today = todayYmdInAppTimeZone();
    this.loadingRecentHistory = true;
    this.accessLogService
      .getHistoryByRange(today, today, String(apId), {
        limit: RECENT_HISTORY_LIMIT,
        offset: 0,
      })
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (raw: unknown) => {
          if (request !== this.historyRequest) return;
          this.recentHistoryRows = this.unwrapHistoryRows(raw);
          this.loadingRecentHistory = false;
        },
        error: () => {
          if (request !== this.historyRequest) return;
          this.recentHistoryRows = [];
          this.loadingRecentHistory = false;
        },
      });
  }

  private unwrapHistoryRows(raw: unknown): ScannerRecentRow[] {
    if (Array.isArray(raw)) {
      return raw as ScannerRecentRow[];
    }
    if (raw && typeof raw === 'object' && 'data' in raw && Array.isArray((raw as { data: unknown }).data)) {
      return (raw as { data: ScannerRecentRow[] }).data;
    }
    return [];
  }

  private buildScanContext(data: AccessQrScanResult): IncidentScanContext {
    const personId = data.person_id ?? (data.person as any)?.id ?? null;
    const vehicleId =
      data.vehicle_id != null && Number(data.vehicle_id) > 0 ? Number(data.vehicle_id) : null;

    return {
      person_id: personId ? Number(personId) : null,
      vehicle_id: vehicleId,
      temp_visit_id: data.temp_visit_id ?? null,
      house_id: data.house_id ?? data.vehicle?.house_id ?? null,
      doc_number: data.doc_number ?? data.person?.doc_number ?? null,
      license_plate: data.license_plate ?? data.vehicle?.license_plate ?? null,
      status_validated: data.status_validated ?? null,
    };
  }

  private applyScanUi(data: AccessQrScanResult): void {
    const detailLines: string[] = [];
    let subline: string | null = null;
    let thumb: string | null = null;

    if (data.kind === 'person' && data.person) {
      const p = data.person;
      subline =
        [p.first_name, p.paternal_surname, p.maternal_surname].filter(Boolean).join(' ').trim() ||
        p.doc_number;
      detailLines.push(`DNI: ${p.doc_number}`);
      if (p.person_type) {
        detailLines.push(`Tipo: ${p.person_type}`);
      }
      this.appendHouseLine(data, detailLines, data.house_id ?? p.house_id);
      thumb = this.api.getPhotoUrl(p.photo_url ?? null);
    } else if (data.kind === 'vehicle' && data.vehicle) {
      const v = data.vehicle;
      subline = v.license_plate;
      detailLines.push(
        data.temp_visit_id ? `Visita externa · ${v.license_plate}` : `Vehículo · ${v.license_plate}`
      );
      if (v.brand || v.model) {
        detailLines.push([v.brand, v.model].filter(Boolean).join(' '));
      }
      if (data.doc_number) {
        detailLines.push(`Doc. responsable: ${data.doc_number}`);
      }
      this.appendHouseLine(data, detailLines, data.house_id ?? v.house_id);
      thumb = this.api.getPhotoUrl(v.photo_url ?? null);
    } else {
      subline = data.identity_display_name ?? data.doc_number ?? data.license_plate ?? null;
      if (data.message) {
        detailLines.push(data.message);
      } else {
        detailLines.push('Sin coincidencia en el registro');
      }
      if (data.doc_number) {
        detailLines.push(`Doc.: ${data.doc_number}`);
      }
      if (data.license_plate) {
        detailLines.push(`Placa: ${data.license_plate}`);
      }
    }

    this.appendExternalTimerLines(data, detailLines);

    if (data.temp_visit_id && data.message && !detailLines.includes(data.message)) {
      detailLines.unshift(data.message);
    }

    const tone = this.resolveResultTone(data);
    const registeredLabel = `${this.movementLabel()} registrada`;
    let headline: string;
    let messageAsSubline: string | null = null;
    if (data.pending_house_selection) {
      headline = data.message || 'Seleccione casa destino';
    } else if (data.needs_operator_authorization) {
      // Título = estado de UI; el detalle de padrón va debajo.
      headline = data.status_validated || 'OBSERVADO';
      messageAsSubline = data.message || null;
    } else if (data.temp_visit_id && !data.allow_entry && data.message) {
      headline = data.message;
    } else {
      headline = `${data.status_validated || '—'}${
        this.isExitMode() && data.temp_visit_id
          ? ` — ${registeredLabel}`
          : data.allow_entry
            ? ` — ${registeredLabel}`
            : ' — Evento registrado'
      }`;
    }
    if (data.is_birthday) {
      headline += ' — ¡Cumpleaños!';
    }

    this.lastScanStatus = data.status_validated || '';
    this.lastNeedsOperatorAuthorization = !!data.needs_operator_authorization;
    this.detailsPanelOpen =
      isAttentionScanStatus(this.lastScanStatus) ||
      !!data.needs_operator_authorization ||
      (!data.allow_entry && !data.pending_house_selection);

    if (messageAsSubline && !subline) {
      subline = messageAsSubline;
    } else if (messageAsSubline && subline && !detailLines.includes(messageAsSubline)) {
      detailLines.unshift(messageAsSubline);
    }

    this.setResultDisplay(tone, headline, subline, detailLines, thumb);
  }

  private resolveResultTone(data: AccessQrScanResult): ResultTone {
    if (data.pending_house_selection) {
      return 'info';
    }
    if (data.needs_operator_authorization && (data.status_validated || '').toUpperCase() !== 'DENEGADO') {
      return 'warn';
    }
    const st = (data.status_validated || '').toUpperCase();
    if (st === 'DENEGADO' || !data.allow_entry) {
      return 'deny';
    }
    if (st === 'OBSERVADO' || st === 'RESTRINGIDO') {
      return 'warn';
    }
    return 'ok';
  }

  private setResultDisplay(
    tone: ResultTone,
    headline: string,
    subline: string | null,
    detailLines: string[],
    thumbUrl: string | null
  ): void {
    this.baselineResultTone = tone;
    this.baselineResultHeadline = headline;
    this.resultTone = tone;
    this.resultHeadline = headline;
    this.resultSubline = subline;
    this.resultDetailLines = detailLines.filter(Boolean).slice(0, 3);
    this.resultThumbUrl = thumbUrl;
    this.resultTimestamp = this.formatResultTimestamp();
  }

  private patchResultMessage(headline: string, subline: string | null = null): void {
    this.baselineResultHeadline = headline;
    this.resultHeadline = headline;
    if (subline !== null) {
      this.resultSubline = subline;
    }
    this.resultTimestamp = this.formatResultTimestamp();
  }

  private formatResultTimestamp(): string {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
  }

  private clearResultDisplay(): void {
    this.resultHeadline = null;
    this.resultSubline = null;
    this.resultDetailLines = [];
    this.resultTimestamp = null;
    this.resultThumbUrl = null;
  }

  private triggerInputPulse(tone: ResultTone): void {
    this.clearInputPulseTimer();
    if (tone === 'info' || tone === 'error') {
      return;
    }
    this.inputPulseTone = tone;
    this.inputPulseTimer = setTimeout(() => {
      this.inputPulseTone = null;
      this.inputPulseTimer = null;
    }, INPUT_PULSE_MS);
  }

  private clearInputPulseTimer(): void {
    if (this.inputPulseTimer) {
      clearTimeout(this.inputPulseTimer);
      this.inputPulseTimer = null;
    }
    this.inputPulseTone = null;
  }

  private appendHouseLine(data: AccessQrScanResult, lines: string[], houseId?: number | null): void {
    if (!data.allow_entry) {
      return;
    }
    const label =
      (data.house_label && data.house_label.trim()) ||
      this.resolveHouseLabelFromAssignment(data, houseId ?? data.house_id ?? null);
    if (label) {
      lines.push(`Domicilio: ${label}`);
    } else if (houseId != null && houseId > 0) {
      lines.push(`Domicilio: Casa #${houseId}`);
    }
  }

  private resolveHouseLabelFromAssignment(
    data: AccessQrScanResult,
    houseId: number | null
  ): string | null {
    if (houseId == null || houseId <= 0) {
      return null;
    }
    const assignment = (data.active_assignments ?? []).find((a) => a.house_id === houseId);
    const label = assignment?.house_label?.trim();
    return label || null;
  }

  private appendExternalTimerLines(data: AccessQrScanResult, lines: string[]): void {
    if (!data.temp_visit_id || this.isExitMode()) {
      return;
    }
    const assignment = this.resolveAssignmentForDisplay(data);
    if (!assignment?.valid_until) {
      return;
    }
    lines.push(`Autorizado para entrar hasta: ${assignment.valid_until}`);
    const untilMs = new Date(assignment.valid_until).getTime();
    const mins =
      assignment.minutes_remaining != null
        ? assignment.minutes_remaining
        : Number.isFinite(untilMs)
          ? Math.max(0, Math.round((untilMs - Date.now()) / 60000))
          : null;
    if (mins != null && mins >= 0) {
      lines.push(`Tiempo restante para ingresar: ${mins} min`);
      if (mins < 5) {
        this.toastr.warning('Autorización por vencer');
      }
    }
    const duration = this.assignmentDurationMinutes(assignment);
    if (duration > 0) {
      lines.push(`Máx. ${duration} min de permanencia una vez dentro`);
    }
  }

  private resolveAssignmentForDisplay(data: AccessQrScanResult): ExternalVisitAssignmentOption | null {
    const list = data.active_assignments ?? [];
    const aid = data.assignment_id;
    if (aid != null && aid > 0) {
      const found = list.find((a) => a.assignment_id === aid);
      if (found) {
        return found;
      }
    }
    if (list.length === 1) {
      return list[0];
    }
    return null;
  }

  private assignmentDurationMinutes(assignment: ExternalVisitAssignmentOption): number {
    const from = assignment.valid_from ? new Date(assignment.valid_from).getTime() : NaN;
    const until = assignment.valid_until ? new Date(assignment.valid_until).getTime() : NaN;
    if (Number.isFinite(from) && Number.isFinite(until) && until > from) {
      return Math.max(1, Math.round((until - from) / 60000));
    }
    if (Number.isFinite(until)) {
      return Math.max(0, Math.round((until - Date.now()) / 60000));
    }
    return 0;
  }

  private buildObservation(data: AccessQrScanResult): string {
    let o = data.status_validated;
    if (data.is_birthday) {
      o += ' | CUMPLEAÑOS';
    }
    if (data.source === 'qr') {
      o += ' | QR';
    } else {
      o += ' | MANUAL';
    }
    return o;
  }

  private postAccessLog(data: AccessQrScanResult): void {
    const apId = this.selectedAccessPointId;
    if (!apId) {
      this.registrationFailed('Seleccione un punto de acceso.');
      return;
    }

    this.incidentLogReady = false;

    if (data.temp_visit_id) {
      const houseId = data.house_id ?? data.vehicle?.house_id ?? null;
      if (this.isExitMode()) {
        // No filtrar por house_id: la sesión abierta puede ser de otra casa
        // (asignación vencida, override en garita o multi-casa).
        const body: Record<string, unknown> = {
          access_point_id: apId,
          temp_visit_id: data.temp_visit_id,
        };
        this.accessLogService.createTemporaryExit(body as any).pipe(scanTimeout(), takeUntil(this.destroy$)).subscribe({
          next: (res) => {
            if (!this.acceptRegistration(data, res)) return;
            const mins = Number(res?.data?.permanence_minutes ?? 0);
            const exceeded = !!res?.data?.stay_exceeded;
            this.markIncidentReady();
            let msg = `Salida registrada — permaneció ${mins} min`;
            if (exceeded) {
              msg += ' (excedió tiempo autorizado)';
              this.toastr.warning(msg);
            }
            this.patchResultMessage(`${data.status_validated} — ${msg}`);
          },
          error: (err) => {
            const msg =
              err?.error?.error || err?.message || 'No se pudo confirmar la salida';
            this.registrationFailed(msg);
          },
        });
        return;
      }

      if (!data.allow_entry) {
        const houseId = data.house_id ?? data.vehicle?.house_id ?? null;
        const body: Record<string, unknown> = {
          access_point_id: apId,
          temp_visit_id: data.temp_visit_id,
          house_id: houseId,
          assignment_id: data.assignment_id ?? null,
          entry_source: data.source,
          entity_kind: data.kind === 'vehicle' ? 'VEHICLE' : 'PERSON',
          display_name_snapshot: data.identity_display_name ?? data.person?.first_name ?? null,
          document_snapshot: data.doc_number ?? data.person?.doc_number ?? null,
          document_type_snapshot: data.document_type ?? null,
          license_plate_snapshot: data.license_plate ?? data.vehicle?.license_plate ?? null,
          status_validated: data.status_validated || 'DENEGADO',
        };
        this.accessLogService.createTemporaryDeniedAttempt(body as any).pipe(scanTimeout(), takeUntil(this.destroy$)).subscribe({
          next: (res) => {
            if (!this.acceptRegistration(data, res)) return;
            this.markIncidentReady();
          },
          error: (err) => {
            const msg = err?.error?.error || err?.message || 'No se pudo registrar el intento denegado';
            this.registrationFailed(msg);
          },
        });
        return;
      }

      const body: Record<string, unknown> = {
        access_point_id: apId,
        temp_visit_id: data.temp_visit_id,
        house_id: houseId,
        assignment_id: data.assignment_id ?? null,
        status_validated: data.status_validated,
        entry_source: data.source,
        entity_kind: data.kind === 'vehicle' ? 'VEHICLE' : 'PERSON',
      };
      this.accessLogService.createTemporaryEntry(body as any).pipe(scanTimeout(), takeUntil(this.destroy$)).subscribe({
        next: (res) => {
          if (!this.acceptRegistration(data, res)) return;
          this.markIncidentReady();
        },
        error: (err) => {
          const msg = err?.error?.error || err?.message || 'No se pudo guardar el ingreso de visita externa';
          this.registrationFailed(msg);
        },
      });
      return;
    }

    const body: Record<string, unknown> = {
      access_point_id: apId,
      type: this.movementMode,
      observation: this.buildObservation(data),
      entry_source: data.source,
      entity_kind: data.kind === 'vehicle' ? 'VEHICLE' : 'PERSON',
      identity_claim: data.identity_claim ?? null,
    };

    if (data.kind === 'person') {
      body.person_id = data.person_id ?? null;
      body.doc_number = data.doc_number ?? data.person?.doc_number ?? null;
      body.document_type = data.document_type ?? null;
      body.vehicle_id = null;
    } else {
      const vid = data.vehicle_id != null && Number(data.vehicle_id) > 0 ? Number(data.vehicle_id) : null;
      body.vehicle_id = vid;
      body.person_id = null;
      body.doc_number = data.doc_number ?? null;
      if (data.license_plate) {
        body.license_plate = data.license_plate;
      }
      if (!vid && data.license_plate) {
        body.observation = `${body.observation} | placa ${data.license_plate}`;
      }
      if (data.temp_visit_id) {
        body.observation = `${body.observation} | veh.ext #${data.temp_visit_id}`;
      }
    }

    this.accessLogService.createResidentAccessLog(body as any).pipe(scanTimeout(), takeUntil(this.destroy$)).subscribe({
      next: (res) => {
        if (!this.acceptRegistration(data, res)) return;
        const closed = !!res?.data?.closed;
        const orphanExit = !!res?.data?.orphan_exit;
        const permanenceMinutes = Number(res?.data?.permanence_minutes ?? 0);

        if (orphanExit && this.isExitMode()) {
          const msg = 'Salida observada — no había ingreso abierto';
          this.resultTone = this.baselineResultTone = 'warn';
          this.toastr.warning(msg);
          this.patchResultMessage(`${data.status_validated} — ${msg}`);
        } else if (closed && this.isExitMode()) {
          const msg = `Salida registrada — permaneció ${permanenceMinutes} min`;
          this.patchResultMessage(`${data.status_validated} — ${msg}`);
        }
        this.markIncidentReady();
      },
      error: (err) => {
        const msg =
          err?.error?.error ||
          err?.message ||
          (this.isExitMode()
            ? 'No hay entrada abierta para este registro'
            : 'No se pudo guardar el registro de acceso');
        this.registrationFailed(msg);
      },
    });
  }

  private acceptRegistration(
    data: AccessQrScanResult,
    response: { success?: boolean; data?: { id?: number; temp_access_log_id?: number }; error?: string }
  ): boolean {
    const temporary = !!data.temp_visit_id;
    const id = Number(temporary ? response?.data?.temp_access_log_id : response?.data?.id);
    if (response?.success !== true || !Number.isSafeInteger(id) || id <= 0) {
      this.registrationFailed(response?.error);
      return false;
    }
    this.lastIncidentContext = {
      ...this.buildScanContext(data),
      ...(temporary ? { temp_access_log_id: id } : { access_log_id: id }),
    };
    this.applyLogRefFromScan(data, temporary ? -id : id);
    return true;
  }

  private registrationFailed(message?: string): void {
    const detail = message || 'El servidor no devolvió un identificador de registro.';
    this.setResultDisplay('error', 'Registro sin confirmar', detail,
      ['Revise el historial antes de repetir la lectura.'], null);
    this.registrationInProgress = false;
    this.incidentLogReady = false;
    this.resumeDetection();
    this.focusManualInput();
    this.refreshRecentHistory();
    this.toastr.error(detail);
  }

  /** Finaliza registro en backend: libera el campo y activa el pulso visual. */
  private markIncidentReady(): void {
    this.registrationInProgress = false;
    this.incidentLogReady = true;
    if (this.continuousScan) {
      this.resumeDetection();
    }
    this.triggerInputPulse(this.resultTone);
    this.focusManualInput();
    this.refreshRecentHistory();
  }

  async toggleFlash(): Promise<void> {
    const video = this.videoElement?.nativeElement;
    const stream = (this.mediaStream ?? (video?.srcObject as MediaStream | null)) ?? null;
    if (!stream) {
      return;
    }
    try {
      if (BrowserCodeReader.mediaStreamIsTorchCompatible(stream)) {
        const track = stream.getVideoTracks()[0];
        await BrowserCodeReader.mediaStreamSetTorch(track, !this.hasFlashOn);
        this.hasFlashOn = !this.hasFlashOn;
        return;
      }
      const track = stream.getVideoTracks()[0];
      await track.applyConstraints({
        advanced: [{ torch: !this.hasFlashOn } as any],
      });
      this.hasFlashOn = !this.hasFlashOn;
    } catch (error) {
      console.error('Flash toggle error:', error);
    }
  }
}
