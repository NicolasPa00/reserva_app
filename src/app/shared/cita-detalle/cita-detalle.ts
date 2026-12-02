import { ChangeDetectionStrategy, Component, Input, computed, inject, signal } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { LucideAngularModule } from 'lucide-angular';

import { Cita, CitaServicioDetalle, EstadoCita, PagoEstado } from '../../core/models';
import { MonedaService } from '../../core/services/moneda.service';
import { formatearCodigoCita } from '../../core/utils/codigo-cita';
import { MonedaPipe } from '../moneda.pipe';
import { AuthService } from '../../core/services/auth.service';
import { ConsentimientoComponent } from '../consentimiento/consentimiento';
import { HistoriaComponent } from '../historia/historia';
import { IconoWhatsappComponent } from '../iconos-marca/iconos-marca';
import { PaisesService } from '../../core/services/paises.service';

export const ESTADO_LABELS: Record<EstadoCita, string> = {
  pendiente: 'Pendiente',
  confirmada: 'Confirmada',
  completada: 'Completada',
  cancelada: 'Cancelada',
  no_show: 'No asistió',
};

export const PAGO_LABELS: Record<PagoEstado, string> = {
  no_aplica: 'No aplica',
  pendiente_validacion: 'Por validar',
  aprobado: 'Aprobado',
  rechazado: 'Rechazado',
};

export function badgeEstado(e: EstadoCita): string {
  switch (e) {
    case 'confirmada': return 'b-ok';
    case 'pendiente':  return 'b-warn';
    case 'completada': return 'b-info';
    case 'no_show':    return 'b-err';
    default:           return 'b-off';
  }
}

/**
 * Ficha de una cita: cliente, contacto, horario, servicios y pago.
 *
 * Es **presentacional a propósito** — recibe la cita y no sabe confirmarla ni cancelarla. Las
 * acciones las pone cada pantalla en el pie de su propio modal, porque no son las mismas: la
 * Agenda quiere ver rápido a quién tiene a las 10:00, y Citas gestiona el ciclo completo.
 * Compartir el cuerpo y no las acciones es lo que evita que este componente acabe con un
 * `@Input() modo` decidiendo qué botones pintar.
 *
 * Los mapas de etiquetas se exportan desde aquí para que las pantallas los importen en vez de
 * declarar su propia copia, que es como estaban.
 */
@Component({
  selector: 'reserva-cita-detalle',
  standalone: true,
  imports: [CommonModule, LucideAngularModule, MonedaPipe, DatePipe, ConsentimientoComponent, IconoWhatsappComponent, HistoriaComponent],
  template: `
    @if (cita) {
      <div class="cd">
        <header class="cd__head">
          <div class="cd__avatar" [style.background]="colorPro()">{{ iniciales() }}</div>
          <div class="cd__ident">
            <strong>{{ cita.cliente_nombre }}</strong>
            <span class="cd__code">{{ auth.termino('cita') }} #{{ cita.id_cita }}</span>
          </div>
          <span class="badge" [class]="badge()">{{ estadoLabel() }}</span>
        </header>

        <div class="cd__when">
          <lucide-icon name="calendar-clock" [size]="16" />
          <div>
            <strong>{{ cita.fecha_hora_inicio | date:'EEEE d \\'de\\' MMMM':'-0500':'es-CO' }}</strong>
            <span>
              {{ cita.fecha_hora_inicio | date:'HH:mm':'-0500':'es-CO' }} –
              {{ cita.fecha_hora_fin | date:'HH:mm':'-0500':'es-CO' }}
              · {{ duracionMin() }} min
            </span>
          </div>
        </div>

        <dl class="cd__grid">
          <div>
            <dt><lucide-icon name="user-round" [size]="13" /> {{ auth.termino('profesional') }}</dt>
            <dd>{{ cita.profesional?.nombre || '—' }}</dd>
          </div>
          @if (cita.mascota) {
            <div>
              <dt><lucide-icon name="paw-print" [size]="13" /> Mascota</dt>
              <dd>
                {{ cita.mascota.nombre }}
                <span class="cd__empty">{{ cita.mascota.raza || cita.mascota.especie }}@if (cita.mascota.tamano) { · {{ cita.mascota.tamano | lowercase }} }</span>
                @if (cita.mascota.comportamiento) { <em class="cd__aviso">{{ cita.mascota.comportamiento }}</em> }
              </dd>
            </div>
          }
          @if (cita.recurso) {
            <div>
              <dt><lucide-icon name="door-open" [size]="13" /> Cabina</dt>
              <dd>{{ cita.recurso.nombre }}</dd>
            </div>
          }
          <div>
            <dt><lucide-icon name="phone" [size]="13" /> Teléfono</dt>
            <dd>
              @if (cita.cliente_telefono) {
                <a [href]="'tel:' + cita.cliente_telefono">{{ cita.cliente_telefono }}</a>
              } @else { <span class="cd__empty">Sin teléfono</span> }
            </dd>
          </div>
          <div>
            <dt><icono-whatsapp [size]="13" /> WhatsApp</dt>
            <dd>
              @if (whatsappUrl(); as wa) {
                <a class="wa-mini" [href]="wa" target="_blank" rel="noopener noreferrer">
                  <icono-whatsapp [size]="14" /> Escribir por WhatsApp
                </a>
              } @else { <span class="cd__empty">Sin WhatsApp</span> }
            </dd>
          </div>
          <div>
            <dt><lucide-icon name="mail" [size]="13" /> Email</dt>
            <dd>
              @if (cita.cliente_email) {
                <a [href]="'mailto:' + cita.cliente_email">{{ cita.cliente_email }}</a>
              } @else { <span class="cd__empty">Sin email</span> }
            </dd>
          </div>
          <div>
            <dt><lucide-icon name="hash" [size]="13" /> Código público</dt>
            <!-- Entero, no recortado: es el código que el cliente dice por teléfono y que
                 el mostrador tiene que poder comparar letra a letra. -->
            <dd class="cd__mono">{{ codigoBonito(cita.codigo_publico) || '—' }}</dd>
          </div>
        </dl>

        <section class="cd__block">
          <h4>{{ auth.termino('servicios') }}</h4>
          @if ((cita.servicios || []).length === 0) {
            <p class="cd__empty">Sin servicios registrados.</p>
          } @else {
            <ul class="cd__srv">
              @for (s of cita.servicios || []; track s.id_servicio) {
                <li>
                  <span>
                    {{ s.servicio?.nombre || 'Servicio #' + s.id_servicio }}@if (s.variante_snapshot) { · {{ s.variante_snapshot }} }
                  </span>
                  <em>{{ s.duracion_snapshot_min }} min</em>
                  <!-- Mientras no se cobre, un servicio con rango enseña el rango: el precio final
                       se escribe al completar y cobrar. -->
                  @if (rangoLinea(s); as r) {
                    <strong>{{ textoRango(r) }}</strong>
                  } @else {
                    <strong>{{ s.precio_snapshot | moneda }}</strong>
                  }
                </li>
              }
            </ul>
          }
          <p class="cd__total">
            <span>Total@if (cita.tipo_cobro === 'ASESORIA') { <em class="cd__asesoria">Asesoría · sin cobro</em> }</span>
            @if (rangoTotal(); as r) {
              <strong>{{ textoRango(r) }}</strong>
            } @else {
              <strong>{{ cita.monto_total | moneda }}</strong>
            }
          </p>
          @if (abono() > 0) {
            <p class="cd__abono">
              <span>
                Abono {{ cita.pago_estado === 'aprobado' ? 'recibido' : 'pedido' }}
                @if (cita.pago_estado === 'aprobado') {
                  <em>{{ cita.id_caja_abono ? '· en caja' : '· por asentar' }}</em>
                }
              </span>
              <strong>− {{ abono() | moneda }}</strong>
            </p>
            @if (cita.pago_estado === 'aprobado') {
              <p class="cd__total cd__total--saldo">
                <span>Saldo por cobrar</span>
                <strong>{{ saldo() | moneda }}</strong>
              </p>
            }
          }
        </section>

        @if (cita.requiere_pago) {
          <section class="cd__block">
            <h4>{{ abono() > 0 ? 'Abono para reservar' : 'Pago adelantado' }}</h4>
            <p class="cd__pago">
              <span class="badge"
                    [class.b-warn]="cita.pago_estado === 'pendiente_validacion'"
                    [class.b-ok]="cita.pago_estado === 'aprobado'"
                    [class.b-err]="cita.pago_estado === 'rechazado'"
                    [class.b-off]="cita.pago_estado === 'no_aplica'">
                {{ pagoLabel() }}
              </span>
            </p>
            @if (cita.pago_rechazo_motivo) {
              <p class="cd__empty">Motivo: {{ cita.pago_rechazo_motivo }}</p>
            }
          </section>
        }

        @if (cita.metodoPago || (cita.pagos && cita.pagos.length > 0)) {
          <section class="cd__block">
            <h4>Cobro</h4>
            @if (cita.pagos && cita.pagos.length > 0) {
              <ul class="cd__srv">
                @for (p of cita.pagos; track p.id_pago) {
                  <li>
                    <span>{{ p.metodoPago?.nombre || 'Forma #' + p.id_metodo_pago }}</span>
                    <em></em>
                    <strong>{{ p.valor | moneda }}</strong>
                  </li>
                }
              </ul>
            } @else {
              <p class="cd__pago">
                <span class="badge b-ok">{{ cita.metodoPago?.nombre }}</span>
              </p>
            }
          </section>
        }

        @if (cita.notas) {
          <section class="cd__block">
            <h4>Notas</h4>
            <p class="cd__notas">{{ cita.notas }}</p>
          </section>
        }

        <!-- Solo cuando un servicio de la cita lo exige: sin él no se puede cobrar. -->
        @if (requiereConsentimiento() && auth.negocio(); as neg) {
          <section class="cd__block">
            <reserva-consentimiento [idNegocio]="neg.id_negocio" [idCita]="cita.id_cita" />
          </section>
        }

        <!-- Historia del cliente: el profesional la lee y anota la nota de esta sesión. -->
        @if (conHistoria() && auth.negocio(); as neg) {
          <section class="cd__block">
            <reserva-historia [idNegocio]="neg.id_negocio" [idCita]="cita.id_cita"
                              [idMascota]="cita.id_mascota ?? null" [compacto]="true" />
          </section>
        }

        @if (cita.cancelado_motivo) {
          <section class="cd__block cd__block--warn">
            <h4>Cancelación</h4>
            <p>{{ cita.cancelado_motivo }} <em>({{ cita.cancelado_por }})</em></p>
          </section>
        }
      </div>
    }
  `,
  styles: [`
    .cd { display: flex; flex-direction: column; gap: 1.1rem; }

    .cd__head { display: flex; align-items: center; gap: .75rem; }
    .cd__avatar {
      width: 44px; height: 44px; border-radius: var(--radius-full); flex-shrink: 0;
      display: flex; align-items: center; justify-content: center;
      color: #fff; font-weight: 700; font-size: .95rem; letter-spacing: .02em;
    }
    .cd__ident { display: flex; flex-direction: column; min-width: 0; flex: 1; }
    .cd__ident strong { font-size: 1.05rem; color: var(--color-text-primary); }
    .cd__code { font-size: .75rem; color: var(--color-text-muted); }

    .cd__when {
      display: flex; align-items: center; gap: .7rem;
      padding: .8rem .9rem; border-radius: var(--radius-md);
      background: color-mix(in srgb, var(--color-primary) 6%, transparent);
      color: var(--color-primary);
      div { display: flex; flex-direction: column; }
      strong { color: var(--color-text-primary); font-size: .9rem; text-transform: capitalize; }
      span { color: var(--color-text-secondary); font-size: .82rem; }
    }

    .cd__grid {
      display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
      gap: .85rem; margin: 0;
      > div { min-width: 0; }
      dt {
        display: flex; align-items: center; gap: .3rem;
        font-size: .72rem; text-transform: uppercase; letter-spacing: .04em;
        color: var(--color-text-muted); font-weight: 600; margin-bottom: .2rem;
      }
      dd { margin: 0; font-size: .9rem; color: var(--color-text-primary); overflow-wrap: anywhere; }
      dd a { color: var(--color-primary); text-decoration: none; }
      dd a:hover { text-decoration: underline; }
      dd a.wa-mini { color: #128C4A; }
      dd a.wa-mini:hover { text-decoration: none; }
    }
    .cd__mono { font-family: ui-monospace, 'SFMono-Regular', Menlo, monospace; font-size: .85rem; }
    .cd__empty { color: var(--color-text-muted); font-size: .85rem; }

    .cd__block {
      border-top: 1px solid var(--color-border); padding-top: .9rem;
      h4 { margin: 0 0 .5rem; font-size: .78rem; text-transform: uppercase;
           letter-spacing: .04em; color: var(--color-text-muted); }
      &--warn { color: var(--color-error); }
    }

    .cd__srv {
      list-style: none; padding: 0; margin: 0;
      display: flex; flex-direction: column; gap: .4rem;
      li {
        display: grid; grid-template-columns: 1fr auto auto; gap: .6rem; align-items: baseline;
        font-size: .88rem;
        span { color: var(--color-text-primary); min-width: 0; overflow-wrap: anywhere; }
        em { font-style: normal; color: var(--color-text-muted); font-size: .78rem; }
        strong { color: var(--color-text-primary); font-variant-numeric: tabular-nums; }
      }
    }
    .cd__total {
      display: flex; justify-content: space-between; align-items: baseline;
      margin: .7rem 0 0; padding-top: .6rem; border-top: 1px dashed var(--color-border);
      span { color: var(--color-text-secondary); font-size: .85rem; }
      strong { font-size: 1.15rem; font-weight: 800; color: var(--color-text-primary); }
    }
    .cd__pago { margin: 0; }
    .cd__abono {
      display: flex; justify-content: space-between; align-items: baseline; margin: .45rem 0 0;
      font-size: .85rem; color: var(--color-text-secondary);
      em { font-style: normal; color: var(--color-text-muted); }
      strong { font-variant-numeric: tabular-nums; }
    }
    .cd__total--saldo strong { color: var(--color-primary); }
    .cd__asesoria {
      margin-left: .5rem; padding: .1rem .5rem; border-radius: 999px; font-style: normal;
      font-size: .72rem; font-weight: 600;
      background: color-mix(in srgb, var(--color-primary) 10%, transparent); color: var(--color-primary);
    }
    .cd__aviso { display: block; font-style: normal; font-size: .78rem; color: var(--color-warning, #b45309); }
    .cd__notas {
      margin: 0; font-size: .88rem; color: var(--color-text-secondary);
      background: var(--color-bg-muted); padding: .65rem .8rem; border-radius: var(--radius-md);
      white-space: pre-wrap; overflow-wrap: anywhere;
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CitaDetalleComponent {
  /** `K3M79QXP` → `K3M7-9QXP`. Un código antiguo (UUID) se muestra tal cual. */
  readonly codigoBonito = formatearCodigoCita;
  readonly auth = inject(AuthService);
  private readonly paises = inject(PaisesService);
  private readonly monedas = inject(MonedaService);

  constructor() {
    // El indicativo sale del catálogo de países; se pide una vez por sesión (después es memoria).
    this.paises.cargar().subscribe();
  }

  /**
   * Enlace `wa.me` al cliente, o `null` si no hay un número al que enlazar.
   *
   * `wa.me` exige el número completo con indicativo y sin signos. Si el teléfono guardado ya
   * viene en E.164 (`+56912345678`) se usa tal cual; si es nacional (`3001112233`, `03001112233`)
   * se le antepone el indicativo del país de la cita o, en su defecto, el del negocio. Sin
   * indicativo conocido no se pinta el enlace: uno sin prefijo abre el chat con un número ajeno.
   */
  readonly whatsappUrl = computed(() => {
    const c = this.citaSig();
    const tel = c?.cliente_telefono?.trim();
    if (!c || !tel) return null;

    let digitos = tel.replace(/\D/g, '');
    if (!digitos) return null;

    if (!tel.startsWith('+')) {
      const pais = this.paises.porCodigo(c.cliente_pais || this.auth.negocio()?.pais || 'CO');
      if (!pais) return null;
      const cc = pais.indicativo.replace('+', '');
      const yaInternacional = digitos.startsWith(cc) && digitos.length === cc.length + pais.largo;
      if (!yaInternacional) digitos = cc + digitos.replace(/^0+/, '');
    }
    return `https://wa.me/${digitos}`;
  });

  // ── Perfil del rubro ──
  readonly requiereConsentimiento = computed(() =>
    this.auth.tieneFuncion('consentimiento')
    && (this.citaSig()?.servicios ?? []).some(s => s.servicio?.requiere_consentimiento));
  readonly abono = computed(() => Number(this.citaSig()?.monto_abono ?? 0));
  /**
   * Historial y seguimiento: con la función encendida, permiso para leerla y una cita ligada a un
   * cliente (sin teléfono válido no hay ficha a la que anotar).
   */
  readonly conHistoria = computed(() =>
    this.auth.tieneFuncion('ficha')
    && (this.auth.puedeAccion('agenda_ficha') || this.auth.puedeAccion('clientes_ficha_ver'))
    && !!this.citaSig()?.id_persona_negocio);

  /** Una cita cobrada ya tiene su precio real; antes, un servicio con rango muestra el rango. */
  private readonly sinCobrar = computed(() => {
    const e = this.citaSig()?.estado;
    return e === 'pendiente' || e === 'confirmada';
  });

  rangoLinea(s: CitaServicioDetalle): { min: number | null; max: number | null } | null {
    if (!this.sinCobrar()) return null;
    const min = s.servicio?.precio_min != null ? Number(s.servicio.precio_min) : null;
    const max = s.servicio?.precio_max != null ? Number(s.servicio.precio_max) : null;
    return min == null && max == null ? null : { min, max };
  }

  /** Suma de los rangos (los servicios de precio fijo suman su precio a los dos extremos). */
  readonly rangoTotal = computed(() => {
    const lineas = this.citaSig()?.servicios ?? [];
    if (!lineas.some(l => this.rangoLinea(l))) return null;
    let min = 0; let max = 0;
    for (const l of lineas) {
      const r = this.rangoLinea(l);
      const fijo = Number(l.precio_snapshot ?? 0);
      min += r ? (r.min ?? r.max ?? fijo) : fijo;
      max += r ? (r.max ?? r.min ?? fijo) : fijo;
    }
    return { min, max };
  });

  textoRango(r: { min: number | null; max: number | null }): string {
    const f = (n: number) => this.monedas.formatear(n);
    if (r.min != null && r.max != null) return r.min === r.max ? f(r.min) : `${f(r.min)} - ${f(r.max)}`;
    return r.min != null ? `Desde ${f(r.min)}` : `Hasta ${f(r.max ?? 0)}`;
  }
  readonly saldo = computed(() => Math.max(0, Number(this.citaSig()?.monto_total ?? 0) - this.abono()));

  private readonly citaSig = signal<Cita | null>(null);

  @Input() set cita(v: Cita | null) { this.citaSig.set(v); }
  get cita(): Cita | null { return this.citaSig(); }

  readonly estadoLabel = computed(() => {
    const c = this.citaSig();
    return c ? (ESTADO_LABELS[c.estado] ?? c.estado) : '';
  });

  readonly pagoLabel = computed(() => {
    const c = this.citaSig();
    return c ? (PAGO_LABELS[c.pago_estado] ?? c.pago_estado) : '';
  });

  readonly badge = computed(() => {
    const c = this.citaSig();
    return c ? badgeEstado(c.estado) : 'b-off';
  });

  readonly duracionMin = computed(() => {
    const c = this.citaSig();
    if (!c) return 0;
    return Math.round(
      (new Date(c.fecha_hora_fin).getTime() - new Date(c.fecha_hora_inicio).getTime()) / 60_000,
    );
  });

  readonly colorPro = computed(() =>
    this.citaSig()?.profesional?.color_hex || 'var(--color-primary)',
  );

  readonly iniciales = computed(() => {
    const nombre = this.citaSig()?.cliente_nombre?.trim() || '';
    if (!nombre) return '?';
    const partes = nombre.split(/\s+/).filter(Boolean);
    return ((partes[0]?.[0] ?? '') + (partes[1]?.[0] ?? '')).toUpperCase() || '?';
  });
}
