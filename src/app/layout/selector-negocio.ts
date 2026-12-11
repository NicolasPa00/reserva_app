import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { LucideAngularModule } from 'lucide-angular';

import { AuthService } from '../core/services/auth.service';
import { NegocioOtraApp, OtrasAppsService } from '../core/services/otras-apps.service';

/**
 * Selector de negocio de la cabecera (ADR-037, fase 1).
 *
 * - Negocios de esta app: cambia por dentro, como siempre (`setNegocioActivo`).
 * - Negocios en otras apps (restaurante, catálogo…): salta con un código de un solo uso, sin volver
 *   a escribir la clave.
 * - «Mis pagos» (solo el administrador): Mis pagos de la consola, por el código de vuelta.
 *   «Mi cuenta» llega a reserva en la fase 5 (`@escalapp/cuenta`).
 *
 * Se pinta si hay algo que elegir o si el usuario es administrador (por «Mis pagos»).
 */
@Component({
  selector: 'reserva-selector-negocio',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule],
  host: { '(keydown.escape)': 'cerrar()' },
  template: `
    @if (visible()) {
      @if (abierto()) {
        <div class="sel__fondo" (click)="cerrar()"></div>
      }
      <button
        type="button"
        class="sel__boton"
        aria-haspopup="true"
        [attr.aria-expanded]="abierto()"
        [attr.aria-label]="'Negocio: ' + (auth.negocio()?.nombre ?? 'Seleccionar') + '. Cambiar'"
        (click)="abierto.set(!abierto())"
      >
        <lucide-icon name="building-2" [size]="16" aria-hidden="true" />
        <span class="sel__nombre">{{ auth.negocio()?.nombre ?? 'Mi negocio' }}</span>
        <lucide-icon name="chevron-down" [size]="16" aria-hidden="true" />
      </button>
      @if (abierto()) {
        <div class="sel__menu" role="group" aria-label="Cambiar de negocio">
          @if (auth.negocios().length > 1) {
            <p class="sel__titulo">Cambiar de negocio</p>
            @for (n of auth.negocios(); track n.id_negocio) {
              <button
                type="button"
                class="sel__opcion"
                [class.sel__opcion--activa]="n.id_negocio === auth.negocio()?.id_negocio"
                [attr.aria-current]="n.id_negocio === auth.negocio()?.id_negocio ? 'true' : null"
                (click)="elegir(n.id_negocio)"
              >
                <span class="sel__texto"
                  ><span class="sel__n">{{ n.nombre }}</span></span
                >
                @if (n.id_negocio === auth.negocio()?.id_negocio) {
                  <lucide-icon name="check" [size]="16" aria-hidden="true" />
                }
              </button>
            }
          }
          @if (otras.negocios().length) {
            <p class="sel__titulo" [class.sel__titulo--grupo]="auth.negocios().length > 1">
              En otras apps
            </p>
            @for (o of otras.negocios(); track o.id_negocio) {
              <button
                type="button"
                class="sel__opcion"
                [attr.aria-label]="o.nombre + ', ' + o.oficio + '. Abre su app'"
                (click)="irA(o)"
              >
                <span class="sel__texto">
                  <span class="sel__n">{{ o.nombre }}</span>
                  <span class="sel__oficio">{{ o.oficio }}</span>
                </span>
                <lucide-icon name="external-link" [size]="16" aria-hidden="true" />
              </button>
            }
          }
          @if (esAdmin()) {
            <button type="button" class="sel__opcion sel__opcion--cuenta" (click)="irACuenta()">
              <lucide-icon name="wallet" [size]="16" aria-hidden="true" />
              <span class="sel__texto"><span class="sel__n">Mis pagos</span></span>
            </button>
          }
        </div>
      }
    }
  `,
  styles: [
    `
      :host {
        position: relative;
        display: block;
        min-width: 0;
      }
      .sel__fondo {
        position: fixed;
        inset: 0;
        z-index: 40;
      }
      .sel__boton {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        max-width: 240px;
        min-width: 0;
        height: 36px;
        padding: 0 10px;
        font: inherit;
        font-size: 14px;
        font-weight: 600;
        color: var(--color-text-primary);
        background: var(--color-surface);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-md, 8px);
        cursor: pointer;
      }
      .sel__boton:hover {
        background: var(--color-surface-hover, var(--color-bg));
      }
      .sel__boton:focus-visible,
      .sel__opcion:focus-visible {
        outline: 2px solid var(--color-primary);
        outline-offset: 2px;
      }
      .sel__nombre {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .sel__menu {
        position: absolute;
        top: calc(100% + 8px);
        right: 0;
        z-index: 41;
        width: max-content;
        min-width: 260px;
        max-width: min(360px, calc(100vw - 24px));
        max-height: min(420px, calc(100dvh - 96px));
        overflow-y: auto;
        padding: 6px;
        background: var(--color-surface);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-lg, 12px);
        box-shadow: var(--shadow-lg, 0 8px 24px rgb(0 0 0 / 12%));
      }
      .sel__titulo {
        margin: 0;
        padding: 8px 10px 6px;
        font-size: 12px;
        font-weight: 600;
        color: var(--color-text-secondary);
      }
      .sel__titulo--grupo {
        margin-top: 4px;
        border-top: 1px solid var(--color-border);
        padding-top: 10px;
      }
      .sel__opcion {
        display: flex;
        align-items: center;
        gap: 10px;
        width: 100%;
        min-height: 44px;
        padding: 8px 10px;
        font: inherit;
        font-size: 14px;
        text-align: left;
        text-decoration: none;
        color: var(--color-text-primary);
        background: transparent;
        border: 0;
        border-radius: var(--radius-md, 8px);
        cursor: pointer;
      }
      .sel__opcion:hover {
        background: var(--color-surface-hover, var(--color-bg));
      }
      .sel__opcion--activa {
        color: var(--color-primary);
        font-weight: 600;
      }
      .sel__opcion--cuenta {
        margin-top: 4px;
        border-top: 1px solid var(--color-border);
        border-radius: 0 0 var(--radius-md, 8px) var(--radius-md, 8px);
      }
      .sel__texto {
        display: flex;
        flex: 1 1 auto;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
      }
      .sel__n {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .sel__oficio {
        font-size: 12px;
        color: var(--color-text-secondary);
      }
      /* En el celular: solo el ícono y la flecha; el menú, a lo ancho de la pantalla. */
      @media (max-width: 600px) {
        .sel__nombre {
          display: none;
        }
        .sel__menu {
          position: fixed;
          top: 64px;
          left: 12px;
          right: 12px;
          width: auto;
          min-width: 0;
          max-width: none;
        }
      }
    `,
  ],
})
export class SelectorNegocioComponent {
  readonly auth = inject(AuthService);
  readonly otras = inject(OtrasAppsService);

  readonly abierto = signal(false);
  readonly esAdmin = computed(
    () => !!this.auth.negocio() && /ADMIN/i.test(this.auth.rolPrincipal()),
  );
  readonly visible = computed(
    () => this.auth.negocios().length > 1 || this.otras.hay() || this.esAdmin(),
  );

  constructor() {
    this.otras.cargar();
  }

  cerrar(): void {
    this.abierto.set(false);
  }

  elegir(id: number): void {
    this.auth.setNegocioActivo(id);
    this.cerrar();
  }

  irA(n: NegocioOtraApp): void {
    this.cerrar();
    void this.otras.saltar(n);
  }

  irACuenta(): void {
    this.cerrar();
    void this.auth.irAMisPagos();
  }
}
