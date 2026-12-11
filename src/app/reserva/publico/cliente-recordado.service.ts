import { Injectable, PLATFORM_ID, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

/** Lo que se recuerda del cliente que vuelve a agendar desde su propio celular. */
export interface ClienteRecordado {
  nombre: string;
  telefono: string;
  pais: string;
  email: string;
}

/** Cuánto se recuerdan los datos: 180 días (un cliente de barbería vuelve cada 2–6 semanas). */
const VIGENCIA_MS = 1000 * 60 * 60 * 24 * 180;

/**
 * Los datos de contacto del cliente, guardados EN SU NAVEGADOR y por negocio, para que la
 * segunda reserva no le pida escribirlo todo otra vez.
 *
 * Por qué en el navegador y no buscando por teléfono en el servidor: un endpoint público que a
 * cambio de un número devuelve el nombre y el correo de su dueño es un directorio de clientes
 * servido a cualquiera que pruebe números (ver `clienteController.buscarPorTelefono`, que por
 * eso es solo del panel). Aquí el dato nunca sale del aparato de quien lo escribió.
 *
 * El servidor, de todas formas, reconoce al cliente por su teléfono al crear la cita: no se
 * duplica la ficha aunque el formulario llegue vacío. Esto es solo comodidad.
 */
@Injectable({ providedIn: 'root' })
export class ClienteRecordadoService {
  private readonly platformId = inject(PLATFORM_ID);

  private clave(idNegocio: number) { return `escalapp.clienteReserva.${idNegocio}`; }

  leer(idNegocio: number | null | undefined): ClienteRecordado | null {
    if (idNegocio == null || !isPlatformBrowser(this.platformId)) return null;
    try {
      const crudo = localStorage.getItem(this.clave(idNegocio));
      if (!crudo) return null;
      const s = JSON.parse(crudo);
      const vale = s && s.v === 1 && Number.isFinite(s.guardado) && Date.now() - s.guardado <= VIGENCIA_MS;
      if (!vale) { localStorage.removeItem(this.clave(idNegocio)); return null; }
      const texto = (x: unknown, max: number) => (typeof x === 'string' ? x.slice(0, max) : '');
      const datos: ClienteRecordado = {
        nombre: texto(s.nombre, 150),
        telefono: texto(s.telefono, 30),
        pais: /^[A-Z]{2}$/.test(s.pais) ? s.pais : '',
        email: texto(s.email, 150),
      };
      return datos.nombre || datos.telefono ? datos : null;
    } catch {
      return null;
    }
  }

  guardar(idNegocio: number | null | undefined, datos: ClienteRecordado): void {
    if (idNegocio == null || !isPlatformBrowser(this.platformId)) return;
    try {
      localStorage.setItem(this.clave(idNegocio), JSON.stringify({
        v: 1,
        guardado: Date.now(),
        nombre: datos.nombre.trim(),
        telefono: datos.telefono.trim(),
        pais: datos.pais,
        email: datos.email.trim(),
      }));
    } catch {
      // Sin almacenamiento (modo privado lleno, etc.): simplemente no se recuerda.
    }
  }

  olvidar(idNegocio: number | null | undefined): void {
    if (idNegocio == null || !isPlatformBrowser(this.platformId)) return;
    try { localStorage.removeItem(this.clave(idNegocio)); } catch { /* noop */ }
  }
}
