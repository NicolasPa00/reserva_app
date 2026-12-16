export const environment = {
  production: true,
  apiUrl: 'https://api.escalapp.cloud/reserva',
  adminUrl: 'https://escalapp.cloud',
  /**
   * API de `/admin` para el panel del dueño (`@escalapp/cuenta`, ADR-037 F5): Inicio, Mis pagos y
   * Configuración llaman a los endpoints de la consola (regla 2 del plan: el backend no se mueve).
   */
  adminApiUrl: 'https://api.escalapp.cloud/admin',
  /** WhatsApp de soporte de EscalApp (el «escríbenos» del panel). */
  whatsappUrl: 'https://wa.me/573180332988',
  /**
   * Interruptor de emergencia (ADR-037 F3): `true` = «Mis pagos» vuelve a la de la consola
   * (`/admin/mis-pagos`, por el código de vuelta) en vez de la del panel. Se activa recompilando.
   */
  misPagosEnConsola: false,
  /**
   * El botón «?» del encabezado, que abre el Centro de ayuda.
   *
   * Apagado en producción mientras el catálogo de tutoriales esté a medio grabar: un centro de
   * ayuda con tres videos y treinta y nueve módulos vacíos enseña que no hay nada, y eso es peor
   * que no enseñar nada. Se enciende aquí y se redespliega; del lado del servidor hace falta
   * además `AYUDA_PUBLICA=true` (ver `admin_ws/docs/centro-de-ayuda.md`).
   */
  ayudaHabilitada: false,
};
