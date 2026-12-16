import { Injectable, Injector, computed, inject, signal, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { environment } from '../../../environments/environment';
import { esRolSuperAdmin } from '../../auth/auth-callback/destino-entrada';
import {
  ApiResponse, ClaveTermino, Funcion, ModoReserva, NegocioReserva, PERFIL_BASE, PerfilReserva,
  EstadoPlan, PermisoSubnivel, SesionReserva, TERMINOS_BASE,
} from '../models';

const TOKEN_KEY   = 'reserva_token';
const SESSION_KEY = 'reserva_session';
const NEGOCIO_KEY = 'reserva_negocio_activo';
/** Intervalo mínimo entre dos refrescos de sesión al navegar (ver `refrescarSesion`). */
const REFRESCO_MIN_MS = 5_000;

// Orden en que se busca una ruta de respaldo cuando la pedida no está permitida. Debe contener
// **todas** las rutas de módulo: una que falte aquí nunca podrá ser el destino de un usuario
// cuyo rol solo tenga acceso a ella.
const APP_ROUTE_PRIORITY = [
  '/dashboard', '/agenda', '/citas', '/ocupacion', '/estancias',
  '/clientes', '/mascotas', '/servicios', '/profesionales', '/horarios', '/recursos', '/unidades',
  '/productos', '/caja', '/informes', '/usuarios', '/configuracion',
];

/**
 * `/citas/no-show` → `citas_no_show`. Mismo criterio que el backend.
 *
 * El guion se normaliza igual que la barra: si no, `citas_no-show` nunca casaría con el
 * `citas_no_show` que consultan las vistas y la acción se vería siempre denegada.
 */
/** Vistas que solo existen para algunos oficios (ver `perfiles/definiciones.js`). */
const VISTAS_SOLO_DE_PERFIL = new Set(['/ocupacion', '/estancias', '/unidades', '/mascotas', '/recursos', '/productos']);
/** Todas las vistas que el perfil puede encender o apagar. Las demás no las toca. */
const VISTAS_DE_PERFIL = new Set([
  ...VISTAS_SOLO_DE_PERFIL,
  '/dashboard', '/agenda', '/citas', '/clientes', '/servicios', '/profesionales', '/horarios',
  '/caja', '/usuarios', '/informes', '/configuracion',
]);

function normalizeCodigoAccion(raw: string): string {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/^\/+/, '')
    .replace(/[/-]/g, '_');
}

function normalizeRoute(rawPath: string): string {
  if (!rawPath) return '/';
  const noQuery = rawPath.split('?')[0]?.split('#')[0]?.trim() ?? '';
  if (!noQuery) return '/';
  const withSlash = noQuery.startsWith('/') ? noQuery : `/${noQuery}`;
  return withSlash.replace(/\/+/g, '/').replace(/\/+$/, '') || '/';
}

/** `id_usuario` del cuerpo de un JWT, sin validar la firma (solo compara personas). */
function idUsuarioDelToken(token: string): number | null {
  try {
    const cuerpo = token.split('.')[1];
    if (!cuerpo) return null;
    // base64url → base64, y el relleno que `atob` exige.
    const base64 = cuerpo.replace(/-/g, '+').replace(/_/g, '/');
    const relleno = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const id = JSON.parse(atob(relleno))?.id_usuario;
    return typeof id === 'number' ? id : null;
  } catch {
    return null;
  }
}

/**
 * Interruptor de emergencia (ADR-037 F3): con `misPagosEnConsola: true` en el environment, «Mis
 * pagos» vuelve a la de la consola (`/admin/mis-pagos`) en vez de la del panel de esta app. Se
 * activa recompilando, sin bajar la versión de la librería.
 */
export function misPagosEnConsola(): boolean {
  return (environment as { misPagosEnConsola?: boolean }).misPagosEnConsola === true;
}

/** ¿Algún rol con «ADMIN» en el nombre? (ADMINISTRADOR del negocio, o super admin). */
export function tieneRolAdmin(roles: readonly { descripcion?: string | null }[]): boolean {
  return roles.some(r => /ADMIN/i.test(String(r.descripcion ?? '')));
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly http = inject(HttpClient);
  // El Router se pide al usarlo: los guardias del router inyectan este servicio, y pedirlo aquí
  // arriba haría una dependencia circular.
  private readonly injector = inject(Injector);

  readonly session = signal<SesionReserva | null>(null);
  private readonly _negocioIdx = signal<number>(0);

  readonly isAuthenticated = computed(() => this.session() !== null);

  /**
   * ¿El negocio **activo** tiene plan vigente?
   *
   * Se lee del negocio seleccionado, no de la bandera suelta de la raíz de la sesión: con un
   * usuario multi-negocio esa bandera se quedaba con el plan del primero y no cambiaba al
   * alternar de inquilino. La raíz queda como respaldo para sesiones viejas guardadas en
   * `localStorage` antes de que el backend enviara el dato por negocio.
   */
  readonly planActivo = computed(() =>
    this.negocio()?.plan_activo ?? this.session()?.plan_activo ?? false,
  );
  /** Detalle del plan del negocio activo: vencimiento y días de gracia. */
  readonly plan = computed<EstadoPlan | null>(
    () => this.negocio()?.plan ?? this.session()?.plan ?? null,
  );

  /**
   * El plan venció pero el negocio sigue operando dentro de los días de gracia.
   * Es la condición del aviso «tienes N días para pagar».
   */
  readonly planEnGracia = computed(() => this.plan()?.en_gracia === true);

  /** Días que quedan de gracia (0 si no aplica). */
  readonly diasGraciaPlan = computed(() => this.plan()?.dias_gracia_restantes ?? 0);

  readonly usuario   = computed(() => this.session()?.usuario ?? null);
  readonly negocios  = computed(() => this.session()?.negocios ?? []);
  readonly negocio   = computed<NegocioReserva | null>(() => {
    const s = this.session();
    if (!s?.negocios?.length) return null;
    return s.negocios[this._negocioIdx()] ?? s.negocios[0];
  });
  /** La ficha de agenda de quien inició sesión, en el negocio activo. `null` si no atiende citas. */
  readonly miProfesionalId = computed(() => this.negocio()?.mi_profesional?.id_profesional ?? null);
  readonly rolPrincipal = computed(() => {
    const s = this.session();
    if (!s) return '';
    if (s.roles_globales?.length > 0) return s.roles_globales[0].descripcion;
    // El del negocio ABIERTO: el de la raíz de la sesión es el del primero de la lista.
    const delActivo = this.negocio()?.roles ?? [];
    if (delActivo.length > 0) return delActivo[0].descripcion;
    if (s.roles?.length > 0) return s.roles[0].descripcion;
    return 'Usuario';
  });

  /** El rol para pintar, en tipo oración: «ADMINISTRADOR» → «Administrador». */
  readonly rolVisible = computed(() => {
    const t = (this.rolPrincipal() ?? '').trim().toLocaleLowerCase('es');
    return t ? t.charAt(0).toLocaleUpperCase('es') + t.slice(1) : '';
  });
  readonly permisosVistaActivos = computed(() => this.negocio()?.permisos_vista ?? []);

  /**
   * ¿Es CONTADOR de alguno de sus negocios y no administra el abierto? Reserva no tiene Portal
   * contable (no factura): su portal sigue en la consola (`/admin/contador`).
   */
  readonly esContador = computed(
    () =>
      !this.esAdministrador() &&
      this.negocios().some(n => (n.roles ?? []).some(r => /CONTADOR/i.test(String(r.descripcion ?? '')))),
  );

  /** Al portal del contador de la consola, con la sesión (código de un solo uso). */
  irAlPortalContador(): Promise<void> {
    return this.irAlInicio('/admin/contador');
  }

  /** ¿Super admin de EscalApp? (rol global). Entra desde la consola y paga allí, no aquí. */
  readonly esSuperAdmin = computed(() => esRolSuperAdmin(this.session()?.roles_globales ?? []));

  /**
   * ¿Quien entra administra el negocio abierto? ADMINISTRADOR de ese negocio, o super admin. Decide
   * quién tiene panel administrativo (Inicio, Mis pagos: ADR-037 F5) y quién ve el aviso del plan:
   * el profesional y el cajero no pagan la mensualidad.
   *
   * Se miran los roles del NEGOCIO ABIERTO, no los de la raíz de la sesión: esos son los del
   * primero de la lista, y quien administra un negocio y atiende en otro vería el panel del que no
   * administra.
   */
  readonly esAdministrador = computed(() => {
    const s = this.session();
    if (!s) return false;
    return tieneRolAdmin([...(s.roles_globales ?? []), ...(this.negocio()?.roles ?? [])]);
  });

  /**
   * Perfil del rubro del negocio activo: qué funciones usa, cómo se llaman las cosas y qué
   * vistas tiene. Sin perfil en la sesión (sesiones guardadas antes de que existiera, o una
   * barbería) es el perfil BASE: la app de siempre. Ver `admin_ws/docs/perfiles-de-reserva.md`.
   */
  readonly perfil = computed<PerfilReserva>(() => {
    const p = this.negocio()?.perfil;
    if (!p) return PERFIL_BASE;
    return { ...PERFIL_BASE, ...p, terminos: { ...TERMINOS_BASE, ...(p.terminos ?? {}) } };
  });
  readonly funciones = computed(() => new Set<Funcion>(this.perfil().funciones));
  readonly terminos = computed(() => this.perfil().terminos);
  readonly usaCitas = computed(() => this.perfil().modos.includes('CITA'));
  readonly usaEstancias = computed(() => this.perfil().modos.includes('ESTANCIA'));

  /** ¿Tiene el negocio encendida esta función de su perfil? */
  tieneFuncion(f: Funcion): boolean {
    return this.funciones().has(f);
  }

  tieneModo(m: ModoReserva): boolean {
    return this.perfil().modos.includes(m);
  }

  /** Cómo llama este negocio a una cosa: «Estilista», «Sesión», «Huésped»… */
  termino(clave: ClaveTermino, minuscula = false): string {
    const t = this.terminos()[clave] ?? TERMINOS_BASE[clave];
    return minuscula ? t.toLocaleLowerCase('es-CO') : t;
  }

  readonly permisosSubnivelActivos = computed<PermisoSubnivel[]>(() => {
    const delNegocio = this.negocio()?.permisos_subnivel;
    if (delNegocio?.length) return delNegocio;
    return this.session()?.permisos_subnivel ?? [];
  });

  /**
   * ¿Tiene el usuario concedida una acción concreta? (`'citas_cancelar'`, `'caja_cerrar'`…)
   *
   * Las vistas la usan para esconder o deshabilitar el control. **No es la seguridad**: el
   * backend vuelve a comprobarlo en las rutas que mueven dinero o cierran algo, porque ocultar
   * un botón no impide llamar a la API. Aquí solo se evita ofrecer lo que se va a rechazar.
   *
   * Con `permisos_cargados !== true` devuelve `true`: una sesión antigua guardada en
   * `localStorage`, de antes de que existieran estos permisos, no debe dejar la app sin botones
   * hasta que el usuario vuelva a entrar.
   */
  puedeAccion(codigo: string): boolean {
    const session = this.session();
    if (!session) return false;
    if (session.permisos_cargados !== true) return true;

    const buscado = normalizeCodigoAccion(codigo);
    if (!buscado) return false;
    return this.permisosSubnivelActivos()
      .some(p => p.puede_ver && normalizeCodigoAccion(p.codigo) === buscado);
  }

  constructor() {
    if (isPlatformBrowser(this.platformId)) this.restoreSession();
  }

  setNegocioActivo(idNegocio: number): void {
    const idx = this.negocios().findIndex(n => n.id_negocio === idNegocio);
    if (idx >= 0) {
      this._negocioIdx.set(idx);
      if (isPlatformBrowser(this.platformId)) {
        localStorage.setItem(NEGOCIO_KEY, String(idNegocio));
      }
    }
  }

  /**
   * Parchea el negocio activo dentro de la sesión y lo persiste.
   *
   * Lo usa Configuración al cambiar el logo o los colores: sin esto el cambio se vería solo
   * hasta recargar, porque `authGuard` vuelve a aplicar el tema desde la sesión guardada en
   * `localStorage`, que seguiría teniendo los valores anteriores.
   */
  actualizarNegocioActivo(parche: Partial<NegocioReserva>): void {
    const actual = this.negocio();
    if (!actual) return;

    this.session.update(s => {
      if (!s) return s;
      const negocios = s.negocios.map(n =>
        n.id_negocio === actual.id_negocio ? { ...n, ...parche } : n,
      );
      const siguiente: SesionReserva = {
        ...s,
        negocios,
        negocio: s.negocio?.id_negocio === actual.id_negocio
          ? { ...s.negocio, ...parche }
          : s.negocio,
      };
      if (isPlatformBrowser(this.platformId)) {
        localStorage.setItem(SESSION_KEY, JSON.stringify(siguiente));
      }
      return siguiente;
    });
  }

  getAccessToken(): string | null {
    if (!isPlatformBrowser(this.platformId)) return null;
    return localStorage.getItem(TOKEN_KEY);
  }

  async validateAndSetToken(token: string): Promise<boolean> {
    try {
      const res = await firstValueFrom(
        this.http.post<ApiResponse<SesionReserva>>(
          `${environment.apiUrl}/auth/verificar-token`, { token },
        ),
      );
      if (res?.success && res.data) {
        this.setSession(token, res.data);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  /**
   * Vuelve a pedir la sesión al backend para recoger cambios de permisos, plan o perfil sin
   * obligar a cerrar sesión: el backend los recalcula desde la BD en cada `verificar-token`.
   *
   * Se llama al recargar y al cambiar de vista. Por eso:
   * - comparte la petición en curso y no repite antes de `REFRESCO_MIN_MS` (salvo `forzar`);
   * - conserva el negocio activo: la respuesta trae `negocio = negocios[0]` y `setSession` lo
   *   tomaría por una elección explícita, saltando de inquilino a un usuario multi-negocio;
   * - un fallo de red no toca nada; solo un 401/403 dice que la sesión ya no vale.
   */
  refrescarSesion(forzar = false): Promise<'ok' | 'rechazada' | 'error'> {
    if (this.refrescoEnCurso) return this.refrescoEnCurso;
    if (!forzar && Date.now() - this.ultimoRefresco < REFRESCO_MIN_MS) {
      return Promise.resolve('ok');
    }
    const token = this.getAccessToken();
    if (!token) return Promise.resolve('rechazada');

    this.refrescoEnCurso = (async () => {
      try {
        const res = await firstValueFrom(
          this.http.post<ApiResponse<SesionReserva>>(
            `${environment.apiUrl}/auth/verificar-token`, { token },
          ),
        );
        if (!res?.success || !res.data) return 'error' as const;
        // Otro flujo pudo cerrar o cambiar la sesión mientras volvía la respuesta.
        if (this.getAccessToken() !== token) return 'error' as const;

        const idActivo = this.negocio()?.id_negocio ?? null;
        const conservado = idActivo !== null
          ? res.data.negocios?.find(n => n.id_negocio === idActivo) ?? null
          : null;
        this.setSession(token, { ...res.data, negocio: conservado ?? res.data.negocio });
        this.ultimoRefresco = Date.now();
        return 'ok' as const;
      } catch (err: unknown) {
        const status = (err as { status?: number })?.status;
        return status === 401 || status === 403 ? 'rechazada' as const : 'error' as const;
      } finally {
        this.refrescoEnCurso = null;
      }
    })();
    return this.refrescoEnCurso;
  }

  private refrescoEnCurso: Promise<'ok' | 'rechazada' | 'error'> | null = null;
  private ultimoRefresco = 0;

  async canjearCodigo(code: string): Promise<boolean> {
    try {
      const res = await firstValueFrom(
        this.http.post<ApiResponse<SesionReserva & { token: string }>>(
          `${environment.apiUrl}/auth/canjear-codigo`, { code },
        ),
      );
      if (res?.success && res.data?.token) {
        const { token, ...sessionData } = res.data;
        const sesion = sessionData as SesionReserva;
        this.setSession(token, sesion);

        // El código de un solo uso lleva dentro el negocio que el usuario pulsó en la consola
        // de administración, y el backend lo devuelve resuelto en `negocio`. Sin esta línea se
        // ignoraba: la sesión se quedaba con `negocios[0]`, así que entrar a «Barbería Don
        // Nico» abría el primero de la lista —«Salón Demo EscalApp»— y con él su plan, sus
        // permisos y sus datos. Elegir un negocio y trabajar sobre otro es de las peores cosas
        // que puede hacer una app multi-inquilino.
        const elegido = sesion.negocio?.id_negocio;
        if (elegido != null) this.setNegocioActivo(elegido);

        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  /**
   * Vuelve al panel central (admin_app) sin cerrar sesión.
   *
   * Es el viaje de vuelta de `entrarAlNegocio()` del dashboard del admin: cada app vive en su
   * propio origen, así que el token que hay aquí no se ve desde allí. Se cambia por un código
   * de un solo uso (TTL 30 s) que el admin canjea en `/auth/callback` por la misma sesión.
   *
   * Si el código no sale, se va igual al panel: allí decidirá si ya tiene sesión propia o pide
   * login. Quedarse en la app sin decir nada sería peor.
   */
  async irAlInicio(destino = '/admin/dashboard'): Promise<void> {
    if (!isPlatformBrowser(this.platformId)) return;
    const adminUrl = environment.adminUrl;
    const token = this.getAccessToken();

    if (token) {
      try {
        const res = await firstValueFrom(
          this.http.post<ApiResponse<{ code: string }>>(
            `${environment.apiUrl}/auth/generar-codigo`, { token },
          ),
        );
        const code = res?.data?.code;
        if (code) {
          // `destino` entra directo a la pantalla pedida («Mis pagos»).
          window.location.href =
            `${adminUrl}/auth/callback?code=${encodeURIComponent(code)}` +
            `&destino=${encodeURIComponent(destino)}`;
          return;
        }
      } catch {
        // Sin código se entra al panel a pelo; si no tiene sesión propia, pedirá login.
      }
    }

    window.location.href = `${adminUrl}${destino}`;
  }

  /**
   * «Mis pagos» con el negocio abierto marcado. Desde ADR-037 F5 vive DENTRO de esta app
   * (`/cuenta/pagos`, librería `@escalapp/cuenta`); con el interruptor `misPagosEnConsola` vuelve a
   * la de la consola por el código de vuelta. Es la única puerta de todos los «ver mi plan».
   */
  async irAMisPagos(): Promise<void> {
    const id = this.negocio()?.id_negocio;
    // El super admin no tiene mensualidades propias: su «Mis pagos» es la de la consola.
    if (misPagosEnConsola() || this.esSuperAdmin()) {
      await this.irAlInicio(id ? `/admin/mis-pagos?negocio=${id}` : '/admin/mis-pagos');
      return;
    }
    await this.injector
      .get(Router)
      .navigate(['/cuenta/pagos'], { queryParams: id ? { negocio: id } : {} });
  }

  /**
   * Guarda el token nuevo que devuelve `POST /admin/auth/change-password` (panel → Configuración).
   * El viejo sigue valiendo hasta vencer; el nuevo alarga la sesión desde el cambio. Solo se acepta
   * un token de la MISMA persona: uno ajeno dejaría la sesión guardada de uno con el token de otro.
   */
  reemplazarToken(token: string): boolean {
    if (!isPlatformBrowser(this.platformId)) return false;
    const actual = localStorage.getItem(TOKEN_KEY);
    const idNuevo = idUsuarioDelToken(token);
    if (!actual || idNuevo === null || idUsuarioDelToken(actual) !== idNuevo) return false;
    localStorage.setItem(TOKEN_KEY, token);
    return true;
  }

  /** Refleja el nombre que la persona editó en el panel → Configuración, sin volver a entrar. */
  actualizarNombreUsuario(
    primerNombre: string,
    primerApellido: string,
    nombreCompleto: string,
  ): void {
    const actual = this.session();
    if (!actual?.usuario) return;
    const siguiente: SesionReserva = {
      ...actual,
      usuario: {
        ...actual.usuario,
        primer_nombre: primerNombre,
        primer_apellido: primerApellido,
        nombre_completo: nombreCompleto.trim() || `${primerNombre} ${primerApellido}`.trim(),
      },
    };
    this.session.set(siguiente);
    if (!isPlatformBrowser(this.platformId)) return;
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify(siguiente));
    } catch {
      // Sin almacenamiento se ve bien hasta recargar.
    }
  }

  logout(): void {
    this.clearSession();
    if (isPlatformBrowser(this.platformId)) {
      window.location.href = `${environment.adminUrl}/auth/login`;
    }
  }

  canAccessRoute(routePath: string): boolean {
    const session = this.session();
    if (!session) return false;
    if (!this.perfilUsaRuta(routePath)) return false;
    if (session.permisos_cargados !== true) return true;

    const allowed = new Set(
      this.permisosVistaActivos().filter(p => p.puede_ver).map(p => normalizeRoute(p.url)),
    );
    if (allowed.size === 0) return false;
    const target = normalizeRoute(routePath);

    for (const a of allowed) {
      if (a === target) return true;
      if (a.startsWith(`${target}/`)) return true;
      if (target.startsWith(`${a}/`)) return true;
    }
    return false;
  }

  /**
   * ¿El perfil del negocio usa esta vista? El backend ya las quita de los permisos, pero una
   * sesión guardada antes de los perfiles no trae permisos por vista y dejaría pasar todo: sin
   * este filtro, una barbería vería «Habitaciones» en el menú.
   */
  private perfilUsaRuta(routePath: string): boolean {
    const raiz = normalizeRoute(routePath).split('/').slice(0, 2).join('/');
    const perfil = this.perfil();
    if (perfil.vistas.length > 0) {
      return !VISTAS_DE_PERFIL.has(raiz) || perfil.vistas.includes(raiz);
    }
    // Sin lista de vistas (perfil BASE de respaldo): las de siempre sí, las de otros oficios no.
    return !VISTAS_SOLO_DE_PERFIL.has(raiz);
  }

  getFirstAccessibleRoute(): string | null {
    for (const r of APP_ROUTE_PRIORITY) if (this.canAccessRoute(r)) return r;
    return null;
  }

  // ── Internos ──
  private restoreSession(): void {
    const token = localStorage.getItem(TOKEN_KEY);
    const raw   = localStorage.getItem(SESSION_KEY);
    if (!token || !raw) return;
    try {
      const parsed = JSON.parse(raw) as SesionReserva;
      if (!parsed?.usuario) { this.clearSession(); return; }
      this.session.set(parsed);
      const saved = localStorage.getItem(NEGOCIO_KEY);
      if (saved && parsed.negocios) {
        const idx = parsed.negocios.findIndex(n => n.id_negocio === Number(saved));
        if (idx >= 0) this._negocioIdx.set(idx);
      }
    } catch {
      this.clearSession();
    }
  }

  /**
   * Manda el negocio que eligió el backend, no el que quedó guardado de la vez anterior.
   *
   * `data.negocio` viene de canjear el código SSO: el admin dice a qué negocio se entra y el
   * backend lo resuelve. Preferir aquí el `localStorage` invertía esa decisión — se pulsaba
   * «Barbería Don Nico» y se aterrizaba en el negocio de la visita pasada. El valor guardado
   * sigue sirviendo, pero solo como respaldo para cuando no hay elección explícita (recargar la
   * app directamente, sin pasar por el admin).
   */
  private setSession(token: string, data: SesionReserva): void {
    this.session.set(data);

    const elegido = data.negocio?.id_negocio ?? null;
    const idxElegido = elegido !== null
      ? (data.negocios?.findIndex(n => n.id_negocio === elegido) ?? -1)
      : -1;

    if (idxElegido >= 0) this._negocioIdx.set(idxElegido);

    if (isPlatformBrowser(this.platformId)) {
      localStorage.setItem(TOKEN_KEY, token);
      localStorage.setItem(SESSION_KEY, JSON.stringify(data));

      if (idxElegido >= 0) {
        localStorage.setItem(NEGOCIO_KEY, String(elegido));
      } else {
        const saved = localStorage.getItem(NEGOCIO_KEY);
        const idx = saved
          ? (data.negocios?.findIndex(n => n.id_negocio === Number(saved)) ?? -1)
          : -1;
        if (idx >= 0) this._negocioIdx.set(idx);
      }
    }
  }

  private clearSession(): void {
    this.session.set(null);
    this._negocioIdx.set(0);
    if (isPlatformBrowser(this.platformId)) {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(SESSION_KEY);
      localStorage.removeItem(NEGOCIO_KEY);
    }
  }
}
