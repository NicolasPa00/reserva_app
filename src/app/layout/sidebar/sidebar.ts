import {
  ChangeDetectionStrategy, Component, ElementRef, Injector, PLATFORM_ID, afterNextRender, computed, inject,
  input, signal, viewChild,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { filter, map } from 'rxjs';
import { LucideAngularModule } from 'lucide-angular';

import {
  IconoSeccionCuenta,
  SeccionCuenta,
  seccionCuentaDeUrl,
  seccionesCuenta,
} from '@escalapp/cuenta/secciones';

import { esUrlDelPanel } from '../../core/guards/auth.guard';
import { AuthService } from '../../core/services/auth.service';
import {
  rutaOperar,
  textosOperar,
  visibilidadCuenta,
} from '../../core/services/cuenta-portada';
import { ReservaApiService } from '../../core/services/reserva-api.service';

/**
 * El ícono de cada sección del panel en el juego de esta app (Phosphor por `lucide-angular`). Los
 * nombres tienen que estar registrados en `app.config.ts`: uno que no lo esté revienta al pintar.
 */
const ICONO_CUENTA: Record<IconoSeccionCuenta, string> = {
  casa: 'house',
  negocio: 'building-2',
  billetera: 'wallet',
  documento: 'file-text',
  libro: 'notebook-pen',
  'usuario-check': 'shield-check',
  usuario: 'user',
  candado: 'key-round',
  ajustes: 'settings',
};

/** Una sección del panel como entrada del menú. */
export interface EntradaPanel {
  seccion: SeccionCuenta;
  ruta: string;
  /** «Mis pagos» abre el negocio que está abierto (`?negocio=`), no el primero de la lista. */
  query: Record<string, number> | null;
  icon: string;
}

interface NavItem {
  icon: string; label: string; route: string;
  /** `dia`: lo que se abre cada jornada. `gestion`: lo que se configura de vez en cuando. */
  grupo: 'dia' | 'gestion';
}

interface NavGrupo {
  /** `null` = lista sin encabezado, cuando separar no aporta nada. */
  titulo: string | null;
  items: NavItem[];
}

/** Cuántos accesos caben en la barra inferior sin apretujarse; el resto va al panel «Más». */
const ATAJOS_MOVIL = 4;

/**
 * A partir de cuántos accesos vale la pena separarlos en dos bloques.
 *
 * Con cuatro enlaces, dos encabezados son más texto que menú: el ojo los recorre enteros de una
 * pasada. A partir de cinco empieza a costar, y ahí los títulos sí orientan. Un recepcionista
 * con tres pantallas ve la lista de siempre; el dueño, que las ve todas, ve las dos secciones.
 */
const MINIMO_PARA_AGRUPAR = 5;

/**
 * Navegación de la consola. Cambia de forma según el espacio disponible.
 *
 * - **Escritorio**: barra lateral completa, plegable con la hamburguesa del encabezado.
 * - **Tablet**: la misma barra, pero **arranca plegada**. A 820 px de ancho, 240 px de menú se
 *   comen un tercio de la pantalla para repetir diez etiquetas que el icono ya identifica.
 * - **Móvil**: no hay barra lateral. La navegación baja al borde inferior, donde llega el
 *   pulgar, y así el contenido dispone del ancho completo.
 *
 * Los tres modos leen la **misma** lista filtrada por permisos: un enlace que un rol no puede
 * ver no aparece en ninguno, sin tener que recordar mantener dos plantillas a la vez.
 */
@Component({
  selector: 'reserva-sidebar',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, LucideAngularModule],
  templateUrl: './sidebar.html',
  styleUrl: './sidebar.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Escape cierra la hoja «Más» del celular.
  host: { '(document:keydown.escape)': 'cerrarMasConTeclado()' },
})
export class SidebarComponent {
  readonly auth = inject(AuthService);
  private readonly api = inject(ReservaApiService);

  /** Lo gobierna el layout, que es quien tiene la hamburguesa en el encabezado. */
  readonly colapsado = input(false);

  /** El logo que no cargó (se recuerda la URL: con otro negocio u otro logo se vuelve a intentar). */
  readonly logoFallo = signal<string | null>(null);

  /** Logo del negocio, ya con el origen del backend delante. Vacío si falta o no cargó. */
  readonly logoUrl = computed(() => {
    const ruta = this.auth.negocio()?.logo_url;
    if (!ruta) return '';
    const url = /^https?:\/\//i.test(ruta) ? ruta : this.api.origenArchivos + ruta;
    return url === this.logoFallo() ? '' : url;
  });

  /**
   * Iniciales del negocio para cuando no hay logo, con la regla del panel: se saltan las palabras
   * cortas («Barbería El Parche» → «BP»).
   */
  readonly iniciales = computed(() => {
    const todas = (this.auth.negocio()?.nombre ?? '').split(/\s+/).filter(Boolean);
    const largas = todas.filter((p) => p.length > 2);
    return (largas.length ? largas : todas)
      .slice(0, 2)
      .map((p) => p.charAt(0))
      .join('')
      .toUpperCase();
  });

  /**
   * Los accesos, con el nombre que cada oficio le da a las cosas: «Estilistas» en un salón,
   * «Sesiones» en un estudio de tatuajes, «Huéspedes» en un hotel. En una barbería (perfil BASE)
   * son exactamente los de siempre. Las vistas que el perfil no usa (Unidades en una barbería)
   * ya llegan quitadas de los permisos, así que `canAccessRoute` las esconde sin más.
   */
  readonly items = computed<NavItem[]>(() => {
    const t = this.auth.terminos();
    const perfil = this.auth.perfil();
    const soloEstancias = !this.auth.usaCitas();
    return [
      // Día a día: lo que se abre para atender.
      { icon: 'layout-dashboard', label: 'Dashboard',       route: '/dashboard',   grupo: 'dia' },
      { icon: 'calendar-days',    label: 'Agenda',          route: '/agenda',      grupo: 'dia' },
      { icon: 'calendar-check',   label: t.citas,           route: '/citas',       grupo: 'dia' },
      { icon: 'calendar-range',   label: 'Ocupación',       route: '/ocupacion',   grupo: 'dia' },
      { icon: 'bed-double',       label: soloEstancias ? t.citas : 'Estancias', route: '/estancias', grupo: 'dia' },
      { icon: 'wallet',           label: 'Caja',            route: '/caja',        grupo: 'dia' },

      // Gestión: el catálogo, la gente y los ajustes.
      { icon: 'contact',          label: t.clientes,        route: '/clientes',    grupo: 'gestion' },
      { icon: 'paw-print',        label: 'Mascotas',        route: '/mascotas',    grupo: 'gestion' },
      { icon: perfil.icono_servicios || 'scissors', label: t.servicios, route: '/servicios', grupo: 'gestion' },
      { icon: 'users',            label: t.profesionales,   route: '/profesionales', grupo: 'gestion' },
      { icon: 'clock',            label: 'Horarios',        route: '/horarios',    grupo: 'gestion' },
      { icon: 'door-open',        label: 'Cabinas',         route: '/recursos',    grupo: 'gestion' },
      { icon: 'door-open',        label: perfil.clave === 'ALOJAMIENTO' ? 'Habitaciones' : 'Unidades', route: '/unidades', grupo: 'gestion' },
      { icon: 'shopping-bag',     label: 'Productos',       route: '/productos',   grupo: 'gestion' },
      { icon: 'user-cog',         label: 'Usuarios',        route: '/usuarios',    grupo: 'gestion' },
      { icon: 'chart-column',     label: 'Informes',        route: '/informes',    grupo: 'gestion' },
      { icon: 'settings',         label: 'Configuración',   route: '/configuracion', grupo: 'gestion' },
    ];
  });

  readonly itemsPermitidos = computed(() =>
    this.items().filter(i => this.auth.canAccessRoute(i.route))
  );

  /**
   * La barra lateral, en uno o dos bloques.
   *
   * Se agrupa solo si hay de sobra para agrupar **y** ambos bloques tienen cuerpo: con «Agenda»
   * sola bajo «Principal» y «Configuración» sola bajo «Gestión», los encabezados serían dos
   * líneas de adorno sobre dos enlaces. En ese caso vuelve la lista de siempre, sin títulos.
   */
  readonly grupos = computed<NavGrupo[]>(() => {
    const items = this.itemsPermitidos();
    const dia = items.filter(i => i.grupo === 'dia');
    const gestion = items.filter(i => i.grupo === 'gestion');

    if (items.length < MINIMO_PARA_AGRUPAR || dia.length < 2 || gestion.length < 2) {
      return [{ titulo: null, items }];
    }
    return [
      { titulo: 'Principal', items: dia },
      { titulo: 'Gestión', items: gestion },
    ];
  });

  /**
   * Reparto para el móvil: los primeros van a la barra, el resto al panel «Más».
   *
   * Se corta sobre la lista **ya filtrada** por permisos, no sobre la lista completa: a un
   * profesional que solo ve tres pantallas no se le esconde ninguna detrás de «Más».
   */
  readonly principales = computed(() => this.itemsPermitidos().slice(0, ATAJOS_MOVIL));
  readonly secundarios = computed(() => this.itemsPermitidos().slice(ATAJOS_MOVIL));

  // ── Panel administrativo (`@escalapp/cuenta`, ADR-037 F5) ─────────────────────────────────
  private readonly router = inject(Router);
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  /**
   * ¿Se está en el panel? Toda la URL `/cuenta…`. Ahí el menú deja de ser el de la operación y
   * pasa a ser el del panel: sus secciones y, al pie, Configuración. Igual que en el restaurante.
   */
  readonly enPanel = computed(() => esUrlDelPanel(this.url() ?? ''));

  /** Las secciones que esta persona ve (la misma regla que la sesión de la librería). */
  readonly entradasPanel = computed<EntradaPanel[]>(() =>
    seccionesCuenta(visibilidadCuenta(this.auth)).map((seccion) => ({
      seccion,
      ruta: `/cuenta/${seccion.clave}`,
      query: seccion.clave === 'pagos' && this.auth.negocio()
        ? { negocio: this.auth.negocio()!.id_negocio }
        : null,
      icon: ICONO_CUENTA[seccion.icono] ?? 'settings',
    })),
  );

  /** Lo del negocio (Inicio, Mis pagos), bajo «Panel administrativo». */
  readonly negocioPanel = computed(() =>
    this.entradasPanel().filter((e) => e.seccion.grupo === 'negocio'),
  );

  /** Al pie: Configuración (perfil y contraseña). */
  readonly piePanel = computed(() =>
    this.entradasPanel().filter((e) => e.seccion.grupo === 'persona'),
  );

  private readonly seccionAbierta = computed(() => seccionCuentaDeUrl(this.url() ?? ''));
  estaEnSeccion(e: EntradaPanel): boolean {
    return this.seccionAbierta() === e.seccion.clave;
  }

  /**
   * La operación: la primera pantalla que su rol puede abrir (Dashboard, Agenda…), la misma que
   * elige «Entrar a operar» de la portada. Enlace, no botón: se puede abrir en otra pestaña.
   */
  readonly rutaOperar = computed(() => rutaOperar(this.auth));
  /** «Ir a mi agenda» / «Agenda» (`textosOperar` de @escalapp/cuenta 0.6.0, ver cuenta-portada). */
  readonly textoOperar = computed(() => textosOperar(this.auth));
  readonly puedeOperar = computed(() => this.auth.getFirstAccessibleRoute() !== null);

  /**
   * En el celular, la barra del panel: hasta tres secciones del negocio, «Operar» y «Más» con lo
   * que no cupo (Configuración y cerrar sesión). Cinco huecos, como la de la operación.
   */
  private readonly repartoPanel = computed(() => {
    const todas = this.entradasPanel();
    const delNegocio = this.negocioPanel();
    const barra = (delNegocio.length > 0 ? delNegocio : todas).slice(0, 3);
    return { barra, resto: todas.filter((e) => !barra.includes(e)) };
  });
  readonly barraPanel = computed(() => this.repartoPanel().barra);
  readonly restoPanel = computed(() => this.repartoPanel().resto);
  readonly masPanelActivo = computed(() => this.restoPanel().some((e) => this.estaEnSeccion(e)));

  readonly masAbierto = signal(false);

  private readonly platformId = inject(PLATFORM_ID);
  private readonly injector = inject(Injector);
  private readonly botonMas = viewChild<ElementRef<HTMLButtonElement>>('botonMas');
  private readonly hojaMas = viewChild<ElementRef<HTMLElement>>('hojaMas');

  /**
   * Abre o cierra la hoja «Más». Al abrir, el foco entra en ella (su primer enlace o botón); al
   * cerrar con el botón o con Escape, vuelve al botón «Más» (accesibilidad de teclado).
   */
  alternarMas(): void {
    const abrir = !this.masAbierto();
    this.masAbierto.set(abrir);
    if (abrir) this.enfocarTrasPintar(() => {
      const hoja = this.hojaMas()?.nativeElement;
      (hoja?.querySelector<HTMLElement>('a, button') ?? hoja)?.focus();
    });
    else this.botonMas()?.nativeElement.focus();
  }
  cerrarMas(): void { this.masAbierto.set(false); }

  /** Escape: cierra y devuelve el foco al botón «Más». */
  cerrarMasConTeclado(): void {
    if (!this.masAbierto()) return;
    this.cerrarMas();
    this.botonMas()?.nativeElement.focus();
  }

  private enfocarTrasPintar(enfocar: () => void): void {
    if (!isPlatformBrowser(this.platformId)) return;
    afterNextRender(enfocar, { injector: this.injector });
  }

  logout(): void {
    this.cerrarMas();
    this.auth.logout();
  }
}
