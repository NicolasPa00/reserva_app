import { describe, expect, it } from 'vitest';
import { seriesDeMedidas } from './medidas';
import { FichaEntrada } from '../../core/models';

const entrada = (fecha: string, indicadores: FichaEntrada['indicadores']): FichaEntrada => ({
  id_ficha: Math.random(), id_persona_negocio: 'p', id_mascota: null, id_cita: null, tipo: 'EVOLUCION',
  titulo: null, contenido: null, tiene_archivo: false, vence_en: null, autor: null, mascota: null,
  fecha_creacion: fecha, indicadores,
});

describe('seriesDeMedidas', () => {
  it('agrupa por nombre sin distinguir mayúsculas y ordena en el tiempo', () => {
    const s = seriesDeMedidas([
      entrada('2026-11-20T10:00:00', [{ nombre: 'dolor  (EVA)', valor: 3, unidad: '/10' }]),
      entrada('2026-11-01T10:00:00', [{ nombre: 'Dolor (EVA)', valor: 8, unidad: '/10' }, { nombre: 'Peso', valor: 70, unidad: 'kg' }]),
      entrada('2026-11-10T10:00:00', [{ nombre: 'Dolor (EVA)', valor: 5, unidad: '/10' }]),
    ]);
    expect(s.map(x => x.nombre)).toEqual(['Dolor (EVA)', 'Peso']);
    expect(s[0].puntos.map(p => p.valor)).toEqual([8, 5, 3]);
    expect(s[0].primero).toBe(8);
    expect(s[0].ultimo).toBe(3);
    expect(s[0].trazo).toBe('0,3 60,18.6 120,29');
    expect(s[1].trazo).toBeNull();
  });

  it('sin medidas no hay series', () => {
    expect(seriesDeMedidas([entrada('2026-11-01T10:00:00', null)])).toEqual([]);
  });
});
