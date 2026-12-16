import { describe, expect, it } from 'vitest';

import { seccionesCuenta } from '@escalapp/cuenta/secciones';

import type { AuthService } from './auth.service';
import { RESERVA_FACTURA_ELECTRONICA, visibilidadCuenta } from './cuenta-portada';

const conRol = (administra: boolean) => ({ esAdministrador: () => administra }) as AuthService;

describe('visibilidadCuenta en reserva (ADR-037 F5)', () => {
  it('el ADMINISTRADOR ve Inicio, Mis pagos y Configuración', () => {
    const claves = seccionesCuenta(visibilidadCuenta(conRol(true))).map((s) => s.clave);
    expect(claves).toEqual(['inicio', 'pagos', 'configuracion']);
  });

  it('profesional, cajero y demás: solo Configuración (sus propios datos)', () => {
    const claves = seccionesCuenta(visibilidadCuenta(conRol(false))).map((s) => s.clave);
    expect(claves).toEqual(['configuracion']);
  });

  it('sin factura electrónica en reserva no se ofrecen Facturación, Mi contador ni Portal contable', () => {
    expect(RESERVA_FACTURA_ELECTRONICA).toBe(false);
    const v = visibilidadCuenta(conRol(true));
    expect(v.verFacturacion).toBe(false);
    expect(v.verContador).toBe(false);
    expect(v.verContable).toBe(false);
  });
});
