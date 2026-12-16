import {
  ChangeDetectionStrategy, Component, OnDestroy, PLATFORM_ID, computed, effect, inject, signal,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { LucideAngularModule } from 'lucide-angular';

import { SidebarComponent } from './sidebar/sidebar';
import { ToastHostComponent } from './toast-host/toast-host';
import { PlanAvisoComponent } from './plan-aviso';
import { SelectorNegocioComponent } from './selector-negocio';
import { esUrlDelPanel } from '../core/guards/auth.guard';
import { AuthService } from '../core/services/auth.service';
import { esRolSuperAdmin } from '../auth/auth-callback/destino-entrada';
import { FaviconService } from '../core/services/favicon.service';
import { ManifestNegocioService } from '../core/services/manifest-negocio.service';
import { ReservaApiService } from '../core/services/reserva-api.service';
import { environment } from '../../environments/environment';

/** Por debajo de esto la barra lateral arranca plegada; por encima, desplegada. */
const ANCHO_ESCRITORIO = 1024;

@Component({
  selector: 'reserva-layout',
  standalone: true,
  imports: [
    RouterOutlet,
    RouterLink,
    SidebarComponent,
    ToastHostComponent,
    PlanAvisoComponent,
    SelectorNegocioComponent,
    LucideAngularModule,
  ],
  template: `
    <div class="layout">
      <reserva-sidebar [colapsado]="colapsado()" />
      <div class="layout__main">
        <header class="topbar">
          <button type="button" class="topbar__menu" (click)="alternarMenu()"
                  [attr.aria-expanded]="!colapsado()"
                  [title]="colapsado() ? 'Desplegar el menú' : 'Plegar el menú'"
                  aria-label="Menú">
            <lucide-icon name="menu" [size]="20" />
          </button>

          <!--
            Identidad del negocio. Solo se ve en móvil: ahí no hay barra lateral que la muestre
            y la cabecera quedaba con un avatar suelto y nada más. En escritorio la barra ya lo
            dice y repetirlo sería ruido.
          -->
          <div class="topbar__negocio">
            <strong>{{ auth.negocio()?.nombre || 'Reservas' }}</strong>
            <span>{{ auth.rolPrincipal() }}</span>
          </div>

          <div class="topbar__right">
            <!-- ADR-037 F1: cambiar de negocio, saltar a los de otras apps y «Mis pagos». -->
            <reserva-selector-negocio />
            <!--
              La casita (ADR-037 F5): de la operación al panel administrativo DENTRO de esta app
              (/cuenta/inicio), como en el restaurante. En el panel no sale: allí el menú ya tiene
              Inicio. El super admin entra desde la consola y su casita lo devuelve allí (pide un
              código de un solo uso: la consola no ve el localStorage de esta app).
            -->
            @if (esSuperAdmin()) {
              <button type="button" class="topbar__home" (click)="irAlInicio()"
                      title="Ir a la consola" aria-label="Ir a la consola">
                <lucide-icon name="house" [size]="20" />
              </button>
            } @else if (casitaAlPanel()) {
              <a class="topbar__home topbar__home--panel" routerLink="/cuenta/inicio"
                 title="Panel administrativo" aria-label="Panel administrativo">
                <lucide-icon name="house" [size]="20" />
                <!-- El rótulo, solo donde cabe (≥1024 px): sin él la casita no decía a dónde lleva. -->
                <span class="topbar__home-texto" aria-hidden="true">Panel</span>
              </a>
            }

            <!--
              Ayuda de ESTA pantalla. Abre en otra pestaña para no perder el trabajo en curso, y
              apunta a /ayuda/ir, que es quien sabe traducir la ruta actual al módulo de ayuda
              (el mapeo vive en la base y lo edita el panel, no cada frontend).
            -->
            @if (ayudaHabilitada) {
              <button type="button" class="topbar__home" (click)="abrirAyuda()"
                      title="Ayuda de esta pantalla" aria-label="Ayuda de esta pantalla">
                <lucide-icon name="circle-help" [size]="20" />
              </button>
            }

            @if (auth.usuario(); as u) {
              <!-- Mi cuenta: perfil y contraseña de quien entró (panel → Configuración), para todos. -->
              <a class="user-chip" routerLink="/cuenta/configuracion"
                 [attr.aria-label]="u.nombre_completo + '. Mi cuenta: perfil y contraseña'"
                 title="Mi cuenta: perfil y contraseña">
                <span class="user-chip__avatar" aria-hidden="true">{{ initials() }}</span>
                <span class="user-chip__name">{{ u.nombre_completo }}</span>
              </a>
            }
          </div>
        </header>
        <reserva-plan-aviso />
        <main class="layout__content">
          <router-outlet />
        </main>
      </div>
    </div>
    <reserva-toast-host />
  `,
  styles: [`
    .layout { display: flex; min-height: 100vh; background: var(--color-bg); }
    .layout__main { flex: 1; min-width: 0; display: flex; flex-direction: column; }
    .layout__content { flex: 1; min-width: 0; overflow-y: auto; }

    .topbar {
      display: flex; align-items: center; justify-content: space-between; gap: 1rem;
      height: 64px; padding: 0 1.5rem;
      background: var(--color-surface);
      border-bottom: 1px solid var(--color-border);
      flex-shrink: 0;
    }
    .topbar__right { display: flex; align-items: center; gap: .5rem; min-width: 0; margin-left: auto; }

    /* Solo en móvil; en escritorio lo dice la barra lateral. */
    .topbar__negocio { display: none; }
    .topbar__negocio strong {
      display: block; font-size: .92rem; line-height: 1.2;
      color: var(--color-text-primary);
      overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    }
    .topbar__negocio span {
      display: block; font-size: .7rem; line-height: 1.2;
      color: var(--color-text-muted);
      overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    }

    /* Hamburguesa: pliega y despliega la barra lateral en escritorio y tablet. */
    .topbar__menu {
      display: flex; align-items: center; justify-content: center;
      width: 38px; height: 38px; flex-shrink: 0;
      border: 1px solid var(--color-border); border-radius: var(--radius-md);
      background: transparent; color: var(--color-text-secondary); cursor: pointer;
      transition: border-color var(--transition-fast), color var(--transition-fast),
                  background var(--transition-fast);
    }
    .topbar__menu:hover {
      border-color: var(--color-primary); color: var(--color-primary);
      background: color-mix(in srgb, var(--color-primary) 7%, transparent);
    }
    .topbar__menu lucide-icon { display: flex; line-height: 0; }

    /* Inicio: mismo tamaño y trato que la hamburguesa, al otro lado de la cabecera. */
    .topbar__home {
      display: flex; align-items: center; justify-content: center;
      width: 38px; height: 38px; flex-shrink: 0;
      border: 1px solid var(--color-border); border-radius: var(--radius-md);
      background: transparent; color: var(--color-text-secondary); cursor: pointer;
      transition: border-color var(--transition-fast), color var(--transition-fast),
                  background var(--transition-fast);
    }
    .topbar__home:hover {
      border-color: var(--color-primary); color: var(--color-primary);
      background: color-mix(in srgb, var(--color-primary) 7%, transparent);
    }
    .topbar__home lucide-icon { display: flex; line-height: 0; }
    .topbar__home--panel { text-decoration: none; }
    .topbar__home-texto { display: none; }
    @media (min-width: 1024px) {
      .topbar__home--panel { width: auto; gap: .4rem; padding: 0 .75rem 0 .6rem; }
      .topbar__home-texto {
        display: inline; font-size: var(--font-size-sm); font-weight: 600;
      }
    }

    /* Identidad del usuario (paridad con el admin) */
    .user-chip {
      display: inline-flex; align-items: center; gap: .5rem;
      height: 40px; padding: 0 .5rem 0 6px;
      border: 1px solid var(--color-border);
      border-radius: var(--radius-full);
      background: var(--color-surface);
      max-width: 220px;
      text-decoration: none;
      transition: border-color var(--transition-fast);
    }
    .user-chip:hover { border-color: var(--color-primary); }
    .user-chip:focus-visible, .topbar__home:focus-visible {
      outline: none; box-shadow: var(--focus-ring);
    }
    .user-chip__avatar {
      display: inline-flex; align-items: center; justify-content: center;
      width: 30px; height: 30px; flex-shrink: 0;
      border-radius: var(--radius-full);
      background: var(--color-primary); color: var(--color-on-primary);
      font-size: .75rem; font-weight: 700; letter-spacing: .02em;
    }
    .user-chip__name {
      overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
      max-width: 130px; font-size: .875rem; font-weight: 600;
      color: var(--color-text-primary);
    }

    /*
      Móvil: no hay barra lateral que plegar, así que la hamburguesa sobra —el menú vive abajo—.
      El contenido reserva la altura de esa barra para que su último bloque no quede debajo.
    */
    @media (max-width: 767px) {
      .topbar { padding: 0 1rem; gap: .75rem; }
      .topbar__menu { display: none; }
      .topbar__negocio { display: block; min-width: 0; flex: 1; }
      .layout__content { padding-bottom: calc(62px + env(safe-area-inset-bottom, 0px)); }
    }
    @media (max-width: 600px) {
      .user-chip__name { display: none; }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LayoutComponent implements OnDestroy {
  protected readonly auth = inject(AuthService);
  private readonly platformId = inject(PLATFORM_ID);
  /** Solo para saber en qué vista está el usuario al abrir la ayuda contextual. */
  private readonly router = inject(Router);
  private readonly favicon = inject(FaviconService);
  private readonly manifest = inject(ManifestNegocioService);
  private readonly api = inject(ReservaApiService);

  constructor() {
    // La consola también lleva la marca del negocio: la pestaña y, sobre todo, el acceso
    // directo que el dueño y su gente se ponen en la pantalla de inicio del móvil. Es el mismo
    // mecanismo que ya usa el portal público (`publico-shell`), con dos diferencias: los datos
    // salen de la sesión en vez de la vitrina, y el manifest se pide con `destino=consola` para
    // que el icono abra el panel y no la página de clientes.
    effect(() => {
      const neg = this.auth.negocio();
      if (!neg) return;

      const logo = neg.logo_url
        ? (/^https?:\/\//i.test(neg.logo_url) ? neg.logo_url : this.api.origenArchivos + neg.logo_url)
        : null;

      this.favicon.aplicar(logo);
      this.manifest.aplicar({
        manifestUrl: `${environment.apiUrl}/publico/${neg.id_negocio}/manifest.webmanifest?destino=consola`,
        iconoUrl: logo,
        colorTema: neg.colores?.primario ?? (neg.paleta?.colores?.['primario'] ?? null),
        nombre: neg.nombre,
      });
    });
  }

  ngOnDestroy(): void {
    // Al salir de la consola (cerrar sesión, o asomarse al portal de otro negocio) vuelve la
    // identidad de EscalApp: ver la misma pareja aplicar/restaurar en `publico-shell`.
    this.favicon.restaurar();
    this.manifest.restaurar();
  }

  /**
   * Estado de la barra lateral.
   *
   * Arranca plegada por debajo de 1024 px: en una tablet de 820 px, 240 px de menú se llevan un
   * tercio del ancho para repetir diez etiquetas que el icono ya identifica. En el servidor no
   * hay ventana que medir, así que se asume escritorio —es el caso que rehidrata sin salto en
   * la mayoría de las visitas a una consola de gestión.
   */
  protected readonly colapsado = signal(
    isPlatformBrowser(this.platformId) ? window.innerWidth < ANCHO_ESCRITORIO : false,
  );

  /**
   * ¿Se pinta el botón «?» del encabezado?
   *
   * Apagado en producción mientras el catálogo de tutoriales esté a medio grabar. No se esconde
   * la función: se esconde la puerta a un sitio que todavía no tiene qué contestar.
   */
  protected readonly ayudaHabilitada = environment.ayudaHabilitada;

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  /** El super admin entra desde la consola: su casita lo devuelve allí. */
  protected readonly esSuperAdmin = computed(() =>
    esRolSuperAdmin(this.auth.session()?.roles_globales ?? []),
  );

  /** La casita al panel: al ADMINISTRADOR, mientras opera (en el panel ya está Inicio). */
  protected readonly casitaAlPanel = computed(
    () => this.auth.esAdministrador() && !esUrlDelPanel(this.url() ?? ''),
  );

  /** Vuelve a la consola (super admin) conservando la sesión. */
  irAlInicio(): void {
    void this.auth.irAlInicio();
  }

  /**
   * Abre el Centro de ayuda en la vista en la que está el usuario.
   *
   * Ver `admin_ws/docs/centro-de-ayuda.md`. Mismo planteamiento que en `negocio_app`: pestaña
   * nueva para no perder el trabajo en curso, y `/ayuda/ir` en vez de componer aquí
   * `/ayuda/reserva/agenda` — el mapeo ruta → módulo vive en la base y lo edita el panel, así que
   * este archivo solo necesita saber la clave de su aplicativo.
   *
   * `app=reserva` es la clave del catálogo de ayuda, NO un `id_tipo_negocio`: esos ids no valen
   * lo mismo en desarrollo que en producción (CLAUDE.md).
   */
  abrirAyuda(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    // `router.url` y no `location.pathname`: el Router ya la da relativa al baseHref, así que no
    // hay que recortar el `/reserva` de producción a mano (y acertar también en desarrollo).
    const ruta = this.router.url.split('?')[0].split('#')[0];
    const destino = `${environment.adminUrl}/ayuda/ir`
      + `?app=reserva&ruta=${encodeURIComponent(ruta)}`;
    window.open(destino, '_blank', 'noopener');
  }

  alternarMenu(): void { this.colapsado.update(v => !v); }

  /** Iniciales del usuario para el avatar del chip del header. */
  protected readonly initials = computed(() => {
    const nombre = this.auth.usuario()?.nombre_completo?.trim();
    if (!nombre) return 'U';
    const parts = nombre.split(/\s+/);
    return `${parts[0]?.charAt(0) ?? ''}${parts[1]?.charAt(0) ?? ''}`.toUpperCase();
  });
}
