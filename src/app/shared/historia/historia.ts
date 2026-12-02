import { ChangeDetectionStrategy, Component, Input, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { LucideAngularModule } from 'lucide-angular';

import { AuthService } from '../../core/services/auth.service';
import { PerfilApiService } from '../../core/services/perfil-api.service';
import { ToastService } from '../../core/services/toast.service';
import { FichaEntrada, Mascota, TIPOS_FICHA, TipoFicha } from '../../core/models';
import { SerieMedida, seriesDeMedidas } from './medidas';

/** Los tipos que se ofrecen al anotar. Consentimiento tiene su propio flujo en la cita. */
const TIPOS_ANOTAR: TipoFicha[] = ['EVOLUCION', 'VALORACION', 'PLAN', 'NOTA', 'CONTRAINDICACION'];

interface MedidaForm { nombre: string; valor: string; unidad: string }

/**
 * Historial y seguimiento de un cliente (o de su mascota): la función `ficha` del perfil.
 *
 * Es genérico a propósito —fisioterapia, consultorio, veterinaria, estética— y por eso no hay un
 * solo campo clínico: cada anotación es un tipo, texto libre y, si hace falta, **medidas** con
 * nombre libre (Dolor 0-10, Peso, Flexión de rodilla). Las medidas con el mismo nombre se
 * agrupan arriba en «Seguimiento» con su evolución: eso es lo que el paciente quiere ver.
 *
 * Se usa en dos sitios: la ficha del cliente (Clientes) y el detalle de la cita que se atiende
 * (`[idCita]`), donde la nota nueva queda ligada a esa cita y el backend deduce el cliente.
 *
 * No hay «editar»: lo equivocado se anula y se anota de nuevo.
 */
@Component({
  selector: 'reserva-historia',
  standalone: true,
  imports: [LucideAngularModule, DatePipe],
  templateUrl: './historia.html',
  styleUrl: './historia.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HistoriaComponent {
  private readonly api = inject(PerfilApiService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);

  private readonly persona = signal<string | null>(null);
  private readonly cita = signal<number | null>(null);

  @Input() idNegocio = 0;
  @Input() set idPersona(v: string | null | undefined) { this.persona.set(v || null); this.recargar(); }
  @Input() set idCita(v: number | null | undefined) { this.cita.set(v || null); this.recargar(); }
  /** Mascota de la cita: la anotación nueva va a ella. */
  @Input() idMascota: string | null = null;
  /** Mascotas del cliente (Clientes): se elige a cuál va la anotación. */
  @Input() mascotas: Mascota[] = [];
  /** En el detalle de la cita: tres anotaciones y el resto plegado. */
  @Input() compacto = false;

  readonly entradas = signal<FichaEntrada[]>([]);
  readonly cargando = signal(false);
  readonly verTodo = signal(false);
  readonly formAbierto = signal(false);
  readonly guardando = signal(false);
  readonly anulando = signal<number | null>(null);

  // Formulario
  readonly tipo = signal<TipoFicha>('EVOLUCION');
  readonly titulo = signal('');
  readonly contenido = signal('');
  readonly medidas = signal<MedidaForm[]>([]);
  readonly archivo = signal<File | null>(null);
  readonly mascotaElegida = signal<string>('');

  readonly tiposAnotar = TIPOS_FICHA.filter(t => TIPOS_ANOTAR.includes(t.clave));
  readonly puedeAnotar = computed(() =>
    this.auth.puedeAccion('clientes_ficha_editar') || this.auth.puedeAccion('agenda_ficha'));
  readonly puedeAnular = computed(() => this.auth.puedeAccion('clientes_ficha_editar'));
  readonly cliente = computed(() => this.auth.termino('cliente', true));

  readonly series = computed<SerieMedida[]>(() => seriesDeMedidas(this.entradas()));
  /** Nombres ya usados, para que la segunda sesión escriba «Dolor (EVA)» igual que la primera. */
  readonly nombresMedida = computed(() => {
    const vistos = new Map<string, string | null>();
    for (const e of this.entradas()) for (const m of e.indicadores ?? []) {
      if (!vistos.has(m.nombre)) vistos.set(m.nombre, m.unidad);
    }
    return [...vistos.entries()].map(([nombre, unidad]) => ({ nombre, unidad }));
  });
  readonly visibles = computed(() => {
    const todas = this.entradas();
    return this.compacto && !this.verTodo() ? todas.slice(0, 3) : todas;
  });
  readonly ayuda = computed(() =>
    TIPOS_FICHA.find(t => t.clave === this.tipo())?.ayuda || 'Escribe lo que convenga recordar.');

  private negocio(): number {
    return this.idNegocio || this.auth.negocio()?.id_negocio || 0;
  }

  meta(tipo: TipoFicha) {
    return TIPOS_FICHA.find(t => t.clave === tipo) ?? { clave: tipo, etiqueta: tipo, icono: 'file-text' };
  }

  esDeEstaCita(e: FichaEntrada): boolean {
    return !!this.cita() && e.id_cita === this.cita();
  }

  private recargar(): void {
    const neg = this.negocio();
    const persona = this.persona();
    const cita = this.cita();
    if (!neg || (!persona && !cita)) { this.entradas.set([]); return; }
    this.cargando.set(true);
    this.api.listarFicha(neg, { idPersona: persona, idCita: persona ? null : cita }).subscribe({
      next: r => {
        // El consentimiento tiene su propio bloque en la cita; aquí sigue contando como historia.
        this.entradas.set(r?.data ?? []);
        this.cargando.set(false);
      },
      error: () => { this.entradas.set([]); this.cargando.set(false); },
    });
  }

  abrirForm(): void {
    this.tipo.set(this.entradas().length === 0 && !this.cita() ? 'VALORACION' : 'EVOLUCION');
    this.titulo.set('');
    this.contenido.set('');
    this.archivo.set(null);
    this.mascotaElegida.set(this.idMascota || this.mascotas[0]?.id_mascota || '');
    // La segunda sesión arranca con las medidas de siempre, vacías: solo hay que poner el número.
    this.medidas.set(this.nombresMedida().slice(0, 4).map(m => ({ nombre: m.nombre, valor: '', unidad: m.unidad ?? '' })));
    this.formAbierto.set(true);
  }

  agregarMedida(): void {
    this.medidas.update(l => [...l, { nombre: '', valor: '', unidad: '' }]);
  }

  editarMedida(i: number, campo: keyof MedidaForm, valor: string): void {
    this.medidas.update(l => l.map((m, k) => {
      if (k !== i) return m;
      const nueva = { ...m, [campo]: valor };
      // Al escribir un nombre conocido se completa su unidad.
      if (campo === 'nombre' && !m.unidad) {
        const conocida = this.nombresMedida().find(x => x.nombre.toLowerCase() === valor.trim().toLowerCase());
        if (conocida?.unidad) nueva.unidad = conocida.unidad;
      }
      return nueva;
    }));
  }

  quitarMedida(i: number): void {
    this.medidas.update(l => l.filter((_, k) => k !== i));
  }

  elegirArchivo(ev: Event): void {
    this.archivo.set((ev.target as HTMLInputElement).files?.[0] ?? null);
  }

  guardar(): void {
    const neg = this.negocio();
    if (!neg || this.guardando()) return;
    const indicadores = this.medidas()
      .filter(m => m.nombre.trim() && m.valor.trim() !== '' && Number.isFinite(Number(m.valor.replace(',', '.'))))
      .map(m => ({ nombre: m.nombre.trim(), valor: Number(m.valor.replace(',', '.')), unidad: m.unidad.trim() || null }));
    const contenido = this.contenido().trim();
    const titulo = this.titulo().trim();
    if (!contenido && !titulo && !indicadores.length && !this.archivo()) {
      this.toast.error('Escribe algo o registra una medida.');
      return;
    }
    this.guardando.set(true);
    this.api.anotarFicha(neg, {
      tipo: this.tipo(),
      id_cita: this.cita(),
      id_persona_negocio: this.cita() ? null : this.persona(),
      id_mascota: this.idMascota || this.mascotaElegida() || null,
      titulo: titulo || null,
      contenido: contenido || null,
      indicadores: indicadores.length ? indicadores : null,
    }, this.archivo()).subscribe({
      next: () => {
        this.guardando.set(false);
        this.formAbierto.set(false);
        this.toast.success('Anotado en la historia.');
        this.recargar();
      },
      error: e => {
        this.guardando.set(false);
        this.toast.error(e?.error?.message || 'No se pudo guardar la anotación.');
      },
    });
  }

  /** Dos clics: el primero pregunta, el segundo anula. Sin diálogo modal encima de otro modal. */
  anular(e: FichaEntrada): void {
    if (this.anulando() !== e.id_ficha) { this.anulando.set(e.id_ficha); return; }
    this.api.eliminarFicha(e.id_ficha, this.negocio()).subscribe({
      next: () => { this.anulando.set(null); this.recargar(); },
      error: err => { this.anulando.set(null); this.toast.error(err?.error?.message || 'No se pudo anular.'); },
    });
  }

  descargar(e: FichaEntrada): void {
    this.api.descargarArchivoFicha(e.id_ficha, this.negocio()).subscribe({
      next: blob => {
        const url = URL.createObjectURL(blob);
        window.open(url, '_blank');
        setTimeout(() => URL.revokeObjectURL(url), 30_000);
      },
      error: () => this.toast.error('No se pudo abrir el archivo.'),
    });
  }

  valorTexto(v: number, unidad: string | null): string {
    const n = Number.isInteger(v) ? String(v) : v.toLocaleString('es-CO', { maximumFractionDigits: 2 });
    if (!unidad) return n;
    // «8/10», «130°», «40%» van pegados; «22 cm», «12 s» llevan espacio.
    return /^[/°%]/.test(unidad) ? `${n}${unidad}` : `${n} ${unidad}`;
  }
}
