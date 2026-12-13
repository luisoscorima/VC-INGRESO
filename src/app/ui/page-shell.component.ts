import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { HlmCardImports } from '@spartan-ng/helm/card';

@Component({
  selector: 'app-page-shell',
  standalone: true,
  imports: [...HlmCardImports],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="min-w-0 max-w-full px-3 pb-[max(2rem,env(safe-area-inset-bottom))] pt-3 sm:px-4 sm:pb-8 sm:pt-4 dark:bg-background"
      [class.min-h-dvh]="fullHeight()"
    >
      <div class="relative mx-auto mt-1 w-full min-w-0 max-w-[1400px] sm:mt-2">
        <section hlmCard class="overflow-hidden">
          @if (title()) {
            <header hlmCardHeader class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div class="min-w-0">
                <h1 hlmCardTitle class="text-xl sm:text-2xl">{{ title() }}</h1>
                @if (subtitle()) {
                  <p hlmCardDescription class="mt-0.5 text-sm">{{ subtitle() }}</p>
                }
              </div>
              <div class="flex flex-wrap items-center gap-2">
                <ng-content select="[pageActions]" />
              </div>
            </header>
          }
          <div hlmCardContent class="px-3 sm:px-6" [class.pt-0]="!title()">
            <ng-content />
          </div>
        </section>
      </div>
    </div>
  `,
})
export class PageShellComponent {
  readonly title = input<string>('');
  readonly subtitle = input<string>('');
  readonly fullHeight = input(false);
}
