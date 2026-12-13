import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { HlmCardImports } from '@spartan-ng/helm/card';

/**
 * Contenedor estándar de pantallas autenticadas.
 * - Por defecto envuelve el contenido en una tarjeta (listados, formularios).
 * - `bare`: sin tarjeta exterior; el título va sobre el lienzo y el contenido
 *   trae sus propias tarjetas (p. ej. Dashboard). Evita "tarjeta dentro de tarjeta".
 */
@Component({
  selector: 'app-page-shell',
  standalone: true,
  imports: [NgTemplateOutlet, ...HlmCardImports],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-template #header>
      <div class="min-w-0">
        <h1 class="text-2xl leading-tight text-balance font-semibold tracking-tight text-foreground">{{ title() }}</h1>
        @if (subtitle()) {
          <p class="mt-1 max-w-prose text-sm leading-5 text-muted-foreground">{{ subtitle() }}</p>
        }
      </div>
      <div class="flex min-w-0 flex-wrap items-center gap-2 empty:hidden">
        <ng-content select="[pageActions]" />
      </div>
    </ng-template>
    <ng-template #body><ng-content /></ng-template>

    <div
      class="min-w-0 max-w-full pb-[max(2rem,env(safe-area-inset-bottom))] sm:px-6 sm:pb-8 sm:pt-6"
      [class.px-4]="bare()"
      [class.pt-4]="bare()"
      [class.min-h-dvh]="fullHeight()"
    >
      <div class="relative mx-auto w-full min-w-0 max-w-[1400px]">
        @if (bare()) {
          @if (title()) {
            <header class="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <ng-container [ngTemplateOutlet]="header" />
            </header>
          }
          <ng-container [ngTemplateOutlet]="body" />
        } @else {
          <section hlmCard class="overflow-hidden max-sm:min-h-[calc(100dvh-3.5rem-var(--license-banner-h,0px))] max-sm:rounded-none max-sm:border-0 max-sm:bg-transparent max-sm:shadow-none max-sm:ring-0">
            @if (title()) {
              <header hlmCardHeader class="flex flex-col gap-3 px-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                <ng-container [ngTemplateOutlet]="header" />
              </header>
            }
            <div hlmCardContent class="px-4 sm:px-6" [class.pt-0]="!title()">
              <ng-container [ngTemplateOutlet]="body" />
            </div>
          </section>
        }
      </div>
    </div>
  `,
})
export class PageShellComponent {
  readonly title = input<string>('');
  readonly subtitle = input<string>('');
  readonly fullHeight = input(false);
  /** Sin tarjeta exterior (el contenido ya usa tarjetas propias). */
  readonly bare = input(false);
}
