// ── Serviço de Cobranças via Evolution API ───────────────────────────────────
const EVOLUTION_URL      = () => process.env.EVOLUTION_API_URL;
const EVOLUTION_KEY      = () => process.env.EVOLUTION_API_KEY;
const EVOLUTION_INSTANCE = () => process.env.EVOLUTION_INSTANCE_NAME || 'brownie';

// ── Helpers ───────────────────────────────────────────────────────────────────
function uid() { return 'cb' + Date.now() + Math.random().toString(36).slice(2, 5); }
function todayStr() { return new Date().toISOString().split('T')[0]; }

function formatPhone(phone) {
  let d = (phone || '').replace(/\D/g, '').replace(/^0/, '');
  if (d.startsWith('55')) d = d.slice(2);
  if (!d) return null;
  if (d.length === 11) d = d.slice(0, 2) + d.slice(3); // remove o 9 após DDD
  return `55${d}`;
}

function daysPast(dateStr) {
  if (!dateStr) return 0;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const dt    = new Date(dateStr + 'T00:00:00');
  if (isNaN(dt)) return 0;
  return Math.max(0, Math.round((today - dt) / 86400000));
}

// ── Busca template no banco ───────────────────────────────────────────────────
async function getTemplate(db, status, dias) {
  const { rows } = await db.execute({
    sql:  `SELECT * FROM cobranca_templates WHERE status=? AND dias_min<=? AND (dias_max IS NULL OR dias_max>=?) LIMIT 1`,
    args: [status, dias, dias],
  });
  return rows[0] || null;
}

// ── Busca chave Pix do config ─────────────────────────────────────────────────
async function getPixKey(db) {
  const { rows } = await db.execute(`SELECT value FROM config WHERE key='pix'`);
  return rows[0]?.value || '';
}

// ── Monta extrato de compras ──────────────────────────────────────────────────
function buildExtrato(sales) {
  if (!sales || sales.length === 0) return '';
  const lines = sales.map(s => {
    const dt    = s.date ? (() => { const [,m,d] = s.date.split('-'); return `${d}/${m}`; })() : '';
    const items = (Array.isArray(s.items) ? s.items : JSON.parse(s.items || '[]'));
    const prods = items.map(i => `${i.qty}x ${i.n}`).join(', ');
    const val   = `R$ ${(+s.total || 0).toFixed(2).replace('.', ',')}`;
    return `• ${dt}${dt ? ' — ' : ''}${prods} — ${val}`;
  }).join('\n');
  return `📋 Extrato:\n${lines}`;
}

// ── Interpola variáveis na mensagem ──────────────────────────────────────────
function interpolate(mensagem, order, dias, pixKey, sales = []) {
  const nome    = order.name.split(' ')[0];
  const total   = `R$ ${(+order.total || 0).toFixed(2).replace('.', ',')}`;
  const extrato = buildExtrato(sales);
  const fmtDate = (d) => {
    if (!d) return '';
    const [y, m, dd] = d.split('-');
    return `${dd}/${m}/${y}`;
  };
  return mensagem
    .replace(/\{nome\}/gi,    nome)
    .replace(/\{total\}/gi,   total)
    .replace(/\{dias\}/gi,    String(dias))
    .replace(/\{data\}/gi,    fmtDate(order.date))
    .replace(/\{pix\}/gi,     pixKey)
    .replace(/\{extrato\}/gi, extrato);
}

// ── Evolution API send ────────────────────────────────────────────────────────
async function sendEvolution(phone, message) {
  if (!EVOLUTION_URL() || !EVOLUTION_KEY())
    throw new Error('Credenciais Evolution API não configuradas (EVOLUTION_API_URL / EVOLUTION_API_KEY)');
  const url     = `${EVOLUTION_URL()}/message/sendText/${EVOLUTION_INSTANCE()}`;
  const payload = { number: phone, text: message };
  console.log('Payload Evolution API:', JSON.stringify(payload));
  const res     = await fetch(url, {
    method:  'POST',
    headers: { 'Content-Type': 'application/json', apikey: EVOLUTION_KEY() },
    body:    JSON.stringify(payload),
  });
  const rawText = await res.text();
  console.log('Resposta Evolution API:', rawText);
  if (!res.ok) {
    const err = JSON.parse(rawText || '{}');
    throw new Error(err.message || err.error || `Evolution API erro ${res.status}`);
  }
  return JSON.parse(rawText);
}

// ── Log ───────────────────────────────────────────────────────────────────────
async function logCobranca(db, orderId, mensagem, status, tentativa) {
  await db.execute({
    sql:  `INSERT INTO cobrancas_log (id,order_id,mensagem,status,created_at,tentativa) VALUES (?,?,?,?,?,?)`,
    args: [uid(), orderId, mensagem, status, Date.now(), tentativa],
  });
}

// ── Conta tentativas anteriores (sem limites) ─────────────────────────────────
async function checkarLimites(db, orderId) {
  const { rows: [r1] } = await db.execute({ sql: `SELECT COUNT(*) as c FROM cobrancas_log WHERE order_id=? AND status='enviado'`, args: [orderId] });
  return Number(r1.c) + 1;
}

// ── Disparo único (manual — sem restrição de horário) ────────────────────────
async function dispararUnica(db, orderId) {
  const { rows: [order] } = await db.execute({ sql: 'SELECT * FROM orders WHERE id=?', args: [orderId] });
  if (!order)       throw new Error('Pedido não encontrado');
  if (!order.phone) throw new Error('Telefone não cadastrado neste pedido');

  const tentativa = await checkarLimites(db, orderId);
  const phone     = formatPhone(order.phone);
  if (!phone)     throw new Error('Telefone inválido');

  const dias = daysPast(order.date);

  // Deriva o status efetivo igual ao autoClassify do server.js
  // (o status salvo no banco pode ser 'confirmado' enquanto a data já venceu)
  let effectiveStatus = order.status;
  if (!['pago', 'cancelado', 'novo'].includes(order.status) && order.date) {
    if (dias > 0) effectiveStatus = 'vencido';
    else          effectiveStatus = 'avencer';
  }

  const tmpl = await getTemplate(db, effectiveStatus, dias);
  if (!tmpl) throw new Error(`Nenhuma regra de cobrança configurada para "${effectiveStatus}" com ${dias} dia(s) de atraso. Configure em Mensagens WA → 🔔 Automático.`);

  const pixKey = await getPixKey(db);
  const { rows: salesRows } = await db.execute({ sql: 'SELECT * FROM sales WHERE order_id=? ORDER BY date ASC', args: [orderId] });
  const sales = salesRows.map(s => ({ ...s, items: JSON.parse(s.items || '[]') }));
  const mensagem = interpolate(tmpl.mensagem, order, dias, pixKey, sales);

  try {
    await sendEvolution(phone, mensagem);
    await logCobranca(db, orderId, mensagem, 'enviado', tentativa);
    return { enviado: true, mensagem, tentativa, phone };
  } catch (e) {
    await logCobranca(db, orderId, mensagem, 'falha', tentativa);
    throw e;
  }
}

// ── Disparo em massa (seg–sex 10h–17h) ───────────────────────────────────────
async function dispararTodas(db) {
  const today  = todayStr();
  const pixKey = await getPixKey(db);
  // Inclui 'confirmado' pois o autoClassify pode não ter persistido o status no banco
  const { rows: orders } = await db.execute(`SELECT * FROM orders WHERE status IN ('vencido','avencer','confirmado') AND total>0 AND phone IS NOT NULL AND phone!='' AND date IS NOT NULL`);

  // Busca todas as sales de uma vez e agrupa por order_id
  const { rows: allSales } = orders.length > 0
    ? await db.execute({ sql: `SELECT * FROM sales WHERE order_id IN (${orders.map(() => '?').join(',')}) ORDER BY date ASC`, args: orders.map(o => o.id) })
    : { rows: [] };
  const salesMap = {};
  allSales.forEach(s => {
    if (!salesMap[s.order_id]) salesMap[s.order_id] = [];
    salesMap[s.order_id].push({ ...s, items: JSON.parse(s.items || '[]') });
  });
  let enviados = 0, falhas = 0;
  const results = [];

  for (const order of orders) {
    const { rows: [r1] } = await db.execute({ sql: `SELECT COUNT(*) as c FROM cobrancas_log WHERE order_id=? AND status='enviado'`, args: [order.id] });
    const tentativa = Number(r1.c) + 1;
    const phone     = formatPhone(order.phone);
    if (!phone) continue;

    // Pula se cliente respondeu e automação está pausada
    const { rows: [conv] } = await db.execute({
      sql:  `SELECT pausar_automacao FROM conversas WHERE phone=?`,
      args: [phone],
    });
    if (conv?.pausar_automacao === 1) {
      results.push({ name: order.name, status: 'pausado', motivo: 'cliente_respondeu' });
      continue;
    }

    const dias = daysPast(order.date);
    if (dias === 0) continue; // Ainda não venceu — pula

    // Deriva status efetivo (igual ao autoClassify)
    let effectiveStatus = order.status;
    if (!['pago', 'cancelado', 'novo'].includes(order.status)) {
      effectiveStatus = dias > 0 ? 'vencido' : 'avencer';
    }

    const tmpl = await getTemplate(db, effectiveStatus, dias);
    if (!tmpl) continue; // Sem regra configurada para este período — pula silenciosamente

    const mensagem = interpolate(tmpl.mensagem, order, dias, pixKey, salesMap[order.id] || []);
    try {
      await sendEvolution(phone, mensagem);
      await logCobranca(db, order.id, mensagem, 'enviado', tentativa);
      enviados++;
      results.push({ name: order.name, status: 'enviado', tentativa, dias });
    } catch (e) {
      await logCobranca(db, order.id, mensagem, 'falha', tentativa);
      falhas++;
      results.push({ name: order.name, status: 'falha', tentativa, erro: e.message });
    }
  }
  return { enviados, falhas, results };
}

module.exports = { dispararUnica, dispararTodas };
