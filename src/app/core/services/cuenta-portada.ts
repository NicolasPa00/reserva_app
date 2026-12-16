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
  entrarANegocio: (n: NegocioDePortada) => void;
} {
  const auth = inject(AuthService);
  const router = inject(Router);
  const otrasApps = inject(OtrasAppsService);

  const operar = () => {
    void router.navigateByUrl(auth.getFirstAccessibleRoute() ?? '/sin-acceso');
  };

  return {
    operar,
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
 * - Inicio: el ADMINISTRADOR (a los demás el backend no les devuelve negocios).
 * - Mis pagos: el ADMINISTRADOR, salvo con el interruptor de emergencia `misPagosEnConsola`.
 * - Facturación, Mi contador y Portal contable: no, mientras reserva no facture
 *   (`RESERVA_FACTURA_ELECTRONICA`).
 * - Configuración (perfil y contraseña): todos; la librería la pone siempre.
 */
export function visibilidadCuenta(auth: AuthService): VisibilidadCuenta {
  const administra = auth.esAdministrador();
  return {
    administra,
    verPagos: administra && !misPagosEnConsola(),
    verFacturacion: RESERVA_FACTURA_ELECTRONICA && administra,
    verContador: false,
    verContable: false,
  };
}
