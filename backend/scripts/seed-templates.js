// Roda: node scripts/seed-templates.js <TOKEN>
// Ex: node scripts/seed-templates.js eyJhbGci...

const TOKEN = process.argv[2];
if (!TOKEN) { console.error('Informe o token: node seed-templates.js <TOKEN>'); process.exit(1); }

const BASE = 'https://brownie-do-mig.onrender.com/api';

const TEMPLATES = [
  { dia: 1,  msg: `Oi {nome}! 😊 Tudo bem?\nPassando rapidinho pra lembrar que tem um brownie esperando o pagamento por aqui hehe 🍫\n💳 Valor: {total}\n🔵 Pix: {pix}\nQualquer coisa é só falar! 🤙` },
  { dia: 2,  msg: `Oi {nome}! 🍫 Eu de novo hehe\nAinda tá faltando o pagamento do seu brownie, tá? 😄\n💳 Valor: {total}\n🔵 Pix: {pix}\nSempre que puder, manda o comprovante aqui! 🙏` },
  { dia: 3,  msg: `Oi {nome}! 😄\nTerceiro dia e ainda estou esperando o pagamento do seu brownie 🍫\nSem pressa, mas quando puder:\n💳 Valor: {total}\n🔵 Pix: {pix}\nObrigada! 💛` },
  { dia: 4,  msg: `Oi {nome}! 🍪\nComo vai? Passando pra lembrar que ainda tem {total} em aberto aqui 😊\n🔵 Pix: {pix}\nManda o comprovante quando fizer! 📲` },
  { dia: 5,  msg: `Oi {nome}! 🍫\nJá faz 5 dias desde o brownie — quando der uma olhada no Pix?\n💳 Valor: {total}\n🔵 Pix: {pix}\nQualquer dúvida é só chamar! 😊` },
  { dia: 6,  msg: `Oi {nome}! 😊\nSemana nova, lembrança nova hehe 🍫\nAinda tem {total} pendente por aqui!\n🔵 Pix: {pix}\nObrigada pela atenção! 💛` },
  { dia: 7,  msg: `Oi {nome}! 🙌\nUma semaninha já passou desde o brownie 🍫\nQuando puder acertar:\n💳 Valor: {total}\n🔵 Pix: {pix}\nValeu! 😄` },
  { dia: 8,  msg: `Oi {nome}! 😄\nPassei aqui pra dar um oi e lembrar do pagamento 🍫\n💳 {total} — Pix: {pix}\nSempre que tiver, tá bom! 🤙` },
  { dia: 9,  msg: `Oi {nome}! 🍫\nTudo certo por aí? Só passando pra lembrar que ainda falta o pagamento do brownie 😊\n💳 Valor: {total} — 🔵 Pix: {pix}` },
  { dia: 10, msg: `Oi {nome}! 🍪\nDez dias já hehe — tudo bem? 😄\nAinda tá faltando {total} por aqui!\n🔵 Pix: {pix}\nQualquer problema é só me chamar! 💛` },
  { dia: 11, msg: `Oi {nome}! 😊\nJá faz uns dias e ainda tô aguardando o pagamento do brownie 🍫\n💳 Valor: {total}\n🔵 Pix: {pix}\nMe avisa quando fizer! 📲` },
  { dia: 12, msg: `Oi {nome}! 🍫\nPassei pra ver se tá tudo bem e lembrar do pagamentinho 😄\n💳 {total} — Pix: {pix}\nObrigada! 🙏` },
  { dia: 13, msg: `Oi {nome}! 😊\nTá quase duas semanas — quando der uma olhada:\n💳 Valor: {total}\n🔵 Pix: {pix}\nQualquer dúvida pode falar! 🤙` },
  { dia: 14, msg: `Oi {nome}! 🍫\nDuas semanas de brownie delicioso hehe 😄\nAinda falta o pagamento de {total}!\n🔵 Pix: {pix}\nMe manda o comprovante quando puder! 💛` },
  { dia: 15, msg: `Oi {nome}! 🙏\nMetade do mês já passou! Ainda tô aqui esperando o pagamento 🍫\n💳 Valor: {total}\n🔵 Pix: {pix}\nQualquer coisa é só falar! 😊` },
  { dia: 16, msg: `Oi {nome}! 😄\nJá faz 16 dias — tudo bem com você? 🍫\nQuando puder acertar o {total}:\n🔵 Pix: {pix}\nObrigada! 💛` },
  { dia: 17, msg: `Oi {nome}! 🍪\nPassando de novo por aqui 😊\nAinda falta {total} pelo brownie!\n🔵 Pix: {pix}\nMe avisa quando fizer o Pix! 📲` },
  { dia: 18, msg: `Oi {nome}! 🍫\nTô passando todo dia pra lembrar porque preciso fechar as contas 😄\n💳 Valor: {total} — 🔵 Pix: {pix}\nValeu pela atenção! 🤙` },
  { dia: 19, msg: `Oi {nome}! 😊\nQuase 20 dias — quando puder dar uma atenção pro pagamento?\n💳 {total}\n🔵 Pix: {pix}\nObrigada! 💛` },
  { dia: 20, msg: `Oi {nome}! 🍫\n20 dias já hehe 😄 Tudo certo?\nAinda falta {total} por aqui!\n🔵 Pix: {pix}\nQualquer problema pode me chamar! 😊` },
  { dia: 21, msg: `Oi {nome}! 🙏\nPassando pra lembrar mais uma vez do pagamento 🍫\n💳 Valor: {total}\n🔵 Pix: {pix}\nMe avisa quando puder! 📲` },
  { dia: 22, msg: `Oi {nome}! 😄\nJá faz 22 dias — preciso fechar as contas do mês 🍫\nQuando der:\n💳 {total} — 🔵 Pix: {pix}\nObrigada! 💛` },
  { dia: 23, msg: `Oi {nome}! 🍫\nPassando de novo por aqui 😊\nAinda aguardando {total}!\n🔵 Pix: {pix}\nQualquer coisa fala comigo! 🤙` },
  { dia: 24, msg: `Oi {nome}! 🍪\nQuase um mês — tudo bem? 😄\nAinda falta o pagamento de {total} por aqui!\n🔵 Pix: {pix}\nMe manda o comprovante quando puder! 📲` },
  { dia: 25, msg: `Oi {nome}! 😊\n25 dias já! Passando pra lembrar do brownie 🍫\n💳 Valor: {total}\n🔵 Pix: {pix}\nObrigada pela atenção! 💛` },
  { dia: 26, msg: `Oi {nome}! 🍫\nPassando rapidinho — ainda falta {total} por aqui 😄\n🔵 Pix: {pix}\nQualquer dúvida é só chamar! 😊` },
  { dia: 27, msg: `Oi {nome}! 🙏\nJá faz 27 dias — quando puder acertar o pagamento?\n💳 {total}\n🔵 Pix: {pix}\nMe avisa! 📲` },
  { dia: 28, msg: `Oi {nome}! 😄\nQuase um mês completo 🍫\nAinda falta {total} por aqui!\n🔵 Pix: {pix}\nObrigada! 💛` },
  { dia: 29, msg: `Oi {nome}! 🍪\nAmanhã faz um mês — quando puder dar uma olhada:\n💳 {total} — 🔵 Pix: {pix}\nQualquer coisa pode me chamar! 🤙` },
  { dia: 30, msg: `Oi {nome}! 🍫\nUm mês completo já! Preciso muito fechar essa conta 😊\n💳 Valor: {total}\n🔵 Pix: {pix}\nSe tiver alguma dificuldade, me conta que a gente se entende! 💛` },
];

async function run() {
  let criados = 0, erros = 0;

  for (const t of TEMPLATES) {
    const body = {
      status:   'vencido',
      dias_min: t.dia,
      dias_max: t.dia,
      mensagem: t.msg,
    };

    const res  = await fetch(`${BASE}/cobranca-templates`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TOKEN}` },
      body:    JSON.stringify(body),
    });
    const data = await res.json();

    if (res.ok) {
      console.log(`✅ Dia ${t.dia} criado`);
      criados++;
    } else {
      console.log(`❌ Dia ${t.dia}: ${data.error}`);
      erros++;
    }
  }

  console.log(`\nFinalizado: ${criados} criados, ${erros} erros`);
}

run().catch(console.error);
