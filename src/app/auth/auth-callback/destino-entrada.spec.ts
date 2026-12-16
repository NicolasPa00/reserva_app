import { describe, expect, it } from 'vitest';

import {
  DatosEntrada,
  RUTA_OPERACION,
  RUTA_PORTADA,
  destinoTrasEntrar,
  esRolAdministrador,
  esRolSuperAdmin,
  rutaInternaSegura,
} from './destino-entrada';

const base: DatosEntrada = {
  destino: null,
  entrada: null,
  administraElNegocio: false,
  esSuperAdmin: false,
};

describe('destinoTrasEntrar en reserva (ADR-037 F5)', () => {
  it('el ADMINISTRADOR que inicia sesión llega a la portada de su panel', () => {
    expect(destinoTrasEntrar({ ...base, administraElNegocio: true })).toBe(RUTA_PORTADA);
  });

  it('profesionales, cajeros y demás roles entran a operar, también al cambiar de negocio', () => {
    expect(destinoTrasEntrar(base)).toBe(RUTA_OPERACION);
    expect(destinoTrasEntrar({ ...base, entrada: 'cambio' })).toBe(RUTA_OPERACION);
  });

  it('el super admin no cambia: operación', () => {
    expect(destinoTrasEntrar({ ...base, administraElNegocio: true, esSuperAdmin: true })).toBe(
      RUTA_OPERACION,
    );
  });

  it('al cambiar de negocio desde un selector no se va a la portada', () => {
    expect(destinoTrasEntrar({ ...base, administraElNegocio: true, entrada: 'cambio' })).toBe(
      RUTA_OPERACION,
    );
  });

  it('un destino explícito manda sobre todo lo demás', () => {
    expect(
      destinoTrasEntrar({ ...base, administraElNegocio: true, destino: '/cuenta/pagos?negocio=3' }),
    ).toBe('/cuenta/pagos?negocio=3');
    expect(destinoTrasEntrar({ ...base, destino: '/agenda' })).toBe('/agenda');
    expect(destinoTrasEntrar({ ...base, entrada: 'cambio', destino: '/caja' })).toBe('/caja');
  });

  it('un destino que sale del sitio se ignora (no es un redirector abierto)', () => {
    for (const malo of ['//otro.com', '/\\otro.com', 'https://otro.com', 'javascript:alert(1)', '/a b', '']) {
      expect(rutaInternaSegura(malo)).toBeNull();
      expect(destinoTrasEntrar({ ...base, administraElNegocio: true, destino: malo })).toBe(
        RUTA_PORTADA,
      );
    }
  });
});

describe('roles', () => {
  it('ADMINISTRADOR cuenta como administrador del negocio; SUPER ADMINISTRADOR no', () => {
    expect(esRolAdministrador([{ descripcion: 'ADMINISTRADOR' }])).toBe(true);
    expect(esRolAdministrador([{ descripcion: 'PROFESIONAL' }, { descripcion: 'CAJERO' }])).toBe(
      false,
    );
    expect(esRolAdministrador([{ descripcion: 'SUPER ADMINISTRADOR' }])).toBe(false);
    expect(esRolSuperAdmin([{ descripcion: 'SUPER ADMINISTRADOR' }])).toBe(true);
    expect(esRolSuperAdmin([{ descripcion: 'ADMINISTRADOR' }])).toBe(false);
  });
});
