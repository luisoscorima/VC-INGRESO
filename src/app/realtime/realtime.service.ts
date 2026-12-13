import { Injectable, OnDestroy, signal } from '@angular/core';
import { Subject } from 'rxjs';
import { auditTime, filter } from 'rxjs/operators';
import { environment } from '../../environments/environment';
import { AuthService } from '../auth.service';

export interface AccessChangedEvent {
  type: 'access.changed';
  access_point_id?: number | null;
  at?: string;
}

/**
 * Cliente WebSocket del sidecar realtime-ws.
 * Emite access.changed para silent refresh en historial/dashboard.
 */
@Injectable({ providedIn: 'root' })
export class RealtimeService implements OnDestroy {
  readonly reconnecting = signal(false);
  private readonly accessChanged$ = new Subject<AccessChangedEvent>();
  private ws: WebSocket | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private intentionalClose = false;
  private backoffMs = 1000;
  /** Solo se avisa "Reconectando" si alguna vez hubo conexión (si el sidecar no existe, silencio). */
  private wasReady = false;

  onAccessChanged(pointId: () => number | null) {
    return this.accessChanged$.pipe(
      // Filtrar antes de agrupar para no perder avisos de otro punto en la misma ráfaga.
      filter(event => {
        const selected = pointId();
        return !selected || !event.access_point_id || selected === event.access_point_id;
      }),
      auditTime(350),
    );
  }

  constructor(private auth: AuthService) {}

  /** Arranca al tener sesión. */
  start(): void {
    if (typeof window === 'undefined' || !environment.wsUrl) {
      return;
    }
    this.connectIfAuthed();
  }

  stop(): void {
    this.reconnecting.set(false);
    this.backoffMs = 1000;
    this.intentionalClose = true;
    this.clearReconnect();
    this.ws?.close();
    this.ws = null;
  }

  ngOnDestroy(): void {
    this.stop();
    this.accessChanged$.complete();
  }

  private connectIfAuthed(): void {
    const token = this.auth.getToken();
    if (!token || !this.auth.isAuthenticated()) {
      this.stop();
      return;
    }
    this.intentionalClose = false;
    this.openSocket(token);
  }

  private openSocket(token: string): void {
    this.clearReconnect();
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    const base = environment.wsUrl.replace(/\/$/, '');
    try {
      this.ws = new WebSocket(base);
    } catch {
      this.scheduleReconnect();
      return;
    }
    const socket = this.ws;
    socket.onmessage = (ev) => {
      try {
        const data = JSON.parse(String(ev.data));
        if (socket !== this.ws) return;
        if (data?.type === 'ready') {
          if (this.backoffMs > 1000) this.accessChanged$.next({ type: 'access.changed' });
          this.reconnecting.set(false);
          this.wasReady = true;
          this.backoffMs = 1000;
        }
        if (data?.type === 'access.changed') {
          this.accessChanged$.next(data as AccessChangedEvent);
        }
      } catch {
        /* ignore */
      }
    };
    socket.onopen = () => socket.send(JSON.stringify({ token }));
    socket.onclose = (ev) => {
      if (this.ws !== socket) return;
      this.ws = null;
      // 4401: token rechazado o vencido; reintentar no lo arregla.
      if (ev.code === 4401) {
        this.stop();
        return;
      }
      if (!this.intentionalClose) {
        this.scheduleReconnect();
      }
    };
    this.ws.onerror = () => {
      /* onclose handles reconnect */
    };
  }

  private scheduleReconnect(): void {
    this.clearReconnect();
    this.reconnecting.set(this.wasReady);
    const delay = this.backoffMs;
    this.backoffMs = Math.min(30000, this.backoffMs * 2);
    this.reconnectTimer = setTimeout(() => this.connectIfAuthed(), delay);
  }

  private clearReconnect(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }
}
