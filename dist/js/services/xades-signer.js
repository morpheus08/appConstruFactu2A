// js/services/xades-signer.js
(function (CF) {
  'use strict';
  if (!CF) return;

  let certificadoActual = null;
  let callbackModal = null;

  function exigirVerifactuHabilitado() {
    if (!CF.Store || !CF.Store.state || CF.Store.state.VERIFACTU_ENABLED !== true) {
      throw new Error('Veri*Factu está desactivado.');
    }
  }

  function obtenerAtributo(certificado, nombres) {
    const atributos = certificado && certificado.attributes || [];
    const atributo = atributos.find(item =>
      nombres.includes(item.shortName) || nombres.includes(item.name) || nombres.includes(item.type)
    );
    return atributo ? String(atributo.value || '') : '';
  }

  function infoCertificado(certificado) {
    if (!certificado) return null;
    const cn = obtenerAtributo(certificado.subject, ['CN', 'commonName', '2.5.4.3']);
    const titular = cn ||
      obtenerAtributo(certificado.subject, ['O', 'organizationName', '2.5.4.10']) ||
      'Titular no identificado';
    const emitidoPor = obtenerAtributo(certificado.issuer, ['CN', 'commonName', '2.5.4.3']) ||
      obtenerAtributo(certificado.issuer, ['O', 'organizationName', '2.5.4.10']) ||
      'Emisor no identificado';
    const fechaFin = certificado.validity && certificado.validity.notAfter;
    const validoHasta = fechaFin instanceof Date && Number.isFinite(fechaFin.getTime())
      ? fechaFin.toISOString()
      : null;

    return {
      titular,
      cn,
      validoHasta,
      emitidoPor,
      caducado: !validoHasta || Date.now() > Date.parse(validoHasta)
    };
  }

  function leerArchivoComoBytes(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (!(reader.result instanceof ArrayBuffer)) {
          reject(new Error('No se pudo leer el archivo del certificado.'));
          return;
        }
        resolve(new Uint8Array(reader.result));
      };
      reader.onerror = () => reject(new Error('No se pudo leer el archivo del certificado.'));
      reader.readAsArrayBuffer(file);
    });
  }

  function finalizarModal(modal, resultado) {
    if (modal && modal.isConnected) modal.remove();
    const callback = callbackModal;
    callbackModal = null;
    if (typeof callback === 'function') callback(resultado);
  }

  const api = {
    tieneCertificado() {
      return !!certificadoActual;
    },

    getInfoCertificado() {
      return certificadoActual ? infoCertificado(certificadoActual.certificado) : null;
    },

    limpiarCertificado() {
      certificadoActual = null;
    },

    async cargarCertificadoDesdePfx(file, password) {
      exigirVerifactuHabilitado();
      if (!file || typeof file.name !== 'string') {
        throw new Error('Selecciona un archivo de certificado .pfx o .p12.');
      }
      if (typeof password !== 'string' || !password) {
        throw new Error('Escribe la contraseña del certificado.');
      }
      const forge = window.forge;
      if (!forge || !forge.pkcs12 || !forge.pki) {
        throw new Error('No está disponible la librería para leer certificados digitales.');
      }

      try {
        const bytes = await leerArchivoComoBytes(file);
        const forgeBuffer = forge.util.createBuffer(bytes);
        const p12Asn1 = forge.asn1.fromDer(forgeBuffer);
        const p12 = forge.pkcs12.pkcs12FromAsn1(p12Asn1, password);
        const keyBags = p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[
          forge.pki.oids.pkcs8ShroudedKeyBag
        ] || [];
        const certBags = p12.getBags({ bagType: forge.pki.oids.certBag })[
          forge.pki.oids.certBag
        ] || [];
        const privateKey = keyBags.length ? keyBags[0].key : null;
        const certificado = certBags.length ? certBags[0].cert : null;

        if (!privateKey || !certificado) {
          throw new Error('El archivo no contiene una clave privada y un certificado utilizables.');
        }

        certificadoActual = {
          privateKey,
          certificado,
          certPem: forge.pki.certificateToPem(certificado)
        };
        return { ok: true, info: infoCertificado(certificado) };
      } catch (error) {
        if (error instanceof Error && /certificado|archivo|contraseña|clave/i.test(error.message)) {
          throw error;
        }
        throw new Error('No se pudo leer el certificado. Comprueba el archivo y la contraseña.');
      }
    },

    async firmarXml(xmlString) {
      exigirVerifactuHabilitado();
      if (!certificadoActual) throw new Error('No hay ningún certificado cargado.');
      if (!this.getInfoCertificado() || this.getInfoCertificado().caducado) {
        throw new Error('El certificado digital está caducado o no tiene una fecha de validez correcta.');
      }
      if (typeof xmlString !== 'string' || !xmlString.includes('</RegistroFactura>')) {
        throw new Error('El XML no tiene el cierre <RegistroFactura> necesario para insertar la firma.');
      }

      const forge = window.forge;
      if (!forge || !forge.md || !forge.util) {
        throw new Error('No está disponible la librería de firma digital.');
      }

      try {
        // Se conserva el formato y el algoritmo de firma XMLDSig ya implementados.
        const md = forge.md.sha256.create();
        md.update(xmlString, 'utf8');
        const digestValue = forge.util.encode64(md.digest().getBytes());

        const signedInfo = `
          <ds:SignedInfo xmlns:ds="http://www.w3.org/2000/09/xmldsig#">
            <ds:CanonicalizationMethod Algorithm="http://www.w3.org/2001/10/xml-exc-c14n#"></ds:CanonicalizationMethod>
            <ds:SignatureMethod Algorithm="http://www.w3.org/2001/04/xmldsig-more#rsa-sha256"></ds:SignatureMethod>
            <ds:Reference URI="">
              <ds:Transforms>
                <ds:Transform Algorithm="http://www.w3.org/2000/09/xmldsig#enveloped-signature"></ds:Transform>
                <ds:Transform Algorithm="http://www.w3.org/2001/10/xml-exc-c14n#"></ds:Transform>
              </ds:Transforms>
              <ds:DigestMethod Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"></ds:DigestMethod>
              <ds:DigestValue>${digestValue}</ds:DigestValue>
            </ds:Reference>
          </ds:SignedInfo>
        `.replace(/>\s+</g, '><').trim();

        const md2 = forge.md.sha256.create();
        md2.update(signedInfo, 'utf8');
        const signatureValue = forge.util.encode64(certificadoActual.privateKey.sign(md2));
        const certClean = certificadoActual.certPem
          .replace(/-----[^-]+-----/g, '')
          .replace(/\s+/g, '');
        const signatureBlock = `
          <ds:Signature xmlns:ds="http://www.w3.org/2000/09/xmldsig#">
            ${signedInfo}
            <ds:SignatureValue>${signatureValue}</ds:SignatureValue>
            <ds:KeyInfo>
              <ds:X509Data>
                <ds:X509Certificate>${certClean}</ds:X509Certificate>
              </ds:X509Data>
            </ds:KeyInfo>
          </ds:Signature>
        `.replace(/>\s+</g, '><').trim();

        return xmlString.replace('</RegistroFactura>', `${signatureBlock}</RegistroFactura>`).replace(/\s+/g, ' ').trim();
      } catch (error) {
        throw new Error('No se pudo firmar el XML: ' + error.message);
      }
    },

    abrirModalCargaCertificado(onDone) {
      exigirVerifactuHabilitado();
      callbackModal = typeof onDone === 'function' ? onDone : null;
      const existente = document.getElementById('modal-xades');
      if (existente) {
        existente.classList.remove('hidden');
        return;
      }

      const html = `
        <div id="modal-xades" class="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4" role="dialog" aria-modal="true" aria-labelledby="xades-modal-title">
          <div class="bg-white rounded-xl shadow-2xl max-w-md w-full p-6">
            <h3 id="xades-modal-title" class="text-lg font-bold text-slate-900 mb-4">Cargar Certificado Digital</h3>
            <div class="mb-4">
              <label for="xades-file" class="block text-sm font-medium text-slate-700 mb-1">Archivo (.pfx / .p12)</label>
              <input type="file" id="xades-file" accept=".pfx,.p12" class="w-full text-sm text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-md file:border-0 file:text-sm file:font-semibold file:bg-slate-100 file:text-slate-700 hover:file:bg-slate-200">
            </div>
            <div class="mb-4">
              <label for="xades-pass" class="block text-sm font-medium text-slate-700 mb-1">Contraseña del certificado</label>
              <input type="password" id="xades-pass" autocomplete="new-password" class="w-full px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900">
            </div>
            <p id="xades-error" role="alert" class="hidden mb-4 text-sm font-semibold text-rose-700"></p>
            <div class="flex justify-end space-x-3">
              <button type="button" id="xades-btn-cancel" class="px-4 py-2 text-slate-600 hover:bg-slate-50 rounded-md">Cancelar</button>
              <button type="button" id="xades-btn-load" class="px-4 py-2 bg-slate-900 text-white font-bold rounded-md hover:bg-slate-800">Cargar Certificado</button>
            </div>
          </div>
        </div>
      `;
      document.body.insertAdjacentHTML('beforeend', html);

      const modal = document.getElementById('modal-xades');
      const fileInput = document.getElementById('xades-file');
      const passInput = document.getElementById('xades-pass');
      const errorBox = document.getElementById('xades-error');
      const loadButton = document.getElementById('xades-btn-load');
      document.getElementById('xades-btn-cancel').addEventListener('click', () => {
        finalizarModal(modal, { ok: false, cancelled: true, info: api.getInfoCertificado() });
      });

      loadButton.addEventListener('click', async () => {
        errorBox.classList.add('hidden');
        errorBox.textContent = '';
        if (!fileInput.files || !fileInput.files[0] || !passInput.value) {
          errorBox.textContent = 'Selecciona un archivo y escribe la contraseña.';
          errorBox.classList.remove('hidden');
          return;
        }

        loadButton.disabled = true;
        loadButton.textContent = 'Leyendo certificado…';
        try {
          const resultado = await api.cargarCertificadoDesdePfx(fileInput.files[0], passInput.value);
          passInput.value = '';
          finalizarModal(modal, resultado);
        } catch (error) {
          passInput.value = '';
          const mensaje = error && error.message
            ? error.message
            : 'No se pudo cargar el certificado.';
          errorBox.textContent = mensaje;
          errorBox.classList.remove('hidden');
          loadButton.disabled = false;
          loadButton.textContent = 'Cargar Certificado';
          if (typeof callbackModal === 'function') {
            callbackModal({ ok: false, info: api.getInfoCertificado(), error: mensaje });
          }
        }
      });
    }
  };

  window.XadesSigner = api;
  CF.XadesSigner = api;
})(window.ConstruFactu);
