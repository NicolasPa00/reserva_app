import { inject } from '@angular/core';
import { Routes } from '@angular/router';
import { authGuard, permissionGuard, planGuard } from './core/guards/auth.guard';
import { AuthService } from './core/services/auth.service';
import {
  TEXTOS_OPERAR_CITAS,
  accionesPortada,
  visibilidadCuenta,
} from './core/services/cuenta-portada';
import { environment } from '../environments/environment';

export const routes: Routes = [
  // ────────── Flujo público (sin sesión) ──────────
  {
    path: 'p/:id_negocio',
    loadComponent: () =>
      import('./layout/publico-shell/publico-shell').then(m => m.PublicoShellComponent),
    children: [
      {
        path: '',
        title: 'Reserva tu cita',
        loadComponent: () =>
          import('./reserva/publico/inicio/inicio').then(m => m.PublicoInicioComponent),
      },
      {
        // Reservar es elegir un servicio: la ficha del servicio resuelve día, hora y
        // profesional en una sola vista. Sustituye al asistente de cuatro pasos.
        path: 'servicio/:id_servicio',
        title: 'Reservar cita',
        loadComponent: () =>
          import('./reserva/publico/servicio/servicio').then(m => m.PublicoServicioComponent),
      },
      {
        // Alojamiento / hotel de mascotas: reservar un tipo de unidad por noches.
        path: 'estadia/:id_unidad_tipo',
        title: 'Reservar estadía',
        loadComponent: () =>
          import('./reserva/publico/estadia/estadia').then(m => m.PublicoEstadiaComponent),
      },
      // Enlaces antiguos a `/reservar`: al catálogo, que es donde empieza la reserva ahora.
      { path: 'reservar', redirectTo: '', pathMatch: 'full' },
      {
        path: 'mi-cita',
        title: 'Mi cita',
        loadComponent: () =>
          import('./reserva/publico/mi-cita/mi-cita').then(m => m.PublicoMiCitaComponent),
      },
      { path: '**', redirectTo: '' },
    ],
  },

  // ────────── SSO ──────────
  {
    path: 'auth/callback',
    title: 'Acceso',
    loadComponent: () =>
      import('./auth/auth-callback/auth-callback').then(m => m.AuthCallbackComponent),
  },

  // ────────── Vista del negocio (con sesión) ──────────
  //
  // El subdominio propio de un negocio NO se resuelve aquí: para cuando el router llega, la URL
  // ya viene reescrita a `/p/:id_negocio` desde el arranque (ver `core/subdominio.ts`). Se
  // intentó con un guard delante de `authGuard` y no sirve — los guards de una ruta corren en
  // paralelo, no en cadena.
  {
    path: '',
    loadComponent: () => import('./layout/layout').then(m => m.LayoutComponent),
    canActivate: [authGuard],
    canActivateChild: [permissionGuard],
    children: [
      { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
      {
        path: 'dashboard',
        title: 'Dashboard',
        loadComponent: () =>
          import('./reserva/dashboard/dashboard').then(m => m.DashboardComponent),
      },
      {
        path: 'agenda',
        title: 'Agenda',
        canActivate: [planGuard],
        loadComponent: () =>
          import('./reserva/agenda/agenda').then(m => m.AgendaComponent),
      },
      {
        path: 'citas',
        title: 'Citas',
        canActivate: [planGuard],
        loadComponent: () =>
          import('./reserva/citas/citas').then(m => m.CitasComponent),
      },
      {
        path: 'clientes',
        title: 'Clientes',
        canActivate: [planGuard],
        loadComponent: () =>
          import('./reserva/clientes/clientes').then(m => m.ClientesComponent),
      },
      {
        path: 'servicios',
        title: 'Servicios',
        canActivate: [planGuard],
        loadComponent: () =>
          import('./reserva/servicios/servicios').then(m => m.ServiciosComponent),
      },
      {
        path: 'profesionales',
        title: 'Profesionales',
        canActivate: [planGuard],
        loadComponent: () =>
          import('./reserva/profesionales/profesionales').then(m => m.ProfesionalesComponent),
      },
      {
        path: 'horarios',
        title: 'Horarios',
        canActivate: [planGuard],
        loadComponent: () =>
          import('./reserva/horarios/horarios').then(m => m.HorariosComponent),
      },
      {
        path: 'usuarios',
        title: 'Usuarios',
        canActivate: [planGuard],
        loadComponent: () =>
          import('./reserva/usuarios/usuarios').then(m => m.UsuariosComponent),
      },
      {
        path: 'caja',
        title: 'Caja',
        canActivate: [planGuard],
        loadComponent: () =>
          import('./reserva/caja/caja').then(m => m.CajaComponent),
      },
      {
        path: 'informes',
        title: 'Informes',
        canActivate: [planGuard],
        loadComponent: () =>
          import('./reserva/informes/informes').then(m => m.InformesComponent),
      },
      // ── Vistas de los perfiles de rubro (docs/perfiles-de-reserva.md) ──
      // Solo las ve el negocio cuyo perfil las usa: el backend las quita de los permisos y
      // `canAccessRoute` las filtra también para sesiones guardadas antes de los perfiles.
      {
        path: 'mascotas',
        title: 'Mascotas',
        canActivate: [planGuard],
        loadComponent: () =>
          import('./reserva/mascotas/mascotas').then(m => m.MascotasComponent),
      },
      {
        path: 'recursos',
        title: 'Cabinas y equipos',
        canActivate: [planGuard],
        loadComponent: () =>
          import('./reserva/recursos/recursos').then(m => m.RecursosComponent),
      },
      {
        path: 'ocupacion',
        title: 'Ocupación',
        canActivate: [planGuard],
        loadComponent: () =>
          import('./reserva/estancias/ocupacion/ocupacion').then(m => m.OcupacionComponent),
      },
      {
        path: 'estancias',
        title: 'Estancias',
        canActivate: [planGuard],
        loadComponent: () =>
          import('./reserva/estancias/lista/estancias').then(m => m.EstanciasComponent),
      },
      {
        path: 'unidades',
        title: 'Unidades',
        canActivate: [planGuard],
        loadComponent: () =>
          import('./reserva/estancias/unidades/unidades').then(m => m.UnidadesComponent),
      },
      {
        path: 'productos',
        title: 'Productos',
        canActivate: [planGuard],
        loadComponent: () =>
          import('./reserva/productos/productos').then(m => m.ProductosComponent),
      },
      {
        path: 'configuracion',
        title: 'Configuración',
        canActivate: [planGuard],
        loadComponent: () =>
          import('./reserva/configuracion/configuracion').then(m => m.ConfiguracionComponent),
      },
      {
        // Panel administrativo del dueño (`@escalapp/cuenta`, ADR-037 F5): Inicio, Mis pagos y
        // Configuración, la misma librería que el restaurante con la piel de reserva. Sin
        // `planGuard`: con el plan vencido es justo donde hay que poder entrar a pagar. Abierta a
        // todo el que tenga sesión (Configuración son sus propios datos); `permissionGuard` la deja
        // pasar y la librería cierra lo que cada rol no ve.
        path: 'cuenta',
        title: 'Mi cuenta',
        // Todo lo de la librería dentro del import(): fuera, entraría entera en el arranque.
        loadChildren: () =>
          import('@escalapp/cuenta').then(m =>
            m.rutasCuenta({
              apiUrl: environment.adminApiUrl,
              // La vuelta de Wompi a «Mis pagos» de ESTA app (0.6.0). ⚠️ Exige el backend con
              // `'reserva'` en APPS_DE_VUELTA y en el `isIn` de `volver_a`: con el backend viejo
              // pagar da 422 «App de vuelta inválida». El backend se despliega ANTES.
              app: 'reserva',
              // «Ir a mi agenda» / «Agenda» en vez de «Entrar a operar» / «Operar».
              textosOperar: TEXTOS_OPERAR_CITAS,
              soporteWhatsapp: environment.whatsappUrl,
              // Las secciones van en el menú lateral de la app (sidebar.ts), sin pestañas.
              navegacion: 'lateral',
              sesion: () => {
                const auth = inject(AuthService);
                return {
                  ...accionesPortada(),
                  token: () => auth.getAccessToken(),
                  idNegocioActivo: () => auth.negocio()?.id_negocio ?? null,
                  guardarToken: t => void auth.reemplazarToken(t),
                  administra: () => visibilidadCuenta(auth).administra ?? false,
                  verPagos: () => visibilidadCuenta(auth).verPagos ?? false,
                  verFacturacion: () => visibilidadCuenta(auth).verFacturacion ?? false,
                  verContador: () => visibilidadCuenta(auth).verContador ?? false,
                  verContable: () => visibilidadCuenta(auth).verContable ?? false,
                  correo: () => auth.usuario()?.email ?? null,
                  perfilActualizado: p =>
                    auth.actualizarNombreUsuario(
                      p.primer_nombre ?? '',
                      p.primer_apellido ?? '',
                      [p.primer_nombre, p.segundo_nombre, p.primer_apellido, p.segundo_apellido]
                        .filter(Boolean)
                        .join(' '),
                    ),
                };
              },
            }),
          ),
      },
      {
        path: 'sin-acceso',
        title: 'Sin acceso',
        loadComponent: () =>
          import('./reserva/sin-acceso/sin-acceso').then(m => m.SinAccesoComponent),
      },
      {
        path: 'sin-plan',
        title: 'Plan requerido',
        loadComponent: () =>
          import('./reserva/sin-plan/sin-plan').then(m => m.SinPlanComponent),
      },
    ],
  },

  { path: '**', redirectTo: '' },
];
