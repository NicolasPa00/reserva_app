import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { environment } from '../../../environments/environment';
import { AuthService } from './auth.service';
import { OtrasAppsService, urlDeApp } from './otras-apps.service';

describe('OtrasAppsService (ADR-037 F1)', () => {
  let servicio: OtrasAppsService;
  let http: HttpTestingController;
  const irAlInicio = vi.fn();

  beforeEach(() => {
    irAlInicio.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { getAccessToken: () => 'tok', irAlInicio } },
      ],
    });
    servicio = TestBed.inject(OtrasAppsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('deja fuera los negocios de esta app, los inactivos y los módulos sin app', () => {
    servicio.cargar();
    http.expectOne(`${environment.apiUrl.replace(/\/reserva\/?$/, '')}/admin/mis-negocios`).flush({
      data: [
        { id_negocio: 10, nombre: 'Salón Demo', modulo: 'RESERVA', oficio: 'BARBERIA' },
        { id_negocio: 12, nombre: 'Pregonchos', modulo: 'RESTAURANTE', oficio: 'HELADERIA' },
        { id_negocio: 5, nombre: 'Parqueo', modulo: 'PARQUEADERO' },
        { id_negocio: 7, nombre: 'Apagado', modulo: 'RESERVA', estado: 'I' },
      ],
    });
    expect(servicio.negocios()).toEqual([
      { id_negocio: 12, nombre: 'Pregonchos', oficio: 'Heladeria', app: 'restaurante' },
    ]);
  });

  it('el salto pide el código a la API del OTRO módulo con el negocio elegido', async () => {
    const salto = servicio.saltar({ id_negocio: 12, nombre: 'P', oficio: 'P', app: 'restaurante' });
    const raiz = environment.apiUrl.replace(/\/reserva\/?$/, '');
    const req = http.expectOne(`${raiz}/restaurante/auth/generar-codigo`);
    expect(req.request.body).toEqual({ token: 'tok', id_negocio: 12 });
    req.flush({ data: {} });
    await salto;
    expect(irAlInicio).toHaveBeenCalled();
  });

  it('en desarrollo cada app vive en su puerto', () => {
    if (environment.production) return;
    expect(urlDeApp('restaurante')).toMatch(/^http:\/\/localhost:\d+$/);
  });
});
