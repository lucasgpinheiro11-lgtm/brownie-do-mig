// ── Agente de Cobrança com IA ─────────────────────────────────────────────────
'use strict';

const fs       = require('fs');
const path     = require('path');
const { gerarRespostaClaude } = require('./src/claude-client');

// ── Carrega regras customizadas do regras.json ────────────────────────────────
function carregarRegras() {
  try {
    const arquivo = path.join(__dirname, 'regras.json');
    const dados   = JSON.parse(fs.readFileSync(arquivo, 'utf8'));
    const ativas  = dados.filter(r => r.ativa !== false);
    const gatilhos = ativas.filter(r => !r.tipo || r.tipo === 'gatilho');
    const politicas = ativas.filter(r => r.tipo === 'politica');
    console.log(`[Agente] regras.json: ${gatilhos.length} gatilho(s), ${politicas.length} política(s)`);
    return { gatilhos, politicas };
  } catch (e) {
    console.warn('[Agente] regras.json não encontrado ou inválido:', e.message);
    return { gatilhos: [], politicas: [] };
  }
}

// Carregadas uma vez na inicialização
const REGRAS = carregarRegras();

// Idempotência: IDs de mensagens já processadas (in-memory)
const processados = new Set();

function uid() { return 'wa' + Date.now() + Math.random().toString(36).slice(2, 5); }

// ── Normaliza telefone → 55XXXXXXXXXXX ───────────────────────────────────────
function normPhone(phone) {
  const d = (phone || '').replace(/\D/g, '').replace(/^0+/, '').replace(/^55/, '');
  return d.length >= 10 ? `55${d}` : null;
}

// ── Regras determinísticas (zero custo) ──────────────────────────────────────
function aplicarRegra(msg) {
  const m = msg.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  // 1️⃣ Gatilhos do regras.json (têm prioridade)
  for (const regra of REGRAS.gatilhos) {
    try {
      const re = new RegExp(regra.padrao, 'i');
      if (re.test(m)) {
        console.log(`[Agente] Regra custom: "${regra.nome}"`);
        // Suporte a variáveis na resposta: {pix} é resolvido depois com o contexto do pedido
        return { regra: regra.nome, resposta: regra.resposta, temVariavel: regra.resposta.includes('{') };
      }
    } catch (e) {
      console.warn(`[Agente] Regex inválido na regra "${regra.nome}":`, e.message);
    }
  }

  // 2️⃣ Regras fixas de segurança (fallback se não coberto pelo JSON)

  // "já paguei" → pedir comprovante, sem confirmar nada
  if (/j[aá] paguei|j[aá] realizei|fiz o pix|fiz o pagamento|paguei hoje|mandei o pix|realizei/.test(m))
    return { regra: 'pagou_sem_comprovante', resposta: 'Que ótimo! 😊 Pode me enviar o comprovante? Vou encaminhar para nossa equipe verificar e eles te confirmam a quitação assim que possível! 🙏' };

  // Promessa de pagamento
  if (/vou pagar|pago amanh[aã]|pago essa semana|pago na sexta|pago segunda|pago em breve|prometo/.test(m))
    return { regra: 'promessa', resposta: 'Perfeito! 😊 Quando realizar, me manda o comprovante que eu encaminho para a equipe confirmar. Obrigado! 🙏' };

  // Dificuldade financeira → empatia, sem resolver sozinho
  if (/n[aã]o tenho|sem dinheiro|apertado|dificuldade|n[aã]o consigo|t[oô] sem|nao posso/.test(m))
    return { regra: 'sem_dinheiro', resposta: 'Entendo, sem problema! 😊 Me fala qual data fica melhor para você e eu repasso para nossa equipe combinar. O importante é manter a comunicação! 🤝' };

  // Confirmações curtas → encerrar amigavelmente
  if (/^(ok|certo|entendi|sim|claro|perfeito|combinado|blz|beleza|t[aá]|ta bom|show|otimo|obrigad)[.!]?\s*$/.test(m))
    return { regra: 'confirmacao', resposta: 'Combinado! 😊 Qualquer dúvida pode me chamar.' };

  return null; // sem regra → IA
}

// ── Claude Sonnet 4.6 com Prompt Caching ─────────────────────────────────────
async function gerarRespostaIA(nome, valor, pix, dias, mensagem, historico = []) {
  console.log('[Agente] Chamando Claude Sonnet 4.6...');
  return gerarRespostaClaude(
    {
      nome,
      valor,
      pix,
      dias,
      politicasExtras: REGRAS.politicas.map(p => p.descricao),
    },
    mensagem,
    historico,
  );
}

// ── Resposta de segurança (tudo falhou) ───────────────────────────────────────
function respostaFallback(nome, pix) {
  return `Oi ${nome}! 😊 Vi sua mensagem! ${pix ? `Qualquer dúvida, o Pix é *${pix}*. ` : ''}Me chama que te ajudo! 🙏`;
}

// ── Envia via Evolution API ───────────────────────────────────────────────────
async function evolutionSend(phone, message) {
  const url      = process.env.EVOLUTION_API_URL;
  const apiKey   = process.env.EVOLUTION_API_KEY;
  const instance = process.env.EVOLUTION_INSTANCE_NAME || 'brownie';
  if (!url || !apiKey) { console.warn('[Agente] Evolution API não configurada'); return false; }

  try {
    const res = await fetch(`${url}/message/sendText/${instance}`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json', apikey: apiKey },
      body:    JSON.stringify({ number: phone, text: message }),
    });
    const raw = await res.text();
    console.log('[Agente] Evolution API send →', res.status, raw.slice(0, 120));
    return res.ok;
  } catch (e) {
    console.error('[Agente] Evolution API send error:', e.message);
    return false;
  }
}

// ── Persiste mensagem no banco ────────────────────────────────────────────────
async function logMsg(db, phone, orderId, direcao, mensagem, fonte) {
  await db.execute({
    sql:  `INSERT INTO mensagens_wa (id,phone,order_id,direcao,mensagem,fonte,created_at) VALUES (?,?,?,?,?,?,?)`,
    args: [uid(), phone, orderId || null, direcao, mensagem, fonte || 'sistema', Date.now()],
  });
}

// ── Atualiza / cria estado da conversa (UPSERT) ───────────────────────────────
async function upsertConversa(db, phone, orderId, pausar) {
  await db.execute({
    sql: `INSERT INTO conversas (phone,order_id,pausar_automacao,ultima_interacao,status_conversa)
          VALUES (?,?,?,?,'ativo')
          ON CONFLICT(phone) DO UPDATE SET
            order_id         = excluded.order_id,
            pausar_automacao = excluded.pausar_automacao,
            ultima_interacao = excluded.ultima_interacao`,
    args: [phone, orderId || null, pausar ? 1 : 0, Date.now()],
  });
}

// ── Busca histórico para contexto da IA (cronológico) ────────────────────────
async function buscarHistorico(db, phone) {
  const { rows } = await db.execute({
    sql:  `SELECT direcao, mensagem FROM mensagens_wa WHERE phone=? ORDER BY created_at DESC LIMIT 10`,
    args: [phone],
  });
  return rows.reverse().map(r => ({
    role:    r.direcao === 'entrada' ? 'user' : 'assistant',
    content: r.mensagem,
  }));
}

// ── Busca pedido pendente pelo telefone ───────────────────────────────────────
// Lida com o problema do "9" extra: a Evolution API pode enviar 8 dígitos (ex: 5181889218)
// enquanto o pedido foi cadastrado com 9 dígitos (ex: 51981889218) ou vice-versa.
async function buscarPedidoPendente(db, phone) {
  const norm = normPhone(phone);
  if (!norm) return null;

  const local = norm.replace(/^55/, ''); // ex: "5181889218" ou "51981889218"

  // Gera variantes com e sem o dígito 9 após o DDD
  const variants = new Set([local]);
  if (local.length === 10) {
    // Formato antigo (8 dígitos): insere 9 após o DDD (primeiros 2 dígitos)
    variants.add(local.slice(0, 2) + '9' + local.slice(2));
  } else if (local.length === 11 && local[2] === '9') {
    // Formato novo (9 dígitos): tenta sem o 9 também
    variants.add(local.slice(0, 2) + local.slice(3));
  }

  const strip = `replace(replace(replace(replace(replace(phone,'+',''),'-',''),' ',''),'(',''),')','')`;
  const conds = [...variants].map(() => `${strip} LIKE ?`).join(' OR ');

  const { rows } = await db.execute({
    sql: `SELECT * FROM orders
          WHERE (${conds})
            AND status IN ('vencido','avencer','confirmado','novo')
            AND total > 0
          ORDER BY date ASC
          LIMIT 1`,
    args: [...variants].map(v => `%${v}`),
  });
  return rows[0] || null;
}

// ── Verifica se automação está pausada ───────────────────────────────────────
async function automacaoPausada(db, phone) {
  const norm = normPhone(phone);
  if (!norm) return false;
  const { rows } = await db.execute({
    sql:  `SELECT pausar_automacao FROM conversas WHERE phone=?`,
    args: [norm],
  });
  return rows[0]?.pausar_automacao === 1;
}

// ── Retoma automação (ex: ao marcar pedido como pago) ────────────────────────
async function retomarAutomacao(db, phone) {
  const norm = normPhone(phone);
  if (!norm) return;
  await db.execute({
    sql:  `UPDATE conversas SET pausar_automacao=0 WHERE phone=?`,
    args: [norm],
  });
}

// ── Ponto de entrada principal ────────────────────────────────────────────────
// `data` é o objeto `data` do evento "messages.upsert" da Evolution API:
// { key: { remoteJid, fromMe, id }, message: { conversation | extendedTextMessage | imageMessage | documentMessage | videoMessage } }
async function processarMensagem(db, data) {
  // ── Idempotência ──────────────────────────────────────────────────────────
  const msgId = data.key?.id || '';
  if (msgId && processados.has(msgId)) {
    console.log('[Agente] Duplicado ignorado:', msgId);
    return { ignorado: true };
  }
  if (msgId) {
    processados.add(msgId);
    if (processados.size > 2000) processados.delete(processados.values().next().value);
  }

  // ── Filtros básicos ───────────────────────────────────────────────────────
  if (data.key?.fromMe === true || data.key?.fromMe === 'true')
    return { ignorado: true, motivo: 'fromMe' };

  const rawJid = data.key?.remoteJid || '';
  if (rawJid.endsWith('@g.us'))
    return { ignorado: true, motivo: 'grupo' };

  const rawPhone = rawJid.replace('@s.whatsapp.net', '');
  const phone    = normPhone(rawPhone);
  if (!phone) return { erro: 'telefone inválido', rawPhone };

  // ── Detecta tipo de mídia (imagem/documento = possível comprovante) ─────────
  const msg = data.message || {};
  const temImagem   = !!(msg.imageMessage || msg.documentMessage || msg.videoMessage);
  const textoBase   = (msg.conversation || msg.extendedTextMessage?.text || msg.imageMessage?.caption || msg.documentMessage?.caption || '').trim();
  const legendaImagem = msg.imageMessage?.caption || msg.documentMessage?.caption || '';

  // Texto final: se veio imagem sem texto, sinaliza internamente
  const texto = textoBase || (temImagem ? '[COMPROVANTE_IMAGEM]' : '');
  if (!texto) return { ignorado: true, motivo: 'sem texto' };

  console.log(`[Agente] ← ${phone}: ${temImagem ? '[imagem] ' : ''}"${textoBase.slice(0, 80)}"`);

  // ── Busca pedido ──────────────────────────────────────────────────────────
  const order = await buscarPedidoPendente(db, phone);
  const logTexto = temImagem ? `[imagem enviada] ${legendaImagem}`.trim() : texto;
  await logMsg(db, phone, order?.id || null, 'entrada', logTexto, 'cliente');

  if (!order) {
    console.log('[Agente] Sem pedido pendente para', phone);
    await upsertConversa(db, phone, null, true);
    return { processado: true, resposta: null, motivo: 'sem_pedido' };
  }

  // Pausa automação: cliente respondeu → suspende envios automáticos
  await upsertConversa(db, phone, order.id, true);

  // ── Contexto ──────────────────────────────────────────────────────────────
  const nome  = (order.name || 'Cliente').split(' ')[0];
  const valor = (+order.total || 0).toFixed(2).replace('.', ',');
  const { rows: pixRows } = await db.execute(`SELECT value FROM config WHERE key='pix'`);
  const pix   = pixRows[0]?.value || '';

  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  const dtO  = order.date ? new Date(order.date + 'T00:00:00') : null;
  const dias = dtO && !isNaN(dtO) ? Math.max(0, Math.round((hoje - dtO) / 86400000)) : 0;

  // ── Comprovante em imagem → agradecer e avisar que equipe vai verificar ─────
  if (temImagem) {
    const resposta = `Recebi o comprovante, obrigado ${nome}! 😊\n\nVou encaminhar para nossa equipe conferir. Assim que validarem, você recebe a confirmação da quitação. 🙏`;
    console.log('[Agente] Comprovante (imagem) recebido');
    await logMsg(db, phone, order.id, 'saida', resposta, 'regra');
    await evolutionSend(phone, resposta);
    return { processado: true, phone, orderId: order.id, fonte: 'regra', resposta };
  }

  // ── 1. Regra determinística ───────────────────────────────────────────────
  const regra = aplicarRegra(texto);
  let resposta, fonte;

  if (regra?.resposta) {
    // Resolve variáveis na resposta do gatilho
    resposta = regra.resposta
      .replace(/\{pix\}/gi,   pix)
      .replace(/\{nome\}/gi,  nome)
      .replace(/\{valor\}/gi, `R$ ${valor}`)
      .replace(/\{dias\}/gi,  String(dias));
    fonte    = 'regra';
    console.log(`[Agente] Regra aplicada: ${regra.regra}`);
  } else {
    // ── 2. IA com histórico de contexto ───────────────────────────────────
    const historico = await buscarHistorico(db, phone);
    resposta = await gerarRespostaIA(nome, valor, pix, dias, texto, historico);
    fonte    = 'ia';

    if (!resposta) {
      // ── 3. Fallback de segurança ──────────────────────────────────────
      resposta = respostaFallback(nome, pix);
      fonte    = 'fallback';
      console.log('[Agente] Usando fallback');
    }
  }

  console.log(`[Agente] → ${phone} [${fonte}]: "${resposta.slice(0, 80)}"`);

  await logMsg(db, phone, order.id, 'saida', resposta, fonte);
  await evolutionSend(phone, resposta);

  return { processado: true, phone, orderId: order.id, fonte, resposta };
}

module.exports = { processarMensagem, automacaoPausada, retomarAutomacao, normPhone };
