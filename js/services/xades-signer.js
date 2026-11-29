// js/services/xades-signer.js
(function (CF) {
  'use strict';
  if (!CF) return;

  CF.XadesSigner = {
    certificadoActual: null,

    mostrarModalCarga: function() {
      // ... (Mantén exactamente igual el código del modal que ya tienes) ...
      // Si necesitas que te lo repita, dímelo, pero asumo que esa parte ya funciona.
      if (document.getElementById('modal-xades')) return;

      const html = `
        <div id="modal-xades" class="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4 transition-opacity duration-300">
          <div class="bg-white rounded-xl shadow-2xl max-w-md w-full p-6">
            <h3 class="text-lg font-bold text-slate-900 mb-4">Cargar Certificado Digital</h3>
            <div class="mb-4">
              <label class="block text-sm font-medium text-slate-700 mb-1">Archivo (.pfx / .p12)</label>
              <input type="file" id="xades-file" accept=".pfx,.p12" class="w-full text-sm text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-md file:border-0 file:text-sm file:font-semibold file:bg-slate-100 file:text-slate-700 hover:file:bg-slate-200">
            </div>
            <div class="mb-6">
              <label class="block text-sm font-medium text-slate-700 mb-1">Contraseña del certificado</label>
              <input type="password" id="xades-pass" class="w-full px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900">
            </div>
            <div class="flex justify-end space-x-3">
              <button id="xades-btn-cancel" class="px-4 py-2 text-slate-600 hover:bg-slate-50 rounded-md">Cancelar</button>
              <button id="xades-btn-load" class="px-4 py-2 bg-slate-900 text-white font-bold rounded-md hover:bg-slate-800">Cargar Certificado</button>
            </div>
          </div>
        </div>
      `;

      document.body.insertAdjacentHTML('beforeend', html);

      const modal = document.getElementById('modal-xades');
      const cerrar = () => modal.remove();
      document.getElementById('xades-btn-cancel').addEventListener('click', cerrar);

      document.getElementById('xades-btn-load').addEventListener('click', async () => {
        const fileInput = document.getElementById('xades-file');
        const passInput = document.getElementById('xades-pass');
        
        if (!fileInput.files.length || !passInput.value) {
          alert("Selecciona un archivo y escribe la contraseña.");
          return;
        }

        try {
          const file = fileInput.files[0];
          const arrayBuffer = await file.arrayBuffer();
          
          const byteArray = new Uint8Array(arrayBuffer);
          const forgeBuffer = forge.util.createBuffer(byteArray);
          const p12Asn1 = forge.asn1.fromDer(forgeBuffer);
          const p12 = forge.pkcs12.pkcs12FromAsn1(p12Asn1, passInput.value);
          
          let privateKey = null;
          let certPem = null;

          const pkeyData = p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[forge.pki.oids.pkcs8ShroudedKeyBag];
          if (pkeyData && pkeyData.length > 0) privateKey = pkeyData[0].key;

          const certData = p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag];
          if (certData && certData.length > 0) certPem = forge.pki.certificateToPem(certData[0].cert);

          if (!privateKey || !certPem) throw new Error("No se pudo extraer la clave o el certificado.");

          this.certificadoActual = { privateKey, certPem };

          console.log("✅ Certificado cargado correctamente.");
          alert("Certificado cargado en memoria correctamente.");
          cerrar();
        } catch (error) {
          console.error("Error:", error);
          alert("Error al leer el certificado. Verifica la contraseña.");
        }
      });
    },

    firmarXML: async function(xmlString) {
      if (!this.certificadoActual) {
        throw new Error("No hay ningún certificado cargado.");
      }

      try {
        // 1. Calcular el Digest del documento (XMLDSig estándar)
        const md = forge.md.sha256.create();
        md.update(xmlString, 'utf8');
        const digestValue = forge.util.encode64(md.digest().getBytes());

        // 2. Crear el bloque SignedInfo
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
        `.replace(/>\s+</g, '><').trim(); // Minificar

        // 3. Firmar el SignedInfo con la clave privada
        const md2 = forge.md.sha256.create();
        md2.update(signedInfo, 'utf8');
        const signatureValue = forge.util.encode64(this.certificadoActual.privateKey.sign(md2));

        // 4. Limpiar el certificado (quitar cabeceras PEM) y saltos de línea
        const certClean = this.certificadoActual.certPem
          .replace(/-----[^-]+-----/g, "")
          .replace(/\s+/g, "");

        // 5. Montar el bloque Signature completo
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
        `.replace(/>\s+</g, '><').trim(); // Minificar

        // 6. Insertar la firma antes del cierre de la etiqueta principal
        // El XML oficial termina en </RegistroFactura>, así que insertamos justo antes.
        const xmlFirmado = xmlString.replace('</RegistroFactura>', `${signatureBlock}</RegistroFactura>`);
        
        return xmlFirmado;

      } catch (error) {
        console.error("Error al firmar el XML:", error);
        throw error;
      }
    }
  };
})(window.ConstruFactu);
