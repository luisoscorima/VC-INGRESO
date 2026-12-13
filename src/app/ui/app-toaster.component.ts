import { ChangeDetectionStrategy, Component } from '@angular/core';
import { HlmToaster } from '@spartan-ng/helm/sonner';

@Component({
  selector: 'app-toaster',
  standalone: true,
  imports: [HlmToaster],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<hlm-toaster richColors position="top-right" />`,
})
export class AppToasterComponent {}
