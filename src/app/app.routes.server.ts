import { RenderMode, ServerRoute } from '@angular/ssr';

export const serverRoutes: ServerRoute[] = [
  // Las rutas con params dinámicos no se pueden prerenderizar sin saber los valores.
  { path: 'p/:id_negocio',     renderMode: RenderMode.Server },
  { path: 'p/:id_negocio/**',  renderMode: RenderMode.Server },
  // El panel del dueño (`@escalapp/cuenta`) depende de la sesión del navegador: no se prerenderiza
  // (Caddy sirve `index.csr.html` y el navegador lo arma).
  { path: 'cuenta',            renderMode: RenderMode.Client },
  { path: 'cuenta/**',         renderMode: RenderMode.Client },
  { path: '**',                renderMode: RenderMode.Prerender },
];
