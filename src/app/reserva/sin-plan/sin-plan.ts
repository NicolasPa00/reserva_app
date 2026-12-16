import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { LucideAngularModule } from 'lucide-angular';
import { AuthService } from '../../core/services/auth.service';

@Component({
  selector: 'reserva-sin-plan',
  standalone: true,
  imports: [LucideAngularModule],
  template: `
    <div class="state">
      <span class="state__icon"><lucide-icon name="credit-card" [size]="32" /></span>
      <h2>Plan inactivo</h2>
      @if (auth.esAdministrador()) {
        <p>Este negocio no tiene un plan vigente. Actívalo o renuévalo en «Mis pagos» para seguir usando reservas.</p>
        <button class="btn btn-primary" type="button" (click)="auth.irAMisPagos()">Ir a Mis pagos</button>
      } @else {
        <p>Este negocio no tiene un plan vigente. Avísale al administrador para que lo renueve.</p>
      }
      <button class="btn btn-ghost" type="button" (click)="auth.logout()">Salir</button>
    </div>
  `,
  styles: [`
    .state { min-height: 80vh; display: flex; flex-direction: column; align-items: center; justify-content: center;
             gap: .75rem; padding: 2rem; text-align: center; color: var(--color-text-secondary); }
    .state__icon { width: 64px; height: 64px; border-radius: 50%;
      background: var(--color-info-bg); color: var(--color-info);
      display: flex; align-items: center; justify-content: center; }
    h2 { color: var(--color-text-primary); margin: 0; }
    p { max-width: 420px; }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SinPlanComponent {
  readonly auth = inject(AuthService);
}
