(function(CF) {
  let descomposicionTemporalPartida;

  function clonarDescomposicionTarifario(descomposicion) {
    return descomposicion && typeof descomposicion === 'object'
      ? JSON.parse(JSON.stringify(descomposicion))
      : undefined;
  }

  CF.Tarifario = {
        obtenerTodos() { return (ConstruFactu.Store.state.catalogoPrecios || []).filter(p => !p.deletedAt); },
        buscar(q, cap) {
          q = (q || '').toLowerCase();
          return this.obtenerTodos().filter(p => {
            const matchQ = p.capitulo.toLowerCase().includes(q) || p.concepto.toLowerCase().includes(q);
            const matchCap = !cap || p.capitulo === cap;
            return matchQ && matchCap;
          });
        },
        async guardar(datos) {
          const tp = ConstruFactu.Store.state.catalogoPrecios;
          const idx = tp.findIndex(x => x.id === datos.id);
          const existente = idx !== -1 ? tp[idx] : null;
          const timestamp = Date.now();
          if (idx !== -1) {
            tp[idx] = {
              ...existente,
              ...datos,
              updatedAt: timestamp,
              deletedAt: existente.deletedAt || null
            };
          } else {
            tp.unshift({ ...datos, updatedAt: timestamp, deletedAt: null });
          }
          return await ConstruFactu.Store.save();
        },
        async eliminar(id) {
          const partida = (ConstruFactu.Store.state.catalogoPrecios || []).find(p => p.id === id);
          if (!partida || partida.deletedAt) return false;
          const deletedAtAnterior = partida.deletedAt;
          const updatedAtAnterior = partida.updatedAt;
          const timestamp = Date.now();
          partida.deletedAt = timestamp;
          partida.updatedAt = timestamp;
          if (!(await ConstruFactu.Store.save())) {
            if (deletedAtAnterior === undefined) delete partida.deletedAt;
            else partida.deletedAt = deletedAtAnterior;
            if (updatedAtAnterior === undefined) delete partida.updatedAt;
            else partida.updatedAt = updatedAtAnterior;
            return false;
          }
          return true;
        },
        exportarCSV() {
          const filas = [['Capitulo', 'Concepto', 'Unidad', 'Precio']];
          this.obtenerTodos().forEach(p => {
            filas.push([p.capitulo, p.concepto, p.unidad, Number(p.precio).toFixed(2)]);
          });
          const csv = filas.map(r => r.map(c => `"${(c || '').toString().replace(/"/g, '""')}"`).join(';')).join('\n');
          const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = `tarifario_${new Date().toISOString().split('T')[0]}.csv`;
          a.click();
        }
      };
function seleccionarPartidaTarifario(idx, tarId) {
      if (!tarId) return;
      const part = ConstruFactu.Tarifario.obtenerTodos().find(p => String(p.id) === String(tarId));
      if (!part) {
        console.warn('[Tarifario] No se encontró la partida seleccionada:', tarId);
        return;
      }
      window.aplicarPartidaTarifarioEditor(idx, part);
    }
function renderTarifario() {
      const q = (document.getElementById('buscar-tarifario').value || '').toLowerCase();
      const filtroCap = document.getElementById('filtro-capitulo');
      const capSel = filtroCap ? filtroCap.value : '';

      const capitulosUnicos = Array.from(new Set(ConstruFactu.Tarifario.obtenerTodos().map(p => p.capitulo))).filter(Boolean).sort();
      if (filtroCap) {
        const valActual = filtroCap.value;
        filtroCap.innerHTML = `<option value="">Todos capítulos</option>` + capitulosUnicos.map(c => `<option value="${escapeHTML(c)}">${escapeHTML(c)}</option>`).join('');
        filtroCap.value = valActual;
      }

      const cont = document.getElementById('lista-tarifario');
      const filtrados = ConstruFactu.Tarifario.buscar(q, capSel);
      if (!filtrados.length) { cont.innerHTML = `<div class="text-center text-xs text-slate-400 py-8">No hay partidas.</div>`; return; }

      cont.innerHTML = filtrados.map(p => `
        <div class="bg-white p-3.5 rounded-2xl border flex justify-between items-center shadow-sm">
          <div>
            <span class="text-[10px] font-bold bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded">${escapeHTML(p.capitulo)}</span>
            <p class="font-bold text-xs mt-1 text-slate-900">${escapeHTML(p.concepto)}</p>
          </div>
          <div class="text-right">
            <div class="font-extrabold text-sm text-slate-900">${fmtEuro(p.precio)} / ${escapeHTML(p.unidad)}</div>
            <div class="flex gap-2 justify-end mt-1">
              <button data-click="calcularPartidaTarifarioListado" data-click-args='["${escapeHTML(p.id)}"]' title="Calcular partida" aria-label="Calcular partida" class="text-[10px] text-indigo-700 font-bold">🧮</button>
              <button data-click="abrirFormPartidaTarifario" data-click-args='["${escapeHTML(p.id)}"]' class="text-[10px] text-blue-600 font-bold">Editar</button>
              <button data-click="eliminarPartidaTarifario" data-click-args='["${escapeHTML(p.id)}"]' class="text-[10px] text-rose-600 font-bold">Borrar</button>
            </div>
          </div>
        </div>
      `).join('');
    }

    function calcularPartidaTarifarioListado(id) {
      const partida = ConstruFactu.Tarifario.obtenerTodos().find(item => String(item.id) === String(id));
      if (!partida) {
        avisar('No se encontró la partida del tarifario.', { tipo: 'error' });
        return;
      }
      ConstruFactu.abrirModalCDP({
        concepto: partida.concepto,
        unidad: partida.unidad,
        precioActual: partida.precio,
        descomposicion: partida.descomposicion
      }, async (precioUnitario, descomposicion) => {
        const catalogo = ConstruFactu.Store.state.catalogoPrecios || [];
        const indice = catalogo.findIndex(item => String(item.id) === String(id) && !item.deletedAt);
        if (indice < 0) {
          avisar('La partida ya no está disponible en el tarifario.', { tipo: 'error' });
          return false;
        }
        const original = catalogo[indice];
        const actualizada = {
          ...original,
          precio: precioUnitario,
          descomposicion: clonarDescomposicionTarifario(descomposicion)
        };
        try {
          if (!(await ConstruFactu.Tarifario.guardar(actualizada))) {
            const indiceActual = catalogo.findIndex(item => String(item.id) === String(id));
            if (indiceActual >= 0) catalogo[indiceActual] = original;
            avisar('No se pudo guardar el cálculo de la partida.', { tipo: 'error' });
            return false;
          }
        } catch (error) {
          const indiceActual = catalogo.findIndex(item => String(item.id) === String(id));
          if (indiceActual >= 0) catalogo[indiceActual] = original;
          console.error('[Tarifario] Error al guardar el cálculo de la partida:', error);
          avisar('No se pudo guardar el cálculo de la partida: ' + error.message, { tipo: 'error' });
          return false;
        }
        renderTarifario();
        return true;
      });
    }

    function exportarTarifarioCSV() { ConstruFactu.Tarifario.exportarCSV(); }
    function abrirModalImportarTarifario() {
      document.getElementById('file-import-tarifas').value = '';
      document.getElementById('txt-file-name-info').textContent = 'Ningún archivo seleccionado';
      document.getElementById('modal-importar-tarifario').classList.remove('hidden');
    }
    function cerrarModalImportarTarifario() { document.getElementById('modal-importar-tarifario').classList.add('hidden'); }
    function actualizarNombreArchivoImportado(input) {
      document.getElementById('txt-file-name-info').textContent = input.files && input.files[0] ? input.files[0].name : 'Ningún archivo seleccionado';
    }
    async function descargarPlantillaTarifarioXLSX() {
      try { await cargarXLSX(); } catch (e) { avisar(e.message); return; }
      const ws_data = [
        ["Capitulo", "Concepto", "Unidad", "Precio"],
        ["Albañilería", "Enfoscado maestreado mortero cemento", "m²", 18.50]
      ];
      const ws = XLSX.utils.aoa_to_sheet(ws_data);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Tarifas");
      XLSX.writeFile(wb, "plantilla_tarifario_ejemplo.xlsx");
    }

    async function ejecutarImportacionTarifas() {
      const input = document.getElementById('file-import-tarifas');
      if (!input.files || !input.files[0]) { avisar('Selecciona archivo.'); return; }
      const file = input.files[0];
      const strategy = document.getElementById('import-duplicados-strategy').value;
      const reader = new FileReader();

      reader.onload = async function(e) {
        try {
          await cargarXLSX();
          const data = new Uint8Array(e.target.result);
          const workbook = XLSX.read(data, { type: 'array' });
          const worksheet = workbook.Sheets[workbook.SheetNames[0]];
          const jsonRows = XLSX.utils.sheet_to_json(worksheet, { header: 1 });
          if (!jsonRows || jsonRows.length < 2) { avisar('Archivo sin filas.'); return; }

          const header = jsonRows[0].map(h => (h || '').toString().trim().toLowerCase());
          const idxCap = header.findIndex(h => h.includes('capitulo') || h.includes('capítulo'));
          const idxCon = header.findIndex(h => h.includes('concepto') || h.includes('descripcion'));
          const idxUni = header.findIndex(h => h.includes('unidad'));
          const idxPre = header.findIndex(h => h.includes('precio') || h.includes('importe'));

          if (idxCon === -1 || idxUni === -1 || idxPre === -1) { avisar('Faltan columnas obligatorias.'); return; }

          let added = 0, updated = 0, skipped = 0;
          for (let i = 1; i < jsonRows.length; i++) {
            const row = jsonRows[i];
            if (!row || row.length === 0) continue;
            const capitulo = idxCap !== -1 && row[idxCap] ? row[idxCap].toString().trim() : 'General';
            const concepto = row[idxCon] ? row[idxCon].toString().trim() : '';
            const unidad = row[idxUni] ? row[idxUni].toString().trim() : 'ud';
            let pr = row[idxPre];
            if (typeof pr === 'string') pr = pr.replace(',', '.').replace(/[^0-9.-]+/g, '');
            const precio = Number(pr) || 0;

            if (concepto) {
              const existingIdx = ConstruFactu.Store.state.catalogoPrecios.findIndex(p => !p.deletedAt && p.concepto.toLowerCase() === concepto.toLowerCase());
              if (existingIdx !== -1) {
                if (strategy === 'actualizar') {
                  ConstruFactu.Store.state.catalogoPrecios[existingIdx] = { ...ConstruFactu.Store.state.catalogoPrecios[existingIdx], capitulo, unidad, precio, updatedAt: Date.now() };
                  updated++;
                } else if (strategy === 'omitir') {
                  skipped++;
                } else {
                  ConstruFactu.Store.state.catalogoPrecios.unshift({
                    id: 't' + Date.now() + Math.random().toString(36).substring(2, 6),
                    capitulo, concepto, unidad, precio, updatedAt: Date.now(), deletedAt: null
                  });
                  added++;
                }
              } else {
                ConstruFactu.Store.state.catalogoPrecios.unshift({
                  id: 't' + Date.now() + Math.random().toString(36).substring(2, 6),
                  capitulo, concepto, unidad, precio, updatedAt: Date.now(), deletedAt: null
                });
                added++;
              }
            }
          }
          await ConstruFactu.Store.save();
          cerrarModalImportarTarifario();
          renderTarifario();
          avisar(`Importación completada:
- Añadidas: ${added}
- Actualizadas: ${updated}
- Omitidas: ${skipped}`);
        } catch (err) { avisar('Error al procesar archivo.'); }
      };
      reader.readAsArrayBuffer(file);
    }

    function abrirFormPartidaTarifario(id = '') {
      ocultarTodasLasVistas();
      document.getElementById('view-tarifario-form').classList.remove('hidden');
      if (id) {
        const p = ConstruFactu.Store.state.catalogoPrecios.find(x => x.id === id);
        if (!p || p.deletedAt) {
          descomposicionTemporalPartida = undefined;
          irA('tarifario');
          return;
        }
        document.getElementById('tar-id').value = p.id;
        document.getElementById('tar-capitulo').value = p.capitulo;
        document.getElementById('tar-concepto').value = p.concepto;
        document.getElementById('tar-unidad').value = p.unidad;
        document.getElementById('tar-precio').value = p.precio;
        descomposicionTemporalPartida = clonarDescomposicionTarifario(p.descomposicion);
      } else {
        ['tar-id', 'tar-capitulo', 'tar-concepto', 'tar-precio'].forEach(id => document.getElementById(id).value = '');
        document.getElementById('tar-unidad').value = 'm²';
        descomposicionTemporalPartida = undefined;
      }
    }

    function calcularPartidaTarifarioFormulario() {
      const precio = document.getElementById('tar-precio');
      ConstruFactu.abrirModalCDP({
        concepto: document.getElementById('tar-concepto').value,
        unidad: document.getElementById('tar-unidad').value,
        precioActual: Number(precio.value) || 0,
        descomposicion: descomposicionTemporalPartida
      }, (precioUnitario, descomposicion) => {
        descomposicionTemporalPartida = clonarDescomposicionTarifario(descomposicion);
        precio.value = precioUnitario.toFixed(2);
        return true;
      });
    }

    function cancelarFormPartidaTarifario() {
      descomposicionTemporalPartida = undefined;
      irA('tarifario');
    }

    async function guardarPartidaTarifario() {
      const id = document.getElementById('tar-id').value;
      const capitulo = document.getElementById('tar-capitulo').value.trim();
      const concepto = document.getElementById('tar-concepto').value.trim();
      const precio = ConstruFactu.Money._esc(document.getElementById('tar-precio').value, 4) / 1e4;
      if (!capitulo || !concepto || isNaN(precio)) { avisar('Campos obligatorios.'); return; }
      const datosPartida = {
        id: id || 't' + Date.now(), capitulo, concepto,
        unidad: document.getElementById('tar-unidad').value.trim() || 'ud',
        precio
      };
      if (descomposicionTemporalPartida) {
        datosPartida.descomposicion = clonarDescomposicionTarifario(descomposicionTemporalPartida);
      }
      try {
        if (!(await ConstruFactu.Tarifario.guardar(datosPartida))) {
          avisar('No se pudo guardar la partida del tarifario.', { tipo: 'error' });
          return;
        }
      } catch (error) {
        console.error('[Tarifario] Error al guardar la partida:', error);
        avisar('No se pudo guardar la partida: ' + error.message, { tipo: 'error' });
        return;
      }
      descomposicionTemporalPartida = undefined;
      irA('tarifario');
    }

    async function eliminarPartidaTarifario(id) {
      if ((await confirmar('¿Eliminar partida?', { aceptar: 'Eliminar', peligro: true }))) {
        if (!(await ConstruFactu.Tarifario.eliminar(id))) {
          avisar('No se pudo guardar el borrado de la partida.', { tipo: 'error' });
          return;
        }
        renderTarifario();
      }
    }
  CF.seleccionarPartidaTarifario = function() { return seleccionarPartidaTarifario.apply(this, arguments); };
  window.seleccionarPartidaTarifario = CF.seleccionarPartidaTarifario;
  CF.renderTarifario = function() { return renderTarifario.apply(this, arguments); };
  window.renderTarifario = CF.renderTarifario;
  CF.calcularPartidaTarifarioListado = function() { return calcularPartidaTarifarioListado.apply(this, arguments); };
  window.calcularPartidaTarifarioListado = CF.calcularPartidaTarifarioListado;
  CF.exportarTarifarioCSV = function() { return exportarTarifarioCSV.apply(this, arguments); };
  window.exportarTarifarioCSV = CF.exportarTarifarioCSV;
  CF.abrirModalImportarTarifario = function() { return abrirModalImportarTarifario.apply(this, arguments); };
  window.abrirModalImportarTarifario = CF.abrirModalImportarTarifario;
  CF.cerrarModalImportarTarifario = function() { return cerrarModalImportarTarifario.apply(this, arguments); };
  window.cerrarModalImportarTarifario = CF.cerrarModalImportarTarifario;
  CF.actualizarNombreArchivoImportado = function() { return actualizarNombreArchivoImportado.apply(this, arguments); };
  window.actualizarNombreArchivoImportado = CF.actualizarNombreArchivoImportado;
  CF.descargarPlantillaTarifarioXLSX = function() { return descargarPlantillaTarifarioXLSX.apply(this, arguments); };
  window.descargarPlantillaTarifarioXLSX = CF.descargarPlantillaTarifarioXLSX;
  CF.ejecutarImportacionTarifas = function() { return ejecutarImportacionTarifas.apply(this, arguments); };
  window.ejecutarImportacionTarifas = CF.ejecutarImportacionTarifas;
  CF.abrirFormPartidaTarifario = function() { return abrirFormPartidaTarifario.apply(this, arguments); };
  window.abrirFormPartidaTarifario = CF.abrirFormPartidaTarifario;
  CF.calcularPartidaTarifarioFormulario = function() { return calcularPartidaTarifarioFormulario.apply(this, arguments); };
  window.calcularPartidaTarifarioFormulario = CF.calcularPartidaTarifarioFormulario;
  CF.cancelarFormPartidaTarifario = function() { return cancelarFormPartidaTarifario.apply(this, arguments); };
  window.cancelarFormPartidaTarifario = CF.cancelarFormPartidaTarifario;
  CF.guardarPartidaTarifario = function() { return guardarPartidaTarifario.apply(this, arguments); };
  window.guardarPartidaTarifario = CF.guardarPartidaTarifario;
  CF.eliminarPartidaTarifario = function() { return eliminarPartidaTarifario.apply(this, arguments); };
  window.eliminarPartidaTarifario = CF.eliminarPartidaTarifario;
})(window.ConstruFactu);
