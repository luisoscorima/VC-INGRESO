import { SpartanSharedModule } from '../ui/spartan-shared.module';
import { Component, OnInit } from '@angular/core';

import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideQrCode } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import * as QRCode from 'qrcode';
import { ToastService as ToastrService } from '../ui/toast.service';
import { AuthService } from '../auth.service';
import { QrAccessService } from './qr-access.service';
import { QrScannerComponent } from './qr-scanner.component';

@Component({
    selector: 'app-codigo-qr-page',
    imports: [SpartanSharedModule, NgIcon, ...HlmButtonImports, ...HlmCardImports, QrScannerComponent],
    providers: [provideIcons({ lucideQrCode })],
    template: `
    <div class="codigo-qr-page px-4 pb-6 pt-2 sm:pt-3">
      <div class="mx-auto max-w-4xl">
        @if (auth.isStaff()) {
          @defer (when auth.isStaff()) {
            <app-qr-scanner />
          } @placeholder {
            <div role="status" class="py-6 text-center text-muted-foreground">Cargando lector…</div>
          }
        }
    
        @if (auth.isNeighbor() && auth.canGenerateHouseAccessQr()) {
          <section class="mx-auto mt-4 max-w-sm text-center">
            <h1 class="text-2xl font-semibold tracking-tight">Mi QR de ingreso</h1>
            <p class="mt-2 text-muted-foreground">Muéstralo en la garita para ingresar.</p>
            <div class="mt-5 flex aspect-square items-center justify-center rounded-2xl border border-border bg-card shadow-sm" aria-live="polite">
              @if (myQrDataUrl) {
                <img [src]="myQrDataUrl" alt="Código QR personal de ingreso" class="w-full rounded-2xl" />
              } @else if (myQrLoading) {
                <p class="text-muted-foreground">Generando tu código…</p>
              } @else {
                <div class="space-y-4 p-4">
                  <p>No se pudo generar tu código.</p>
                  <button hlmBtn type="button" (click)="openMyQr()">Reintentar</button>
                </div>
              }
            </div>
            <p class="mt-4 text-sm text-muted-foreground">Este código es personal. Evita publicarlo o compartirlo.</p>
          </section>
        } @else if (auth.canGenerateHouseAccessQr()) {
          <div hlmCard class="mt-4 sm:mt-6">
            <header hlmCardHeader>
              <h2 hlmCardTitle class="flex items-center gap-2">
                <ng-icon name="lucideQrCode" class="text-teal-600 dark:text-teal-400" size="1.35rem" />
                Mi código QR de ingreso
              </h2>
              <p hlmCardDescription>
                Muéstrelo en garita o punto de acceso. Puede compartir el código generado desde
                <strong>Mi casa</strong> para familiares, visitas o vehículos.
              </p>
            </header>
            <div hlmCardContent>
              <button
                type="button"
                hlmBtn
                (click)="openMyQr()"
                [disabled]="myQrLoading"
                class="w-full sm:w-auto">
                <ng-icon name="lucideQrCode" size="1.1rem" />
                {{ myQrLoading ? 'Generando…' : 'Mostrar mi QR' }}
              </button>
            </div>
          </div>
        }
      </div>
    
      @if (showMyQrDialog) {
        <div
          class="photo-view-overlay"
          (click)="closeMyQrDialog()">
          <div class="photo-view-modal neighbor-qr-modal" (click)="$event.stopPropagation()">
            <div class="photo-view-header">
              <h3>{{ myQrTitle }}</h3>
              <button
                type="button"
                (click)="closeMyQrDialog()"
                aria-label="Cerrar código QR" class="grid size-11 place-items-center text-muted-foreground hover:text-foreground">
                <svg class="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
                  <path
                    fill-rule="evenodd"
                    d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z"
                    clip-rule="evenodd" />
                </svg>
              </button>
            </div>
            <p class="mb-3 px-2 text-sm text-muted-foreground">
              Válido unos 90 días. No lo publique en redes abiertas.
            </p>
            @if (myQrDataUrl) {
              <img [src]="myQrDataUrl" alt="QR de ingreso" class="photo-view-img mx-auto" />
            }
          </div>
        </div>
      }
    </div>
    `,
    styles: [
        `
      .photo-view-overlay {
        position: fixed;
        inset: 0;
        z-index: 60;
        background: rgba(0, 0, 0, 0.65);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 1rem;
      }
      .photo-view-modal {
        background: var(--card);
        color: var(--card-foreground);
        border-radius: 12px;
        max-width: 100%;
        width: 360px;
        padding: 1rem;
        box-shadow: 0 20px 50px rgba(0, 0, 0, 0.3);
      }
      .photo-view-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin-bottom: 0.5rem;
      }
      .photo-view-header h3 {
        margin: 0;
        font-size: 1.05rem;
        font-weight: 600;
      }
      .photo-view-img {
        max-width: 100%;
        height: auto;
        border-radius: 8px;
      }
    `,
    ]
})
export class CodigoQrPageComponent implements OnInit {
  showMyQrDialog = false;
  myQrDataUrl: string | null = null;
  myQrLoading = false;
  myQrTitle = 'Mi QR de ingreso';

  constructor(
    public auth: AuthService,
    private qrAccess: QrAccessService,
    private toastr: ToastrService
  ) {}

  ngOnInit(): void {
    if (this.auth.isNeighbor() && this.auth.canGenerateHouseAccessQr()) this.openMyQr();
  }

  openMyQr(): void {
    const u = this.auth.getUser() as any;
    const pid = Number(u?.person_id ?? 0) || 0;
    if (pid <= 0) {
      this.toastr.error('No se encontró tu persona en sesión.');
      return;
    }
    this.myQrTitle = 'Mi QR de ingreso';
    this.generatePersonQrToModal(pid);
  }

  private generatePersonQrToModal(personId: number): void {
    this.myQrLoading = true;
    this.qrAccess.generatePersonQr(personId).subscribe({
      next: (res) => {
        QRCode.toDataURL(res.token, { width: 640, margin: 4, errorCorrectionLevel: 'M' })
          .then((url) => {
            this.myQrDataUrl = url;
            this.showMyQrDialog = !this.auth.isNeighbor();
            this.myQrLoading = false;
          })
          .catch(() => {
            this.myQrLoading = false;
            this.toastr.error('No se pudo generar la imagen del QR.');
          });
      },
      error: (e: Error) => {
        this.myQrLoading = false;
        this.toastr.error(e?.message || 'No se pudo generar el código.');
      },
    });
  }

  closeMyQrDialog(): void {
    this.showMyQrDialog = false;
    this.myQrDataUrl = null;
  }
}
