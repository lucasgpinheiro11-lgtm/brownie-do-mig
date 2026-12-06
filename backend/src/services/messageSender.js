'use strict';

// ── Cliente do WA Gateway (WA-AKG) ────────────────────────────────────────────
// Único ponto de contato com o servidor de WhatsApp: envio de mensagens,
// conexão da sessão via QR Code e leitura dos webhooks recebidos.
// Docs: <WA_GATEWAY_URL>/swagger

function baseURL()   { return (process.env.WA_GATEWAY_URL || 'https://wa-gateway-dmy8.onrender.com').replace(/\/+$/, '').replace(/\/api$/, ''); }
function apiKey()    { return process.env.WA_GATEWAY_API_KEY; }

async function request(path, { method = 'GET', body } = {}) {
  if (!apiKey()) throw new Error('WA Gateway não configurado (WA_GATEWAY_API_KEY)');
  const res  = await fetch(`${baseURL()}/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-API-Key': apiKey() },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30000),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || data?.status === false) {
    const err = new Error(data?.message || data?.error || `WA Gateway erro ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

// Respostas vêm como { status, message, data } — algumas rotas devolvem o objeto direto
function unwrap(r) { return r && typeof r === 'object' && 'data' in r && 'status' in r ? r.data : r; }

function formatPhone(phone) {
  let digits = String(phone).replace(/\D/g, '').replace(/^0/, '');
  if (digits.startsWith('55')) digits = digits.slice(2);
  return `55${digits}`;
}

function toJid(phone) { return encodeURIComponent(`${formatPhone(phone)}@s.whatsapp.net`); }

// ── Qual sessão usar ──────────────────────────────────────────────────────────
// WA_GATEWAY_SESSION fixa a sessão. Sem ela, usa a sessão já conectada da conta
// da API key (ou a primeira disponível); se a conta não tiver nenhuma, "brownie".
const DEFAULT_SESSION = 'brownie';
const CACHE_MS = 5 * 60 * 1000;
let cache = { id: null, at: 0 };

async function listSessions() {
  const r = unwrap(await request('/sessions'));
  return Array.isArray(r) ? r : [];
}

async function sessionId({ refresh = false } = {}) {
  if (process.env.WA_GATEWAY_SESSION) return process.env.WA_GATEWAY_SESSION;
  if (!refresh && cache.id && Date.now() - cache.at < CACHE_MS) return cache.id;
  const lista   = await listSessions();
  const escolha = lista.find(s => state(s) === 'open') || lista.find(s => s.sessionId === DEFAULT_SESSION) || lista[0];
  cache = { id: escolha?.sessionId || DEFAULT_SESSION, at: Date.now() };
  return cache.id;
}

// ── Envio ─────────────────────────────────────────────────────────────────────
async function sendText(phone, text) {
  return unwrap(await request(`/messages/${await sessionId()}/${toJid(phone)}/send`, {
    method: 'POST',
    body:   { message: { text } },
  }));
}

async function sendMedia(phone, mediaUrl, caption = '') {
  return unwrap(await request(`/messages/${await sessionId()}/${toJid(phone)}/send`, {
    method: 'POST',
    body:   { message: { image: { url: mediaUrl }, caption } },
  }));
}

// ── Sessão (conexão via QR Code) ──────────────────────────────────────────────
// Estado normalizado: 'open' (conectado) | 'connecting' | 'close'
// O gateway grava CONNECTED | SCAN_QR | STOPPED | DISCONNECTED | LOGGED_OUT
// (a documentação dele cita Connected/Connecting/Disconnected — aceita os dois)
function state(s) {
  const st = String(s?.status || '').toUpperCase();
  if (st === 'CONNECTED') return 'open';
  if (st === 'SCAN_QR' || st === 'CONNECTING') return 'connecting';
  return 'close';
}

// Para chaves que não são de SUPERADMIN, o gateway responde 403 (e não 404)
// quando a sessão não existe — os dois casos significam "sessão indisponível"
async function getSession(id) {
  try {
    return unwrap(await request(`/sessions/${id}`));
  } catch (e) {
    if (e.status === 404 || e.status === 403) return null;
    throw e;
  }
}

async function createSession(id) {
  try {
    await request('/sessions', { method: 'POST', body: { name: 'Brownie do Mig', sessionId: id } });
  } catch (e) {
    const ids = (await listSessions().catch(() => [])).map(s => s.sessionId).filter(Boolean);
    throw new Error(
      `Não foi possível criar a sessão "${id}" no gateway (${e.message}). ` +
      `Ela pode já existir em outra conta do gateway: use a API key dessa conta ou defina outro WA_GATEWAY_SESSION.` +
      (ids.length ? ` Sessões disponíveis para esta chave: ${ids.join(', ')}.` : '')
    );
  }
}

async function getState() {
  const s = await getSession(await sessionId({ refresh: true }));
  return state(s);
}

// Garante que a sessão existe e está iniciada, e devolve o QR Code (data URL base64)
async function connect() {
  const id = await sessionId({ refresh: true });
  let s = await getSession(id);
  if (!s) {
    await createSession(id);
    s = await getSession(id);
  }
  if (state(s) === 'open') return { state: 'open', base64: null };
  if (state(s) === 'close') {
    await request(`/sessions/${id}/start`, { method: 'POST' }).catch(() => {});
  }
  try {
    const qr = unwrap(await request(`/sessions/${id}/qr`));
    return { state: 'connecting', base64: qr?.base64 || null };
  } catch (e) {
    // 404 = QR ainda não gerado (sessão iniciando) · 400 = já conectado
    if (e.status === 404) return { state: 'connecting', base64: null };
    if (e.status === 400) return { state: 'open', base64: null };
    throw e;
  }
}

async function logout() {
  return unwrap(await request(`/sessions/${await sessionId()}/logout`, { method: 'POST' }));
}

// ── Webhook recebido ──────────────────────────────────────────────────────────
// Converte o payload "message.received" do gateway em um formato simples:
// { id, phone, fromMe, isGroup, texto, temMidia, legenda } — ou null se não for mensagem.
function parseIncoming(body) {
  if (body?.event !== 'message.received' || !body.data) return null;
  const atual = process.env.WA_GATEWAY_SESSION || cache.id;
  if (body.sessionId && atual && body.sessionId !== atual) return null;
  const d       = body.data;
  const jid     = d.from || d.key?.remoteJid || '';
  const midia   = ['IMAGE', 'DOCUMENT', 'VIDEO'].includes(d.type);
  const legenda = (d.caption || '').trim();
  return {
    id:       d.key?.id || '',
    phone:    jid.split('@')[0].replace(/\D/g, ''),
    fromMe:   d.key?.fromMe === true,
    isGroup:  d.isGroup === true || (!!d.chatType && d.chatType !== 'PERSONAL') || jid.endsWith('@g.us'),
    texto:    midia ? legenda : String(d.content || '').trim(),
    temMidia: midia,
    legenda,
  };
}

function interpolate(template, vars) {
  return template.replace(/\{(\w+)\}/g, (_, key) => vars[key] ?? `{${key}}`);
}

module.exports = { sendText, sendMedia, getState, connect, logout, parseIncoming, interpolate, formatPhone };
