import { FichaEntrada } from '../../core/models';

/** Una medida a lo largo del tiempo: «Dolor (EVA)» de 8 a 3 en seis sesiones. */
export interface SerieMedida {
  nombre: string;
  unidad: string | null;
  puntos: { fecha: string; valor: number }[];
  primero: number;
  ultimo: number;
  /** `polyline points` en una caja de 120×32, o `null` con un solo punto. */
  trazo: string | null;
}

const ANCHO = 120;
const ALTO = 32;

/**
 * Agrupa las medidas de las anotaciones por nombre (sin distinguir mayúsculas ni espacios de
 * más) y las ordena en el tiempo. El nombre que se muestra es el de la primera vez que se anotó.
 * Las series salen en el orden en que aparecieron.
 */
export function seriesDeMedidas(entradas: FichaEntrada[]): SerieMedida[] {
  const cronologicas = [...entradas].sort((a, b) => a.fecha_creacion.localeCompare(b.fecha_creacion));
  const series = new Map<string, Omit<SerieMedida, 'primero' | 'ultimo' | 'trazo'>>();
  for (const e of cronologicas) {
    for (const m of e.indicadores ?? []) {
      const valor = Number(m.valor);
      if (!Number.isFinite(valor)) continue;
      const clave = m.nombre.trim().toLowerCase().replace(/\s+/g, ' ');
      let s = series.get(clave);
      if (!s) { s = { nombre: m.nombre.trim(), unidad: m.unidad ?? null, puntos: [] }; series.set(clave, s); }
      s.puntos.push({ fecha: e.fecha_creacion, valor });
    }
  }
  return [...series.values()].map(s => ({
    ...s,
    primero: s.puntos[0].valor,
    ultimo: s.puntos[s.puntos.length - 1].valor,
    trazo: trazo(s.puntos.map(p => p.valor)),
  }));
}

function trazo(valores: number[]): string | null {
  if (valores.length < 2) return null;
  const min = Math.min(...valores);
  const max = Math.max(...valores);
  const rango = max - min || 1;
  const paso = ANCHO / (valores.length - 1);
  return valores
    .map((v, i) => {
      const x = i * paso;
      // Margen de 3 px arriba y abajo para que el trazo no se corte en el borde.
      const y = max === min ? ALTO / 2 : 3 + (1 - (v - min) / rango) * (ALTO - 6);
      return `${+x.toFixed(1)},${+y.toFixed(1)}`;
    })
    .join(' ');
}
