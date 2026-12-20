// ==========================================
// CONSTRUFACTU v0.9.45 - MÓDULO ESTABLE UNIFICADO
// ==========================================
if (window.emailjs) {
  emailjs.init({ publicKey: "hEeS9gPy3iQGPXBqw" });
} else {
  console.error("EmailJS no está disponible; no se podrán enviar correos de bienvenida.");
}
const ConstruFactu = window.ConstruFactu;
let cierreCopiaDescargada = false;
let cierrePinValido = false;
let cierreProcesando = false;
let cierrePinToken = 0;
let notaCanvasInicializado = false;
let notaDibujando = false;
let notaGomaActiva = false;
let notaUltimoPunto = null;

Object.assign(ConstruFactu, {
  DB_NAME: 'ConstruFactuDB_v0928',
  STORE_NAME: 'state_store',
  
  UI: {
    ocultarTodas() {
      ['view-login', 'view-menu', 'view-clientes', 'view-cliente-form', 'view-docs', 'view-doc-editor', 'view-gastos', 'view-gasto-form', 'view-tarifario', 'view-tarifario-form', 'view-estado', 'view-notas', 'view-config', 'view-ayuda'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.classList.add('hidden');
      });
    },
    sesionActiva: false, vistaActual: 'login',
    irA(destino, esPopState = false) {
      this.ocultarTodas();
      if (destino === 'login') {
        document.getElementById('view-login').classList.remove('hidden');
      } else if (destino === 'menu') {
        this.actualizarBadgesMenu();
        document.getElementById('view-menu').classList.remove('hidden');
      } else if (destino === 'clientes') {
        renderClientes();
        document.getElementById('view-clientes').classList.remove('hidden');
      } else if (destino === 'presupuestos' || destino === 'albaranes' || destino === 'facturas') {
        abrirListadoDocs(destino);
        document.getElementById('view-docs').classList.remove('hidden');
      } else if (destino === 'gastos') {
        renderGastos();
        document.getElementById('view-gastos').classList.remove('hidden');
      } else if (destino === 'tarifario') {
        renderTarifario();
        document.getElementById('view-tarifario').classList.remove('hidden');
      } else if (destino === 'estado') {
        renderEstado();
        document.getElementById('view-estado').classList.remove('hidden');
      } else if (destino === 'notas') {
        abrirVistaNotas();
        document.getElementById('view-notas').classList.remove('hidden');
      } else if (destino === 'config') {
        cargarVistaConfig();
        document.getElementById('view-config').classList.remove('hidden');
      } else if (destino === 'ayuda') {
        window.renderizarManual('empresa');
        document.getElementById('view-ayuda').classList.remove('hidden');
      }
      window.scrollTo(0, 0);
      setTimeout(this.actualizarBotonScroll, 80);
      const previa = this.vistaActual;
      this.sesionActiva = destino !== 'login'; this.vistaActual = destino;
      if (!esPopState && destino !== previa) {
        try {
          const estado = { vista: destino };
          if (destino === 'menu' && previa === 'login') {
            history.replaceState(estado, '', '#' + destino);
          } else {
            history.pushState(estado, '', '#' + destino);
          }
        } catch (error) {
          console.error('[navegación] No se pudo actualizar el historial:', error);
        }
      }
    },
    actualizarBadgesMenu() {
      const state = ConstruFactu.Store.state;
      document.getElementById('menu-empresa-nombre').textContent = state.empresa.nombre;
      document.getElementById('menu-empresa-nif').textContent = `NIF: ${state.empresa.nif}`;
      this.actualizarBadgeSincronizacion();
      
      const lic = ConstruFactu.Licensing.obtenerEstado();
      const menuBadge = document.querySelector('#view-menu .bg-amber-100');
      if (menuBadge) {
        menuBadge.textContent = lic.texto;
        menuBadge.className = `text-[10px] font-extrabold px-2 py-0.5 rounded ${lic.badgeClass}`;
      }
      const documentosActivos = (state.documentos || []).filter(d => !d.deletedAt);
      const clientesActivos = (state.clientes || []).filter(c => !c.deletedAt);
      const gastosActivos = (state.gastos || []).filter(g => !g.deletedAt);
      const tarifarioActivo = (state.catalogoPrecios || []).filter(p => !p.deletedAt);
      document.getElementById('badge-presupuestos').textContent = documentosActivos.filter(d => d.tipo === 'presupuesto').length;
      document.getElementById('badge-albaranes').textContent = documentosActivos.filter(d => d.tipo === 'albaran').length;
      document.getElementById('badge-facturas').textContent = documentosActivos.filter(d => d.tipo === 'factura' || d.tipo === 'rectificativa').length;
      document.getElementById('badge-clientes').textContent = `${clientesActivos.length} registrados`;
      document.getElementById('badge-gastos').textContent = `${gastosActivos.length} gastos`;
      document.getElementById('badge-tarifario').textContent = `${tarifarioActivo.length} partidas`;
      
      const logoBox = document.getElementById('menu-logo-box');
      logoBox.replaceChildren();
      if (typeof state.empresa.logo === 'string' && state.empresa.logo) {
        const imagen = document.createElement('img');
        imagen.className = 'w-full h-full object-cover';
        imagen.alt = `Logotipo de ${state.empresa.nombre || 'la empresa'}`;
        imagen.setAttribute('onerror', "this.style.display='none'");
        imagen.onerror = () => {
          imagen.style.display = 'none';
          logoBox.textContent = state.empresa.nombre || 'CF';
        };
        imagen.src = state.empresa.logo;
        logoBox.appendChild(imagen);
      } else {
        logoBox.textContent = state.empresa.nombre || 'CF';
      }
    },
    actualizarBadgeSincronizacion() {
      const badge = document.getElementById('dashboard-sync-status');
      if (!badge) return;
      const sincronizado = !!(
        ConstruFactu.FirebaseSync &&
        typeof ConstruFactu.FirebaseSync.estaConectado === 'function' &&
        ConstruFactu.FirebaseSync.estaConectado()
      );
      badge.textContent = sincronizado ? '☁️ Conectado' : '☁️ Sin conexión';
      badge.className = sincronizado
        ? 'text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800'
        : 'text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-600';
    },
    refrescarVistaActual() {
      if (document.getElementById('view-pdf') && !document.getElementById('view-pdf').classList.contains('hidden')) return;
      const visible = id => {
        const elemento = document.getElementById(id);
        return elemento && !elemento.classList.contains('hidden');
      };

      if (this.vistaActual === 'login' && typeof window.renderLogoEmpresaLogin === 'function') {
        window.renderLogoEmpresaLogin();
      } else if (this.vistaActual === 'menu' && visible('view-menu')) {
        this.actualizarBadgesMenu();
      } else if (this.vistaActual === 'clientes' && visible('view-clientes') && typeof window.renderClientes === 'function') {
        window.renderClientes();
      } else if (['presupuestos', 'albaranes', 'facturas'].includes(this.vistaActual) && visible('view-docs') && typeof window.renderListadoDocs === 'function') {
        window.renderListadoDocs();
      } else if (this.vistaActual === 'gastos' && visible('view-gastos') && typeof window.renderGastos === 'function') {
        window.renderGastos();
      } else if (this.vistaActual === 'tarifario' && visible('view-tarifario') && typeof window.renderTarifario === 'function') {
        window.renderTarifario();
      } else if (this.vistaActual === 'estado' && visible('view-estado') && typeof window.renderEstado === 'function') {
        window.renderEstado();
      } else if (this.vistaActual === 'notas' && visible('view-notas')) {
        if (typeof window.poblarSelectNotaClientes === 'function') window.poblarSelectNotaClientes();
        if (typeof window.renderNotas === 'function' && !document.getElementById('notas-listado-view')?.classList.contains('hidden')) {
          window.renderNotas();
        }
      } else if (this.vistaActual === 'config' && visible('view-config') && typeof window.cargarVistaConfig === 'function') {
        window.cargarVistaConfig();
      }
    },
    actualizarBotonScroll() {
      const btn = document.getElementById('btn-scroll-float');
      if (!btn) return;
      if (document.documentElement.scrollHeight > window.innerHeight + 90) btn.classList.remove('hidden');
      else btn.classList.add('hidden');
    }
  }
});

const capituloAjustes = { numero: 1, titulo: 'Ajustes de Empresa' };
const capitulosManual = {
  empresa: capituloAjustes,
  ajustes: capituloAjustes,
  presupuestos: { numero: 2, titulo: 'Presupuestos' },
  facturacion: { numero: 3, titulo: 'Facturación' },
  gastos: { numero: 4, titulo: 'Gastos' },
  tarifario: { numero: 5, titulo: 'Tarifario' },
  sincronizacion: { numero: 6, titulo: 'Sincronización' },
  copias: { numero: 7, titulo: 'Copias de Seguridad' },
  borrado: { numero: 8, titulo: 'Borrado y Cierre' },
  estado: { numero: 9, titulo: 'Mi Estado y Trimestres' },
  cdp: { numero: 10, titulo: 'Capítulos y Cálculo de Partidas' }
};

window.renderizarManual = function renderizarManual(capituloId) {
  const id = Object.prototype.hasOwnProperty.call(capitulosManual, capituloId) ? capituloId : 'empresa';
  const capitulo = capitulosManual[id];
  const numero = document.getElementById('manual-numero');
  const titulo = document.getElementById('manual-titulo');
  const texto = document.getElementById('manual-texto');
  if (!numero || !titulo || !texto) return;

  numero.textContent = `Capítulo ${capitulo.numero}`;
  titulo.textContent = capitulo.titulo;
  if (id === 'empresa' || id === 'ajustes') {
    texto.innerHTML = `
      <section class="mb-6 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-6">
        <h4 class="text-lg sm:text-xl font-extrabold text-slate-900">1. Sube el Logo de tu Empresa</h4>
        <p class="mt-3 text-base sm:text-lg leading-relaxed text-slate-700">En esta sección puedes subir el logo que aparecerá en tus presupuestos y facturas. Pulsa el botón 'Seleccionar archivo' y elige una imagen de tu ordenador. El logo se verá en la pantalla de inicio y en los PDFs.</p>
        <img src="assets/manual/01-ajustes-logo.png" style="max-width: 100%; border-radius: 8px; margin: 15px 0;" alt="Subir Logo">
      </section>
      <section class="mb-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 sm:p-6">
        <h4 class="text-lg sm:text-xl font-extrabold text-amber-900">2. Configuración de Facturación (¡Cuidado!)</h4>
        <p class="mt-3 text-base sm:text-lg leading-relaxed text-slate-700">Aquí se configura cómo se numeran tus facturas. La Serie es el prefijo (ej. F2026) y el Siguiente Número es el número que se asignará a la próxima factura. ⚠️ ¡Mucho ojo! No cambies esto si ya has emitido facturas, ya que Hacienda exige que los números sean correlativos y no tengan saltos.</p>
        <img src="assets/manual/02-ajustes-facturacion.png" style="max-width: 100%; border-radius: 8px; margin: 15px 0;" alt="Configuración Facturación">
      </section>`;
  } else if (id === 'presupuestos') {
    texto.innerHTML = `
      <section class="mb-2 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-6">
        <h4 class="text-lg sm:text-xl font-extrabold text-slate-900">Crear un presupuesto</h4>
        <p class="mt-3 text-base sm:text-lg leading-relaxed text-slate-700">Crea un presupuesto pulsando '+ Nuevo Documento'. Elige el cliente, añade las partidas (puedes escribirlas a mano o seleccionarlas directamente de tu Tarifario) y guarda. Desde la lista principal puedes descargar el PDF o convertirlo en factura.</p>
        <img src="assets/manual/10-manual-presupuestos.png" style="max-width: 100%;" alt="Presupuestos">
        <p class="mt-3 text-base sm:text-lg leading-relaxed text-slate-700">Para presupuestos grandes puedes organizar las partidas por capítulos con el interruptor 'Organizar por capítulos'. Y para calcular el precio unitario con su descomposición, pulsa el botón 🧮. Todo en el Capítulo 10.</p>
      </section>`;
  } else if (id === 'facturacion') {
    texto.innerHTML = `
      <section class="mb-2 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-6">
        <h4 class="text-lg sm:text-xl font-extrabold text-slate-900">Gestionar facturas</h4>
        <p class="mt-3 text-base sm:text-lg leading-relaxed text-slate-700">Tus presupuestos aceptados se pueden convertir en Factura Proforma. Una vez revisada, pulsa 'Emitir Factura Oficial' para que se le asigne un número de serie legal. Si te equivocas, usa el botón 'Rectificar'.</p>
        <img src="assets/manual/11-manual-facturacion.png" style="max-width: 100%;" alt="Facturación">
      </section>`;
  } else if (id === 'gastos') {
    texto.innerHTML = `
      <section class="mb-2 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-6">
        <h4 class="text-lg sm:text-xl font-extrabold text-slate-900">Registrar gastos</h4>
        <p class="mt-3 text-base sm:text-lg leading-relaxed text-slate-700">Registra tus compras y gastos (materiales, gasolina, etc.). Puedes añadir el proveedor, la categoría y usar el campo 'Observaciones' para apuntar detalles (ej. 'Material para obra de Juan').</p>
        <img src="assets/manual/12-manual-gastos.png" style="max-width: 100%;" alt="Gastos">
      </section>`;
  } else if (id === 'tarifario') {
    texto.innerHTML = `
      <section class="mb-2 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-6">
        <h4 class="text-lg sm:text-xl font-extrabold text-slate-900">Tu catálogo de precios</h4>
        <p class="mt-3 text-base sm:text-lg leading-relaxed text-slate-700">Es tu catálogo de precios. Añade tus partidas con su precio y unidad. Puedes importar o exportar tus precios en formato CSV/Excel para llevarlos siempre contigo.</p>
        <img src="assets/manual/13-manual-tarifario.png" style="max-width: 100%;" alt="Tarifario">
        <p class="mt-3 text-base sm:text-lg leading-relaxed text-slate-700">Si quieres calcular el precio de una partida por descomposición, pulsa el botón 🧮 de cada partida. Lo explicamos con detalle en el Capítulo 10 — Capítulos y Cálculo de Partidas.</p>
      </section>`;
  } else if (id === 'cdp') {
    texto.innerHTML = `
      <section class="mb-6 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-6">
        <h4 class="text-lg sm:text-xl font-extrabold text-slate-900">Organizar un presupuesto por capítulos</h4>
        <p class="mt-3 text-base sm:text-lg leading-relaxed text-slate-700">Cuando haces un presupuesto grande, conviene agrupar las partidas por capítulos (Demoliciones, Tabiquería, Electricidad...), como hacen los arquitectos. Así el cliente entiende mejor el presupuesto y tú ves el subtotal de cada parte.</p>
        <ol class="mt-3 list-decimal space-y-2 pl-6 text-base sm:text-lg leading-relaxed text-slate-700">
          <li>Abre un presupuesto (o crea uno nuevo).</li>
          <li>Activa el interruptor "Organizar por capítulos" arriba de las partidas. Se creará el CAPÍTULO I con todas tus partidas actuales dentro.</li>
        </ol>
        <img src="assets/manual-pdf/cap-1-toggle.png" class="max-w-full rounded shadow my-4" alt="Activar la organización por capítulos">
        <ol start="3" class="list-decimal space-y-2 pl-6 text-base sm:text-lg leading-relaxed text-slate-700">
          <li>Pulsa "+ Nuevo capítulo" para añadir más.</li>
          <li>Renombra cada capítulo con el nombre que quieras (ej. "Demoliciones", "Tabiquería seca").</li>
          <li>Mueve partidas entre capítulos con el desplegable "Capítulo" de cada línea, o usa las flechas ↑↓ para reordenar.</li>
        </ol>
        <img src="assets/manual-pdf/cap-2-capitulos.png" class="max-w-full rounded shadow my-4" alt="Capítulos y partidas del presupuesto">
        <ol start="6" class="list-decimal space-y-2 pl-6 text-base sm:text-lg leading-relaxed text-slate-700">
          <li>Al guardar, todos los capítulos deben tener nombre (si alguno se queda vacío, se bloquea el guardado con un aviso).</li>
          <li>En el PDF, los capítulos aparecen con sus subtotales y un resumen al final.</li>
        </ol>
        <img src="assets/manual-pdf/cap-3-subtotales.png" class="max-w-full rounded shadow my-4" alt="Subtotales por capítulo">
        <img src="assets/manual-pdf/cap-4-pdf.png" class="max-w-full rounded shadow my-4" alt="Capítulos y resumen en el PDF">
        <p class="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-base leading-relaxed text-slate-700"><strong>Nota:</strong> Si desactivas el interruptor, los capítulos se borran pero las partidas se conservan. Los presupuestos pequeños pueden hacerse sin capítulos como siempre.</p>
      </section>
      <section class="mb-6 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-6">
        <h4 class="text-lg sm:text-xl font-extrabold text-slate-900">Calcular el precio de una partida por descomposición (CDP)</h4>
        <p class="mt-3 text-base sm:text-lg leading-relaxed text-slate-700">¿Quieres saber por qué cobras lo que cobras? Con el Cálculo de Partida puedes desglosar el precio unitario: cuánto va a mano de obra, cuánto a materiales, cuánto a medios auxiliares, y qué porcentaje aplicas de costes indirectos, gastos generales y beneficio. La app suma todo y te da el Precio Unitario listo para usar.</p>
        <ol class="mt-3 list-decimal space-y-2 pl-6 text-base sm:text-lg leading-relaxed text-slate-700">
          <li>En cualquier línea de partida, pulsa el botón 🧮 "Calcular partida" (junto a los botones ✓ y X).</li>
        </ol>
        <img src="assets/manual-pdf/cdp-1-boton.png" class="max-w-full rounded shadow my-4" alt="Botón para calcular una partida">
        <ol start="2" class="list-decimal space-y-2 pl-6 text-base sm:text-lg leading-relaxed text-slate-700">
          <li>Se abre una ventana con tres secciones:
            <ul class="mt-2 list-disc space-y-1 pl-6">
              <li><strong>MANO DE OBRA:</strong> horas × precio por hora (ej. "Oficial 1ª: 0,5 h × 18 €/h").</li>
              <li><strong>MATERIALES:</strong> cantidad × unidad × precio (ej. "Placa PYL 12.5: 2 m² × 4,5 €/m²").</li>
              <li><strong>MEDIOS AUXILIARES:</strong> alquiler de maquinaria o parte proporcional de andamios.</li>
            </ul>
          </li>
          <li>Ajusta los porcentajes (por defecto 3% CI, 13% GG, 6% BI). Se pueden cambiar por partida.</li>
          <li>El modal calcula en vivo: Coste directo → + CI → Precio de coste → + GG → + BI → Precio Unitario.</li>
          <li>Pulsa "Usar este precio en la partida". El precio base y el total de la línea se actualizan.</li>
          <li>La descomposición queda guardada en la línea.</li>
        </ol>
        <img src="assets/manual-pdf/cdp-2-modal.png" class="max-w-full rounded shadow my-4" alt="Ventana de cálculo por descomposición">
        <img src="assets/manual-pdf/cdp-3-pie.png" class="max-w-full rounded shadow my-4" alt="Resultado y acciones del cálculo">
        <p class="mt-4 text-base sm:text-lg leading-relaxed text-slate-700"><strong>Nota sobre Ajustes:</strong> En Ajustes → Mi Empresa encontrarás el bloque "Porcentajes de Cálculo de Partidas (CDP)" para cambiar los valores por defecto (CI 3%, GG 13%, BI 6%).</p>
        <img src="assets/manual-pdf/cdp-4-porcentajes-ajustes.png" class="max-w-full rounded shadow my-4" alt="Porcentajes CDP en Ajustes">
        <p class="mt-4 text-base sm:text-lg leading-relaxed text-slate-700"><strong>Nota sobre el Tarifario:</strong> También puedes calcular partidas desde el Tarifario (botón 🧮 en el listado o en el formulario de nueva partida). Cuando insertes esa partida en un presupuesto, hereda la descomposición automáticamente.</p>
        <img src="assets/manual-pdf/cdp-5-tarifario.png" class="max-w-full rounded shadow my-4" alt="Cálculo CDP desde el Tarifario">
        <p class="mt-4 text-base sm:text-lg leading-relaxed text-slate-700"><strong>Nota sobre actualizar el Tarifario:</strong> Si la línea vino del Tarifario y ya tiene descomposición, verás un botón extra "Actualizar tarifario con esta descomposición" para empujar los cambios al catálogo.</p>
        <img src="assets/manual-pdf/cdp-6-actualizar-tarifario.png" class="max-w-full rounded shadow my-4" alt="Actualizar una partida del Tarifario desde CDP">
      </section>`;
  } else if (id === 'sincronizacion') {
    texto.innerHTML = `
      <section class="mb-2 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-6">
        <h4 class="text-lg sm:text-xl font-extrabold text-slate-900">Sincronizar dispositivos</h4>
        <p class="mt-3 text-base sm:text-lg leading-relaxed text-slate-700">Usa ConstruFactu en varios dispositivos a la vez. Vincula tu cuenta con el Código Nube y todos tus cambios se subirán a la nube automáticamente. Tus datos aparecerán en el otro dispositivo sin hacer nada.</p>
        <img src="assets/manual/14-manual-sincronizacion.png" style="max-width: 100%;" alt="Sincronización">
      </section>`;
  } else if (id === 'copias') {
    texto.innerHTML = `
      <section class="mb-6 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-6">
        <h4 class="text-lg sm:text-xl font-extrabold text-slate-900">1. ¿Para qué sirve la Copia de Seguridad?</h4>
        <p class="mt-3 text-base sm:text-lg leading-relaxed text-slate-700">Es muy importante guardar una copia de tus datos de vez en cuando. Es como hacer una fotografía de todos tus clientes, facturas y gastos. Si algún día tu ordenador falla o quieres pasar los datos a otro dispositivo, podrás recuperarlos usando este archivo.</p>
        <img src="assets/manual/04-manual-copia-seguridad.png" style="max-width: 100%; border-radius: 8px; margin: 15px 0;" alt="Copia de Seguridad">
      </section>
      <section class="mb-6 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-6">
        <h4 class="text-lg sm:text-xl font-extrabold text-slate-900">2. Guardar una Copia</h4>
        <p class="mt-3 text-base sm:text-lg leading-relaxed text-slate-700">Tienes dos formas de guardar tu copia:</p>
        <ol class="mt-2 list-decimal space-y-2 pl-6 text-base sm:text-lg leading-relaxed text-slate-700">
          <li>Pulsando 'Enviar copia por email': Se abrirá tu gestor de correo para que te lo envíes a ti mismo.</li>
          <li>Pulsando 'Descargar archivo (.json) en dispositivo': Se guardará un archivo en tu ordenador o móvil. ¡Guárdalo en un pendrive o en la nube!</li>
        </ol>
        <img src="assets/manual/05-manual-guardar-copia.png" style="max-width: 100%; border-radius: 8px; margin: 15px 0;" alt="Guardar Copia">
      </section>
      <section class="mb-6 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-6">
        <h4 class="text-lg sm:text-xl font-extrabold text-slate-900">3. Restaurar tus datos</h4>
        <p class="mt-3 text-base sm:text-lg leading-relaxed text-slate-700">Si has tenido un problema o estás en un ordenador nuevo, pulsa el botón 'Seleccionar archivo' en la sección 'Restaurar desde archivo JSON' y elige la copia que guardaste antes. ¡Todos tus datos volverán a aparecer como por arte de magia!</p>
        <img src="assets/manual/06-manual-restaurar.png" style="max-width: 100%; border-radius: 8px; margin: 15px 0;" alt="Restaurar Copia">
      </section>
      <section class="mb-2 rounded-2xl border border-blue-200 bg-blue-50 p-4 sm:p-6">
        <h4 class="text-lg sm:text-xl font-extrabold text-blue-900">4. Recordatorios</h4>
        <p class="mt-3 text-base sm:text-lg leading-relaxed text-slate-700">Para no olvidarte de hacer copias, puedes configurar un recordatorio en el desplegable 'Frecuencia de Recordatorio'. La app te avisará cada semana o cada mes para que no pierdas nada.</p>
      </section>`;
  } else if (id === 'borrado') {
    texto.innerHTML = `
      <section class="mb-6 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-6">
        <h4 class="text-lg sm:text-xl font-extrabold text-slate-900">1. Borrar Datos (Limpieza)</h4>
        <p class="mt-3 text-base sm:text-lg leading-relaxed text-slate-700">Si necesitas hacer limpieza, usa el botón 'Borrar datos'. Se abrirá una ventana donde podrás elegir qué quieres borrar (presupuestos, gastos, clientes...). Por seguridad, te pedirá tu PIN de administrador. ⚠️ Ten en cuenta que las facturas oficiales NUNCA se borran, ya que Hacienda obliga a conservarlas.</p>
        <img src="assets/manual/07-manual-borrar-datos.png" style="max-width: 100%; border-radius: 8px; margin: 15px 0;" alt="Borrar Datos">
      </section>
      <section class="mb-6 rounded-2xl border border-rose-200 bg-rose-50 p-4 sm:p-6">
        <h4 class="text-lg sm:text-xl font-extrabold text-rose-900">2. Cerrar Empresa y Empezar de Cero</h4>
        <p class="mt-3 text-base sm:text-lg leading-relaxed text-slate-700">Si vendes el negocio o quieres empezar desde cero, pulsa el botón rojo 'Cerrar Empresa'. La app te obligará a descargar una copia de seguridad, luego te pedirá tu PIN y, por último, tendrás que escribir la palabra 'CERRAR' para confirmar. Una vez hecho, la app se reiniciará completamente vacía.</p>
        <img src="assets/manual/08-manual-cerrar-empresa.png" style="max-width: 100%; border-radius: 8px; margin: 15px 0;" alt="Cerrar Empresa">
      </section>
      <section class="mb-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 sm:p-6">
        <h4 class="text-lg sm:text-xl font-extrabold text-emerald-900">3. Verificar Integridad Veri*Factu</h4>
        <p class="mt-3 text-base sm:text-lg leading-relaxed text-slate-700">El botón verde 'Verificar integridad Veri*Factu' comprueba que todas tus facturas están correctamente registradas y que nadie ha manipulado los datos. Si todo está bien, te mostrará un mensaje de éxito con el número de registros verificados.</p>
        <img src="assets/manual/09-manual-verificar-verifactu.png" style="max-width: 100%; border-radius: 8px; margin: 15px 0;" alt="Verificar VeriFactu">
      </section>`;
  } else if (id === 'estado') {
    texto.innerHTML = `
      <section class="mb-2 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-6">
        <h4 class="text-lg sm:text-xl font-extrabold text-slate-900">Consultar Mi Estado y Trimestres</h4>
        <p class="mt-3 text-base sm:text-lg leading-relaxed text-slate-700">Esta sección calcula automáticamente tu IVA (Modelo 303) de cada trimestre. Revisa tus cifras y, cuando estén listas, usa el botón para enviar los datos directamente a tu gestor o descargarlos para tu contabilidad.</p>
        <img src="assets/manual/15-manual-trimestres.png" style="max-width: 100%;" alt="Mi Estado y Trimestres">
      </section>`;
  } else {
    texto.textContent = `Contenido del capítulo ${capitulo.numero} en construcción...`;
  }

  document.querySelectorAll('[data-manual-capitulo]').forEach(boton => {
    const activo = boton.dataset.manualCapitulo === (id === 'ajustes' ? 'empresa' : id);
    boton.classList.toggle('is-active', activo);
    boton.setAttribute('aria-pressed', String(activo));
  });
};

window.addEventListener('construfactu:datosActualizados', event => {
  console.log('[SYNC] Redibujando vista activa tras recibir datos.', event.detail);
  ConstruFactu.UI.refrescarVistaActual();
});

/* ═══ EVENTOS DELEGADOS ═══ */
(function iniciarEventosDelegados() {
  ['click', 'input', 'change'].forEach(ev => document.addEventListener(ev, (e) => {
    for (let el = e.target; el && el.nodeType === 1; el = el.parentElement) {
      const nombre = el.getAttribute('data-' + ev);
      if (!nombre) continue;
      const fn = Object.prototype.hasOwnProperty.call(window, nombre) ? window[nombre] : null;
      if (typeof fn !== 'function' || /\[native code\]/.test(Function.prototype.toString.call(fn))) { console.error('[eventos] acción no permitida o inexistente:', nombre); continue; }
      let args = [];
      try { args = JSON.parse(el.getAttribute('data-' + ev + '-args') || '[]'); } catch (err) { console.error('[eventos] argumentos inválidos en', nombre); continue; }
      args = args.map(a => a === '$this' ? el : a === '$value' ? el.value : a);
      try {
        const r = fn.apply(window, args);
        if (r && typeof r.catch === 'function') r.catch(err => console.error('[' + nombre + ']', err));
      } catch (err) { console.error('[' + nombre + ']', err); }
      if (e.cancelBubble) break;
    }
  }));
})();

window.addEventListener('construfactu:verifactu-sin-firma', () => {
  avisar('Factura emitida sin firma. Carga un certificado en Ajustes para firmar automáticamente.', { tipo: 'aviso' });
});

// Botón "atrás" del móvil/navegador: vuelve a la vista anterior y cierra visor PDF y ventanas emergentes.
window.addEventListener('popstate', (event) => {
  const UI = ConstruFactu.UI;
  document.getElementById('view-pdf').classList.add('hidden');
  document.querySelectorAll('[id^="modal-"]').forEach(m => m.classList.add('hidden'));
  const destino = event.state?.vista;
  if (!destino) return; // En Inicio no se añade otro estado: el navegador puede salir de la app.
  if (destino === 'login' && UI.sesionActiva) return;
  if (!UI.sesionActiva && destino !== 'login') {
    UI.irA('login', true);
    return;
  }
  UI.irA(destino, true);
});
try {
  history.replaceState({ vista: ConstruFactu.UI.vistaActual }, '', '#' + ConstruFactu.UI.vistaActual);
} catch (error) {
  console.error('[navegación] No se pudo guardar la vista inicial en el historial:', error);
}

// SheetJS solo se descarga cuando se importa/exporta Excel (la app arranca sin red).
let _xlsxPromise = null;
function cargarXLSX() {
  if (typeof XLSX !== 'undefined') return Promise.resolve();
  if (!_xlsxPromise) _xlsxPromise = new Promise((ok, ko) => {
    const sc = document.createElement('script');
    sc.src = 'https://cdn.sheetjs.com/xlsx-0.20.2/package/dist/xlsx.full.min.js';
    sc.onload = ok;
    sc.onerror = () => { _xlsxPromise = null; ko(new Error('Para usar Excel se necesita conexión la primera vez.')); };
    document.head.appendChild(sc);
  });
  return _xlsxPromise;
}

/* ═══ DIÁLOGOS PROPIOS (sustituyen a alert / confirm / prompt) ═══
   Todos devuelven una Promesa y se encolan (nunca se solapan). Los textos se insertan con textContent:
   sin riesgo de inyección. Accesibles: role="dialog", foco atrapado, Esc cancela, Enter acepta. */
const Dialogo = {
  _cola: Promise.resolve(),
  _enc(fn) { const p = this._cola.then(fn); this._cola = p.catch(() => {}); return p; },
  _el(tag, cls, txt) { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; },
  _tipo(m) { m = String(m).trimStart(); if (m.startsWith('✅')) return 'ok'; if (m.startsWith('❌') || /^No se pudo/.test(m)) return 'error'; if (m.startsWith('⚠')) return 'aviso'; return 'info'; },
  _limpiar(m) { return String(m).replace(/^\s*(✅|❌|⚠️|⚠|🔑)\s*/, ''); },

  _abrir({ titulo, mensaje, tipo = 'info', botones, principal, alEscapar, input, extra }) {
    return this._enc(() => new Promise(resolve => {
      const previo = document.activeElement, refs = {};
      const raiz = this._el('div', 'fixed inset-0 z-[200] bg-slate-900/60 flex items-end sm:items-center justify-center p-4');
      raiz.id = 'dlg-root';
      const panel = this._el('div', 'w-full max-w-sm bg-white rounded-2xl shadow-2xl p-5 space-y-4 max-h-[90vh] overflow-y-auto');
      panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-modal', 'true'); panel.setAttribute('aria-labelledby', 'dlg-titulo');
      const colores = { ok: 'bg-emerald-100 text-emerald-700', error: 'bg-rose-100 text-rose-700', aviso: 'bg-amber-100 text-amber-700', info: 'bg-slate-100 text-slate-700' };
      const iconos = { ok: '✓', error: '✕', aviso: '!', info: 'i' };
      const cab = this._el('div', 'flex items-center gap-3');
      cab.appendChild(this._el('div', 'w-8 h-8 shrink-0 rounded-full flex items-center justify-center font-extrabold text-sm ' + colores[tipo], iconos[tipo]));
      const h = this._el('h2', 'font-extrabold text-base text-slate-900', titulo); h.id = 'dlg-titulo'; cab.appendChild(h);
      panel.appendChild(cab);
      const msg = this._el('p', 'text-sm text-slate-700 whitespace-pre-line', mensaje); msg.id = 'dlg-msg'; panel.appendChild(msg);
      let campo = null;
      if (input) {
        campo = this._el('input', 'w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm');
        campo.id = 'dlg-input'; campo.type = input.tipo || 'text'; campo.autocomplete = 'off';
        if (input.placeholder) campo.placeholder = input.placeholder;
        panel.appendChild(campo);
      }
      if (extra) panel.appendChild(extra.nodo);
      const cerrar = (valor) => { document.removeEventListener('keydown', teclas, true); raiz.remove(); if (previo && previo.focus) { try { previo.focus(); } catch (e) {} } resolve(valor); };
      const estilos = { primario: 'bg-slate-900 text-white', peligro: 'bg-rose-600 text-white', neutro: 'bg-slate-100 text-slate-700' };
      const fila = this._el('div', 'flex flex-wrap gap-2 justify-end pt-1');
      botones.forEach(b => {
        const btn = this._el('button', 'px-4 py-2.5 rounded-xl font-extrabold text-xs disabled:opacity-40 ' + estilos[b.estilo], b.texto);
        btn.type = 'button'; btn.setAttribute('data-dlg', b.id); if (b.deshabilitado) btn.disabled = true;
        btn.addEventListener('click', () => b.accion(cerrar, campo, btn));
        refs[b.id] = btn; fila.appendChild(btn);
      });
      panel.appendChild(fila); raiz.appendChild(panel);
      if (extra && extra.alCrear) extra.alCrear(refs);
      const teclas = (e) => {
        if (e.key === 'Escape' && alEscapar) { e.preventDefault(); e.stopPropagation(); alEscapar(cerrar); }
        else if (e.key === 'Enter' && e.target.tagName !== 'BUTTON' && e.target.tagName !== 'TEXTAREA' && principal && !refs[principal].disabled) { e.preventDefault(); e.stopPropagation(); refs[principal].click(); }
        else if (e.key === 'Tab') {
          const f = Array.from(panel.querySelectorAll('button:not([disabled]), input, a[href]'));
          if (!f.length) return;
          const i = f.indexOf(document.activeElement);
          if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
        }
      };
      document.addEventListener('keydown', teclas, true);
      document.body.appendChild(raiz);
      (campo || refs[principal] || fila.firstChild).focus();
    }));
  }
};

function avisar(mensaje, opc = {}) {
  const tipo = opc.tipo || Dialogo._tipo(mensaje);
  const titulos = { ok: 'Listo', error: 'No se pudo completar', aviso: 'Atención', info: 'Aviso' };
  return Dialogo._abrir({ titulo: opc.titulo || titulos[tipo], mensaje: Dialogo._limpiar(mensaje), tipo, principal: 'aceptar', alEscapar: c => c(),
    botones: [{ id: 'aceptar', texto: 'Entendido', estilo: 'primario', accion: c => c() }] });
}

function confirmar(mensaje, opc = {}) {
  return Dialogo._abrir({ titulo: opc.titulo || (opc.peligro ? 'Confirmar acción' : 'Confirmar'), mensaje: Dialogo._limpiar(mensaje), tipo: opc.peligro ? 'aviso' : 'info',
    principal: 'aceptar', alEscapar: c => c(false),
    botones: [{ id: 'cancelar', texto: opc.cancelar || 'Cancelar', estilo: 'neutro', accion: c => c(false) },
              { id: 'aceptar', texto: opc.aceptar || 'Aceptar', estilo: opc.peligro ? 'peligro' : 'primario', accion: c => c(true) }] });
}

function pedirTexto(mensaje, opc = {}) {
  return Dialogo._abrir({ titulo: opc.titulo || 'Introduce un valor', mensaje: Dialogo._limpiar(mensaje), tipo: opc.peligro ? 'aviso' : 'info',
    input: { tipo: opc.tipo || 'text', placeholder: opc.placeholder }, principal: 'aceptar', alEscapar: c => c(null),
    botones: [{ id: 'cancelar', texto: 'Cancelar', estilo: 'neutro', accion: c => c(null) },
              { id: 'aceptar', texto: opc.aceptar || 'Aceptar', estilo: opc.peligro ? 'peligro' : 'primario', accion: (c, campo) => c(campo.value) }] });
}

async function mostrarModalCompra() {
  const emailInicial = String((ConstruFactu.Store.state.auth || {}).email || '').trim();
  const caja = Dialogo._el('div', 'space-y-2');
  const etiquetaEmail = Dialogo._el('label', 'block text-xs font-bold text-slate-700', 'Tu email de usuario');
  etiquetaEmail.htmlFor = 'email-licencia';
  const inputEmail = Dialogo._el('input', 'w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-slate-50 text-sm');
  inputEmail.id = 'email-licencia';
  inputEmail.type = 'email';
  inputEmail.value = emailInicial;
  inputEmail.readOnly = true;
  caja.append(etiquetaEmail, inputEmail);

  const obtenerEmailActual = () => {
    const el = document.getElementById('email-licencia');
    return String((el ? el.value : emailInicial) || '').trim();
  };

  const asunto = 'Solicitud de Licencia ConstruFactu';

  return Dialogo._abrir({
    titulo: 'Activar Licencia PRO',
    mensaje: 'Para activar tu licencia anual de ConstruFactu PRO y recibir las instrucciones de instalación y bienvenida, contacta directamente conmigo. Te ayudaré con la configuración inicial y te enviaré tu código de activación.',
    extra: {
      nodo: caja,
      alCrear: (refs) => {
        if (refs.whatsapp) {
          refs.whatsapp.className = 'px-4 py-2.5 rounded-xl font-extrabold text-xs disabled:opacity-40 bg-emerald-600 hover:bg-emerald-700 text-white';
        }
      }
    },
    principal: 'whatsapp',
    alEscapar: c => c(false),
    botones: [
      { id: 'cerrar', texto: 'Cerrar', estilo: 'neutro', accion: c => c(false) },
      {
        id: 'whatsapp',
        texto: 'Contactar por WhatsApp',
        estilo: 'primario',
        accion: c => {
          const emailActual = obtenerEmailActual();
          const textoWhatsApp = `Hola, quiero activar mi licencia PRO de ConstruFactu. Mi email es: ${emailActual}`;
          const urlWhatsApp = `https://wa.me/34695709918?text=${encodeURIComponent(textoWhatsApp)}`;
          window.open(urlWhatsApp, '_blank', 'noopener,noreferrer');
          c(true);
        }
      },
      {
        id: 'email',
        texto: 'Enviar Email',
        estilo: 'primario',
        accion: c => {
          const emailActual = obtenerEmailActual();
          const cuerpo = `Hola, quiero activar mi licencia PRO. Mi email de usuario es: ${emailActual}`;
          window.location.href = `mailto:alfonsoarandagarcia@gmail.com?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(cuerpo)}`;
          c(true);
        }
      }
    ]
  });
}
window.mostrarModalCompra = mostrarModalCompra;

function mostrarRecordatorioPrueba() {
  const estado = ConstruFactu.Licensing.obtenerEstado();
  const empresa = ConstruFactu.Store.state.empresa || {};
  if (empresa.licenciaTipo === 'pro' || !/^PRUEBA/.test(estado.texto)) return Promise.resolve(false);

  const claveRecordatorio = 'construfactu_recordatorio_prueba';
  try {
    const ultimoAviso = Number(localStorage.getItem(claveRecordatorio));
    if (Number.isFinite(ultimoAviso) && Date.now() - ultimoAviso < 24 * 60 * 60 * 1000) {
      return Promise.resolve(false);
    }
    localStorage.setItem(claveRecordatorio, String(Date.now()));
  } catch (error) {
    console.error('[licencia] No se pudo guardar la frecuencia del recordatorio:', error);
  }

  const diasRestantes = Math.max(0, estado.diasRestantes || 0);
  const facturasRestantes = Math.max(0, estado.facturasRestantes || 0);
  const pluralizar = (cantidad, singular, plural) => `${cantidad} ${cantidad === 1 ? singular : plural}`;
  const disponibilidad = `Te quedan ${pluralizar(diasRestantes, 'día de prueba', 'días de prueba')} y ${pluralizar(facturasRestantes, 'factura', 'facturas')}.`;
  const mensaje = `${disponibilidad} Para no perder tus datos y seguir creando facturas sin límites, activa tu licencia PRO por solo 59€/año. ¡Es menos de lo que cuesta un café a la semana!`;

  return Dialogo._abrir({
    titulo: 'Estás usando la versión de prueba',
    mensaje,
    tipo: 'aviso',
    principal: 'mas-tarde',
    alEscapar: cerrar => cerrar(false),
    extra: {
      nodo: Dialogo._el('div', 'hidden'),
      alCrear: refs => {
        refs.whatsapp.className = 'px-4 py-2.5 rounded-xl font-extrabold text-xs disabled:opacity-40 bg-emerald-600 hover:bg-emerald-700 text-white';
      }
    },
    botones: [
      { id: 'mas-tarde', texto: 'Más tarde', estilo: 'neutro', accion: cerrar => cerrar(false) },
      {
        id: 'whatsapp',
        texto: 'Contactar por WhatsApp',
        estilo: 'primario',
        accion: cerrar => {
          window.open('https://wa.me/34695709918?text=Hola,%20quiero%20activar%20mi%20licencia%20PRO%20de%20ConstruFactu', '_blank', 'noopener,noreferrer');
          cerrar(true);
        }
      },
      {
        id: 'email',
        texto: 'Enviar Email',
        estilo: 'primario',
        accion: cerrar => {
          const asunto = encodeURIComponent('Activar licencia PRO de ConstruFactu');
          const cuerpo = encodeURIComponent('Hola, quiero activar mi licencia PRO de ConstruFactu.');
          window.location.href = `mailto:alfonsoarandagarcia@gmail.com?subject=${asunto}&body=${cuerpo}`;
          cerrar(true);
        }
      }
    ]
  });
}
window.mostrarRecordatorioPrueba = mostrarRecordatorioPrueba;

function pedirOpcionesBorrado() {
  const caja = Dialogo._el('div', 'space-y-3');
  const crearOpcion = (id, texto, marcada) => {
    const lab = Dialogo._el('label', 'flex items-start gap-2 text-sm text-slate-700 cursor-pointer');
    const chk = Dialogo._el('input', 'mt-0.5');
    chk.type = 'checkbox';
    chk.id = id;
    chk.checked = marcada;
    lab.appendChild(chk);
    lab.appendChild(Dialogo._el('span', null, texto));
    caja.appendChild(lab);
    return chk;
  };
  const chkPresupuestos = crearOpcion('chk-presupuestos', 'Borrar Presupuestos y Albaranes', true);
  const chkGastos = crearOpcion('chk-gastos', 'Borrar Gastos', true);
  const chkClientes = crearOpcion('chk-clientes', 'Borrar Clientes y Proveedores', false);
  const chkTarifario = crearOpcion('chk-tarifario', 'Borrar Tarifario (Catálogo de precios)', false);
  return Dialogo._abrir({
    titulo: 'Limpieza de datos',
    mensaje: 'Selecciona qué quieres borrar. Las facturas oficiales NUNCA se borran (obligación legal).',
    tipo: 'aviso',
    extra: { nodo: caja },
    principal: 'continuar',
    alEscapar: c => c(null),
    botones: [
      { id: 'cancelar', texto: 'Cancelar', estilo: 'neutro', accion: c => c(null) },
      { id: 'continuar', texto: 'Continuar', estilo: 'primario', accion: c => c({
        presupuestos: chkPresupuestos.checked,
        gastos: chkGastos.checked,
        clientes: chkClientes.checked,
        tarifario: chkTarifario.checked
      }) }
    ]
  });
}

function mostrarClaveRecuperacion(clave) {
  const caja = Dialogo._el('div', 'space-y-3');
  const k = Dialogo._el('div', 'font-mono text-base font-extrabold tracking-wider text-center bg-slate-50 border border-slate-200 rounded-xl p-3 select-all break-all', clave);
  k.id = 'dlg-clave'; caja.appendChild(k);
  const lab = Dialogo._el('label', 'flex items-start gap-2 text-xs text-slate-700 cursor-pointer');
  const chk = Dialogo._el('input', 'mt-0.5'); chk.type = 'checkbox'; chk.id = 'dlg-clave-ok';
  lab.appendChild(chk); lab.appendChild(Dialogo._el('span', null, 'He guardado la clave en un lugar seguro, fuera de este dispositivo.'));
  caja.appendChild(lab);
  return Dialogo._abrir({
    titulo: 'Tu clave de recuperación', tipo: 'aviso', principal: 'continuar',
    mensaje: 'Es la única forma de restablecer tu PIN si lo olvidas. Se muestra solo esta vez: guárdala en papel o en un gestor de contraseñas.',
    extra: { nodo: caja, alCrear: (refs) => { chk.addEventListener('change', () => { refs.continuar.disabled = !chk.checked; }); } },
    botones: [
      { id: 'copiar', texto: 'Copiar', estilo: 'neutro', accion: async (c, campo, btn) => { try { await navigator.clipboard.writeText(clave); btn.textContent = 'Copiada ✓'; } catch (e) { btn.textContent = 'No se pudo copiar'; } } },
      { id: 'descargar', texto: 'Descargar .txt', estilo: 'neutro', accion: () => {
          const txt = `ConstruFactu · Clave de recuperación\nEmpresa: ${(ConstruFactu.Store.state.empresa || {}).nombre || ''}\nClave: ${clave}\nGenerada: ${new Date().toLocaleString('es-ES')}\n\nGuarda este archivo fuera del dispositivo. Quien tenga esta clave puede restablecer el PIN.\n`;
          const url = URL.createObjectURL(new Blob([txt], { type: 'text/plain' })), a = document.createElement('a');
          a.href = url; a.download = 'ConstruFactu_clave_recuperacion.txt'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000); } },
      { id: 'continuar', texto: 'Continuar', estilo: 'primario', deshabilitado: true, accion: c => c(true) }]
  });
}

function mostrarAviso(msg, tipo = 'info') {
  const colores = { error: 'bg-rose-700', aviso: 'bg-amber-600', info: 'bg-slate-900' };
  const el = document.createElement('div');
  el.setAttribute('role', 'alert');
  el.className = `fixed top-3 left-1/2 -translate-x-1/2 z-[100] max-w-sm w-[92%] px-4 py-3 rounded-xl text-white text-xs font-bold shadow-xl ${colores[tipo] || colores.info}`;
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), tipo === 'error' ? 9000 : 5000);
}

let vistaAnteriorEditor = 'facturas';
let lineasEditorTemp = [];

const cpEspanaDB = {
  "41800": "Sanlúcar la Mayor (Sevilla)",
  "41110": "Bollullos de la Mitación (Sevilla)",
  "41001": "Sevilla", "41002": "Sevilla", "41003": "Sevilla", "41004": "Sevilla", "41005": "Sevilla",
  "41006": "Sevilla", "41007": "Sevilla", "41008": "Sevilla", "41009": "Sevilla", "41010": "Sevilla",
  "41011": "Sevilla", "41012": "Sevilla", "41013": "Sevilla", "41014": "Sevilla", "41015": "Sevilla",
  "41016": "Sevilla", "41018": "Sevilla", "41019": "Sevilla", "41020": "Sevilla",
  "41927": "Mairena del Aljarafe (Sevilla)", "41940": "Tomares (Sevilla)", "41900": "Camas (Sevilla)",
  "28001": "Madrid", "08001": "Barcelona", "45001": "Toledo", "50001": "Zaragoza",
  "41": "Provincia de Sevilla", "28": "Comunidad de Madrid", "08": "Barcelona", "45": "Toledo", "50": "Zaragoza"
};

function accionScrollFlotante() {
  window.scrollBy({ top: 300, behavior: 'smooth' });
}
window.addEventListener('scroll', ConstruFactu.UI.actualizarBotonScroll);

function cambiarTabLogin(tab) {
  document.getElementById('form-login-pane').classList.toggle('hidden', tab !== 'login');
  document.getElementById('form-registro-pane').classList.toggle('hidden', tab !== 'registro');
  document.getElementById('form-recuperar-pane').classList.toggle('hidden', tab !== 'recuperar');
  
  const btnLog = document.getElementById('tab-btn-login');
  const btnReg = document.getElementById('tab-btn-registro');
  if (tab === 'login') {
    btnLog.className = "flex-1 py-2 rounded-lg text-xs font-extrabold bg-slate-900 text-white shadow-sm transition";
    btnReg.className = "flex-1 py-2 rounded-lg text-xs font-extrabold text-slate-600 transition";
  } else if (tab === 'registro') {
    btnReg.className = "flex-1 py-2 rounded-lg text-xs font-extrabold bg-slate-900 text-white shadow-sm transition";
    btnLog.className = "flex-1 py-2 rounded-lg text-xs font-extrabold text-slate-600 transition";
  }
}

async function iniciarSesion() {
  const u = document.getElementById('login-user').value.trim();
  const p = document.getElementById('login-pass').value;
  if (!u || !p) { avisar('Introduce usuario y contraseña.'); return; }
  const r = await ConstruFactu.Auth.iniciarSesion(u, p);
  if (r.ok) {
    document.getElementById('login-pass').value = '';
    irA('menu');
    await mostrarRecordatorioPrueba();
  }
  else avisar(r.msg || 'Usuario o contraseña incorrectos.');
}

function alternarVisibilidadPin() {
  const input = document.getElementById('login-pass');
  const boton = document.querySelector('[data-click="alternarVisibilidadPin"]');
  const visible = input.type === 'password';
  input.type = visible ? 'text' : 'password';
  boton.textContent = visible ? '🙈' : '👁️';
  boton.setAttribute('aria-label', visible ? 'Ocultar PIN' : 'Mostrar PIN');
  boton.setAttribute('title', visible ? 'Ocultar PIN' : 'Mostrar PIN');
  boton.setAttribute('aria-pressed', String(visible));
}


async function registrarNuevaCuenta() {
  const emp = document.getElementById('reg-empresa').value.trim();
  const nif = document.getElementById('reg-nif').value.trim().toUpperCase();
  const email = document.getElementById('reg-email').value.trim();
  const pass = document.getElementById('reg-pass').value;
  if (!emp || !nif || !email || !pass) { avisar('Rellena todos los campos del registro.'); return; }
  try {
    const clave = await ConstruFactu.Auth.registrar(emp, nif, email, pass);
    await ConstruFactu.Store.save();
    try {
      console.log("📧 [DEBUG] Intentando enviar correo a:", email);
      await emailjs.send("ConstruFactu-Soporte", "template_Welcome_CF", {
        to_email: email,
        to_name: emp,
        clave_recuperacion: clave
      });
      console.log("Correo de bienvenida enviado con éxito.");
    } catch (error) {
      console.error("No se pudo enviar el correo (posiblemente offline):", error);
    }
    await mostrarClaveRecuperacion(clave);
    document.getElementById('login-user').value = email;
    document.getElementById('login-pass').value = '';
    cambiarTabLogin('login');
  } catch (e) { avisar(e.message); }
}

async function enviarRecuperacion() {
  const email = document.getElementById('rec-email').value.trim();
  const clave = document.getElementById('rec-clave').value;
  const pin = document.getElementById('rec-pin').value;
  if (!email || !clave || !pin) { avisar('Rellena email, clave de recuperación y PIN nuevo.'); return; }
  try {
    const nueva = await ConstruFactu.Auth.recuperar(email, clave, pin);
    ['rec-clave', 'rec-pin'].forEach(i => document.getElementById(i).value = '');
    await mostrarClaveRecuperacion(nueva);
    avisar('PIN restablecido. Ya puedes acceder.');
    cambiarTabLogin('login');
  } catch (e) { avisar(e.message); }
}


function fmtCant(n) {
  return (Number(n) || 0).toLocaleString('es-ES', { maximumFractionDigits: 3 });
}
function fmtPrecio(n) {
  return (Number(n) || 0).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 4 }) + ' €';
}
function fmtEuro(n) {
  return (Number(n) || 0).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
}

function calcTotalesDoc(doc) {
  return ConstruFactu.Documentos.calcularTotales(doc);
}

function ocultarTodasLasVistas() {
  ConstruFactu.UI.ocultarTodas();
}

function irA(vista, esPopState = false) {
  ConstruFactu.UI.irA(vista, esPopState);
}

function obtenerNombreClienteNota(clienteId) {
  if (!clienteId) return 'Sin cliente';
  const cli = (ConstruFactu.Store.state.clientes || []).find(c => c.id === clienteId && !c.deletedAt);
  return cli ? cli.nombre : 'Sin cliente';
}

function obtenerExtractoNota(texto) {
  const limpio = String(texto || '').trim().replace(/\s+/g, ' ');
  if (!limpio) return 'Sin mediciones ni observaciones.';
  return limpio.length > 50 ? `${limpio.slice(0, 50)}...` : limpio;
}

function esCroquisValido(dataUrl) {
  return typeof dataUrl === 'string' && /^data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+/=]+$/.test(dataUrl);
}

function mostrarListadoNotas() {
  document.getElementById('notas-editor-view')?.classList.add('hidden');
  document.getElementById('notas-listado-view')?.classList.remove('hidden');
  renderNotas();
}

function renderNotas() {
  console.log("Estado de las notas al renderizar:", ConstruFactu.Store.state.notas);
  const cont = document.getElementById('lista-notas');
  if (!cont) return;

  const notas = (ConstruFactu.Store.state.notas || []).filter(n => !n.deletedAt);
  if (!notas.length) {
    cont.innerHTML = `
      <div class="bg-white p-6 rounded-2xl border border-slate-200 text-center text-xs text-slate-500">
        No hay notas guardadas todavía. Pulsa <strong>+ Nueva Nota</strong> para crear la primera.
      </div>
    `;
    return;
  }

  cont.innerHTML = notas.map(nota => {
    const clienteNombre = obtenerNombreClienteNota(nota.clienteId);
    const obraTexto = nota.obra ? nota.obra : 'Sin obra / referencia';
    const extracto = obtenerExtractoNota(nota.texto);
    const tieneCroquis = typeof nota.croquis === 'string' && nota.croquis.length > 0;

    return `
      <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-3">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0 flex-1 space-y-1">
            <div class="text-[11px] font-bold text-slate-400">${escapeHTML(nota.fecha || 'Sin fecha')}</div>
            <div class="text-sm font-extrabold text-slate-900 truncate">${escapeHTML(clienteNombre)}</div>
            <div class="text-xs font-semibold text-cyan-800 truncate">Obra: ${escapeHTML(obraTexto)}</div>
            <p class="text-xs text-slate-600 pt-1 break-words">${escapeHTML(extracto)}</p>
          </div>
          ${tieneCroquis ? `
            <img src="${escapeHTML(nota.croquis)}" alt="Miniatura del croquis" onerror="this.style.display='none'" class="w-20 h-16 rounded-xl border border-slate-200 object-contain bg-slate-50 shrink-0">
          ` : ''}
        </div>

        <div class="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100">
          <button type="button" data-click="abrirEditorNota" data-click-args='["${escapeHTML(nota.id)}"]' class="py-2 px-2.5 rounded-xl bg-slate-900 text-white font-bold text-xs">
            Abrir/Editar
          </button>
          <button type="button" data-click="generarPDFNotaPorId" data-click-args='["${escapeHTML(nota.id)}"]' class="py-2 px-2.5 rounded-xl bg-cyan-700 text-white font-bold text-xs">
            Generar PDF
          </button>
          <button type="button" data-click="eliminarNota" data-click-args='["${escapeHTML(nota.id)}"]' class="py-2 px-2.5 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 font-bold text-xs">
            Eliminar
          </button>
        </div>
      </div>
    `;
  }).join('');
}

function dibujarCroquisEnCanvas(dataUrl) {
  const canvas = document.getElementById('nota-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  if (!esCroquisValido(dataUrl)) {
    ctx.restore();
    return;
  }

  const img = new Image();
  img.onload = () => {
    const currentCanvas = document.getElementById('nota-canvas');
    const currentCtx = currentCanvas && currentCanvas.getContext('2d');
    if (!currentCtx) return;
    currentCtx.save();
    currentCtx.globalCompositeOperation = 'source-over';
    currentCtx.clearRect(0, 0, currentCanvas.width, currentCanvas.height);
    currentCtx.drawImage(img, 0, 0, currentCanvas.width, currentCanvas.height);
    currentCtx.restore();
  };
  img.src = dataUrl;
  ctx.restore();
}

function abrirEditorNota(notaId = '') {
  document.getElementById('notas-listado-view')?.classList.add('hidden');
  document.getElementById('notas-editor-view')?.classList.remove('hidden');
  inicializarCanvasNota();

  const notas = ConstruFactu.Store.state.notas || [];
  const nota = notaId ? notas.find(n => n.id === notaId && !n.deletedAt) : null;

  const hoy = new Date();
  const fechaHoy = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}`;

  if (nota) {
    document.getElementById('nota-editor-modo').textContent = 'Editando nota';
    document.getElementById('nota-id').value = nota.id;
    document.getElementById('nota-fecha').value = nota.fecha || fechaHoy;
    poblarSelectNotaClientes(nota.clienteId || '');
    document.getElementById('nota-obra').value = nota.obra || '';
    document.getElementById('nota-texto').value = nota.texto || '';
    dibujarCroquisEnCanvas(nota.croquis || '');
  } else {
    document.getElementById('nota-editor-modo').textContent = 'Nueva nota';
    document.getElementById('nota-id').value = '';
    document.getElementById('nota-fecha').value = fechaHoy;
    poblarSelectNotaClientes('');
    document.getElementById('nota-obra').value = '';
    document.getElementById('nota-texto').value = '';
    limpiarLienzoNota();
  }
}

function poblarSelectNotaClientes(seleccionarId = '') {
  const select = document.getElementById('nota-cliente');
  if (!select) return;
  const valorActual = seleccionarId || select.value;
  const clientes = (ConstruFactu.Store.state.clientes || []).filter(cliente => !cliente.deletedAt);
  select.innerHTML = '<option value="">Sin cliente</option>' + clientes.map(cliente =>
    `<option value="${escapeHTML(cliente.id)}">${escapeHTML(cliente.nombre)}${cliente.nif ? ` (${escapeHTML(cliente.nif)})` : ''}</option>`
  ).join('');
  select.value = clientes.some(cliente => cliente.id === valorActual) ? valorActual : '';
}

function abrirVistaNotas() {
  poblarSelectNotaClientes();
  inicializarCanvasNota();
  mostrarListadoNotas();
}

function puntoEnCanvasNota(evento, canvas) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (evento.clientX - rect.left) * canvas.width / rect.width,
    y: (evento.clientY - rect.top) * canvas.height / rect.height
  };
}

function iniciarTrazoNota(evento, canvas, contexto, puntoEvento = evento) {
  if (evento.cancelable) evento.preventDefault();
  const punto = puntoEnCanvasNota(puntoEvento, canvas);
  notaDibujando = true;
  notaUltimoPunto = punto;
  contexto.strokeStyle = document.getElementById('nota-color').value;
  contexto.lineWidth = notaGomaActiva ? 28 : 3;
  contexto.lineCap = 'round';
  contexto.lineJoin = 'round';
  contexto.globalCompositeOperation = notaGomaActiva ? 'destination-out' : 'source-over';
}

function moverTrazoNota(evento, canvas, contexto, puntoEvento = evento) {
  if (!notaDibujando) return;
  if (evento.cancelable) evento.preventDefault();
  const punto = puntoEnCanvasNota(puntoEvento, canvas);
  contexto.beginPath();
  contexto.moveTo(notaUltimoPunto.x, notaUltimoPunto.y);
  contexto.lineTo(punto.x, punto.y);
  contexto.stroke();
  notaUltimoPunto = punto;
}

function terminarTrazoNota(contexto) {
  notaDibujando = false;
  notaUltimoPunto = null;
  contexto.globalCompositeOperation = 'source-over';
}

function inicializarCanvasNota() {
  if (notaCanvasInicializado) return;
  const canvas = document.getElementById('nota-canvas');
  if (!canvas) return;
  const contexto = canvas.getContext('2d');
  if (!contexto) {
    avisar('No se pudo inicializar el lienzo de dibujo.', { tipo: 'error' });
    return;
  }
  canvas.addEventListener('mousedown', evento => iniciarTrazoNota(evento, canvas, contexto));
  canvas.addEventListener('mousemove', evento => moverTrazoNota(evento, canvas, contexto));
  canvas.addEventListener('mouseup', () => terminarTrazoNota(contexto));
  canvas.addEventListener('mouseleave', () => terminarTrazoNota(contexto));
  canvas.addEventListener('touchstart', evento => {
    if (evento.touches.length) iniciarTrazoNota(evento, canvas, contexto, evento.touches[0]);
  }, { passive: false });
  canvas.addEventListener('touchmove', evento => {
    if (evento.touches.length) moverTrazoNota(evento, canvas, contexto, evento.touches[0]);
  }, { passive: false });
  canvas.addEventListener('touchend', () => terminarTrazoNota(contexto));
  canvas.addEventListener('touchcancel', () => terminarTrazoNota(contexto));
  notaCanvasInicializado = true;
}

function alternarGomaNota() {
  notaGomaActiva = !notaGomaActiva;
  const boton = document.querySelector('#view-notas [data-click="alternarGomaNota"]');
  boton.textContent = notaGomaActiva ? 'Goma: activa' : 'Goma: inactiva';
  boton.setAttribute('aria-pressed', String(notaGomaActiva));
}

function limpiarLienzoNota() {
  const canvas = document.getElementById('nota-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.restore();
}

function obtenerNotaDelFormulario() {
  const canvas = document.getElementById('nota-canvas');
  return {
    id: document.getElementById('nota-id').value.trim(),
    fecha: document.getElementById('nota-fecha').value,
    clienteId: document.getElementById('nota-cliente').value,
    obra: document.getElementById('nota-obra').value.trim(),
    texto: document.getElementById('nota-texto').value.trim(),
    croquis: canvas.toDataURL('image/png')
  };
}

async function guardarNota() {
  const nota = obtenerNotaDelFormulario();
  const notas = ConstruFactu.Store.state.notas || (ConstruFactu.Store.state.notas = []);
  const ahora = Date.now();
  const idx = nota.id ? notas.findIndex(n => n.id === nota.id) : -1;
  const copiaPrevia = JSON.parse(JSON.stringify(notas));

  if (idx !== -1) {
    notas[idx] = {
      ...notas[idx],
      ...nota,
      updatedAt: ahora
    };
  } else {
    notas.unshift({
      ...nota,
      id: nota.id || ('n' + ahora.toString(36) + Math.random().toString(36).slice(2, 8)),
      createdAt: ahora,
      updatedAt: ahora
    });
  }

  console.log("Datos de la nota a guardar:", nota);
  if (!(await ConstruFactu.Store.save())) {
    ConstruFactu.Store.state.notas = copiaPrevia;
    avisar('No se pudo guardar la nota. Comprueba el almacenamiento y vuelve a intentarlo.', { tipo: 'error' });
    return;
  }

  avisar('Nota guardada.');
  mostrarListadoNotas();
}

async function generarPDFNotaActual() {
  await window.abrirPDFNota(obtenerNotaDelFormulario());
}

async function generarPDFNotaPorId(id) {
  const nota = (ConstruFactu.Store.state.notas || []).find(n => n.id === id && !n.deletedAt);
  if (!nota) {
    avisar('No se encontró la nota seleccionada.', { tipo: 'error' });
    return;
  }
  await window.abrirPDFNota({
    ...nota,
    clienteNombre: obtenerNombreClienteNota(nota.clienteId)
  });
}

async function eliminarNota(id) {
  const nota = (ConstruFactu.Store.state.notas || []).find(n => n.id === id && !n.deletedAt);
  if (!nota) return;

  const confirmado = await confirmar(
    `¿Seguro que quieres eliminar la nota${nota.obra ? ` de "${nota.obra}"` : ''}?`,
    { titulo: 'Eliminar nota', aceptar: 'Eliminar', cancelar: 'Cancelar', peligro: true }
  );
  if (!confirmado) return;

  const ahora = Date.now();
  const copiaPrevia = JSON.parse(JSON.stringify(ConstruFactu.Store.state.notas || []));
  nota.deletedAt = ahora;
  nota.updatedAt = ahora;

  if (!(await ConstruFactu.Store.save())) {
    ConstruFactu.Store.state.notas = copiaPrevia;
    avisar('No se pudo eliminar la nota.', { tipo: 'error' });
    return;
  }

  renderNotas();
  avisar('Nota eliminada.');
}

function volverAtras() {
  history.back();
}

function actualizarBadgesMenu() {
  ConstruFactu.UI.actualizarBadgesMenu();
}

function abrirModalVerifactu() {
  const conVerifactu = estaVerifactuHabilitado();
  document.getElementById('modal-verifactu-titulo').textContent = conVerifactu
    ? 'Emitir Factura Oficial'
    : 'Emitir Factura';
  document.getElementById('modal-verifactu-descripcion').textContent = conVerifactu
    ? 'Al confirmar, la factura quedará bloqueada y registrada en la cadena Veri*Factu. Para corregirla, deberás emitir una rectificativa.'
    : 'Al confirmar, se asignará su número de factura y quedará emitida y bloqueada en tu registro de facturas. Para corregirla, deberás emitir una rectificativa.';
  document.getElementById('modal-verifactu').classList.remove('hidden');
}
function cerrarModalVerifactu() { document.getElementById('modal-verifactu').classList.add('hidden'); }

async function confirmarEmisionVerifactu() {
  const btn = document.querySelector('#modal-verifactu [data-click="confirmarEmisionVerifactu"]');
  if (btn) btn.disabled = true;
  try {
    const doc = await guardarDocumento('silent');
    if (!doc) return;
    cerrarModalVerifactu();
    const actualizado = await ConstruFactu.VeriFactu.emitirOficial(doc.id);
    irA('facturas');
    verPDFDocumento(actualizado.id);
  } catch (e) {
    avisar('❌ No se pudo emitir: ' + e.message);
  } finally { if (btn) btn.disabled = false; }
}

async function verificarIntegridadVerifactu() {
  if (!estaVerifactuHabilitado()) return;
  const r = await ConstruFactu.VeriFactu.verificarCadena();
  if (r.ok) avisar(`✅ Cadena Veri*factu íntegra.\nRegistros verificados: ${r.total}`);
  else avisar(`⚠️ Se detectaron ${r.errores.length} incidencia(s):\n\n- ` + r.errores.slice(0, 10).join('\n- '));
}

function escapeHTML(str) {
  if (str === null || str === undefined) return '';
  return String(str).replace(/[&<>'"]/g, 
    tag => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[tag] || tag)
  );
}

function renderizarPreviewLogoEmpresa(logo) {
  const contenedor = document.getElementById('logo-preview-container');
  if (!contenedor) return;
  contenedor.replaceChildren();

  if (typeof logo !== 'string' || !logo) {
    contenedor.textContent = 'Ningún archivo seleccionado';
    return;
  }

  const imagen = document.createElement('img');
  imagen.src = logo;
  imagen.alt = 'Logo actual de la empresa';
  imagen.setAttribute('onerror', "this.style.display='none'");
  imagen.onerror = () => {
    imagen.style.display = 'none';
  };
  imagen.style.cssText = 'max-height: 40px; max-width: 150px; object-fit: contain; vertical-align: middle;';
  contenedor.append(imagen);

  const etiqueta = document.createElement('span');
  etiqueta.textContent = 'Logo actual';
  contenedor.append(etiqueta);
}

function seleccionarPestanaAjustes(nombre) {
  const pestañas = {
    empresa: ['cfg-tab-btn-empresa', 'cfg-tab-empresa'],
    nube: ['cfg-tab-btn-nube', 'cfg-tab-nube'],
    sistema: ['cfg-tab-btn-sistema', 'cfg-tab-sistema'],
    admin: ['cfg-tab-btn-admin', 'cfg-tab-admin']
  };
  if (!Object.prototype.hasOwnProperty.call(pestañas, nombre)) {
    console.warn('[Ajustes] Pestaña desconocida:', nombre);
    return;
  }

  Object.entries(pestañas).forEach(([clave, ids]) => {
    const boton = document.getElementById(ids[0]);
    const panel = document.getElementById(ids[1]);
    if (!boton || !panel) {
      console.error('[Ajustes] Falta el botón o panel de la pestaña:', clave);
      return;
    }
    const activa = clave === nombre;
    boton.setAttribute('aria-selected', String(activa));
    boton.className = activa
      ? 'min-w-0 rounded-lg bg-white px-1 py-2.5 text-[10px] font-extrabold leading-tight text-indigo-700 shadow-sm transition sm:px-2 sm:text-xs'
      : 'min-w-0 rounded-lg px-1 py-2.5 text-[10px] font-extrabold leading-tight text-slate-600 transition hover:bg-white/60 sm:px-2 sm:text-xs';
    panel.classList.toggle('hidden', !activa);
  });
}

function actualizarEstadoModoDesarrollador(mensaje, tipo) {
  const habilitado = ConstruFactu.Store.state.VERIFACTU_ENABLED === true;
  const controlesActivacion = document.getElementById('cfg-dev-enable-controls');
  const botonDesactivar = document.getElementById('cfg-dev-disable');
  const configuracionWorker = document.getElementById('cfg-worker-section');
  if (controlesActivacion) controlesActivacion.classList.toggle('hidden', habilitado);
  if (botonDesactivar) botonDesactivar.classList.toggle('hidden', !habilitado);
  if (configuracionWorker) configuracionWorker.classList.toggle('hidden', !habilitado);

  const estado = document.getElementById('cfg-dev-status');
  if (!estado) return;
  if (mensaje) {
    estado.textContent = mensaje;
  } else {
    estado.textContent = habilitado
      ? 'Modo Verifactu Activado.'
      : 'Veri*Factu desactivado.';
  }
  estado.className = tipo === 'error'
    ? 'text-xs font-semibold text-rose-700'
    : tipo === 'exito'
      ? 'text-xs font-semibold text-emerald-700'
      : 'text-xs font-semibold text-slate-600';
}

async function activarModoDesarrollador() {
  const input = document.getElementById('cfg-dev-code');
  if (!input) {
    avisar('No se encontró el campo del código de activación.', { tipo: 'error' });
    return;
  }
  if (input.value !== 'CF-VIP-2026') {
    actualizarEstadoModoDesarrollador('Código incorrecto.', 'error');
    avisar('El código de activación no es válido.', { tipo: 'error' });
    return;
  }

  const store = ConstruFactu.Store;
  try {
    await store.setVerifactuEnabled(true);
    input.value = '';
    actualizarEstadoModoDesarrollador('Modo Verifactu Activado.', 'exito');
    actualizarEstadoCertificadoVerifactu();
    seleccionarPestanaAjustes('nube');
    avisar('Modo Verifactu Activado.');
  } catch (error) {
    const mensaje = error && error.message
      ? error.message
      : 'No se pudo activar el modo Verifactu.';
    actualizarEstadoModoDesarrollador(mensaje, 'error');
    avisar(mensaje, { tipo: 'error' });
  }
}

async function desactivarModoDesarrollador() {
  try {
    await ConstruFactu.Store.setVerifactuEnabled(false);
    actualizarEstadoCertificadoVerifactu();
    actualizarEstadoModoDesarrollador('Módulo fiscal desactivado. Las facturas ya emitidas se conservan.', 'exito');
    avisar('Módulo fiscal desactivado. Las facturas ya emitidas se conservan.');
  } catch (error) {
    const mensaje = error && error.message
      ? error.message
      : 'No se pudo desactivar el módulo fiscal.';
    actualizarEstadoModoDesarrollador(mensaje, 'error');
    avisar(mensaje, { tipo: 'error' });
  }
}

window.seleccionarPestanaAjustes = seleccionarPestanaAjustes;
window.activarModoDesarrollador = activarModoDesarrollador;
window.desactivarModoDesarrollador = desactivarModoDesarrollador;

function cargarVistaConfig() {
  const state = ConstruFactu.Store.state;
  const cdpDefaults = state.empresa.descomposicionDefaults || {};
  const cdpDefault = (value, fallback) => {
    if (value === undefined || value === null || String(value).trim() === '') return fallback;
    const numero = Number(String(value).replace(',', '.'));
    return Number.isFinite(numero) && numero >= 0 && numero <= 100 ? numero : fallback;
  };
  document.getElementById('cfg-nombre').value = state.empresa.nombre;
  document.getElementById('cfg-email').value = state.auth.email || '';
  renderizarPreviewLogoEmpresa(state.empresa.logo);
  document.getElementById('cfg-cdp-ci-pct').value = cdpDefault(cdpDefaults.ciPct, 3);
  document.getElementById('cfg-cdp-gg-pct').value = cdpDefault(cdpDefaults.ggPct, 13);
  document.getElementById('cfg-cdp-bi-pct').value = cdpDefault(cdpDefaults.biPct, 6);
  const verifactuConfig = state.empresa.verifactuConfig || {};
  document.getElementById('cfg-worker-url').value = verifactuConfig.workerUrl || '';
  document.getElementById('cfg-worker-apikey').value = verifactuConfig.apiKey || '';
  
  const lic = ConstruFactu.Licensing.obtenerEstado();
  document.getElementById('cfg-badge-licencia').textContent = lic.texto;
  document.getElementById('cfg-desc-licencia').innerHTML = lic.desc;
  
  document.getElementById('cfg-nif').value = state.empresa.nif;
  const serie = state.empresa.serie || 'F2026';
  document.getElementById('cfg-serie').value = serie;
  const contadorActual = Number((state.contadoresVerifactu || {})[serie]) || 0;
  document.getElementById('cfg-siguiente-numero').value = String(contadorActual + 1);
  document.getElementById('cfg-direccion').value = state.empresa.direccion || '';
  document.getElementById('cfg-iban').value = state.empresa.iban || '';
  ['cfg-pin-actual', 'cfg-pin-nuevo'].forEach(i => document.getElementById(i).value = '');
  document.getElementById('cfg-frecuencia').value = state.empresa.frecuenciaRecordatorio || '7';
  actualizarEstadoCertificadoVerifactu();
  actualizarEstadoModoDesarrollador();
}

function leerPorcentajeCDP(id, etiqueta) {
  const valorTexto = document.getElementById(id).value.trim().replace(',', '.');
  const valor = Number(valorTexto);
  if (!valorTexto || !Number.isFinite(valor) || valor < 0 || valor > 100) {
    avisar(`${etiqueta} debe ser un número entre 0 y 100.`, { tipo: 'error' });
    return null;
  }
  return valor;
}

async function guardarPorcentajesCDP() {
  const ciPct = leerPorcentajeCDP('cfg-cdp-ci-pct', 'Costes indirectos');
  if (ciPct === null) return;
  const ggPct = leerPorcentajeCDP('cfg-cdp-gg-pct', 'Gastos generales');
  if (ggPct === null) return;
  const biPct = leerPorcentajeCDP('cfg-cdp-bi-pct', 'Beneficio industrial');
  if (biPct === null) return;

  const empresa = ConstruFactu.Store.state.empresa;
  const defaultsAnteriores = empresa.descomposicionDefaults;
  empresa.descomposicionDefaults = { ciPct, ggPct, biPct };
  try {
    if (!(await ConstruFactu.Store.save())) {
      if (defaultsAnteriores === undefined) delete empresa.descomposicionDefaults;
      else empresa.descomposicionDefaults = defaultsAnteriores;
      avisar('No se pudieron guardar los porcentajes de CDP.', { tipo: 'error' });
      return;
    }
  } catch (error) {
    if (defaultsAnteriores === undefined) delete empresa.descomposicionDefaults;
    else empresa.descomposicionDefaults = defaultsAnteriores;
    console.error('[Ajustes] Error al guardar los porcentajes de CDP:', error);
    avisar('No se pudieron guardar los porcentajes de CDP: ' + error.message, { tipo: 'error' });
    return;
  }
  avisar('Porcentajes de CDP guardados correctamente.');
}
window.guardarPorcentajesCDP = guardarPorcentajesCDP;

async function guardarConfiguracionAvanzada() {
  if (!estaVerifactuHabilitado()) {
    avisar('Veri*Factu está desactivado.', { tipo: 'error' });
    return;
  }

  const state = ConstruFactu.Store.state;
  state.empresa.verifactuConfig = {
    workerUrl: document.getElementById('cfg-worker-url').value.trim(),
    apiKey: document.getElementById('cfg-worker-apikey').value.trim()
  };
  state.empresa.updatedAt = Date.now();

  try {
    if (!(await ConstruFactu.Store.save())) {
      avisar('No se pudo guardar la configuración avanzada.', { tipo: 'error' });
      return;
    }
    avisar('Configuración avanzada guardada correctamente.');
  } catch (error) {
    avisar(error && error.message ? error.message : 'No se pudo guardar la configuración avanzada.', { tipo: 'error' });
  }
}

window.guardarConfiguracionAvanzada = guardarConfiguracionAvanzada;

function estaVerifactuHabilitado() {
  return ConstruFactu.Store.state.VERIFACTU_ENABLED === true;
}

function actualizarEstadoCertificadoVerifactu() {
  const habilitado = estaVerifactuHabilitado();
  const copiaFiscal = document.getElementById('cfg-verifactu-backup');
  const botonVerificar = document.getElementById('btn-verificar-integridad-verifactu');
  const modal = document.getElementById('modal-verifactu');
  if (copiaFiscal) copiaFiscal.classList.toggle('hidden', !habilitado);
  if (botonVerificar) botonVerificar.classList.toggle('hidden', !habilitado);
  if (!habilitado) {
    const seccion = document.getElementById('cfg-xades-section');
    if (seccion) seccion.remove();
    if (modal) modal.classList.add('hidden');
    return;
  }

  if (window.ConstruFactu.Store.state.VERIFACTU_ENABLED === true) {
    let seccion = document.getElementById('cfg-xades-section');
    if (!seccion) {
      const plantilla = document.getElementById('cfg-xades-template');
      const contenedor = document.getElementById('cfg-xades-container');
      if (!plantilla || !contenedor) {
        console.error('[Ajustes] No se encontró la plantilla de carga del certificado.');
        return;
      }
      contenedor.appendChild(plantilla.content.cloneNode(true));
      seccion = document.getElementById('cfg-xades-section');
    }
  }

  const estado = document.getElementById('cfg-xades-status');
  const botonQuitar = document.getElementById('cfg-xades-remove');
  if (!estado) {
    console.error('[Ajustes] No se encontró el indicador del certificado.');
    return;
  }

  const signer = window.XadesSigner;
  if (!signer || typeof signer.tieneCertificado !== 'function') {
    estado.textContent = 'El módulo de certificados no está disponible.';
    estado.className = 'rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-700';
    if (botonQuitar) botonQuitar.disabled = true;
    return;
  }

  const tieneCertificado = signer.tieneCertificado();
  const info = tieneCertificado && typeof signer.getInfoCertificado === 'function'
    ? signer.getInfoCertificado()
    : null;
  if (!tieneCertificado || !info) {
    estado.textContent = 'Sin certificado';
    estado.className = 'rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs font-semibold text-slate-700';
  } else {
    const identidad = info.cn || info.titular || 'Titular no identificado';
    const fecha = info.validoHasta && !Number.isNaN(Date.parse(info.validoHasta))
      ? new Date(info.validoHasta).toLocaleDateString('es-ES')
      : 'fecha no disponible';
    estado.textContent = info.caducado
      ? `Certificado cargado: ${identidad} — CADUCADO el ${fecha}`
      : `Certificado cargado: ${identidad} — válido hasta ${fecha}`;
    estado.className = info.caducado
      ? 'rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-700'
      : 'rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800';
  }
  if (botonQuitar) botonQuitar.disabled = !tieneCertificado;
}

function cargarCertificadoVerifactu() {
  if (!estaVerifactuHabilitado()) {
    avisar('Veri*Factu está desactivado.', { tipo: 'error' });
    return;
  }
  const signer = window.XadesSigner;
  if (!signer || typeof signer.abrirModalCargaCertificado !== 'function') {
    avisar('No está disponible el módulo para cargar certificados digitales.', { tipo: 'error' });
    return;
  }
  try {
    signer.abrirModalCargaCertificado(resultado => {
      actualizarEstadoCertificadoVerifactu();
      if (resultado && resultado.ok) {
        avisar('Certificado cargado en memoria correctamente.');
      } else if (resultado && !resultado.cancelled) {
        avisar(resultado.error || 'No se pudo cargar el certificado digital.', { tipo: 'error' });
      }
    });
  } catch (error) {
    avisar(error && error.message ? error.message : 'No se pudo abrir la carga del certificado.', { tipo: 'error' });
  }
}

function quitarCertificadoVerifactu() {
  const signer = window.XadesSigner;
  if (!signer || typeof signer.limpiarCertificado !== 'function') {
    avisar('No está disponible el módulo para quitar el certificado digital.', { tipo: 'error' });
    return;
  }
  signer.limpiarCertificado();
  actualizarEstadoCertificadoVerifactu();
  avisar('Certificado quitado de la memoria.');
}
window.cargarCertificadoVerifactu = cargarCertificadoVerifactu;
window.quitarCertificadoVerifactu = quitarCertificadoVerifactu;

function cargarLogoEmpresa(input) {
  if (input.files && input.files[0]) {
    const archivo = input.files[0];

    const reader = new FileReader();
    reader.onload = async function(e) {
      const logo = e.target && typeof e.target.result === 'string' ? e.target.result : '';
      const empresa = ConstruFactu.Store.state.empresa;
      empresa.logo = logo;
      empresa.updatedAt = Date.now();
      renderizarPreviewLogoEmpresa(logo);
      console.log("Logo guardado:", empresa.logo);
      try {
        if (!(await ConstruFactu.Store.save())) {
          avisar('No se pudo guardar el logotipo. Comprueba el almacenamiento y vuelve a intentarlo.', { tipo: 'error' });
          return;
        }
        avisar('Logotipo guardado correctamente.');
      } catch (error) {
        avisar(error && error.message ? error.message : 'No se pudo guardar el logotipo.', { tipo: 'error' });
      }
    };
    reader.onerror = function() {
      avisar('No se pudo leer el archivo del logotipo.', { tipo: 'error' });
    };
    reader.readAsDataURL(archivo);
  }
}

async function guardarConfigEmpresa() {
  const state = ConstruFactu.Store.state;
  state.empresa.nombre = document.getElementById('cfg-nombre').value.trim();
  state.empresa.nif = document.getElementById('cfg-nif').value.trim().toUpperCase();
  state.empresa.direccion = document.getElementById('cfg-direccion').value.trim();
  state.empresa.iban = document.getElementById('cfg-iban').value.trim().toUpperCase();
  state.empresa.frecuenciaRecordatorio = document.getElementById('cfg-frecuencia').value;
  state.empresa.updatedAt = Date.now();
  
  const u = document.getElementById('cfg-email').value.trim();
  const pActual = document.getElementById('cfg-pin-actual').value;
  const pNuevo = document.getElementById('cfg-pin-nuevo').value;
  if (pNuevo) {
    if (!(/^\d{4,}$/.test(pNuevo) || pNuevo.length >= 6)) { avisar('El PIN nuevo debe tener 4+ dígitos o 6+ caracteres.'); return; }
    if (!(await ConstruFactu.Auth.verificarPin(pActual))) { avisar('El PIN actual no es correcto.'); return; }
    state.auth.pin = await ConstruFactu.Auth._credencial(pNuevo);
    delete state.auth.password; delete state.auth.masterKey;
  }
  if (u) state.auth.email = u;

  await ConstruFactu.Store.save();
  avisar('Configuración guardada correctamente.');
  irA('menu');
}

async function guardarConfiguracionFacturacion() {
  const state = ConstruFactu.Store.state;
  const serie = document.getElementById('cfg-serie').value.trim().toUpperCase();
  const siguienteNumero = Number(document.getElementById('cfg-siguiente-numero').value);
  if (!serie) {
    avisar('La serie de facturación no puede estar vacía.', { tipo: 'error' });
    return;
  }
  if (!Number.isSafeInteger(siguienteNumero) || siguienteNumero < 1) {
    avisar('El siguiente número debe ser un entero mayor que cero.', { tipo: 'error' });
    return;
  }

  state.contadoresVerifactu = state.contadoresVerifactu || {};
  const serieAnterior = state.empresa.serie;
  const serieActual = serieAnterior || 'F2026';
  const siguienteNumeroAnterior = (Number(state.contadoresVerifactu[serieActual]) || 0) + 1;
  const existenFacturasEmitidas = (state.documentos || []).some(doc =>
    doc.tipo === 'factura' && ConstruFactu.Documentos.estaEmitido(doc)
  );
  if (
    existenFacturasEmitidas &&
    (serie !== serieActual || siguienteNumero !== siguienteNumeroAnterior) &&
    !(await confirmar(
      '¿Estás completamente seguro de que quieres cambiar la numeración? Esta acción modificará cómo se numeran las próximas facturas emitidas.',
      { aceptar: 'Cambiar numeración', cancelar: 'Mantener actual', peligro: true, titulo: 'Cambio de numeración' }
    ))
  ) return;

  const updatedAtAnterior = state.empresa.updatedAt;
  const contadorUpdatedAtAnterior = state.contadoresVerifactuUpdatedAt;
  const teniaContador = Object.prototype.hasOwnProperty.call(state.contadoresVerifactu, serie);
  const contadorAnterior = state.contadoresVerifactu[serie];
  state.empresa.serie = serie;
  state.empresa.updatedAt = Date.now();
  state.contadoresVerifactu[serie] = siguienteNumero - 1;
  state.contadoresVerifactuUpdatedAt = Date.now();

  let guardado;
  try {
    guardado = await ConstruFactu.Store.save();
  } catch (error) {
    state.empresa.serie = serieAnterior;
    if (updatedAtAnterior === undefined) delete state.empresa.updatedAt;
    else state.empresa.updatedAt = updatedAtAnterior;
    if (teniaContador) state.contadoresVerifactu[serie] = contadorAnterior;
    else delete state.contadoresVerifactu[serie];
    state.contadoresVerifactuUpdatedAt = contadorUpdatedAtAnterior;
    console.error('[Ajustes] Error al guardar la numeración:', error);
    avisar('No se pudo guardar la configuración de facturación.', { tipo: 'error' });
    return;
  }
  if (!guardado) {
    state.empresa.serie = serieAnterior;
    if (updatedAtAnterior === undefined) delete state.empresa.updatedAt;
    else state.empresa.updatedAt = updatedAtAnterior;
    if (teniaContador) state.contadoresVerifactu[serie] = contadorAnterior;
    else delete state.contadoresVerifactu[serie];
    state.contadoresVerifactuUpdatedAt = contadorUpdatedAtAnterior;
    avisar('No se pudo guardar la configuración de facturación.', { tipo: 'error' });
    return;
  }

  avisar('Configuración de facturación guardada correctamente.');
}

async function limpiarDatosDemostraciónSeguro() {
  const opciones = await pedirOpcionesBorrado();
  if (opciones === null) return;

  const pin = await pedirTexto('Introduce tu PIN para confirmar la limpieza de datos', {
    titulo: 'Seguridad',
    tipo: 'password',
    aceptar: 'Confirmar limpieza',
    peligro: true,
    placeholder: 'Tu PIN'
  });
  if (!pin) return;

  if (!(await ConstruFactu.Auth.verificarPin(pin))) {
    avisar('PIN incorrecto. No se ha borrado ningún dato.');
    return;
  }

  const state = ConstruFactu.Store.state;
  const timestamp = Date.now();
  if (opciones.presupuestos) {
    state.documentos = (state.documentos || []).map(doc => {
      if (doc.tipo === 'factura' || doc.tipo === 'rectificativa' || doc.estado === 'Oficial' || doc.deletedAt) return doc;
      return { ...doc, deletedAt: timestamp, updatedAt: timestamp };
    });
  }
  if (opciones.gastos) {
    state.gastos = (state.gastos || []).map(gasto =>
      gasto.deletedAt ? gasto : { ...gasto, deletedAt: timestamp, updatedAt: timestamp }
    );
  }
  if (opciones.clientes) {
    state.clientes = (state.clientes || []).map(cliente =>
      cliente.deletedAt ? cliente : { ...cliente, deletedAt: timestamp, updatedAt: timestamp }
    );
    state.proveedores = [];
  }
  if (opciones.tarifario) {
    state.catalogoPrecios = (state.catalogoPrecios || []).map(partida =>
      partida.deletedAt ? partida : { ...partida, deletedAt: timestamp, updatedAt: timestamp }
    );
  }

  await ConstruFactu.Store.save();
  avisar('Limpieza completada. Tus facturas oficiales siguen a salvo.');
  irA('menu');
}

function cerrarEmpresaYEmpezarDeCero() {
  if (cierreProcesando) return;
  cierreCopiaDescargada = false;
  cierrePinValido = false;
  cierrePinToken += 1;
  document.getElementById('btn-descargar-copia-cierre').disabled = false;
  document.getElementById('btn-descargar-copia-cierre').textContent = '1. Descargar Copia de Seguridad';
  document.getElementById('cierre-copia-status').textContent = 'Aún no se ha guardado la copia completa.';
  document.getElementById('cierre-copia-status').className = 'text-[11px] text-slate-500';
  document.getElementById('cierre-empresa-pin').value = '';
  document.getElementById('cierre-empresa-pin').disabled = true;
  document.getElementById('cierre-pin-feedback').textContent = 'Disponible después de guardar la copia.';
  document.getElementById('cierre-pin-feedback').className = 'mt-1 text-[11px] text-slate-500';
  document.getElementById('cierre-empresa-confirmacion').value = '';
  document.getElementById('cierre-empresa-confirmacion').disabled = true;
  document.getElementById('btn-confirmar-cierre-empresa').disabled = true;
  document.getElementById('modal-cierre-empresa').classList.remove('hidden');
}

function cerrarModalCierreEmpresa() {
  if (cierreProcesando) return;
  cierrePinToken += 1;
  cierreCopiaDescargada = false;
  cierrePinValido = false;
  document.getElementById('modal-cierre-empresa').classList.add('hidden');
}

function actualizarEstadoCierreEmpresa() {
  const puedeEditar = cierreCopiaDescargada && !cierreProcesando;
  document.getElementById('cierre-empresa-pin').disabled = !puedeEditar;
  document.getElementById('cierre-empresa-confirmacion').disabled = !puedeEditar;
  const puedeConfirmar = cierreCopiaDescargada &&
    cierrePinValido &&
    document.getElementById('cierre-empresa-confirmacion').value === 'CERRAR' &&
    !cierreProcesando;
  document.getElementById('btn-confirmar-cierre-empresa').disabled = !puedeConfirmar;
}

async function validarPinCierreEmpresa() {
  const pin = document.getElementById('cierre-empresa-pin').value;
  const token = ++cierrePinToken;
  cierrePinValido = false;
  const feedback = document.getElementById('cierre-pin-feedback');
  feedback.textContent = pin ? 'Verificando PIN...' : 'Introduce tu PIN de administrador.';
  feedback.className = 'mt-1 text-[11px] text-slate-500';
  actualizarEstadoCierreEmpresa();
  if (!pin || !cierreCopiaDescargada) return;

  try {
    const valido = await ConstruFactu.Auth.verificarPin(pin);
    if (token !== cierrePinToken) return;
    cierrePinValido = valido;
    feedback.textContent = valido ? 'PIN correcto.' : 'PIN incorrecto.';
    feedback.className = valido
      ? 'mt-1 text-[11px] font-bold text-emerald-700'
      : 'mt-1 text-[11px] font-bold text-rose-700';
  } catch (error) {
    if (token !== cierrePinToken) return;
    console.error('[cierre empresa] No se pudo validar el PIN:', error);
    feedback.textContent = 'No se pudo validar el PIN. Inténtalo de nuevo.';
    feedback.className = 'mt-1 text-[11px] font-bold text-rose-700';
  }
  actualizarEstadoCierreEmpresa();
}

async function descargarCopiaSeguridadCierreEmpresa() {
  if (cierreProcesando || cierreCopiaDescargada) return;
  cierreProcesando = true;
  actualizarEstadoCierreEmpresa();
  const boton = document.getElementById('btn-descargar-copia-cierre');
  const progreso = document.getElementById('modal-generando-seguridad');
  boton.disabled = true;
  document.getElementById('cierre-copia-status').textContent = 'Generando y guardando los tres archivos...';
  document.getElementById('cierre-copia-status').className = 'text-[11px] text-slate-500';
  progreso.classList.remove('hidden');
  let mensajeError = '';

  try {
    const carpeta = await ConstruFactu.VerifactuBackup.exportarCierreEmpresa(mensaje => {
      document.getElementById('cierre-progreso-texto').textContent = mensaje;
    });
    cierreCopiaDescargada = true;
    boton.textContent = '✅ Copia descargada';
    document.getElementById('cierre-copia-status').textContent =
      `Los tres archivos se guardaron correctamente en ${carpeta}.`;
    document.getElementById('cierre-copia-status').className = 'text-[11px] font-bold text-emerald-700';
    document.getElementById('cierre-empresa-pin').disabled = false;
    document.getElementById('cierre-empresa-confirmacion').disabled = false;
    document.getElementById('cierre-pin-feedback').textContent = 'Introduce tu PIN de administrador.';
  } catch (error) {
    const cancelado = error && error.name === 'AbortError';
    const mensaje = cancelado
      ? 'Operación cancelada o interrumpida. La copia no se ha completado.'
      : `No se completó la copia de seguridad: ${error.message || error}`;
    document.getElementById('cierre-copia-status').textContent = mensaje;
    document.getElementById('cierre-copia-status').className = 'text-[11px] font-bold text-rose-700';
    if (!cancelado) {
      console.error('[cierre empresa] Falló la copia de seguridad:', error);
      mensajeError = mensaje;
    }
  } finally {
    progreso.classList.add('hidden');
    cierreProcesando = false;
    boton.disabled = cierreCopiaDescargada;
    actualizarEstadoCierreEmpresa();
  }

  if (mensajeError) await avisar(mensajeError, { tipo: 'error', titulo: 'Copia de seguridad incompleta' });
}

async function confirmarCierreEmpresa() {
  const pin = document.getElementById('cierre-empresa-pin').value;
  const confirmacion = document.getElementById('cierre-empresa-confirmacion').value;
  if (!cierreCopiaDescargada) {
    await avisar('Debes guardar los tres archivos de seguridad antes de borrar la empresa.', { tipo: 'error' });
    return;
  }
  if (confirmacion !== 'CERRAR') {
    await avisar('Debes escribir CERRAR exactamente en mayúsculas.', { tipo: 'error' });
    return;
  }
  if (!pin || cierreProcesando) return;

  cierreProcesando = true;
  actualizarEstadoCierreEmpresa();
  try {
    if (!(await ConstruFactu.Auth.verificarPin(pin))) {
      cierrePinValido = false;
      document.getElementById('cierre-pin-feedback').textContent = 'PIN incorrecto.';
      document.getElementById('cierre-pin-feedback').className = 'mt-1 text-[11px] font-bold text-rose-700';
      await avisar('PIN incorrecto. No se ha cerrado la empresa.', { tipo: 'error' });
      return;
    }
    if (!cierreCopiaDescargada || document.getElementById('cierre-empresa-confirmacion').value !== 'CERRAR') return;

    window.__construfactu_local_write_pending = true;
    window.__construfactu_purge_in_progress = true;
    const store = window.ConstruFactu.Store;
    const estadoAnterior = store.state;

    try {
      store.state = store.clonarDefecto();
      await store._queue;
      while (store._writesPending > 0) {
        await new Promise(resolve => setTimeout(resolve, 0));
      }
      window.__construfactu_local_write_pending = true;
      if (store._db) {
        store._db.close();
        store._db = null;
      }

      await new Promise((resolve, reject) => {
        const req = indexedDB.deleteDatabase('ConstruFactuDB_v0928');
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error || new Error('No se pudo borrar la base de datos.'));
        req.onblocked = () => {
          avisar('Cierra las otras pestañas de ConstruFactu para poder borrar la base de datos.', {
            tipo: 'aviso',
            titulo: 'Base de datos en uso'
          });
        };
      });

      localStorage.clear();
      sessionStorage.clear();
      window.location.reload();
    } catch (error) {
      store.state = estadoAnterior;
      window.__construfactu_purge_in_progress = false;
      window.__construfactu_local_write_pending = store._writesPending > 0;
      console.error('[cierre empresa] No se pudo completar la purga local:', error);
      await avisar('No se pudo completar el cierre de la empresa. ' + error.message, { tipo: 'error' });
    }
  } catch (error) {
    cierrePinValido = false;
    console.error('[cierre empresa] No se pudo validar el PIN antes de borrar:', error);
    await avisar('No se pudo validar el PIN. No se ha borrado ningún dato.', { tipo: 'error' });
  } finally {
    cierreProcesando = false;
    actualizarEstadoCierreEmpresa();
  }
}

function cerrarSesion() { irA('login'); }

function generarNombreBackup() {
  const ahora = new Date();
  const fecha = `${ahora.getFullYear()}-${String(ahora.getMonth() + 1).padStart(2, '0')}-${String(ahora.getDate()).padStart(2, '0')}`;
  const hora = `${String(ahora.getHours()).padStart(2, '0')}-${String(ahora.getMinutes()).padStart(2, '0')}`;
  const nombreEmpresa = String(ConstruFactu.Store.state.empresa.nombre || 'Empresa')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'Empresa';
  return `ConstruFactu_Backup_${nombreEmpresa}_${fecha}_${hora}.json`;
}

async function enviarCopiaSeguridadEmail() {
  const fecha = new Date().toISOString().slice(0, 10), nombre = generarNombreBackup();
  const json = JSON.stringify(ConstruFactu.Store.state, null, 2);
  const continuar = await confirmar(
    'Vamos a preparar tu copia de seguridad.\n\nEl navegador te pedirá dónde guardarla. Una vez descargada, puedes adjuntarla a un correo o guardarla en tu nube (Drive, OneDrive, etc.).',
    { aceptar: 'Descargar ahora', cancelar: 'Cancelar' }
  );
  if (!continuar) return;

  // 1) Hoja de compartir del sistema, con el archivo ADJUNTO (móviles, tablets y algunos escritorios).
  //    Chrome/Android solo admite ciertos tipos de archivo: si .json no se permite, se comparte como .json.txt (se restaura igual).
  const variantes = [new File([json], nombre, { type: 'application/json' }), new File([json], nombre + '.txt', { type: 'text/plain' })];
  if (navigator.share && navigator.canShare) {
    for (const f of variantes) {
      if (!navigator.canShare({ files: [f] })) continue;
      try { await navigator.share({ title: 'Copia de seguridad ConstruFactu', text: 'Copia de seguridad de ConstruFactu (' + fecha + ').', files: [f] }); return; }
      catch (e) { if (e && e.name === 'AbortError') return; console.error('[compartir]', e); }
    }
  }

  // 2) Sin hoja de compartir (típico en ordenadores): NINGÚN navegador permite adjuntar un archivo desde un enlace mailto:.
  //    Se descarga la copia y se avisa con claridad de que el adjunto lo pone el usuario.
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' })), a = document.createElement('a');
  a.href = url; a.download = nombre; document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
}

function descargarBackupJSON() {
  const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(ConstruFactu.Store.state, null, 2));
  const a = document.createElement('a'); a.href = dataStr;
  a.download = generarNombreBackup();
  document.body.appendChild(a); a.click(); a.remove();
  avisar('Copia de seguridad descargada con éxito en tu dispositivo.');
}

async function restaurarDesdeArchivoJSON(input) {
  if (input.files && input.files[0]) {
    const confirmacion = await pedirTexto('⚠️ ADVERTENCIA DE SEGURIDAD:\n\nRestaurar una copia de seguridad sobrescribirá todos los datos y documentos actuales de la aplicación.\n\n¿Deseas continuar con la restauración?', { titulo: 'Confirmar restauración', aceptar: 'Restaurar', peligro: true, placeholder: 'Escribe RESTAURAR' });
    if (confirmacion === null || String(confirmacion).toUpperCase() !== 'RESTAURAR') {
      avisar('Debes escribir la palabra RESTAURAR exactamente para confirmar.');
      input.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = async function(e) {
      try {
        const parsed = JSON.parse(e.target.result);
        const errores = ConstruFactu.Store.validar(parsed, true);
        if (errores.length) { avisar('Archivo no válido:\n- ' + errores.join('\n- ')); return; }
        const previo = ConstruFactu.Store.state;
        try { localStorage.setItem('construfactu_prerestore', JSON.stringify(previo)); } catch (e2) {}
        ConstruFactu.Store.migrar(parsed);
        ConstruFactu.Store.state = ConstruFactu.Store.fusionar(ConstruFactu.Store.clonarDefecto(), parsed);
        if (ConstruFactu.Store.state.VERIFACTU_ENABLED === true) {
          const ver = await ConstruFactu.VeriFactu.verificarCadena(ConstruFactu.Store.state);
          if (!ver.ok && !(await confirmar('⚠️ La copia tiene inconsistencias en la cadena Veri*factu:\n\n- ' + ver.errores.slice(0, 5).join('\n- ') + '\n\n¿Restaurar igualmente?', { aceptar: 'Restaurar igualmente', peligro: true }))) { ConstruFactu.Store.state = previo; return; }
        }
        const ok = await ConstruFactu.Store.save();
        if (!ok) { ConstruFactu.Store.state = previo; avisar('No se pudo guardar la copia restaurada. Se han conservado tus datos actuales.'); return; }
        avisar('¡Copia restaurada con éxito!');
        irA('menu');
      } catch (err) { avisar('Error al leer el archivo JSON.'); }
    };
    reader.readAsText(input.files[0]);
  }
}

async function activarLicencia() {
  const clave = document.getElementById('cfg-licencia-input').value.trim();
  const ok = await ConstruFactu.Licensing.activarClave(clave);
  if (ok) {
    avisar('¡Licencia PRO anual activada correctamente!');
    cargarVistaConfig();
    actualizarBadgesMenu();
  } else {
    avisar('Clave no válida.');
  }
}

function buscarActualizaciones() { avisar('Versión actual (v0.9.45) al día.'); }

async function exportarGestoriaSeleccionada() {
  try {
    const trimestre = document.getElementById('est-trimestre').value;
    const anio = Number(document.getElementById('est-anio').value);
    if (!Number.isInteger(anio) || anio < 1000 || anio > 9999) {
      throw new Error('Selecciona un año válido para exportar.');
    }

    let desde;
    let hasta;
    if (trimestre === 'ALL') {
      desde = `${anio}-01-01`;
      hasta = `${anio}-12-31`;
    } else {
      const numeroTrimestre = Number(trimestre);
      if (!Number.isInteger(numeroTrimestre) || numeroTrimestre < 1 || numeroTrimestre > 4) {
        throw new Error('Selecciona un trimestre válido para exportar.');
      }
      const mesInicio = (numeroTrimestre - 1) * 3;
      const fechaFin = new Date(anio, mesInicio + 3, 0);
      desde = `${anio}-${String(mesInicio + 1).padStart(2, '0')}-01`;
      hasta = `${anio}-${String(mesInicio + 3).padStart(2, '0')}-${String(fechaFin.getDate()).padStart(2, '0')}`;
    }

    await ConstruFactu.Gestor.exportarGestor(desde, hasta);
    await avisar('ZIP para gestoría generado y descargado.');
  } catch (error) {
    await avisar(error && error.message ? error.message : 'No se pudo generar el archivo para Gestoría.', { tipo: 'error' });
  }
}

function renderLogoEmpresaLogin() {
  const contenedor = document.getElementById('login-brand-empresa');
  const empresa = (ConstruFactu.Store.state || {}).empresa || {};
  console.log("¿Logo en estado local?", !!empresa.logo);
  if (contenedor) {
    contenedor.replaceChildren();
    if (typeof empresa.logo === 'string' && empresa.logo) {
      const img = document.createElement('img');
      img.src = empresa.logo;
      img.alt = empresa.nombre || 'Logo de la empresa';
      img.style.cssText = 'max-width: 380px; width: 100%; height: auto; margin: 20px 0;';
      img.setAttribute('onerror', "this.style.display='none'");
      img.onerror = () => {
        img.style.display = 'none';
      };
      contenedor.appendChild(img);
    } else {
      const nombre = document.createElement('div');
      nombre.className = 'text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 my-5';
      nombre.textContent = typeof empresa.nombre === 'string' && empresa.nombre.trim()
        ? empresa.nombre.trim()
        : 'ConstruFactu';
      contenedor.appendChild(nombre);
    }
  }

  const licenciaStatus = document.getElementById('login-licencia-status');
  if (!licenciaStatus) return;
  const estadoLicencia = ConstruFactu.Licensing.obtenerEstado();
  if (!estadoLicencia.vigente) {
    licenciaStatus.textContent = 'Prueba agotada. Activa tu licencia PRO.';
  } else if (empresa.licenciaTipo === 'pro') {
    const expiracion = empresa.licenciaExpiracion
      ? new Date(empresa.licenciaExpiracion)
      : null;
    licenciaStatus.textContent = expiracion && !Number.isNaN(expiracion.getTime())
      ? `Licencia PRO hasta: ${expiracion.toLocaleDateString('es-ES')}`
      : 'Licencia PRO activa';
  } else {
    const inicio = new Date(empresa.fechaCreacionSistema);
    const diasTranscurridos = Math.floor((Date.now() - inicio.getTime()) / (1000 * 60 * 60 * 24));
    const diasRestantes = Math.max(0, 15 - diasTranscurridos);
    licenciaStatus.textContent = `Prueba: ${diasRestantes} días restantes`;
  }
}

window.addEventListener('DOMContentLoaded', async () => {
  await ConstruFactu.Store.init();
  renderLogoEmpresaLogin();
  if (ConstruFactu.UI.sesionActiva) await mostrarRecordatorioPrueba();
  if (ConstruFactu.FirebaseSync && typeof ConstruFactu.FirebaseSync.autoConectar === 'function') {
    ConstruFactu.FirebaseSync.autoConectar().catch(error => {
      console.error('[FirebaseSync] No se pudo completar la conexión automática:', error);
    });
  }
  
  // Activar aviso visual si DEV_MODE es true
  if (typeof DEV_MODE !== 'undefined' && DEV_MODE) {
    const bannerDev = document.getElementById('banner-dev-mode');
    if (bannerDev) bannerDev.classList.remove('hidden');
    document.getElementById('login-user').value = 'admin@construcciones-garcia.es';
    document.getElementById('login-pass').value = '1234';
  }
  if (!ConstruFactu.Auth.tieneCuenta() && !(typeof DEV_MODE !== 'undefined' && DEV_MODE)) cambiarTabLogin('registro');

  actualizarBadgesMenu();
  actualizarEstadoCertificadoVerifactu();
  if (estaVerifactuHabilitado()) {
    ConstruFactu.VeriFactu.verificarCadena().then(r => { if (!r.ok) mostrarAviso('⚠️ Veri*factu: ' + r.errores[0], 'error'); }).catch(error => {
      console.error('[Veri*Factu] No se pudo verificar la cadena al iniciar:', error);
    });
  }

  const botonExportarBackup = document.getElementById('btn-exportar-backup');
  const botonImportarBackup = document.getElementById('btn-importar-backup');
  const inputFileBackup = document.getElementById('input-file-backup');
  const fechaUltimoBackup = document.getElementById('ultimo-backup-fecha');
  const actualizarFechaUltimoBackup = () => {
    const ultimoExportEn = window.ConstruFactu.Store.state.backupConfig?.ultimoExportEn;
    if (!ultimoExportEn) {
      fechaUltimoBackup.textContent = 'Sin copias realizadas';
      return;
    }

    const fecha = new Date(ultimoExportEn);
    fechaUltimoBackup.textContent = Number.isNaN(fecha.getTime())
      ? 'Fecha no disponible'
      : fecha.toLocaleString('es-ES');
  };

  if (botonExportarBackup) {
    botonExportarBackup.addEventListener('click', async () => {
      const exportado = await window.ConstruFactu.VerifactuBackup.exportar();
      if (exportado) actualizarFechaUltimoBackup();
    });
  }

  if (botonImportarBackup && inputFileBackup) {
    botonImportarBackup.addEventListener('click', () => inputFileBackup.click());
    inputFileBackup.addEventListener('change', async () => {
      const file = inputFileBackup.files[0];
      if (!file) return;

      try {
        const importado = await window.ConstruFactu.VerifactuBackup.importar(file);
        if (importado) actualizarFechaUltimoBackup();
      } finally {
        inputFileBackup.value = '';
      }
    });
  }

  if (fechaUltimoBackup) actualizarFechaUltimoBackup();
});