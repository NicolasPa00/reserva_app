import { inject } from '@angular/core';
import { Router } from '@angular/router';

import type { VisibilidadCuenta } from '@escalapp/cuenta/secciones';

import { AuthService, misPagosEnConsola } from './auth.service';
import { OtrasAppsService, negocioDeOtraApp } from './otras-apps.service';

/** Lo mínimo de un negocio de `GET /admin/mis-negocios` (lo que manda la portada). */
export interface NegocioDePortada {
  id_negocio: number;
  nombre: string;
  modulo?: string | null;
  oficio?: string | null;
}

/**
 * ¿Reserva emite factura electrónica? Hoy NO (2026-12-16): el backend no tiene un origen de
 * facturación para reserva (`app_core/facturacion/origenes/` trae restaurante, celulares, manual,
 * soporte y escalapp) y el cobro de una cita no dispara ninguna emisión. Por eso el panel de
 * reserva no ofrece «Facturación», «Mi contador» ni «Portal contable»: los tres giran alrededor de
 * documentos electrónicos y de las ventas que el portal sabe leer, y esas solo las lee para
 * RESTAURANTE (`app_core/contador/empresasService.js`, `soportado`). Enseñarlos sería prometerle a
 * una barbería algo que la plataforma no le hace.
 *
 * El día que reserva facture, esto pasa a `true` y las tres secciones aparecen con la misma regla
 * del restaurante (Facturación al ADMINISTRADOR; Mi contador y Portal contable con
 * `portal_contador` en el plan).
 */
export const RESERVA_FACTURA_ELECTRONICA = false;

/**
 * Cómo se llama en citas el «entrar a operar» del panel (veredicto del juez de producto,
 * 2026-12-16: «operar» es jerga para un barbero). Largo para el botón de la portada y el menú
 * lateral; corto para la barra inferior del celular. Un negocio que solo aloja (hotel, guardería
 * de mascotas) no tiene agenda: va a su ocupación.
 *
 * PROVISIONAL en la app: cuando `@escalapp/cuenta` 0.6.0 traiga la etiqueta configurable del menú
 * del panel, se le pasa esto mismo.
 */
export function textosOperar(auth: AuthService): { largo: string; corto: string } {
  return auth.usaCitas()
    ? { largo: 'Ir a mi agenda', corto: 'Agenda' }
    : { largo: 'Ir a la ocupación', corto: 'Ocupación' };
}

/**
 * A dónde lleva «Ir a mi agenda»: la Agenda si el rol la ve (o la Ocupación de un alojamiento);
 * si no, la primera pantalla que su rol puede abrir.
 */
export function rutaOperar(auth: AuthService): string {
  const preferida = auth.usaCitas() ? '/agenda' : '/ocupacion';
  if (auth.canAccessRoute(preferida)) return preferida;
  return auth.getFirstAccessibleRoute() ?? '/sin-acceso';
}

/**
 * Los botones de la portada del panel (`@escalapp/cuenta`, ADR-037 F5): «Entrar a operar» y
 * «Entrar» en otro negocio. Corre en un contexto de inyección (la fábrica de la sesión de la
 * librería en `app.routes.ts`).
 *
 * - Operar: la primera pantalla que su rol puede ver (Dashboard, Agenda…).
 * - Otro negocio de ESTA app: se cambia por dentro, como el selector de la cabecera, y a operar.
 * - Otro negocio de OTRA app (restaurante, catálogo): el salto con código del selector
 *   (`OtrasAppsService.saltar`, que lleva `entrada=cambio`).
 * - Un negocio sin app propia: a la consola.
 */
export function accionesPortada(): {
  operar: () => void;
  textoOperar: () => string;
  entrarANegocio: (n: NegocioDePortada) => void;
} {
  const auth = inject(AuthService);
  const router = inject(Router);
  const otrasApps = inject(OtrasAppsService);

  const operar = () => {
    void router.navigateByUrl(rutaOperar(auth));
  };

  return {
    operar,
    textoOperar: () => textosOperar(auth).largo,
    entrarANegocio: (n) => {
      if (auth.negocios().some((x) => x.id_negocio === n.id_negocio)) {
        auth.setNegocioActivo(n.id_negocio);
        operar();
        return;
      }
      const otra = negocioDeOtraApp(n);
      if (otra) {
        void otrasApps.saltar(otra);
        return;
      }
      void auth.irAlInicio();
    },
  };
}

/**
 * Qué secciones del panel ve esta persona. Una sola regla para la sesión de la librería
 * (`app.routes.ts`) y para el menú lateral (`sidebar.ts`): si se separaran, el menú ofrecería una
 * sección que la pantalla cierra, o al revés.
 *
 * - Inicio: el ADMINISTRADOR. Es decisión de producto: `/admin/mis-negocios` también le
 *   devuelve el negocio a un profesional, pero la portada (plan, deuda) es del que paga.
 * - Mis pagos: el ADMINISTRADOR, salvo el super admin (no tiene mensualidades propias: la suya
 *   es la de la consola) y salvo el interruptor de emergencia `misPagosEnConsola`.
 * - Facturación, Mi contador y Portal contable: no, mientras reserva no facture
 *   (`RESERVA_FACTURA_ELECTRONICA`).
 * - Configuración (perfil y contraseña): todos; la librería la pone siempre.
 */
export function visibilidadCuenta(auth: AuthService): VisibilidadCuenta {
  const administra = auth.esAdministrador();
  return {
    administra,
    verPagos: administra && !auth.esSuperAdmin() && !misPagosEnConsola(),
    verFacturacion: RESERVA_FACTURA_ELECTRONICA && administra,
    verContador: false,
    verContable: false,
  };
}
