import { Injectable } from '@angular/core';
import { toast } from '@spartan-ng/brain/sonner';

/** API compatible con ngx-toastr / MatSnackBar para migración gradual. */
@Injectable({ providedIn: 'root' })
export class ToastService {
  success(message: string, title?: string, _opts?: unknown): void {
    toast.success(this.format(message, title));
  }

  error(message: string, title?: string, _opts?: unknown): void {
    toast.error(this.format(message, title));
  }

  info(message: string, title?: string, _opts?: unknown): void {
    toast.info(this.format(message, title));
  }

  warning(message: string, title?: string, _opts?: unknown): void {
    toast.warning(this.format(message, title));
  }

  /** Alias MatSnackBar-like */
  open(message: string, _action?: string): void {
    toast.message(message);
  }

  private format(message: string, title?: string): string {
    return title ? `${title}: ${message}` : message;
  }
}
