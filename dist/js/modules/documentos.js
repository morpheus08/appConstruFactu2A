(function(CF) {
  let lineasEditorTemp = [];
  let capitulosEditorTemp = [];
  let usaCapitulosEditorTemp = false;
  let descomposicionLineaActiva = null;
  let datosModalDescomposicion = null;
  let callbackAplicarDescomposicion = null;
  const capitulosColapsados = new Set();

  function clonarDescomposicion(descomposicion) {
    return descomposicion && typeof descomposicion === 'object'
      ? JSON.parse(JSON.stringify(descomposicion))
      : undefined;
  }

  function copiarConfiguracionCapitulos(doc) {
    const usaCapitulos = typeof doc.usaCapitulos === 'boolean'
      ? doc.usaCapitulos
      : Array.isArray(doc.capitulos) && doc.capitulos.length > 0;
    const capitulos = usaCapitulos && Array.isArray(doc.capitulos)
      ? doc.capitulos.map(capitulo => ({ ...capitulo }))
      : [];
    const idsCapitulos = new Set(capitulos.map(capitulo => String(capitulo.id)));
    return {
      usaCapitulos,
      ...(usaCapitulos ? { capitulos } : {}),
      lineas: (doc.lineas || []).map(linea => ({
        ...linea,
        descomposicion: clonarDescomposicion(linea.descomposicion),
        capituloId: usaCapitulos && linea.capituloId != null && idsCapitulos.has(String(linea.capituloId))
          ? String(linea.capituloId)
          : null
      }))
    };
  }

  CF.Documentos = {
        obtenerTodos() {
          return (ConstruFactu.Store.state.documentos || []).filter(d => !d.deletedAt);
        },
        estaEmitido(doc) {
          return !!doc && (doc.estado === 'Oficial' || doc.estado === 'Emitida');
        },
        filtrar(tipo) {
          const docs = this.obtenerTodos();
          if (tipo === 'presupuesto' || tipo === 'presupuestos') return docs.filter(d => d.tipo === 'presupuesto');
          if (tipo === 'albaran' || tipo === 'albaranes') return docs.filter(d => d.tipo === 'albaran');
          return docs.filter(d => d.tipo === 'factura' || d.tipo === 'rectificativa');
        },
        calcularTotales(doc, registrosVerifactu) {
          if (doc.estado === 'Oficial') {
            const log = registrosVerifactu || ConstruFactu.Store.state.verifactuLog || [];
            const r = log.find(x => x.docId === doc.id);
            if (r && r.formato === 1) {                       // emitida con la fórmula antigua: importes congelados
              const cuotaC = ConstruFactu.Money.aCent(r.cuota), totalC = ConstruFactu.Money.aCent(r.total);
              return { baseC: totalC - cuotaC, cuotaC, totalC, lineasC: ConstruFactu.Money.totales(doc).lineasC,
                       base: (totalC - cuotaC) / 100, cuota: cuotaC / 100, total: totalC / 100 };
            }
          }
          return ConstruFactu.Money.totales(doc);
        },
        siguienteBorrador(tipo) {
          const nums = this.obtenerTodos().filter(d => d.tipo === tipo && !this.estaEmitido(d))
            .map(d => parseInt((String(d.numero).match(/(\d+)$/) || [0, 0])[1], 10) || 0);
          return Math.max(0, ...nums) + 1;
        },
        async guardar(docObj) {
          const docs = ConstruFactu.Store.state.documentos;
          const idx = docs.findIndex(d => d.id === docObj.id);
          if (idx !== -1 && docs[idx].deletedAt) return false;
          if (idx !== -1 && this.estaEmitido(docs[idx]) && docs[idx] !== docObj) {
            mostrarAviso('Las facturas emitidas son inmutables. Para corregirla emite una rectificativa.', 'error');
            return false;
          }
          docObj.updatedAt = Date.now();
          if (idx === -1) {
            docObj.deletedAt = null;
          }
          if (idx !== -1) {
            docs[idx] = docObj;
          } else {
            docs.unshift(docObj);
          }
          const catalogoPrecios = ConstruFactu.Store.state.catalogoPrecios;
          (docObj.lineas || []).forEach(linea => {
            const concepto = String(linea.concepto || '').trim();
            if (!concepto) return;

            const conceptoNormalizado = concepto.toLowerCase();
            const partida = catalogoPrecios.find(p =>
              !p.deletedAt && String(p.concepto || '').trim().toLowerCase() === conceptoNormalizado
            );
            if (!partida) {
              let id;
              do {
                id = 't' + Date.now() + Math.random().toString(36).substring(2, 8);
              } while (catalogoPrecios.some(p => p.id === id));
              catalogoPrecios.push({
                id,
                capitulo: 'General',
                concepto,
                precio: Number(linea.precio) || 0,
                unidad: linea.unidad || 'ud',
                updatedAt: Date.now(),
                deletedAt: null
              });
            } else if (Number(partida.precio) !== Number(linea.precio)) {
              partida.precio = Number(linea.precio) || 0;
              partida.updatedAt = Date.now();
            }
          });
          return await window.ConstruFactu.Store.save();
        },
        async eliminar(id) {
          const docs = ConstruFactu.Store.state.documentos;
          const doc = docs.find(d => d.id === id);
          if (!doc || doc.deletedAt) return false;
          const deletedAtAnterior = doc.deletedAt;
          const updatedAtAnterior = doc.updatedAt;
          const timestamp = Date.now();
          doc.deletedAt = timestamp;
          doc.updatedAt = timestamp;
          if (!(await ConstruFactu.Store.save())) {
            if (deletedAtAnterior === undefined) delete doc.deletedAt;
            else doc.deletedAt = deletedAtAnterior;
            if (updatedAtAnterior === undefined) delete doc.updatedAt;
            else doc.updatedAt = updatedAtAnterior;
            return false;
          }
          return true;
        }
      };
  let albaranesSeleccionados = new Set();
      let conversionProformaEnCurso = false;
  let filtroListadoActual = 'presupuestos';
function abrirListadoDocs(seccion) {
      filtroListadoActual = seccion;
      albaranesSeleccionados.clear();
      const titulos = { presupuestos: 'PRESUPUESTOS', albaranes: 'ALBARANES', facturas: 'FACTURAS Y RECTIFICATIVAS' };
      document.getElementById('docs-titulo').textContent = titulos[seccion];
      renderListadoDocs();
    }

    function renderListadoDocs() {
      const docs = ConstruFactu.Documentos.filtrar(filtroListadoActual);
      const cont = document.getElementById('lista-docs');
      if (!docs.length) { cont.innerHTML = `<div class="text-center text-xs text-slate-400 py-8">No hay documentos.</div>`; return; }

      cont.innerHTML = docs.map(d => {
        const cli = getCliente(d.clienteId);
        const tot = calcTotalesDoc(d);
        const esRect = d.tipo === 'rectificativa';
        const esEmitida = (d.tipo === 'factura' || esRect) && ConstruFactu.Documentos.estaEmitido(d);
        const presupuestoVinculado = d.tipo === 'albaran' && d.presupuestoVinculadoId
          ? (ConstruFactu.Store.state.documentos || []).find(doc => doc.tipo === 'presupuesto' && String(doc.id) === String(d.presupuestoVinculadoId))
          : null;
        let botonRectificar = (esEmitida && d.tipo === 'factura') ? `<button data-click="iniciarRectificativa" data-click-args='["${escapeHTML(d.id)}"]' class="py-2 px-3 rounded-xl bg-indigo-50 text-indigo-800 border font-extrabold text-xs">🔄 RECTIFICAR</button>` : '';

        return `
          <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
            <div class="flex items-start justify-between mb-2">
              <div>
                <div class="flex items-center gap-2">
                  <span class="font-extrabold text-slate-900 text-sm">${escapeHTML(d.numero)}</span>
                  <span class="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full border bg-slate-100 text-slate-700">${esRect ? (esEmitida ? 'RECTIFICATIVA EMITIDA' : 'RECTIFICATIVA') : escapeHTML(d.estado)}</span>
                </div>
                <p class="text-xs font-bold text-slate-700 mt-0.5 whitespace-pre-line">${escapeHTML(cli.nombre)}</p>
                ${d.obra ? `<p class="text-xs text-indigo-700 font-semibold mt-0.5">Obra: ${escapeHTML(d.obra)}</p>` : ''}
                ${d.tipo === 'albaran' && d.presupuestoVinculadoId ? `<p class="text-[11px] text-indigo-700 font-semibold mt-0.5">Vinculado a: ${escapeHTML(presupuestoVinculado ? presupuestoVinculado.numero : 'Presupuesto no disponible')}</p>` : ''}
                <p class="text-[11px] text-slate-400">Fecha: ${escapeHTML(d.fecha)}</p>
              </div>
              <div class="text-right"><div class="text-base font-extrabold text-slate-900">${fmtEuro(tot.total)}</div></div>
            </div>
            <div class="flex gap-2 pt-2 border-t border-slate-100 items-center">
              <button data-click="verPDFDocumento" data-click-args='["${escapeHTML(d.id)}"]' class="flex-1 py-2 rounded-xl bg-slate-100 text-slate-800 font-bold text-xs">📄 PDF A4</button>
              ${!esEmitida ? `<button data-click="editarDocumentoExistente" data-click-args='["${escapeHTML(d.id)}"]' class="flex-1 py-2 rounded-xl bg-slate-900 text-white font-bold text-xs">ABRIR</button>` : ''}
              <button data-click="duplicarDocumento" data-click-args='["${escapeHTML(d.id)}"]' class="px-3 py-2 rounded-xl bg-indigo-50 text-indigo-800 border border-indigo-200 font-bold text-xs">DUPLICAR</button>
              ${botonRectificar}
              ${!esEmitida ? `<button data-click="eliminarDocumento" data-click-args='["${escapeHTML(d.id)}"]' class="py-2 px-3 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 font-bold text-xs" title="Eliminar">🗑️</button>` : ''}
            </div>
          </div>
        `;
      }).join('');
    }

    async function iniciarRectificativa(originalId) {
      const orig = ConstruFactu.Store.state.documentos.find(d => d.id === originalId);
      if (!orig || orig.deletedAt) return;
      const numRects = ConstruFactu.Documentos.siguienteBorrador('rectificativa');
      const serieRect = ConstruFactu.Store.state.empresa.serieRectificativa || 'R2026';
      const capitulosCopiados = copiarConfiguracionCapitulos(orig);
      const rectDoc = {
        id: 'd' + Date.now(), tipo: 'rectificativa',
        numero: `BORRADOR-${serieRect}-${String(numRects).padStart(3, '0')}`,
        clienteId: orig.clienteId, obra: orig.obra || '', fecha: new Date().toISOString().split('T')[0],
        iva: orig.iva, estado: 'Proforma', facturaRectificadaNum: orig.numero, motivoRectificacion: 'Devolución / Corrección',
        observaciones: `Rectificación de ${orig.numero}`,
        ...capitulosCopiados,
        lineas: capitulosCopiados.lineas.map(linea => ({
          ...linea,
          cantidad: -Math.abs(Number(linea.cantidad) || 1)
        }))
      };
      await ConstruFactu.Documentos.guardar(rectDoc);
      vistaAnteriorEditor = 'facturas';
      abrirEditorDocumento(rectDoc.id, 'rectificativa');
    }

    function nuevoDocumento() {
      const mapaTipo = { presupuestos: 'presupuesto', albaranes: 'albaran', facturas: 'factura' };
      vistaAnteriorEditor = filtroListadoActual;
      abrirEditorDocumento(null, mapaTipo[filtroListadoActual]);
    }

    function editarDocumentoExistente(id) {
      const doc = ConstruFactu.Store.state.documentos.find(d => d.id === id);
      if (!doc || doc.deletedAt) return;
      if (ConstruFactu.Documentos.estaEmitido(doc)) {
        avisar('Las facturas emitidas no se pueden editar.', { tipo: 'error' });
        return;
      }
      vistaAnteriorEditor = doc.tipo === 'presupuesto' ? 'presupuestos' : (doc.tipo === 'albaran' ? 'albaranes' : 'facturas');
      abrirEditorDocumento(id, doc.tipo);
    }

    async function duplicarDocumento(id) {
      const original = ConstruFactu.Store.state.documentos.find(doc => doc.id === id);
      if (!original || original.deletedAt) return;
      const prefijos = { presupuesto: 'P2026-', albaran: 'A2026-', factura: 'PROFORMA-', rectificativa: 'BORRADOR-RECT-' };
      const prefijo = prefijos[original.tipo];
      if (!prefijo) {
        avisar('No se puede duplicar este tipo de documento.', { tipo: 'error' });
        return;
      }
      let nuevoId;
      do {
        nuevoId = 'd' + Date.now() + Math.random().toString(36).substring(2, 8);
      } while (ConstruFactu.Store.state.documentos.some(doc => doc.id === nuevoId));
      const siguienteNumero = ConstruFactu.Documentos.siguienteBorrador(original.tipo);
      const capitulosCopiados = copiarConfiguracionCapitulos(original);
      const duplicado = {
        id: nuevoId,
        tipo: original.tipo,
        numero: prefijo + String(siguienteNumero).padStart(3, '0'),
        clienteId: original.clienteId,
        obra: original.obra || '',
        fecha: new Date().toISOString().split('T')[0],
        iva: original.iva,
        estado: original.tipo === 'presupuesto' ? 'Borrador' : (original.tipo === 'albaran' ? 'Emitido' : 'Proforma'),
        observaciones: original.observaciones || '',
        ...capitulosCopiados,
        ...(original.tipo === 'albaran' ? { presupuestoVinculadoId: original.presupuestoVinculadoId || null } : {}),
        ...(original.tipo === 'rectificativa' ? {
          facturaRectificadaNum: original.facturaRectificadaNum || '',
          motivoRectificacion: original.motivoRectificacion || ''
        } : {})
      };
      if (!(await ConstruFactu.Documentos.guardar(duplicado))) return;
      vistaAnteriorEditor = original.tipo === 'presupuesto' ? 'presupuestos' : (original.tipo === 'albaran' ? 'albaranes' : 'facturas');
      abrirEditorDocumento(duplicado.id, duplicado.tipo);
    }

    function volverDeEditor() { irA(vistaAnteriorEditor); }

    function actualizarVisibilidadProforma(estadoSeleccionado) {
      const boton = document.getElementById('btn-convertir-proforma');
      if (!boton) return;
      const tipo = document.getElementById('doc-tipo').value;
      const estado = estadoSeleccionado || document.getElementById('doc-estado').value;
      const visible = tipo === 'presupuesto' && ['Borrador', 'Enviado', 'Aceptado'].includes(estado);
      boton.classList.toggle('hidden', !visible);
    }

    function abrirEditorDocumento(docId, tipo, clientePreseleccionado = '') {
      ocultarTodasLasVistas();
      document.getElementById('view-doc-editor').classList.remove('hidden');
      let doc = docId ? ConstruFactu.Store.state.documentos.find(d => d.id === docId) : null;
      if (doc && doc.deletedAt) {
        irA(vistaAnteriorEditor);
        return;
      }
      const esRect = tipo === 'rectificativa';
      capitulosColapsados.clear();

      document.getElementById('rectificativa-fields').classList.toggle('hidden', !esRect);
      document.getElementById('wrapper-doc-estado').classList.toggle('hidden', tipo !== 'presupuesto');
      document.getElementById('wrapper-presupuesto-vinculado').classList.toggle('hidden', tipo !== 'albaran');

      if (doc) {
        poblarSelectClientes(doc.clienteId);
        document.getElementById('doc-id').value = doc.id;
        document.getElementById('doc-tipo').value = doc.tipo;
        document.getElementById('doc-obra').value = doc.obra || '';
        document.getElementById('doc-fecha').value = doc.fecha;
        document.getElementById('doc-iva').value = String(doc.iva);
        
        if (tipo === 'presupuesto') {
          const selectorEstado = document.getElementById('doc-estado');
          selectorEstado.disabled = doc.estado === 'Facturado';
          selectorEstado.value = doc.estado || 'Borrador';
        }
        if (esRect) {
          document.getElementById('doc-factura-rectificada').value = doc.facturaRectificadaNum || '';
          document.getElementById('doc-motivo-rectificacion').value = doc.motivoRectificacion || '';
        }
        usaCapitulosEditorTemp = typeof doc.usaCapitulos === 'boolean'
          ? doc.usaCapitulos
          : Array.isArray(doc.capitulos) && doc.capitulos.length > 0;
        capitulosEditorTemp = usaCapitulosEditorTemp && Array.isArray(doc.capitulos)
          ? doc.capitulos.map(capitulo => ({ ...capitulo }))
            .sort((a, b) => (Number(a.orden) || 0) - (Number(b.orden) || 0))
          : [];
        lineasEditorTemp = JSON.parse(JSON.stringify(doc.lineas || [])).map(linea => ({
          ...linea,
          capituloId: usaCapitulosEditorTemp && linea.capituloId != null && capitulosEditorTemp.some(capitulo => capitulo.id != null && String(capitulo.id) === String(linea.capituloId))
            ? String(linea.capituloId)
            : null
        }));
        if (usaCapitulosEditorTemp) asegurarCapituloYAsignaciones();
      } else {
        poblarSelectClientes(clientePreseleccionado);
        document.getElementById('doc-id').value = '';
        document.getElementById('doc-tipo').value = tipo;
        document.getElementById('doc-obra').value = '';
        document.getElementById('doc-fecha').value = new Date().toISOString().split('T')[0];
        document.getElementById('doc-iva').value = '21';
        if (tipo === 'presupuesto') {
          const selectorEstado = document.getElementById('doc-estado');
          selectorEstado.disabled = false;
          selectorEstado.value = 'Borrador';
        }
        lineasEditorTemp = [{ concepto: '', cantidad: 1, unidad: 'ud', precio: 0, capituloId: null }];
        capitulosEditorTemp = [];
        usaCapitulosEditorTemp = false;
      }

      document.getElementById('doc-usa-capitulos').checked = usaCapitulosEditorTemp;
      actualizarPresupuestosVinculables(tipo === 'albaran' && doc ? doc.presupuestoVinculadoId || '' : '');

      actualizarVisibilidadProforma();
      const botonEmitir = document.getElementById('btn-emitir-verifactu');
      const habilitadoVerifactu = ConstruFactu.Store.state.VERIFACTU_ENABLED === true;
      botonEmitir.classList.toggle('hidden', tipo !== 'factura' && tipo !== 'rectificativa');
      botonEmitir.textContent = habilitadoVerifactu ? '🔒 EMITIR FACTURA OFICIAL' : '📄 EMITIR FACTURA';

      renderLineasEditor();
      recalcularEditor();
    }

    function actualizarPresupuestosVinculables(presupuestoId) {
      const selector = document.getElementById('doc-presupuesto-vinculado');
      if (!selector) return;

      const clienteId = document.getElementById('doc-cliente').value;
      const idSeleccionado = typeof presupuestoId === 'undefined' ? selector.value : presupuestoId;
      const presupuestos = (ConstruFactu.Store.state.documentos || []).filter(doc =>
        !doc.deletedAt &&
        doc.tipo === 'presupuesto' &&
        String(doc.clienteId) === String(clienteId)
      );

      selector.innerHTML = '<option value="">-- Sin presupuesto vinculado --</option>' +
        presupuestos.map(doc =>
          `<option value="${escapeHTML(doc.id)}">${escapeHTML(doc.numero || 'Presupuesto')}</option>`
        ).join('');
      selector.value = presupuestos.some(doc => String(doc.id) === String(idSeleccionado))
        ? String(idSeleccionado)
        : '';
    }

    function renderLineasEditor() {
      const cont = document.getElementById('editor-lineas');
      const iva = Number(document.getElementById('doc-iva')?.value) || 0;
      const factorIva = 1 + (iva / 100);
      if (usaCapitulosEditorTemp) asegurarCapituloYAsignaciones();
      const opcionesTarifario = ConstruFactu.Tarifario.obtenerTodos()
        .map(p => `<option value="${p.id}">${escapeHTML(p.concepto)} (${fmtEuro(p.precio)}/${escapeHTML(p.unidad)})</option>`)
        .join('');

      const lineasDelGrupo = capituloId => lineasEditorTemp
        .map((linea, index) => ({ linea, index }))
        .filter(item => capituloId == null
          ? item.linea.capituloId == null || !capitulosEditorTemp.some(capitulo => capitulo.id != null && String(capitulo.id) === String(item.linea.capituloId))
          : String(item.linea.capituloId) === String(capituloId));

      const renderFilaLinea = (l, idx, indicesGrupo, posicionGrupo) => {
        const precioBase = Number(l.precio) || 0;
        const precioConIva = Math.round((precioBase * factorIva) * 100) / 100;
        const opcionesCapitulos = capitulosEditorTemp.map(capitulo =>
            `<option value="${escapeHTML(capitulo.id)}" ${String(l.capituloId) === String(capitulo.id) ? 'selected' : ''}>${escapeHTML(capitulo.nombre || '')}</option>`
          ).join('');

        return `
        <div id="fila-partida-${idx}" class="p-3 rounded-xl bg-slate-50 border-2 border-slate-200 space-y-2 transition-colors duration-200">
          <div class="flex flex-wrap items-center justify-between text-[11px] font-bold text-slate-500 gap-2">
            <span>Partida #${idx + 1}</span>
            <div class="flex flex-wrap items-center gap-1.5">
              ${usaCapitulosEditorTemp ? `
                <label for="select-capitulo-fila-${idx + 1}" class="text-[9px] font-bold uppercase text-slate-400">Capítulo</label>
                <select id="select-capitulo-fila-${idx + 1}" aria-label="Capítulo de la partida ${idx + 1}" data-change="cambiarCapituloLinea" data-change-args='[${idx},"$value"]' class="max-w-[130px] px-2 py-1 rounded border bg-white text-[10px] text-slate-700 font-bold truncate">
                  ${opcionesCapitulos}
                </select>
              ` : ''}
              <select id="select-tarifario-fila-${idx + 1}" data-change="seleccionarPartidaTarifario" data-change-args='[${idx},"$value"]' class="max-w-[130px] sm:max-w-[180px] px-2 py-1 rounded border bg-white text-[10px] text-indigo-700 font-bold truncate">
                <option value="">📐 Tarifario...</option>
                ${opcionesTarifario}
              </select>
            </div>
          </div>
          <div class="flex gap-2 items-center">
            <textarea id="input-descripcion-fila-${idx + 1}" rows="2" placeholder="Descripción..." data-input="actualizarConceptoLinea" data-input-args='[${idx},"$value"]' class="flex-1 px-3 py-2 rounded-lg border bg-white text-xs font-semibold resize-y">${escapeHTML(l.concepto)}</textarea>
            <div class="flex flex-col gap-1.5 shrink-0">
              <button type="button" data-click="moverLineaEditor" data-click-args='[${idx},-1]' title="Subir partida" aria-label="Subir partida" ${posicionGrupo === 0 ? 'disabled' : ''} class="px-2.5 py-1 rounded-lg bg-slate-200 text-slate-700 hover:bg-slate-300 disabled:opacity-40 font-bold text-xs">↑</button>
              <button type="button" data-click="moverLineaEditor" data-click-args='[${idx},1]' title="Bajar partida" aria-label="Bajar partida" ${posicionGrupo === indicesGrupo.length - 1 ? 'disabled' : ''} class="px-2.5 py-1 rounded-lg bg-slate-200 text-slate-700 hover:bg-slate-300 disabled:opacity-40 font-bold text-xs">↓</button>
              <button type="button" data-click="validarLineaEditor" data-click-args='[${idx}]' title="Validar partida" class="px-2.5 py-1.5 rounded-lg bg-emerald-100 text-emerald-700 hover:bg-emerald-200 font-extrabold text-xs">✓</button>
              <button type="button" data-click="abrirModalDescomposicion" data-click-args='[${idx}]' title="Calcular partida" aria-label="Calcular partida" class="px-2.5 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 font-bold text-xs">🧮</button>
              <button type="button" data-click="eliminarLineaEditor" data-click-args='[${idx}]' title="Eliminar partida" class="px-2.5 py-1.5 rounded-lg bg-rose-100 text-rose-700 hover:bg-rose-200 font-bold text-xs">✕</button>
            </div>
          </div>
          <div id="sugerencias-partida-${idx}" class="hidden max-h-48 overflow-y-auto rounded-lg border border-indigo-100 bg-white shadow-sm" role="listbox"></div>
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div>
              <label class="block text-[9px] font-bold uppercase text-slate-400">Cantidad</label>
              <input type="number" step="0.01" value="${l.cantidad}" data-input="actualizarCampoLinea" data-input-args='[${idx},"cantidad","$value"]' class="w-full px-2 py-1 rounded-lg border bg-white text-xs font-bold">
            </div>
            <div>
              <label class="block text-[9px] font-bold uppercase text-slate-400">Unidad</label>
              <input id="input-unidad-fila-${idx + 1}" type="text" value="${escapeHTML(l.unidad)}" data-input="actualizarCampoLinea" data-input-args='[${idx},"unidad","$value"]' class="w-full px-2 py-1 rounded-lg border bg-white text-xs font-bold">
            </div>
            <div>
              <label class="block text-[9px] font-bold uppercase text-slate-400">Precio sin IVA (Base)</label>
              <input id="input-precio-fila-${idx + 1}" type="number" step="0.01" value="${formatearPrecioVisual(precioBase)}" data-input="actualizarPrecioBaseLinea" data-input-args='[${idx},"$value"]' class="w-full px-2 py-1 rounded-lg border bg-white text-xs font-bold">
            </div>
            <div>
              <label class="block text-[9px] font-bold uppercase text-slate-400">Precio con IVA (Total)</label>
              <input id="input-precio-iva-fila-${idx + 1}" type="number" step="0.01" value="${precioConIva}" data-input="actualizarPrecioConIvaLinea" data-input-args='[${idx},"$value"]' class="w-full px-2 py-1 rounded-lg border bg-white text-xs font-bold text-indigo-900">
            </div>
          </div>
        </div>
      `;
      };

      const renderGrupoLineas = grupo => {
        const elementos = lineasDelGrupo(grupo);
        const indices = elementos.map(item => item.index);
        return elementos.map((item, posicion) => renderFilaLinea(item.linea, item.index, indices, posicion)).join('');
      };

      const renderCapitulo = (capitulo, index) => {
        const id = String(capitulo.id);
        const colapsado = capitulosColapsados.has(id);
        const subtotalCents = lineasDelGrupo(id).reduce((total, item) =>
          total + ConstruFactu.Money.lineaC(item.linea.cantidad, item.linea.precio), 0);
        const argsCapitulo = escapeHTML(JSON.stringify([id]));
        const argsNombreCapitulo = JSON.stringify([id, '$value'])
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#39;');
        const argsAnterior = escapeHTML(JSON.stringify([index, -1]));
        const argsSiguiente = escapeHTML(JSON.stringify([index, 1]));
        return `
          <section class="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div class="flex flex-wrap items-center gap-2 bg-slate-100 p-3">
              <input type="text" aria-label="Nombre del capítulo ${index + 1}" value="${escapeHTML(capitulo.nombre || '')}" data-input="actualizarNombreCapitulo" data-input-args='${argsNombreCapitulo}' class="min-w-[130px] flex-1 px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-extrabold text-slate-800">
              <span data-subtotal-capitulo="${escapeHTML(id)}" class="shrink-0 text-[11px] font-extrabold text-slate-700">Subtotal capítulo: ${fmtEuro(subtotalCents / 100)}</span>
              <div class="flex items-center gap-1">
                <button type="button" data-click="reordenarCapituloEditor" data-click-args='${argsAnterior.replace(/"/g, '&quot;').replace(/'/g, '&#39;')}' aria-label="Subir capítulo" title="Subir capítulo" ${index === 0 ? 'disabled' : ''} class="px-2 py-1.5 rounded-lg bg-white border text-xs font-bold disabled:opacity-40">↑</button>
                <button type="button" data-click="reordenarCapituloEditor" data-click-args='${argsSiguiente.replace(/"/g, '&quot;').replace(/'/g, '&#39;')}' aria-label="Bajar capítulo" title="Bajar capítulo" ${index === capitulosEditorTemp.length - 1 ? 'disabled' : ''} class="px-2 py-1.5 rounded-lg bg-white border text-xs font-bold disabled:opacity-40">↓</button>
                <button type="button" data-click="eliminarCapituloEditor" data-click-args='${argsCapitulo.replace(/"/g, '&quot;').replace(/'/g, '&#39;')}' aria-label="Eliminar capítulo" title="Eliminar capítulo" class="px-2 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">🗑</button>
                <button type="button" data-click="alternarCapituloEditor" data-click-args='${argsCapitulo.replace(/"/g, '&quot;').replace(/'/g, '&#39;')}' aria-label="${colapsado ? 'Expandir' : 'Colapsar'} capítulo" title="${colapsado ? 'Expandir' : 'Colapsar'} capítulo" aria-expanded="${!colapsado}" class="px-2 py-1.5 rounded-lg bg-white border text-xs font-bold">${colapsado ? '▸' : '▾'}</button>
              </div>
            </div>
            ${colapsado ? '' : `
              <div class="p-3 space-y-3">
                ${renderGrupoLineas(id)}
                <button type="button" data-click="agregarLineaEditor" data-click-args='${argsCapitulo.replace(/"/g, '&quot;').replace(/'/g, '&#39;')}' class="w-full py-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 text-slate-700 text-xs font-bold hover:bg-slate-100">+ Añadir partida a este capítulo</button>
              </div>
            `}
          </section>
        `;
      };

      const indicesLegacy = lineasEditorTemp.map((linea, index) => index);
      cont.innerHTML = usaCapitulosEditorTemp
        ? capitulosEditorTemp.map(renderCapitulo).join('')
        : lineasEditorTemp.map((linea, index) => renderFilaLinea(linea, index, indicesLegacy, index)).join('');

      cont.querySelectorAll('input[id^="input-precio-fila-"], input[id^="input-precio-iva-fila-"]')
        .forEach(input => input.addEventListener('blur', formatearPrecioInput));
    }

    function formatearPrecioInput(event) {
      const input = event.currentTarget;
      if (input.value === '') return;
      const precio = Number(input.value);
      if (Number.isFinite(precio)) input.value = formatearPrecioVisual(precio);
    }

    function formatearPrecioVisual(precio) {
      return (ConstruFactu.Money.aCent(precio) / 100).toFixed(2);
    }

    function actualizarConceptoLinea(idx, valor) {
      if (!lineasEditorTemp[idx]) return;
      marcarLineaTarifarioManual(lineasEditorTemp[idx]);
      lineasEditorTemp[idx].concepto = valor;
      recalcularEditor();

      const sugerencias = document.getElementById(`sugerencias-partida-${idx}`);
      if (!sugerencias) return;
      const palabras = String(valor || '').trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
      if (!palabras.length) {
        sugerencias.innerHTML = '';
        sugerencias.classList.add('hidden');
        return;
      }

      const partidas = (ConstruFactu.Store.state.catalogoPrecios || [])
        .filter(partida => {
          if (partida.deletedAt) return false;
          const texto = `${partida.concepto || ''} ${partida.capitulo || ''}`.toLocaleLowerCase();
          return palabras.every(palabra => texto.includes(palabra));
        })
        .slice(0, 8);

      if (!partidas.length) {
        sugerencias.innerHTML = '';
        sugerencias.classList.add('hidden');
        return;
      }

      sugerencias.innerHTML = partidas.map(partida => `
        <button type="button" role="option" data-click="seleccionarSugerenciaPartida" data-click-args='${escapeHTML(JSON.stringify([idx, String(partida.id)]))}' class="flex w-full items-center justify-between gap-3 border-b border-slate-100 px-3 py-2 text-left last:border-b-0 hover:bg-indigo-50">
          <span class="text-xs font-semibold text-slate-800">${escapeHTML(partida.concepto)}</span>
          <span class="shrink-0 text-[10px] font-bold text-indigo-700">${fmtEuro(partida.precio)} / ${escapeHTML(partida.unidad)}</span>
        </button>
      `).join('');
      sugerencias.classList.remove('hidden');
    }

    function seleccionarSugerenciaPartida(idx, partidaId) {
      const partida = (ConstruFactu.Store.state.catalogoPrecios || [])
        .find(item => !item.deletedAt && String(item.id) === String(partidaId));
      if (!partida) {
        console.warn('[Documentos] No se encontró la partida seleccionada en el tarifario:', partidaId);
        return;
      }
      aplicarPartidaTarifarioEditor(idx, partida);
    }

    function aplicarPartidaTarifarioEditor(idx, partida) {
      const linea = lineasEditorTemp[idx];
      if (!linea || !partida) return;

      delete linea.tarifarioVinculoManual;
      linea.concepto = partida.concepto || '';
      linea.unidad = partida.unidad || 'ud';
      linea.precio = Number(partida.precio) || 0;
      if (partida.id !== undefined && partida.id !== null) {
        linea.tarifarioId = String(partida.id);
      }
      if (partida.descomposicion) {
        linea.descomposicion = clonarDescomposicion(partida.descomposicion);
      } else {
        delete linea.descomposicion;
      }

      const descripcion = document.getElementById(`input-descripcion-fila-${idx + 1}`);
      const unidad = document.getElementById(`input-unidad-fila-${idx + 1}`);
      const precio = document.getElementById(`input-precio-fila-${idx + 1}`);
      const selector = document.getElementById(`select-tarifario-fila-${idx + 1}`);
      if (descripcion) descripcion.value = linea.concepto;
      if (unidad) unidad.value = linea.unidad;
      if (precio) precio.value = formatearPrecioVisual(linea.precio);
      if (selector) selector.value = '';
      actualizarPrecioBaseLinea(idx, linea.precio);

      const sugerencias = document.getElementById(`sugerencias-partida-${idx}`);
      if (sugerencias) {
        sugerencias.innerHTML = '';
        sugerencias.classList.add('hidden');
      }
    }

    function marcarLineaTarifarioManual(linea) {
      delete linea.tarifarioId;
      linea.tarifarioVinculoManual = true;
    }

    function actualizarCampoLinea(idx, campo, val) {
      if (campo === 'unidad' || campo === 'concepto') {
        marcarLineaTarifarioManual(lineasEditorTemp[idx]);
      }
      lineasEditorTemp[idx][campo] = campo === 'unidad' || campo === 'concepto' ? val : (Number(val) || 0);
      recalcularEditor();
    }

    function actualizarPrecioBaseLinea(idx, valor) {
      const linea = lineasEditorTemp[idx];
      if (!linea) return;

      linea.precio = Number(valor) || 0;
      const iva = Number(document.getElementById('doc-iva').value) || 0;
      const precioConIva = Math.round(linea.precio * (1 + iva / 100) * 100) / 100;
      const inputPrecioConIva = document.getElementById(`input-precio-iva-fila-${idx + 1}`);
      if (inputPrecioConIva) inputPrecioConIva.value = precioConIva.toFixed(2);

      recalcularEditor();
    }

    function actualizarPrecioConIvaLinea(idx, valor) {
      const linea = lineasEditorTemp[idx];
      if (!linea) return;

      const iva = Number(document.getElementById('doc-iva').value) || 0;
      const factorIva = 1 + iva / 100;
      linea.precio = Math.round(((Number(valor) || 0) / factorIva) * 10000) / 10000;
      const inputPrecioBase = document.getElementById(`input-precio-fila-${idx + 1}`);
      if (inputPrecioBase) inputPrecioBase.value = formatearPrecioVisual(linea.precio);

      recalcularEditor();
    }

    function actualizarIvaEditor() {
      const iva = Number(document.getElementById('doc-iva').value) || 0;
      const factorIva = 1 + iva / 100;
      lineasEditorTemp.forEach((linea, idx) => {
        const precioConIva = Math.round((Number(linea.precio || 0) * factorIva) * 100) / 100;
        const inputPrecioConIva = document.getElementById(`input-precio-iva-fila-${idx + 1}`);
        if (inputPrecioConIva) inputPrecioConIva.value = precioConIva.toFixed(2);
      });
      recalcularEditor();
    }

    function numeroRomano(numero) {
      const valores = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
      let resto = numero, resultado = '';
      valores.forEach(([valor, simbolo]) => {
        while (resto >= valor) { resultado += simbolo; resto -= valor; }
      });
      return resultado;
    }

    function crearCapituloTemporal() {
      let id;
      do {
        id = 'cap_' + Date.now() + Math.random().toString(36).substring(2, 8);
      } while (capitulosEditorTemp.some(capitulo => capitulo.id === id));
      const capitulo = {
        id,
        nombre: 'CAPÍTULO ' + numeroRomano(capitulosEditorTemp.length + 1),
        orden: capitulosEditorTemp.length + 1
      };
      capitulosEditorTemp.push(capitulo);
      return capitulo;
    }

    function asegurarCapituloYAsignaciones() {
      if (!usaCapitulosEditorTemp) return;
      const primerCapitulo = capitulosEditorTemp[0] || crearCapituloTemporal();
      const idsValidos = new Set(capitulosEditorTemp.map(capitulo => String(capitulo.id)));
      lineasEditorTemp.forEach(linea => {
        if (linea.capituloId == null || !idsValidos.has(String(linea.capituloId))) {
          linea.capituloId = String(primerCapitulo.id);
        }
      });
    }

    async function cambiarUsoCapitulos(toggle) {
      const checkbox = toggle && typeof toggle === 'object'
        ? toggle
        : document.getElementById('doc-usa-capitulos');
      if (checkbox.checked) {
        usaCapitulosEditorTemp = true;
        asegurarCapituloYAsignaciones();
      } else {
        if (!usaCapitulosEditorTemp) return;
        if (!(await confirmar('Los capítulos se eliminarán, pero las partidas se conservan. ¿Continuar?'))) {
          checkbox.checked = true;
          return;
        }
        usaCapitulosEditorTemp = false;
        capitulosEditorTemp = [];
        lineasEditorTemp.forEach(linea => { linea.capituloId = null; });
      }
      renderLineasEditor();
      recalcularEditor();
    }

    function ordenarCapitulosEditor() {
      capitulosEditorTemp.forEach((capitulo, index) => { capitulo.orden = index + 1; });
    }

    function actualizarSubtotalesCapitulos() {
      document.querySelectorAll('[data-subtotal-capitulo]').forEach(elemento => {
        const capituloId = elemento.getAttribute('data-subtotal-capitulo');
        const subtotalCents = lineasEditorTemp
          .filter(linea => String(linea.capituloId) === String(capituloId))
          .reduce((total, linea) => total + ConstruFactu.Money.lineaC(linea.cantidad, linea.precio), 0);
        elemento.textContent = `Subtotal capítulo: ${fmtEuro(subtotalCents / 100)}`;
      });
    }

    function agregarCapituloEditor() {
      if (!usaCapitulosEditorTemp) {
        usaCapitulosEditorTemp = true;
        asegurarCapituloYAsignaciones();
        document.getElementById('doc-usa-capitulos').checked = true;
      } else {
        crearCapituloTemporal();
      }
      renderLineasEditor();
      recalcularEditor();
    }

    function actualizarNombreCapitulo(id, nombre) {
      const capitulo = capitulosEditorTemp.find(item => String(item.id) === String(id));
      if (capitulo) capitulo.nombre = nombre;
    }

    function reordenarCapituloEditor(indice, direccion) {
      const destino = indice + direccion;
      if (destino < 0 || destino >= capitulosEditorTemp.length) return;
      [capitulosEditorTemp[indice], capitulosEditorTemp[destino]] =
        [capitulosEditorTemp[destino], capitulosEditorTemp[indice]];
      ordenarCapitulosEditor();
      renderLineasEditor();
      recalcularEditor();
    }

    function eliminarCapituloEditor(id) {
      const capitulo = capitulosEditorTemp.find(item => String(item.id) === String(id));
      if (!capitulo) return;
      if (capitulosEditorTemp.length === 1) {
        avisar('Debe existir al menos un capítulo');
        return;
      }
      const indice = capitulosEditorTemp.indexOf(capitulo);
      const destino = capitulosEditorTemp[indice - 1] || capitulosEditorTemp[indice + 1];
      lineasEditorTemp.forEach(linea => {
        if (String(linea.capituloId) === String(id)) linea.capituloId = String(destino.id);
      });
      capitulosEditorTemp = capitulosEditorTemp.filter(item => String(item.id) !== String(id));
      capitulosColapsados.delete(String(id));
      ordenarCapitulosEditor();
      renderLineasEditor();
      recalcularEditor();
    }

    function alternarCapituloEditor(id) {
      const clave = String(id);
      if (capitulosColapsados.has(clave)) capitulosColapsados.delete(clave);
      else capitulosColapsados.add(clave);
      renderLineasEditor();
    }

    function cambiarCapituloLinea(idx, capituloId) {
      const linea = lineasEditorTemp[idx];
      if (!linea) return;
      const capitulo = capitulosEditorTemp.find(item => String(item.id) === String(capituloId));
      linea.capituloId = capitulo ? String(capitulo.id) : null;
      renderLineasEditor();
      recalcularEditor();
    }

    function moverLineaEditor(idx, direccion) {
      const linea = lineasEditorTemp[idx];
      if (!linea) return;
      const lineasGrupo = lineasEditorTemp
        .map((item, index) => ({ item, index }))
        .filter(({ item }) => linea.capituloId == null
          ? item.capituloId == null || !capitulosEditorTemp.some(capitulo => capitulo.id != null && String(capitulo.id) === String(item.capituloId))
          : String(item.capituloId) === String(linea.capituloId));
      const posicion = lineasGrupo.findIndex(item => item.index === idx);
      const vecino = lineasGrupo[posicion + direccion];
      if (!vecino) return;
      [lineasEditorTemp[idx], lineasEditorTemp[vecino.index]] =
        [lineasEditorTemp[vecino.index], lineasEditorTemp[idx]];
      renderLineasEditor();
      recalcularEditor();
    }

    function agregarLineaEditor(capituloId = null) {
      if (usaCapitulosEditorTemp) asegurarCapituloYAsignaciones();
      const capitulo = usaCapitulosEditorTemp
        ? capitulosEditorTemp.find(item => String(item.id) === String(capituloId)) || capitulosEditorTemp[0]
        : null;
      lineasEditorTemp.push({ concepto: '', cantidad: 1, unidad: 'ud', precio: 0, capituloId: capitulo ? String(capitulo.id) : null });
      renderLineasEditor();
      recalcularEditor();
    }

    function eliminarLineaEditor(idx) {
      if (lineasEditorTemp.length === 1) return;
      lineasEditorTemp.splice(idx, 1);
      renderLineasEditor();
      recalcularEditor();
    }

    function recalcularEditor() {
      const iva = Number(document.getElementById('doc-iva').value) || 0;
      const t = ConstruFactu.Money.totales({ lineas: lineasEditorTemp, iva });
      document.getElementById('ed-base').textContent = fmtEuro(t.base);
      document.getElementById('ed-iva-cuota').textContent = fmtEuro(t.cuota);
      document.getElementById('ed-total').textContent = fmtEuro(t.total);
      actualizarSubtotalesCapitulos();
    }

    function crearIdDescomposicion(tipo) {
      return tipo + '_' + Date.now() + '_' + Math.random().toString(36).substring(2, 8);
    }

    function parseNumeroDescomposicion(valor, defecto = 0) {
      const texto = String(valor == null ? '' : valor).trim().replace(',', '.');
      if (!texto) return defecto;
      const numero = parseFloat(texto);
      return Number.isFinite(numero) ? numero : defecto;
    }

    function obtenerDefaultsDescomposicion() {
      const defaults = (ConstruFactu.Store.state.empresa || {}).descomposicionDefaults || {};
      const obtener = (campo, fallback) => {
        if (defaults[campo] === undefined || defaults[campo] === null || String(defaults[campo]).trim() === '') return fallback;
        const numero = Number(String(defaults[campo]).replace(',', '.'));
        return Number.isFinite(numero) && numero >= 0 && numero <= 100 ? numero : fallback;
      };
      return {
        ciPct: obtener('ciPct', 3),
        ggPct: obtener('ggPct', 13),
        biPct: obtener('biPct', 6)
      };
    }

    function normalizarDescomposicion(descomposicion, porcentajesPorDefecto) {
      const datos = descomposicion && typeof descomposicion === 'object' ? descomposicion : {};
      const defaults = porcentajesPorDefecto || { ciPct: 3, ggPct: 13, biPct: 6 };
      const normalizarFilas = (tipo, filas, incluyeUnidad) => (Array.isArray(filas) ? filas : []).map(fila => ({
        id: String(fila.id || crearIdDescomposicion(tipo)),
        concepto: String(fila.concepto || ''),
        cantidad: parseNumeroDescomposicion(fila.cantidad),
        ...(incluyeUnidad ? { unidad: String(fila.unidad || 'ud') } : {}),
        precio: parseNumeroDescomposicion(fila.precio)
      }));
      const normalizarPorcentaje = (valor, defecto) =>
        valor === undefined || valor === null || String(valor).trim() === ''
          ? defecto
          : parseNumeroDescomposicion(valor, defecto);

      return {
        mo: normalizarFilas('mo', datos.mo, false),
        mat: normalizarFilas('mat', datos.mat, true),
        ma: normalizarFilas('ma', datos.ma, false),
        ciPct: normalizarPorcentaje(datos.ciPct, defaults.ciPct),
        ggPct: normalizarPorcentaje(datos.ggPct, defaults.ggPct),
        biPct: normalizarPorcentaje(datos.biPct, defaults.biPct)
      };
    }

    function calcularDescomposicionPrecio(descomposicion) {
      const subtotalCents = filas => filas.reduce((total, fila) =>
        total + ConstruFactu.Money.lineaC(fila.cantidad, fila.precio), 0);
      const manoObraCents = subtotalCents(descomposicion.mo);
      const materialesCents = subtotalCents(descomposicion.mat);
      const mediosAuxiliaresCents = subtotalCents(descomposicion.ma);
      const costeDirectoCents = manoObraCents + materialesCents + mediosAuxiliaresCents;
      const costesIndirectosCents = ConstruFactu.Money.cuotaC(costeDirectoCents, descomposicion.ciPct);
      const precioCosteCents = costeDirectoCents + costesIndirectosCents;
      const gastosGeneralesCents = ConstruFactu.Money.cuotaC(precioCosteCents, descomposicion.ggPct);
      const beneficioIndustrialCents = ConstruFactu.Money.cuotaC(precioCosteCents, descomposicion.biPct);

      return {
        manoObraCents,
        materialesCents,
        mediosAuxiliaresCents,
        costeDirectoCents,
        costesIndirectosCents,
        precioCosteCents,
        gastosGeneralesCents,
        beneficioIndustrialCents,
        precioUnitarioCents: precioCosteCents + gastosGeneralesCents + beneficioIndustrialCents
      };
    }

    function renderTablaDescomposicion(tipo, titulo, incluyeUnidad) {
      const filas = descomposicionLineaActiva[tipo];
      const importeFila = fila => ConstruFactu.Money.lineaC(fila.cantidad, fila.precio);
      const campo = (indice, nombre, valor, esTexto, etiqueta) => `
        <input type="text" ${esTexto ? '' : 'inputmode="decimal"'}
          value="${escapeHTML(String(valor))}" aria-label="${escapeHTML(etiqueta)}"
          data-input="actualizarCampoDescomposicion"
          data-input-args='["${tipo}",${indice},"${nombre}","$value"]'
          class="w-full min-w-[68px] rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs">
      `;
      const cuerpo = filas.map((fila, indice) => `
        <tr class="border-b border-slate-100 last:border-b-0">
          <td class="p-1">${campo(indice, 'concepto', fila.concepto, true, `${titulo}: concepto`)}</td>
          <td class="p-1">${campo(indice, 'cantidad', fila.cantidad, false, `${titulo}: cantidad`)}</td>
          ${incluyeUnidad ? `<td class="p-1">${campo(indice, 'unidad', fila.unidad, true, `${titulo}: unidad`)}</td>` : ''}
          <td class="p-1">${campo(indice, 'precio', fila.precio, false, `${titulo}: precio`)}</td>
          <td class="p-1 text-right text-xs font-semibold whitespace-nowrap">
            <span data-cdp-importe="${tipo}-${indice}">${fmtEuro(importeFila(fila) / 100)}</span>
          </td>
          <td class="p-1 text-center">
            <button type="button" data-click="eliminarLineaDescomposicion" data-click-args='["${tipo}",${indice}]'
              aria-label="Eliminar ${titulo.toLowerCase()}" title="Eliminar línea"
              class="rounded-lg px-2 py-1 text-rose-700 hover:bg-rose-50">✕</button>
          </td>
        </tr>
      `).join('');
      const columnas = incluyeUnidad
        ? '<th>Concepto</th><th>Cantidad</th><th>Ud</th><th>€/ud</th><th class="text-right">Importe</th><th></th>'
        : `<th>Concepto</th><th>Cantidad${tipo === 'mo' ? ' (h)' : ''}</th><th>${tipo === 'mo' ? '€/h' : '€'}</th><th class="text-right">Importe</th><th></th>`;
      const colspan = incluyeUnidad ? 6 : 5;

      return `
        <section class="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
          <h4 class="text-xs font-extrabold uppercase text-slate-700">${titulo}</h4>
          <div class="overflow-x-auto">
            <table class="w-full min-w-[560px] border-collapse text-left">
              <thead class="border-b border-slate-200 text-[10px] uppercase text-slate-500"><tr>${columnas}</tr></thead>
              <tbody>${cuerpo || `<tr><td colspan="${colspan}" class="p-3 text-center text-xs text-slate-400">Sin líneas</td></tr>`}</tbody>
            </table>
          </div>
          <div class="flex justify-end border-t border-slate-100 pt-2 text-xs font-bold text-slate-700">
            Subtotal: <span data-cdp-subtotal="${tipo}" class="ml-1">0,00 €</span>
          </div>
          <button type="button" data-click="agregarLineaDescomposicion" data-click-args='["${tipo}"]'
            class="rounded-lg border border-dashed border-slate-300 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">
            + Añadir ${tipo === 'mo' ? 'línea de mano de obra' : tipo === 'mat' ? 'material' : 'medio auxiliar'}
          </button>
        </section>
      `;
    }

    function renderModalDescomposicion() {
      const contenedor = document.getElementById('modal-cdp');
      if (!contenedor || !datosModalDescomposicion || !descomposicionLineaActiva) return;
      const concepto = String(datosModalDescomposicion.concepto || '').trim() || 'Partida sin descripción';
      const unidad = String(datosModalDescomposicion.unidad || 'ud');
      const mostrarActualizarTarifario = datosModalDescomposicion.origen === 'documento' &&
        !!obtenerPartidaTarifarioVinculada(datosModalDescomposicion.tarifarioId);
      const porcentaje = (campo, clave, valor, ayuda) => `
        <label class="block rounded-xl border border-slate-200 bg-white p-3">
          <span class="block text-xs font-extrabold text-slate-800">${campo} (${ayuda})</span>
          <input type="text" inputmode="decimal" value="${escapeHTML(String(valor))}"
            data-input="actualizarCampoDescomposicion" data-input-args='["porcentaje",null,"${clave}","$value"]'
            class="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm font-bold">
          <span class="mt-1 block text-[10px] text-slate-500">${ayuda}</span>
        </label>
      `;

      contenedor.innerHTML = `
        <div class="flex min-h-full items-start justify-center p-2 sm:p-5">
          <div role="dialog" aria-modal="true" aria-labelledby="modal-cdp-titulo" class="my-auto max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl bg-slate-50 p-4 shadow-2xl sm:p-6">
            <div class="mb-4 flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <h3 id="modal-cdp-titulo" class="text-base font-extrabold text-slate-900">Cálculo de partida: ${escapeHTML(concepto)}</h3>
                <p class="mt-1 text-xs text-slate-500">Unidad: ${escapeHTML(unidad)}</p>
              </div>
              <button type="button" data-click="cerrarModalDescomposicion" aria-label="Cerrar cálculo"
                class="rounded-lg px-2 py-1 text-lg font-bold text-slate-500 hover:bg-slate-200">✕</button>
            </div>
            <div class="space-y-3">
              ${renderTablaDescomposicion('mo', 'Mano de obra', false)}
              ${renderTablaDescomposicion('mat', 'Materiales', true)}
              ${renderTablaDescomposicion('ma', 'Medios auxiliares', false)}
              <section class="space-y-2">
                <h4 class="text-xs font-extrabold uppercase text-slate-700">Porcentajes</h4>
                <div class="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  ${porcentaje('CI %', 'ciPct', descomposicionLineaActiva.ciPct, 'Costes indirectos')}
                  ${porcentaje('GG %', 'ggPct', descomposicionLineaActiva.ggPct, 'Gastos generales')}
                  ${porcentaje('BI %', 'biPct', descomposicionLineaActiva.biPct, 'Beneficio industrial')}
                </div>
              </section>
              <section class="rounded-xl border border-slate-200 bg-white p-4">
                <div class="space-y-1.5 text-right text-xs text-slate-600">
                  <div>Coste directo: <strong data-cdp-total="costeDirecto">0,00 €</strong></div>
                  <div>+ Costes indirectos (CI <span data-cdp-pct="ciPct">3</span>%): <strong data-cdp-total="costesIndirectos">0,00 €</strong></div>
                  <div>Precio de coste: <strong data-cdp-total="precioCoste">0,00 €</strong></div>
                  <div>+ Gastos generales (GG <span data-cdp-pct="ggPct">13</span>%): <strong data-cdp-total="gastosGenerales">0,00 €</strong></div>
                  <div>+ Beneficio industrial (BI <span data-cdp-pct="biPct">6</span>%): <strong data-cdp-total="beneficioIndustrial">0,00 €</strong></div>
                  <div class="border-t border-slate-200 pt-2 text-base font-extrabold text-slate-900">
                    PRECIO UNITARIO: <span data-cdp-total="precioUnitario">0,00 €</span>
                  </div>
                </div>
              </section>
            </div>
            <div class="mt-4 flex flex-col-reverse gap-2 border-t border-slate-200 pt-3 sm:flex-row sm:justify-end">
              <button type="button" data-click="cerrarModalDescomposicion"
                class="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-700">Cancelar</button>
              ${mostrarActualizarTarifario ? `<button type="button" data-click="actualizarTarifarioConDescomposicion"
                class="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-xs font-bold text-indigo-800 hover:bg-indigo-100">🔄 Actualizar tarifario con esta descomposición</button>` : ''}
              <button type="button" data-click="aplicarPrecioDescomposicion"
                class="rounded-xl bg-indigo-700 px-4 py-2.5 text-xs font-extrabold text-white hover:bg-indigo-800">Usar este precio en la partida</button>
            </div>
          </div>
        </div>
      `;
      actualizarResumenDescomposicion();
    }

    function actualizarResumenDescomposicion() {
      if (!descomposicionLineaActiva) return;
      const resumen = calcularDescomposicionPrecio(descomposicionLineaActiva);
      const subtotales = {
        mo: { filas: descomposicionLineaActiva.mo, cents: resumen.manoObraCents },
        mat: { filas: descomposicionLineaActiva.mat, cents: resumen.materialesCents },
        ma: { filas: descomposicionLineaActiva.ma, cents: resumen.mediosAuxiliaresCents }
      };
      Object.keys(subtotales).forEach(tipo => {
        const grupo = subtotales[tipo];
        grupo.filas.forEach((fila, indice) => {
          const importe = document.querySelector(`[data-cdp-importe="${tipo}-${indice}"]`);
          if (importe) importe.textContent = fmtEuro(ConstruFactu.Money.lineaC(fila.cantidad, fila.precio) / 100);
        });
        const subtotal = document.querySelector(`[data-cdp-subtotal="${tipo}"]`);
        if (subtotal) subtotal.textContent = fmtEuro(grupo.cents / 100);
      });
      const importes = {
        costeDirecto: resumen.costeDirectoCents,
        costesIndirectos: resumen.costesIndirectosCents,
        precioCoste: resumen.precioCosteCents,
        gastosGenerales: resumen.gastosGeneralesCents,
        beneficioIndustrial: resumen.beneficioIndustrialCents,
        precioUnitario: resumen.precioUnitarioCents
      };
      Object.keys(importes).forEach(campo => {
        const elemento = document.querySelector(`[data-cdp-total="${campo}"]`);
        if (elemento) elemento.textContent = fmtEuro(importes[campo] / 100);
      });
      ['ciPct', 'ggPct', 'biPct'].forEach(campo => {
        const elemento = document.querySelector(`[data-cdp-pct="${campo}"]`);
        if (elemento) elemento.textContent = Number(descomposicionLineaActiva[campo]).toLocaleString('es-ES', { maximumFractionDigits: 2 });
      });
    }

    function obtenerPartidaTarifarioVinculada(tarifarioId) {
      if (tarifarioId === undefined || tarifarioId === null || String(tarifarioId) === '') return null;
      return (ConstruFactu.Store.state.catalogoPrecios || []).find(partida =>
        !partida.deletedAt && String(partida.id) === String(tarifarioId)
      ) || null;
    }

    function buscarPartidaTarifarioPorConceptoYUnidad(concepto, unidad) {
      const conceptoNormalizado = String(concepto || '').trim().toLowerCase();
      const unidadNormalizada = String(unidad || '').trim();
      if (!conceptoNormalizado || !unidadNormalizada) return null;

      const coincidencias = (ConstruFactu.Store.state.catalogoPrecios || []).filter(partida =>
        !partida.deletedAt &&
        String(partida.concepto || '').trim().toLowerCase() === conceptoNormalizado &&
        String(partida.unidad || '').trim() === unidadNormalizada
      );
      return coincidencias.length === 1 ? coincidencias[0] : null;
    }

    function abrirModalCDP(datosIniciales, onAplicar) {
      if (!datosIniciales || typeof datosIniciales !== 'object' || typeof onAplicar !== 'function') {
        throw new TypeError('El cálculo de partida requiere datos iniciales y un callback de aplicación.');
      }
      const tarifarioIdInicial = datosIniciales.tarifarioId === undefined || datosIniciales.tarifarioId === null
        ? null
        : String(datosIniciales.tarifarioId);
      const partidaVinculada = datosIniciales.origen === 'documento'
        ? obtenerPartidaTarifarioVinculada(tarifarioIdInicial) ||
          (!tarifarioIdInicial && datosIniciales.permitirFallbackTarifario !== false
            ? buscarPartidaTarifarioPorConceptoYUnidad(datosIniciales.concepto, datosIniciales.unidad)
            : null)
        : null;
      datosModalDescomposicion = {
        concepto: String(datosIniciales.concepto || ''),
        unidad: String(datosIniciales.unidad || 'ud'),
        precioActual: Number.isFinite(Number(datosIniciales.precioActual)) ? Number(datosIniciales.precioActual) : 0,
        origen: datosIniciales.origen === 'documento' ? 'documento' : null,
        tarifarioId: partidaVinculada ? String(partidaVinculada.id) : null
      };
      callbackAplicarDescomposicion = onAplicar;
      descomposicionLineaActiva = datosIniciales.descomposicion
        ? normalizarDescomposicion(datosIniciales.descomposicion)
        : normalizarDescomposicion({}, obtenerDefaultsDescomposicion());
      renderModalDescomposicion();
      document.getElementById('modal-cdp').classList.remove('hidden');
    }

    function abrirModalDescomposicion(indice) {
      const linea = lineasEditorTemp[indice];
      if (!linea) return;
      abrirModalCDP({
        concepto: linea.concepto,
        unidad: linea.unidad,
        precioActual: linea.precio,
        descomposicion: linea.descomposicion,
        origen: 'documento',
        tarifarioId: linea.tarifarioId,
        permitirFallbackTarifario: !linea.tarifarioVinculoManual
      }, (precioUnitario, descomposicion) => {
        linea.descomposicion = descomposicion;
        linea.precio = precioUnitario;
        const inputBase = document.getElementById(`input-precio-fila-${indice + 1}`);
        if (inputBase) inputBase.value = formatearPrecioVisual(linea.precio);
        actualizarPrecioBaseLinea(indice, linea.precio);
      });
    }

    function cerrarModalDescomposicion() {
      const contenedor = document.getElementById('modal-cdp');
      if (contenedor) contenedor.classList.add('hidden');
      datosModalDescomposicion = null;
      callbackAplicarDescomposicion = null;
      descomposicionLineaActiva = null;
    }

    function actualizarCampoDescomposicion(tipo, indice, campo, valor) {
      if (!descomposicionLineaActiva) return;
      if (tipo === 'porcentaje') {
        if (!['ciPct', 'ggPct', 'biPct'].includes(campo)) return;
        descomposicionLineaActiva[campo] = parseNumeroDescomposicion(valor);
      } else {
        if (!['mo', 'mat', 'ma'].includes(tipo)) return;
        const fila = descomposicionLineaActiva[tipo][indice];
        if (!fila || !['concepto', 'cantidad', 'unidad', 'precio'].includes(campo)) return;
        if (campo === 'concepto' || campo === 'unidad') {
          fila[campo] = valor;
        } else {
          fila[campo] = parseNumeroDescomposicion(valor);
        }
      }
      actualizarResumenDescomposicion();
    }

    function agregarLineaDescomposicion(tipo) {
      if (!descomposicionLineaActiva || !['mo', 'mat', 'ma'].includes(tipo)) return;
      const fila = { id: crearIdDescomposicion(tipo), concepto: '', cantidad: 1, precio: 0 };
      if (tipo === 'mat') fila.unidad = 'ud';
      descomposicionLineaActiva[tipo].push(fila);
      renderModalDescomposicion();
    }

    function eliminarLineaDescomposicion(tipo, indice) {
      if (!descomposicionLineaActiva || !['mo', 'mat', 'ma'].includes(tipo)) return;
      if (!descomposicionLineaActiva[tipo][indice]) return;
      descomposicionLineaActiva[tipo].splice(indice, 1);
      renderModalDescomposicion();
    }

    async function aplicarDescomposicionCalculada(calculo, omitirConfirmacionPrecio) {
      if (!datosModalDescomposicion || !callbackAplicarDescomposicion || !descomposicionLineaActiva) return false;
      if (!omitirConfirmacionPrecio) {
        const precioActualCents = ConstruFactu.Money.aCent(datosModalDescomposicion.precioActual);
        if (Number(datosModalDescomposicion.precioActual) !== 0 && precioActualCents !== calculo.precioUnitarioCents) {
          const continuar = await confirmar(
            `Este precio sobrescribirá el precio actual de la partida (${fmtEuro(precioActualCents / 100)}). ¿Continuar?`
          );
          if (!continuar) return false;
        }
      }

      const callback = callbackAplicarDescomposicion;
      const resultado = await callback(calculo.precioUnitarioCents / 100, clonarDescomposicion(descomposicionLineaActiva));
      if (resultado === false) return false;
      cerrarModalDescomposicion();
      return true;
    }

    async function aplicarPrecioDescomposicion() {
      if (!datosModalDescomposicion || !callbackAplicarDescomposicion || !descomposicionLineaActiva) return;
      const calculo = calcularDescomposicionPrecio(descomposicionLineaActiva);
      return aplicarDescomposicionCalculada(calculo, false);
    }

    async function actualizarTarifarioConDescomposicion() {
      if (
        !datosModalDescomposicion ||
        datosModalDescomposicion.origen !== 'documento' ||
        !datosModalDescomposicion.tarifarioId ||
        !descomposicionLineaActiva
      ) return;
      if (!(await confirmar('Esto actualizará el precio y la descomposición de la partida en tu Tarifario (no afecta a otras líneas de otros documentos). ¿Continuar?'))) return;

      const catalogo = ConstruFactu.Store.state.catalogoPrecios || [];
      const indice = catalogo.findIndex(partida =>
        !partida.deletedAt && String(partida.id) === datosModalDescomposicion.tarifarioId
      );
      if (indice < 0) {
        avisar('La partida vinculada ya no existe en el tarifario.', { tipo: 'error' });
        return;
      }

      const original = catalogo[indice];
      const calculo = calcularDescomposicionPrecio(descomposicionLineaActiva);
      const actualizada = {
        ...original,
        precio: calculo.precioUnitarioCents / 100,
        descomposicion: clonarDescomposicion(descomposicionLineaActiva),
        updatedAt: Date.now()
      };
      catalogo[indice] = actualizada;
      try {
        if (!(await ConstruFactu.Store.save())) {
          const indiceActual = catalogo.findIndex(partida => partida === actualizada);
          if (indiceActual >= 0) catalogo[indiceActual] = original;
          avisar('No se pudo guardar la actualización del tarifario.', { tipo: 'error' });
          return;
        }
      } catch (error) {
        const indiceActual = catalogo.findIndex(partida => partida === actualizada);
        if (indiceActual >= 0) catalogo[indiceActual] = original;
        console.error('[Documentos] Error al actualizar el tarifario desde CDP:', error);
        avisar('No se pudo guardar la actualización del tarifario: ' + error.message, { tipo: 'error' });
        return;
      }

      avisar('Tarifario actualizado con esta descomposición.');
      const aplicada = await aplicarDescomposicionCalculada(calculo, true);
      if (!aplicada) {
        avisar('El tarifario se actualizó, pero no se pudo aplicar el precio a la línea.', { tipo: 'error' });
      }
    }

    async function eliminarDocumento(id) {
      const S = ConstruFactu.Store.state;
      const doc = S.documentos.find(d => d.id === id);
      if (!doc) return;
      // Doble candado: por estado y por pertenecer a la cadena Veri*factu (aunque alguien alterase el estado)
      if (ConstruFactu.Documentos.estaEmitido(doc) || (S.verifactuLog || []).some(r => r.docId === id)) {
        avisar('Las facturas emitidas son inmutables y no se pueden eliminar. Para corregirla, emite una rectificativa.', { tipo: 'error' });
        return;
      }
      if (!(await confirmar(`¿Eliminar ${doc.tipo} ${doc.numero}?\n\nEsta acción no se puede deshacer.`, { aceptar: 'Eliminar', peligro: true }))) return;
      if (!(await ConstruFactu.Documentos.eliminar(id))) {
        avisar('No se pudo guardar el borrado. El documento se ha conservado.', { tipo: 'error' });
        return;
      }
      renderListadoDocs();
      actualizarBadgesMenu();
    }

    async function guardarDocumento(vistaPrevia = false) {
      const id = document.getElementById('doc-id').value;
      const tipo = document.getElementById('doc-tipo').value;
      const clienteId = document.getElementById('doc-cliente').value;
      if (usaCapitulosEditorTemp) asegurarCapituloYAsignaciones();
      if (!clienteId) { avisar('Selecciona un cliente.'); return null; }
      if (usaCapitulosEditorTemp && capitulosEditorTemp.some(capitulo => !String(capitulo.nombre || '').trim())) {
        avisar('Todos los capítulos deben tener un nombre. Completa los nombres o desactiva la organización por capítulos.');
        return null;
      }

      const lineasLimpias = lineasEditorTemp.map(linea => ({
        ...linea,
        concepto: linea.concepto,
        cantidad: linea.cantidad,
        unidad: linea.unidad,
        precio: linea.precio,
        capituloId: linea.capituloId == null || linea.capituloId === '' ? null : String(linea.capituloId),
        ...(linea.descomposicion ? { descomposicion: clonarDescomposicion(linea.descomposicion) } : {})
      }));
      const capitulosLimpios = capitulosEditorTemp.map((capitulo, index) => ({
        id: String(capitulo.id),
        nombre: String(capitulo.nombre || ''),
        orden: index + 1
      }));
      const obraVal = document.getElementById('doc-obra').value.trim();
      const esRect = tipo === 'rectificativa';

      let estadoVal = 'Borrador';
      if (tipo === 'presupuesto') estadoVal = document.getElementById('doc-estado').value;
      else if (tipo === 'albaran') estadoVal = 'Emitido';
      else if (tipo === 'factura' || tipo === 'rectificativa') estadoVal = 'Proforma';

      let docObj;
      if (id) {
        const existente = ConstruFactu.Store.state.documentos.find(d => d.id === id);
        docObj = {
          ...existente, clienteId, obra: obraVal, fecha: document.getElementById('doc-fecha').value,
          iva: Number(document.getElementById('doc-iva').value), 
          estado: tipo === 'presupuesto' ? estadoVal : existente.estado,
          usaCapitulos: usaCapitulosEditorTemp,
          lineas: lineasLimpias,
          facturaRectificadaNum: esRect ? document.getElementById('doc-factura-rectificada').value.trim().toUpperCase() : undefined,
          motivoRectificacion: esRect ? document.getElementById('doc-motivo-rectificacion').value.trim() : undefined
        };
      } else {
        const prefijos = { presupuesto: 'P2026-', albaran: 'A2026-', factura: 'PROFORMA-', rectificativa: 'BORRADOR-RECT-' };
        const count = ConstruFactu.Documentos.siguienteBorrador(tipo);
        docObj = {
          id: 'd' + Date.now(), tipo, numero: prefijos[tipo] + String(count).padStart(3, '0'),
          clienteId, obra: obraVal, fecha: document.getElementById('doc-fecha').value, iva: Number(document.getElementById('doc-iva').value),
          estado: estadoVal, usaCapitulos: usaCapitulosEditorTemp, lineas: lineasLimpias,
          facturaRectificadaNum: esRect ? document.getElementById('doc-factura-rectificada').value.trim().toUpperCase() : undefined,
          motivoRectificacion: esRect ? document.getElementById('doc-motivo-rectificacion').value.trim() : undefined
        };
      }
      if (usaCapitulosEditorTemp) {
        docObj.capitulos = capitulosLimpios;
      } else {
        delete docObj.capitulos;
      }
      if (tipo === 'albaran') {
        const presupuestoId = document.getElementById('doc-presupuesto-vinculado').value;
        const presupuesto = presupuestoId && (ConstruFactu.Store.state.documentos || []).find(doc =>
          !doc.deletedAt &&
          doc.tipo === 'presupuesto' &&
          String(doc.id) === String(presupuestoId) &&
          String(doc.clienteId) === String(clienteId)
        );
        if (presupuestoId && !presupuesto) {
          avisar('El presupuesto vinculado debe pertenecer al cliente seleccionado y estar activo.', { tipo: 'error' });
          return null;
        }
        docObj.presupuestoVinculadoId = presupuesto ? presupuesto.id : null;
      }
      if ((await ConstruFactu.Documentos.guardar(docObj)) === false) return null;
      
      if (vistaPrevia === 'pdf') {
        verPDFDocumento(docObj.id); // Abre la vista preliminar flotante A4
      } else if (vistaPrevia !== 'silent') {
        volverDeEditor();
      }
      return docObj;
    }

    async function convertirAProformaDesdeEditor() {
      if (conversionProformaEnCurso) return;
      conversionProformaEnCurso = true;
      const boton = document.getElementById('btn-convertir-proforma');
      if (boton) boton.disabled = true;

      try {
        if (document.getElementById('doc-tipo').value !== 'presupuesto') {
          avisar('Solo se pueden convertir presupuestos en facturas proforma.', { tipo: 'error' });
          return;
        }

        const idOriginal = document.getElementById('doc-id').value;
        const originalExistente = idOriginal
          ? ConstruFactu.Store.state.documentos.find(d => d.id === idOriginal)
          : null;
        if (originalExistente && (
          originalExistente.deletedAt ||
          originalExistente.tipo !== 'presupuesto' ||
          originalExistente.estado === 'Facturado' ||
          ConstruFactu.Store.state.documentos.some(d => d.origenPresupuestoId === originalExistente.id)
        )) {
          avisar('Este presupuesto ya se ha convertido en una factura proforma.', { tipo: 'error' });
          return;
        }

        const presupuesto = await guardarDocumento('silent');
        if (!presupuesto) return;
        if (
          presupuesto.deletedAt ||
          presupuesto.tipo !== 'presupuesto' ||
          presupuesto.estado === 'Facturado' ||
          ConstruFactu.Store.state.documentos.some(d => d.origenPresupuestoId === presupuesto.id)
        ) {
          avisar('Este presupuesto ya se ha convertido en una factura proforma.', { tipo: 'error' });
          return;
        }

        const estado = ConstruFactu.Store.state;
        const documentos = estado.documentos;
        const fechaActual = new Date();
        const fecha = [
          fechaActual.getFullYear(),
          String(fechaActual.getMonth() + 1).padStart(2, '0'),
          String(fechaActual.getDate()).padStart(2, '0')
        ].join('-');
        let nuevoId;
        do {
          nuevoId = 'd' + Date.now() + Math.random().toString(36).substring(2, 8);
        } while (documentos.some(d => d.id === nuevoId));

        const numeroProforma = ConstruFactu.Documentos.siguienteBorrador('factura');
        const proforma = {
          id: nuevoId,
          tipo: 'factura',
          numero: `PROFORMA-${String(numeroProforma).padStart(3, '0')}`,
          clienteId: presupuesto.clienteId,
          obra: presupuesto.obra || '',
          fecha,
          iva: presupuesto.iva,
          estado: 'Proforma',
          observaciones: presupuesto.observaciones || '',
          usaCapitulos: presupuesto.usaCapitulos === true,
          ...(Array.isArray(presupuesto.capitulos) ? { capitulos: presupuesto.capitulos.map(capitulo => ({ ...capitulo })) } : {}),
          lineas: (presupuesto.lineas || []).map(linea => ({
            ...linea,
            descomposicion: clonarDescomposicion(linea.descomposicion),
            capituloId: linea.capituloId == null ? null : String(linea.capituloId)
          })),
          origenPresupuestoId: presupuesto.id,
          updatedAt: Date.now(),
          deletedAt: null
        };
        const estadoAnterior = presupuesto.estado;
        const updatedAtAnterior = presupuesto.updatedAt;
        presupuesto.estado = 'Facturado';
        presupuesto.updatedAt = Date.now();
        documentos.unshift(proforma);

        const restaurarCambios = () => {
          const indiceProforma = documentos.indexOf(proforma);
          if (indiceProforma !== -1) documentos.splice(indiceProforma, 1);
          presupuesto.estado = estadoAnterior;
          if (updatedAtAnterior === undefined) delete presupuesto.updatedAt;
          else presupuesto.updatedAt = updatedAtAnterior;
        };
        let guardado;
        try {
          guardado = await ConstruFactu.Store.save();
        } catch (error) {
          restaurarCambios();
          console.error('[Documentos] Error al guardar la conversión a proforma:', error);
          avisar('No se pudo guardar la conversión. El presupuesto se ha conservado sin cambios.', { tipo: 'error' });
          return;
        }
        if (!guardado) {
          restaurarCambios();
          avisar('No se pudo guardar la conversión. El presupuesto se ha conservado sin cambios.', { tipo: 'error' });
          return;
        }

        avisar('✅ El presupuesto se ha convertido en una factura proforma.');
        irA('facturas');
      } finally {
        conversionProformaEnCurso = false;
        if (boton) boton.disabled = false;
      }
    }
  CF.abrirListadoDocs = function() { return abrirListadoDocs.apply(this, arguments); };
  window.abrirListadoDocs = CF.abrirListadoDocs;
  CF.renderListadoDocs = function() { return renderListadoDocs.apply(this, arguments); };
  window.renderListadoDocs = CF.renderListadoDocs;
  CF.iniciarRectificativa = function() { return iniciarRectificativa.apply(this, arguments); };
  window.iniciarRectificativa = CF.iniciarRectificativa;
  CF.nuevoDocumento = function() { return nuevoDocumento.apply(this, arguments); };
  window.nuevoDocumento = CF.nuevoDocumento;
  CF.editarDocumentoExistente = function() { return editarDocumentoExistente.apply(this, arguments); };
  window.editarDocumentoExistente = CF.editarDocumentoExistente;
  CF.duplicarDocumento = function() { return duplicarDocumento.apply(this, arguments); };
  window.duplicarDocumento = CF.duplicarDocumento;
  CF.volverDeEditor = function() { return volverDeEditor.apply(this, arguments); };
  window.volverDeEditor = CF.volverDeEditor;
  CF.actualizarVisibilidadProforma = function() { return actualizarVisibilidadProforma.apply(this, arguments); };
  window.actualizarVisibilidadProforma = CF.actualizarVisibilidadProforma;
  CF.abrirEditorDocumento = function() { return abrirEditorDocumento.apply(this, arguments); };
  window.abrirEditorDocumento = CF.abrirEditorDocumento;
  CF.actualizarPresupuestosVinculables = function() { return actualizarPresupuestosVinculables.apply(this, arguments); };
  window.actualizarPresupuestosVinculables = CF.actualizarPresupuestosVinculables;
  CF.renderLineasEditor = function() { return renderLineasEditor.apply(this, arguments); };
  window.renderLineasEditor = CF.renderLineasEditor;
  CF.actualizarCampoLinea = function() { return actualizarCampoLinea.apply(this, arguments); };
  window.actualizarCampoLinea = CF.actualizarCampoLinea;
  CF.actualizarPrecioBaseLinea = function() { return actualizarPrecioBaseLinea.apply(this, arguments); };
  window.actualizarPrecioBaseLinea = CF.actualizarPrecioBaseLinea;
  CF.actualizarPrecioConIvaLinea = function() { return actualizarPrecioConIvaLinea.apply(this, arguments); };
  window.actualizarPrecioConIvaLinea = CF.actualizarPrecioConIvaLinea;
  CF.actualizarIvaEditor = function() { return actualizarIvaEditor.apply(this, arguments); };
  window.actualizarIvaEditor = CF.actualizarIvaEditor;
  CF.actualizarConceptoLinea = function() { return actualizarConceptoLinea.apply(this, arguments); };
  window.actualizarConceptoLinea = CF.actualizarConceptoLinea;
  CF.seleccionarSugerenciaPartida = function() { return seleccionarSugerenciaPartida.apply(this, arguments); };
  window.seleccionarSugerenciaPartida = CF.seleccionarSugerenciaPartida;
  CF.aplicarPartidaTarifarioEditor = function() { return aplicarPartidaTarifarioEditor.apply(this, arguments); };
  window.aplicarPartidaTarifarioEditor = CF.aplicarPartidaTarifarioEditor;
  CF.agregarCapituloEditor = function() { return agregarCapituloEditor.apply(this, arguments); };
  window.agregarCapituloEditor = CF.agregarCapituloEditor;
  CF.actualizarNombreCapitulo = function() { return actualizarNombreCapitulo.apply(this, arguments); };
  window.actualizarNombreCapitulo = CF.actualizarNombreCapitulo;
  CF.reordenarCapituloEditor = function() { return reordenarCapituloEditor.apply(this, arguments); };
  window.reordenarCapituloEditor = CF.reordenarCapituloEditor;
  CF.eliminarCapituloEditor = function() { return eliminarCapituloEditor.apply(this, arguments); };
  window.eliminarCapituloEditor = CF.eliminarCapituloEditor;
  CF.cambiarUsoCapitulos = function() { return cambiarUsoCapitulos.apply(this, arguments); };
  window.cambiarUsoCapitulos = CF.cambiarUsoCapitulos;
  CF.alternarCapituloEditor = function() { return alternarCapituloEditor.apply(this, arguments); };
  window.alternarCapituloEditor = CF.alternarCapituloEditor;
  CF.cambiarCapituloLinea = function() { return cambiarCapituloLinea.apply(this, arguments); };
  window.cambiarCapituloLinea = CF.cambiarCapituloLinea;
  CF.moverLineaEditor = function() { return moverLineaEditor.apply(this, arguments); };
  window.moverLineaEditor = CF.moverLineaEditor;
  CF.agregarLineaEditor = function() { return agregarLineaEditor.apply(this, arguments); };
  window.agregarLineaEditor = CF.agregarLineaEditor;
  CF.eliminarLineaEditor = function() { return eliminarLineaEditor.apply(this, arguments); };
  window.eliminarLineaEditor = CF.eliminarLineaEditor;
  CF.recalcularEditor = function() { return recalcularEditor.apply(this, arguments); };
  window.recalcularEditor = CF.recalcularEditor;
  CF.abrirModalDescomposicion = function() { return abrirModalDescomposicion.apply(this, arguments); };
  window.abrirModalDescomposicion = CF.abrirModalDescomposicion;
  CF.cerrarModalDescomposicion = function() { return cerrarModalDescomposicion.apply(this, arguments); };
  window.cerrarModalDescomposicion = CF.cerrarModalDescomposicion;
  CF.actualizarCampoDescomposicion = function() { return actualizarCampoDescomposicion.apply(this, arguments); };
  window.actualizarCampoDescomposicion = CF.actualizarCampoDescomposicion;
  CF.agregarLineaDescomposicion = function() { return agregarLineaDescomposicion.apply(this, arguments); };
  window.agregarLineaDescomposicion = CF.agregarLineaDescomposicion;
  CF.eliminarLineaDescomposicion = function() { return eliminarLineaDescomposicion.apply(this, arguments); };
  window.eliminarLineaDescomposicion = CF.eliminarLineaDescomposicion;
  CF.aplicarPrecioDescomposicion = function() { return aplicarPrecioDescomposicion.apply(this, arguments); };
  window.aplicarPrecioDescomposicion = CF.aplicarPrecioDescomposicion;
  CF.actualizarTarifarioConDescomposicion = function() { return actualizarTarifarioConDescomposicion.apply(this, arguments); };
  window.actualizarTarifarioConDescomposicion = CF.actualizarTarifarioConDescomposicion;
  CF.abrirModalCDP = function() { return abrirModalCDP.apply(this, arguments); };
  window.abrirModalCDP = CF.abrirModalCDP;
  CF.eliminarDocumento = function() { return eliminarDocumento.apply(this, arguments); };
  window.eliminarDocumento = CF.eliminarDocumento;
  CF.guardarDocumento = function() { return guardarDocumento.apply(this, arguments); };
  window.guardarDocumento = CF.guardarDocumento;
  CF.convertirAProformaDesdeEditor = function() { return convertirAProformaDesdeEditor.apply(this, arguments); };
  window.convertirAProformaDesdeEditor = CF.convertirAProformaDesdeEditor;
})(window.ConstruFactu);
