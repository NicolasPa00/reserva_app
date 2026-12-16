/**
 * A dónde lleva el callback tras canjear el código (ADR-037, decisión del dueño del 2026-12-11; en
 * reserva desde la F5). Función pura: la prueba `destino-entrada.spec.ts` y la usa
 * `AuthCallbackComponent`.
 *
 *   `?destino=/ruta` interna ────────► esa ruta (un enlace de correo, la vuelta de un pago…)
 *   `?entrada=cambio` ───────────────► la operación (cambió de negocio desde un selector)
 *   super admin ─────────────────────► la operación (no cambia)
 *   ADMINISTRADOR del negocio ───────► /cuenta, la portada del panel administrativo
 *   el resto (profesional, cajero…) ─► la operación
 *
 * «La operación» es `/dashboard`: sus guardias llevan a cada rol a su primera pantalla (Agenda,
 * Caja…). A diferencia del restaurante, reserva no tiene un Inicio «¿Qué quieres hacer?» para
 * quien no administra: entra a operar, como siempre.
 *
 * Es la misma regla que `restaurante_app/src/app/features/auth-callback/destino-entrada.ts`, sin el
 * contador (reserva no tiene Portal contable) ni la app de Android. Si cambia allá, se revisa aquí:
 * candidata a pasar a `@escalapp/cuenta`.
 */

/** La portada del administrador: el panel → Inicio. */
export const RUTA_PORTADA = '/cuenta';

/** La operación de siempre. */
export const RUTA_OPERACION = '/dashboard';

/** Valor de `?entrada=` cuando el salto viene de un selector de negocio, no del inicio de sesión. */
export const ENTRADA_CAMBIO = 'cambio';

export interface DatosEntrada {
  /** `?destino=` tal como llegó. */
  destino: string | null;
  /** `?entrada=` tal como llegó. */
  entrada: string | null;
  /** ¿Tiene el rol ADMINISTRADOR en el negocio que abrió? */
  administraElNegocio: boolean;
  esSuperAdmin: boolean;
}

/**
 * ¿Es una ruta interna segura? Solo `/algo` de esta app (con consulta, si trae): nada de
 * `//otro-sitio`, `/\otro-sitio`, esquemas ni espacios, que harían del callback un redirector
 * abierto. Los guardias de la ruta siguen decidiendo si la persona puede verla.
 */
export function rutaInternaSegura(destino: string | null | undefined): string | null {
  const d = (destino ?? '').trim();
  return /^\/(?![/\\])[^\\\s]*$/.test(d) ? d : null;
}

export function destinoTrasEntrar(datos: DatosEntrada): string {
  const pedido = rutaInternaSegura(datos.destino);
  if (pedido) return pedido;
  if (datos.esSuperAdmin) return RUTA_OPERACION;
  if (!datos.administraElNegocio) return RUTA_OPERACION;
  if (datos.entrada === ENTRADA_CAMBIO) return RUTA_OPERACION;
  return RUTA_PORTADA;
}

/** ¿Algún rol con «ADMIN» en el nombre, sin ser super admin? (ADMINISTRADOR del negocio). */
export function esRolAdministrador(roles: readonly { descripcion?: string | null }[]): boolean {
  return roles.some((r) => {
    const d = String(r.descripcion ?? '').toUpperCase();
    return d.includes('ADMIN') && !d.includes('SUPER');
  });
}

/** ¿Algún rol global de super admin? */
export function esRolSuperAdmin(roles: readonly { descripcion?: string | null }[]): boolean {
  return roles.some((r) => /SUPER/i.test(String(r.descripcion ?? '')));
}
