import { ChangeDetectionStrategy, Component, OnInit, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';

import { AuthService } from '../../core/services/auth.service';
import { ThemeService } from '../../core/theme/theme.service';
import { environment } from '../../../environments/environment';
import { destinoTrasEntrar, esRolAdministrador, esRolSuperAdmin } from './destino-entrada';

@Component({
  selector: 'reserva-auth-callback',
  standalone: true,
  template: `
    <div class="callback">
      @if (error()) {
        <div class="callback__card">
          <span class="callback__icon callback__icon--error">!</span>
          <h2>No se pudo acceder al módulo de reservas</h2>
          <p>{{ error() }}</p>
          <button type="button" class="btn btn-primary" (click)="volverAlAdmin()">Volver al inicio</button>
          <!-- Sale del bucle a quien es contador: su portal está en la consola, no en citas. -->
          <a class="callback__secundario" [href]="portalContador">Soy contador: abrir mi portal</a>
        </div>
      } @else {
        <div class="callback__card">
          <div class="callback__spinner"></div>
          <p>Verificando acceso…</p>
        </div>
      }
    </div>
  `,
  styles: [`
    .callback { min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 1rem; }
    .callback__card { display: flex; flex-direction: column; gap: 1rem; align-items: center; text-align: center;
      padding: 2.5rem 2rem; background: var(--color-surface); border-radius: 1rem; box-shadow: var(--shadow-elevated);
      max-width: 360px; width: 100%; }
    h2 { margin: 0; font-size: 1.1rem; }
    p { margin: 0; color: var(--color-text-muted); font-size: .9rem; }
    .callback__secundario { font-size: .875rem; color: var(--color-link); }
    .callback__icon--error { width: 44px; height: 44px; border-radius: 50%; background: var(--color-error); color: #fff;
      font-size: 1.25rem; display: flex; align-items: center; justify-content: center; font-weight: 700; }
    .callback__spinner { width: 40px; height: 40px; border: 4px solid var(--color-border);
      border-top-color: var(--color-primary); border-radius: 50%; animation: spin .8s linear infinite; }
    @keyframes spin { to { transform: rotate(360deg); } }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AuthCallbackComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly auth = inject(AuthService);
  private readonly theme = inject(ThemeService);
  private readonly router = inject(Router);
  private readonly platformId = inject(PLATFORM_ID);

  readonly error = signal<string | null>(null);
  /** El portal del contador de la consola (con su propia sesión, o pide login). */
  readonly portalContador = `${environment.adminUrl}/admin/contador`;

  async ngOnInit(): Promise<void> {
    if (!isPlatformBrowser(this.platformId)) return;
    const code = this.route.snapshot.queryParamMap.get('code');
    if (!code) { this.error.set('No se recibió un código de acceso válido.'); return; }
    const ok = await this.auth.canjearCodigo(code);
    if (ok) {
      this.theme.aplicar(this.auth.negocio()?.colores, this.auth.negocio()?.paleta);
      // ADR-037 F5: el ADMINISTRADOR llega a la portada de su panel; los demás, y quien cambia de
      // negocio desde un selector, a operar. Un `?destino=` interno manda sobre todo.
      const params = this.route.snapshot.queryParamMap;
      const sesion = this.auth.session();
      const destino = destinoTrasEntrar({
        destino: params.get('destino'),
        entrada: params.get('entrada'),
        administraElNegocio: esRolAdministrador(this.auth.negocio()?.roles ?? []),
        esSuperAdmin: esRolSuperAdmin(sesion?.roles_globales ?? []),
      });
      const navego = await this.router.navigateByUrl(destino, { replaceUrl: true });
      // Una navegación cancelada sin redirección dejaba la espera en pantalla para siempre.
      if (!navego && this.router.url.startsWith('/auth/callback')) {
        await this.router.navigateByUrl('/dashboard', { replaceUrl: true });
      }
    } else {
      this.error.set('Código inválido o expirado. Vuelve al panel y reintenta.');
    }
  }

  volverAlAdmin(): void { this.auth.logout(); }
}
