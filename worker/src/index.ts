const AEAT_TEST_ENDPOINT =
  'https://prewww1.aeat.es/wlpl/TIKE-CONT/ws/SistemaFacturacion/VerifactuSOAP';
const SOAP_ENVELOPE_NAMESPACE = 'http://schemas.xmlsoap.org/soap/envelope/';
const MAX_REQUEST_BYTES = 2 * 1024 * 1024;
const AEAT_TIMEOUT_MS = 30_000;

interface MtlsFetcher {
  fetch(input: string | URL | Request, init?: RequestInit): Promise<Response>;
}

export interface Env {
  MY_CERT?: MtlsFetcher;
  API_KEY?: string;
}

interface RespuestaAEAT {
  estado: 'Aceptado' | 'Rechazado' | 'Error';
  codigosError: string[];
  descripcion: string;
  respuestaXml: string;
}

function cabecerasCORS(): Headers {
  return new Headers({
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS, GET',
    'Access-Control-Allow-Headers': 'Content-Type, X-Api-Key',
    'Access-Control-Max-Age': '86400',
    'Cache-Control': 'no-store',
    Vary: 'Origin'
  });
}

function respuestaJSON(payload: object, status: number): Response {
  const headers = cabecerasCORS();
  headers.set('Content-Type', 'application/json; charset=utf-8');
  return new Response(JSON.stringify(payload), { status, headers });
}

function respuestaError(descripcion: string, status: number): Response {
  return respuestaJSON({
    estado: 'Error',
    codigosError: [],
    descripcion,
    respuestaXml: ''
  }, status);
}

function validarSobreSOAP(xml: string): boolean {
  const sobre = xml.trim().replace(/<!--[\s\S]*?-->/g, '');
  const coincidencia = /^<(soap|soapenv):Envelope(?=\s|>)/.exec(sobre);
  if (!coincidencia) return false;

  const prefijo = coincidencia[1];
  const etiquetaRaiz = new RegExp(
    `<${prefijo}:Envelope\\b[^>]*xmlns:${prefijo}=["']${SOAP_ENVELOPE_NAMESPACE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["'][^>]*>`
  );
  const etiquetaCierre = new RegExp(`</${prefijo}:Envelope\\s*>$`);
  const etiquetaBody = new RegExp(`<${prefijo}:Body\\b[^>]*>([\\s\\S]*?)</${prefijo}:Body\\s*>`);
  const coincidenciaBody = etiquetaBody.exec(sobre);
  const bodySinCdata = coincidenciaBody
    ? coincidenciaBody[1].replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '')
    : '';

  return etiquetaRaiz.test(sobre) &&
    etiquetaCierre.test(sobre) &&
    !!coincidenciaBody &&
    /<ds:Signature\b[^>]*>[\s\S]*?<\/ds:Signature\s*>/.test(bodySinCdata);
}

async function leerBodyLimitado(request: Request): Promise<string> {
  const largoDeclarado = Number(request.headers.get('Content-Length'));
  if (Number.isFinite(largoDeclarado) && largoDeclarado > MAX_REQUEST_BYTES) {
    throw new Error('El cuerpo de la solicitud supera el tamaño máximo permitido.');
  }
  if (!request.body) throw new Error('La solicitud no contiene un cuerpo.');

  const reader = request.body.getReader();
  const fragmentos: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const resultado = await reader.read();
    if (resultado.done) break;
    total += resultado.value.byteLength;
    if (total > MAX_REQUEST_BYTES) {
      await reader.cancel();
      throw new Error('El cuerpo de la solicitud supera el tamaño máximo permitido.');
    }
    fragmentos.push(resultado.value);
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const fragmento of fragmentos) {
    bytes.set(fragmento, offset);
    offset += fragmento.byteLength;
  }

  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new Error('El cuerpo debe estar codificado como UTF-8.');
  }
}

function extraerTextos(xml: string, etiqueta: string): string[] {
  const patron = new RegExp(
    `<(?:(?:[A-Za-z_][\\w.-]*):)?${etiqueta}\\b[^>]*>([\\s\\S]*?)<\\/(?:(?:[A-Za-z_][\\w.-]*):)?${etiqueta}\\s*>`,
    'gi'
  );
  const resultados: string[] = [];
  let coincidencia: RegExpExecArray | null;

  while ((coincidencia = patron.exec(xml)) !== null) {
    const textoPlano = coincidencia[1]
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
      .replace(/<[^>]*>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (textoPlano) resultados.push(decodificarEntidadesXML(textoPlano));
  }
  return resultados;
}

function decodificarEntidadesXML(texto: string): string {
  return texto
    .replace(/&#x([0-9a-f]+);/gi, (_match, codigo: string) =>
      String.fromCodePoint(parseInt(codigo, 16))
    )
    .replace(/&#([0-9]+);/g, (_match, codigo: string) =>
      String.fromCodePoint(parseInt(codigo, 10))
    )
    .replace(/&(lt|gt|quot|apos|amp);/g, (_match, entidad: string) => {
      switch (entidad) {
        case 'lt': return '<';
        case 'gt': return '>';
        case 'quot': return '"';
        case 'apos': return "'";
        default: return '&';
      }
    });
}

function parsearRespuestaAEAT(respuestaXml: string): RespuestaAEAT {
  const codigosError = [
    ...extraerTextos(respuestaXml, 'CodigoErrorRegistro'),
    ...extraerTextos(respuestaXml, 'CodigoError')
  ];
  const descripciones = [
    ...extraerTextos(respuestaXml, 'DescripcionErrorRegistro'),
    ...extraerTextos(respuestaXml, 'DescripcionError'),
    ...extraerTextos(respuestaXml, 'faultstring'),
    ...extraerTextos(respuestaXml, 'FaultString')
  ];
  const estadosEnvio = extraerTextos(respuestaXml, 'EstadoEnvio');
  const estadosRegistro = extraerTextos(respuestaXml, 'EstadoRegistro');
  const estados = [...estadosEnvio, ...estadosRegistro].map(estado => estado.toLowerCase());
  const hayError = codigosError.length > 0 || estados.some(estado =>
    /incorrecto|rechazado|parcial|error/.test(estado)
  );

  let estado: RespuestaAEAT['estado'] = 'Error';
  let descripcion = descripciones.join(' | ');

  if (hayError) {
    estado = 'Rechazado';
    if (!descripcion) descripcion = 'La AEAT ha rechazado el envío.';
  } else if (
    estadosEnvio.some(estado => estado.toLowerCase() === 'correcto') &&
    estadosRegistro.length > 0 &&
    estadosRegistro.every(estado => estado.toLowerCase() === 'correcto')
  ) {
    estado = 'Aceptado';
    if (!descripcion) descripcion = 'Envío aceptado por la AEAT.';
  } else if (!descripcion) {
    descripcion = 'No se pudo determinar el estado de la respuesta de la AEAT.';
  }

  return { estado, codigosError, descripcion, respuestaXml };
}

async function obtenerXmlSolicitud(request: Request): Promise<string> {
  const tipoContenido = (request.headers.get('Content-Type') || '')
    .split(';', 1)[0]
    .trim()
    .toLowerCase();
  const body = await leerBodyLimitado(request);

  if (tipoContenido === 'application/json') {
    let datos: unknown;
    try {
      datos = JSON.parse(body);
    } catch {
      throw new Error('El cuerpo JSON no tiene un formato válido.');
    }
    if (!datos || typeof datos !== 'object' || !('xml' in datos) || typeof datos.xml !== 'string') {
      throw new Error('El JSON debe incluir una propiedad "xml" de tipo texto.');
    }
    return datos.xml;
  }

  if (tipoContenido === 'application/xml' || tipoContenido === 'text/xml') {
    return body;
  }

  throw new Error('Content-Type no admitido. Usa application/xml, text/xml o application/json.');
}

async function gestionarPOST(request: Request, env: Env): Promise<Response> {
  if (env.API_KEY && request.headers.get('X-Api-Key') !== env.API_KEY) {
    return respuestaError('No autorizado.', 401);
  }
  if (!env.MY_CERT || typeof env.MY_CERT.fetch !== 'function') {
    return respuestaError('No está configurado el binding mTLS MY_CERT.', 503);
  }

  let soapXml: string;
  try {
    soapXml = await obtenerXmlSolicitud(request);
  } catch (error) {
    const descripcion = error instanceof Error ? error.message : 'Solicitud no válida.';
    const status = /tamaño máximo/.test(descripcion) ? 413 : 400;
    return respuestaError(descripcion, status);
  }

  if (!validarSobreSOAP(soapXml)) {
    return respuestaError(
      'Se requiere un sobre SOAP completo firmado con prefijo soap o soapenv.',
      400
    );
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), AEAT_TIMEOUT_MS);
  let respuestaAEAT: Response;
  let respuestaXml: string;

  try {
    respuestaAEAT = await env.MY_CERT.fetch(AEAT_TEST_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'text/xml; charset=utf-8' },
      body: soapXml,
      signal: controller.signal
    });
    respuestaXml = await respuestaAEAT.text();
  } catch {
    return respuestaError('Fallo de conexión mTLS con la AEAT', 502);
  } finally {
    clearTimeout(timeout);
  }

  try {
    const resultado = parsearRespuestaAEAT(respuestaXml);
    if (!respuestaAEAT.ok && resultado.estado === 'Error') {
      resultado.descripcion = `La AEAT respondió con HTTP ${respuestaAEAT.status}. ${resultado.descripcion}`;
    }
    const status = resultado.estado === 'Error' ? 502 : 200;
    return respuestaJSON(resultado, status);
  } catch {
    return respuestaJSON({
      estado: 'Error',
      codigosError: [],
      descripcion: 'No se pudo interpretar la respuesta XML de la AEAT.',
      respuestaXml
    }, 502);
  }
}

export default {
  async fetch(request: Request, env: Env, _ctx: unknown): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS' && url.pathname === '/') {
      return new Response(null, { status: 204, headers: cabecerasCORS() });
    }

    if (url.pathname === '/health' && request.method === 'GET') {
      return respuestaJSON({ ok: true }, 200);
    }

    if (url.pathname !== '/' || request.method !== 'POST') {
      return respuestaError('Ruta o método no encontrado.', 404);
    }

    return gestionarPOST(request, env);
  }
};
