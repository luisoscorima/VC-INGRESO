import { provideZoneChangeDetection } from '@angular/core';
import { fakeAsync, tick, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ApiService } from '../api.service';
import { NavPermissionService } from '../nav-permission.service';
import { AccessLogService } from '../access-log.service';
import { ToastService } from '../ui/toast.service';
import { of, Subject, throwError } from 'rxjs';
import { AccessQrScanResult, QrAccessService } from './qr-access.service';
import { QrScannerComponent } from './qr-scanner.component';

describe('Lectura DNI / placa', () => {
  const result: AccessQrScanResult = {
    source: 'manual', kind: 'person', person: null, vehicle: null, doc_number: '12345678',
    status_validated: 'PERMITIDO', allow_entry: true, is_birthday: false,
  };
  const house = { assignment_id: 4, house_id: 9, house_label: 'A-9' };
  let scanner: QrScannerComponent;
  let qr: jasmine.SpyObj<any>;
  let logs: jasmine.SpyObj<any>;

  beforeEach(() => {
    qr = jasmine.createSpyObj('qr', ['scan', 'scanConfirm']);
    logs = jasmine.createSpyObj('logs', ['createResidentAccessLog', 'createTemporaryEntry',
      'createTemporaryDeniedAttempt', 'createTemporaryExit', 'getHistoryByRange']);
    const toast = jasmine.createSpyObj('toast', ['error', 'warning', 'info']);
    scanner = new QrScannerComponent(toast, {} as any, qr, logs, {} as any);
    scanner.selectedAccessPointId = 1;
    scanner.manualCode = '12345678';
    qr.scan.and.returnValue(of(result));
    logs.getHistoryByRange.and.returnValue(of([]));
    logs.createResidentAccessLog.and.returnValue(of({ success: true, data: { id: 5 } }));
  });

  afterEach(() => scanner.ngOnDestroy());

  it('muestra el estado debajo del campo al usar Enter y el botón', fakeAsync(() => {
    TestBed.configureTestingModule({
      imports: [QrScannerComponent],
      providers: [
        provideZoneChangeDetection(),
        provideRouter([]),
        { provide: ApiService, useValue: {
          get: () => of({ data: [{ id: 1, name: 'Prueba', permite_registro: 1 }] }),
          getRaw: () => of([]),
        } },
        { provide: NavPermissionService, useValue: {
          load: () => of(null), canManage: () => false, canView: () => false,
        } },
        { provide: ToastService, useValue: {} },
        { provide: AccessLogService, useValue: logs },
        { provide: QrAccessService, useValue: qr },
      ],
    });
    const fixture = TestBed.createComponent(QrScannerComponent);
    fixture.detectChanges();
    tick();
    const root: HTMLElement = fixture.nativeElement;
    const input = root.querySelector<HTMLInputElement>('#scanner-manual-code')!;
    const button = root.querySelector<HTMLButtonElement>('button[title="Registrar"]')!;
    for (const code of ['12345678', 'ABC123']) {
      const pending = new Subject<unknown>();
      logs.createResidentAccessLog.and.returnValue(pending);
      input.value = code;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      if (code === 'ABC123') button.click();
      else input.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter' }));
      fixture.detectChanges();
      expect(root.textContent).toContain('Registrando movimiento');
      expect(root.querySelector('.scan-result__headline')).toBeNull();
      pending.next({ success: true, data: { id: 10 } });
      pending.complete();
      fixture.detectChanges();
      tick(6000);
      fixture.detectChanges();
      expect(root.querySelector('.scan-result__headline')?.textContent).toContain('PERMITIDO');
      expect(input.value).toBe('');
    }
    expect(logs.createResidentAccessLog.calls.count()).toBe(2);
    fixture.destroy();
  }));

  it('no reemplaza el historial nuevo con una respuesta anterior', () => {
    const old = new Subject<unknown>();
    logs.getHistoryByRange.and.returnValues(old, of([{ id: 2 }]));
    scanner.submitManualCode();
    scanner.manualCode = 'ABC123';
    scanner.submitManualCode();
    old.next([{ id: 1 }]);
    expect(scanner.recentHistoryRows[0]['id']).toBe(2);
  });

  it('diferencia el intento denegado de la salida de una visita', () => {
    qr.scan.and.returnValue(of({ ...result, temp_visit_id: 7, status_validated: 'DENEGADO', allow_entry: false }));
    logs.createTemporaryDeniedAttempt.and.returnValue(of({ success: true, data: { temp_access_log_id: 11 } }));
    scanner.submitManualCode();
    expect(scanner.lastLogRef).toBe(-11);
    expect(scanner.resultTone).toBe('deny');
    scanner.movementMode = 'EGRESO';
    scanner.manualCode = '12345678';
    logs.createTemporaryExit.and.returnValue(throwError(() => new Error('Sin entrada abierta')));
    scanner.submitManualCode();
    expect(scanner.lastLogRef).toBeNull();
    expect(scanner.resultSubline).toBe('Sin entrada abierta');
    expect(scanner.resultTone).toBe('error');
  });

  it('conserva el resultado y separa las notas de cada lectura', fakeAsync(() => {
    scanner.operatorNotes = 'nota anterior';
    scanner.submitManualCode();
    tick(6000);
    expect(scanner.resultHeadline).toContain('PERMITIDO');
    expect(scanner.manualCode).toBe('');
    expect(scanner.lastLogRef).toBe(5);
    expect(logs.createResidentAccessLog.calls.first().args[0].operator_notes).toBeUndefined();
    expect(scanner.operatorNotes).toBe('');
  }));

  it('protege lo digitado durante la consulta y bloquea envíos simultáneos', () => {
    const response = new Subject<AccessQrScanResult>();
    qr.scan.and.returnValue(response);
    scanner.submitManualCode();
    scanner.manualCode = 'ABC123';
    scanner.submitManualCode();
    scanner.setMovementMode('EGRESO');
    response.next(result);
    expect(qr.scan.calls.count()).toBe(1);
    expect(scanner.manualCode).toBe('ABC123');
    expect(scanner.movementMode).toBe('INGRESO');
  });

  it('no confirma un registro sin identificador', () => {
    logs.createResidentAccessLog.and.returnValue(of({ success: true, data: {} }));
    scanner.submitManualCode();
    expect(scanner.resultTone).toBe('error');
    expect(scanner.incidentLogReady).toBeFalse();
    expect(scanner.scannerBusy).toBeFalse();
  });

  it('muestra el rechazo del servidor al registrar la placa', () => {
    scanner.manualCode = 'ABC123';
    qr.scan.and.returnValue(of({ ...result, kind: 'vehicle', license_plate: 'ABC123' }));
    logs.createResidentAccessLog.and.returnValue(throwError(() => new Error('Punto inactivo')));
    scanner.submitManualCode();
    expect(qr.scan.calls.first().args[1]).toBe('PLATE');
    expect(scanner.resultHeadline).toBe('Registro sin confirmar');
    expect(scanner.resultSubline).toBe('Punto inactivo');
  });

  it('permite reintentar la selección y evita confirmar dos veces', () => {
    qr.scan.and.returnValue(of({ ...result, temp_visit_id: 8, pending_house_selection: true, active_assignments: [house] }));
    scanner.submitManualCode();
    const confirmation = new Subject<AccessQrScanResult>();
    qr.scanConfirm.and.returnValues(throwError(() => new Error('Sin red')), confirmation);
    logs.createTemporaryEntry.and.returnValue(of({ success: true, data: { temp_access_log_id: 9 } }));
    scanner.confirmAssignmentSelection(house);
    expect(scanner.errorMessage).toBe('Sin red');
    scanner.confirmAssignmentSelection(house);
    scanner.confirmAssignmentSelection(house);
    confirmation.next({ ...result, temp_visit_id: 8, house_id: 9 });
    expect(qr.scanConfirm.calls.count()).toBe(2);
    expect(logs.createTemporaryEntry.calls.count()).toBe(1);
    expect(scanner.lastLogRef).toBe(-9);
  });

  it('libera el lector si no responde la consulta', fakeAsync(() => {
    qr.scan.and.returnValue(new Subject());
    scanner.submitManualCode();
    tick(30001);
    expect(scanner.scannerBusy).toBeFalse();
    expect(scanner.resultTone).toBe('error');
    expect(scanner.manualCode).toBe('12345678');
  }));
});
