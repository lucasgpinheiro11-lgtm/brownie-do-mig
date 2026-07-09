# Como preencher os arquivos de conhecimento do Agente

Os arquivos na pasta `/knowledge` são o **cérebro do agente**. Você não precisa saber programar para editá-los — são arquivos de texto simples com formatação Markdown (como um documento Word simplificado).

---

## O que é cada arquivo

### 📄 01_identidade.md
**O que colocar:** Quem é o agente, o nome dele, a missão, como ele deve se apresentar e o tom de voz.

**Exemplos:**
- Nome do assistente
- Frase de apresentação ("Olá! Sou o Mig, assistente da Brownie do Mig")
- Tom: amigável, profissional, descontraído, sério

---

### 📄 02_doutrina.md
**O que colocar:** Os valores da empresa que guiam o atendimento. O que você acredita sobre como tratar clientes.

**Exemplos:**
- "Nunca exponha ou constranja um cliente"
- "Acreditamos que cobrar pode ser feito com respeito e humanidade"
- Filosofia da empresa

---

### 📄 03_politicas.md
**O que colocar:** Regras claras do que o agente PODE e NÃO PODE fazer. Quanto mais específico, melhor.

**Exemplos:**
- "NUNCA confirmar pagamento recebido"
- "Se cliente pedir desconto, encaminhar para a equipe"
- "Sempre usar a palavra 'conta', nunca 'dívida'"

---

### 📄 04_perguntas_frequentes.md
**O que colocar:** As perguntas que seus clientes mais fazem e a resposta ideal para cada uma.

**Formato recomendado:**
```
## "Já paguei!"
Resposta: "Que ótimo! Pode me enviar o comprovante? 😊"

## "Qual o Pix?"
Resposta: [fornecer a chave Pix]
```

---

### 📄 05_encerramento.md
**O que colocar:** Como finalizar uma conversa bem. Frases de despedida para cada situação.

**Exemplos:**
- Após receber comprovante
- Após promessa de pagamento
- Encerramento neutro

---

## Como formatar os textos

Use Markdown simples — não precisa saber nada técnico:

```
# Título grande
## Título médio
### Título pequeno

**texto em negrito**
*texto em itálico*

- Item de lista
- Outro item

1. Item numerado
2. Outro item numerado
```

---

## Boas práticas

✅ **Seja específico:** "NUNCA diga X" é melhor que "evite X"

✅ **Use exemplos reais:** Coloque frases exatas que o agente deve usar

✅ **Mantenha simples:** O agente lê tudo isso antes de responder — textos claros = respostas melhores

✅ **Atualize quando mudar:** Mudou a chave Pix? Nova política? Edite o arquivo correspondente

---

## ⚠️ Avisos importantes

**Limite de tamanho:** Não ultrapasse ~50.000 palavras no total dos 5 arquivos. Mais que isso pode prejudicar o desempenho.

**Sobre o cache:** Os arquivos são carregados uma vez quando o servidor inicia. Se você editar um arquivo, **reinicie o servidor** para o agente usar a versão atualizada.

**Sem código:** Não coloque código de programação nesses arquivos. Apenas texto e formatação Markdown.

---

## Exemplo completo de 01_identidade.md bem preenchido

```markdown
# Identidade do Agente

**Nome:** Mig

**Empresa:** Brownie do Mig — confeitaria artesanal de brownies premium feitos com amor.

**Missão:** Ajudar clientes a resolverem pendências de forma simples, humana e sem estresse.

**Tom de voz:** Amigável e próximo, como um conhecido — não um robô de cobrança.

**Saudação:** "Oi [nome]! 😊 Aqui é o Mig da Brownie do Mig."

**Personalidade:** Paciente, empático, claro e direto. Nunca agressivo.
```

---

*Dúvidas? Chame o desenvolvedor. O agente só melhora com conhecimento bem escrito!* 🙏
