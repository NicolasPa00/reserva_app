import { Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

import { environment } from '../../../environments/environment';
import { AuthService } from './auth.service';

/** Prefijo de API = carpeta de la app en `escalapp.cloud/<app>`. */
type AppEscalapp = 'restaurante' | 'celulares' | 'reserva' | 'gym';

/** Esta app. Sus negocios los cambia el selector por dentro, sin salto. */
const ESTA_APP: AppEscalapp = 'reserva';

const APP_POR_MODULO: Readonly<Record<string, AppEscalapp>> = {
  RESTAURANTE: 'restaurante',
  CELULARES: 'celulares',
  RESERVA: 'reserva',
  GIMNASIO: 'gym',
};

/** Puertos de `ng serve` de cada app en desarrollo (CLAUDE.md, «Workspace layout»). */
const PUERTO_DEV: Readonly<Record<AppEscalapp, number>> = {
  restaurante: 6002,
  celulares: 4007,
  reserva: 4006,
  gym: 4004,
};

/** Un negocio del usuario que vive en OTRA app de EscalApp. */
export interface NegocioOtraApp {
  id_negocio: number;
  nombre: string;
  /** El oficio («Tecnología y videojuegos»), o el módulo si no tiene. */
  oficio: string;
  app: AppEscalapp;
}

interface FilaMisNegocios {
  id_negocio: number;
  nombre: string;
  modulo?: string | null;
  oficio?: string | null;
  estado?: string;
}

/** «TECNOLOGIA Y VIDEOJUEGOS» → «Tecnología y videojuegos» (solo la primera en mayúscula). */
function enFrase(texto: string | null | undefined): string {
  const t = (texto ?? '').trim().toLocaleLowerCase('es');
  return t ? t.charAt(0).toLocaleUpperCase('es') + t.slice(1) : '';
}

/**
 * El negocio de `GET /admin/mis-negocios` como negocio de OTRA app, o `null` si es de esta, está
 * inactivo o su módulo no tiene app. Lo usan el selector de la cabecera y la portada del panel
 * («Entrar» en otro negocio).
 */
export function negocioDeOtraApp(n: FilaMisNegocios): NegocioOtraApp | null {
  if (n.estado && n.estado !== 'A') return null;
  const app = APP_POR_MODULO[(n.modulo ?? '').trim().toUpperCase()];
  if (!app || app === ESTA_APP) return null;
  return { id_negocio: n.id_negocio, nombre: n.nombre, oficio: enFrase(n.oficio ?? n.modulo), app };
}

/**
 * La URL de otra app de EscalApp. En producción todas viven en el mismo dominio que el panel
 * (`escalapp.cloud/<app>`); en desarrollo, cada una en su puerto, salvo que el `environment.ts`
 * local traiga `appsUrl` (no se comitea).
 */
export function urlDeApp(app: AppEscalapp): string {
  const propias = (environment as { appsUrl?: Partial<Record<AppEscalapp, string>> }).appsUrl;
  if (propias?.[app]) return propias[app]!;
  if (environment.production) return `${environment.adminUrl}/${app}`;
  return `http://localhost:${PUERTO_DEV[app]}`;
}

/**
 * Los negocios del usuario que viven en OTRAS apps de EscalApp, y el salto a ellos sin volver a
 * escribir la clave (ADR-037, fase 1).
 *
 * El salto es el mismo viaje que hace el panel: `POST /<otra>/auth/generar-codigo` con el token
 * de esta sesión → `<otra app>/auth/callback?code=…` (código de un solo uso, 30 s).
 *
 * ⚠️ Hasta la fase 2 (librería `@escalapp/cuenta`) esta lógica está repetida en restaurante y
 * catálogo. Un cambio aquí se replica allá.
 */
@Injectable({ providedIn: 'root' })
export class OtrasAppsService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly platformId = inject(PLATFORM_ID);

  private readonly _negocios = signal<NegocioOtraApp[]>([]);
  private cargado = false;

  /** Negocios en otras apps. Vacío hasta que `cargar()` contesta, o si no hay ninguno. */
  readonly negocios = this._negocios.asReadonly();
  readonly hay = computed(() => this._negocios().length > 0);

  /** Una sola vez por sesión de página: la lista cambia muy rara vez. */
  cargar(): void {
    if (this.cargado || !isPlatformBrowser(this.platformId)) return;
    if (!this.auth.getAccessToken()) return;
    this.cargado = true;
    this.http
      .get<{
        data?: FilaMisNegocios[];
      }>(`${environment.apiUrl.replace(/\/reserva\/?$/, '')}/admin/mis-negocios`)
      .subscribe({
        next: (r) => {
          const otros = (r.data ?? [])
            .map(negocioDeOtraApp)
            .filter((n): n is NegocioOtraApp => n !== null);
          this._negocios.set(otros);
        },
        // Sin la lista, el selector sigue con los negocios de esta app: no es un error que mostrar.
        error: () => {
          this.cargado = false;
        },
      });
  }

  /** Salta al negocio en su app. Si no se puede pedir el código, cae al panel (que pide login). */
  async saltar(n: NegocioOtraApp): Promise<void> {
    if (!isPlatformBrowser(this.platformId)) return;
    const token = this.auth.getAccessToken();
    const raiz = environment.apiUrl.replace(/\/reserva\/?$/, '');
    if (token) {
      try {
        const res = await firstValueFrom(
          this.http.post<{ data?: { code?: string } }>(`${raiz}/${n.app}/auth/generar-codigo`, {
            token,
            id_negocio: n.id_negocio,
          }),
        );
        const code = res?.data?.code;
        if (code) {
          // `entrada=cambio`: es un cambio de negocio, no un inicio de sesión. Restaurante y catálogo
          // abren así su operación y no la portada de «Mi cuenta» del administrador (ADR-037).
          window.location.href =
            `${urlDeApp(n.app)}/auth/callback?code=${encodeURIComponent(code)}` +
            `&entrada=cambio`;
          return;
        }
      } catch {
        // Cae al panel, que tiene el Inicio con todos los negocios.
      }
    }
    await this.auth.irAlInicio();
  }
}
