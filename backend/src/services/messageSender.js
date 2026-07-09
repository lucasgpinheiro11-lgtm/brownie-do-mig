'use strict';

const axios = require('axios');

function baseURL() { return process.env.EVOLUTION_API_URL; }
function apiKey() { return process.env.EVOLUTION_API_KEY; }
function instanceName() { return process.env.EVOLUTION_INSTANCE_NAME || 'brownie'; }

function client() {
  return axios.create({
    baseURL: baseURL(),
    headers: { 'Content-Type': 'application/json', apikey: apiKey() },
    timeout: 15000,
  });
}

function formatPhone(phone) {
  let digits = String(phone).replace(/\D/g, '').replace(/^0/, '');
  if (digits.startsWith('55')) digits = digits.slice(2);
  if (digits.length === 11) digits = digits.slice(0, 2) + digits.slice(3); // remove o 9 após DDD
  return `55${digits}`;
}

async function sendText(phone, text) {
  const { data } = await client().post(
    `/message/sendText/${instanceName()}`,
    { number: formatPhone(phone), text }
  );
  return data;
}

async function sendMedia(phone, mediaUrl, caption = '') {
  const { data } = await client().post(
    `/message/sendMedia/${instanceName()}`,
    {
      number: formatPhone(phone),
      mediatype: 'image',
      media: mediaUrl,
      caption,
    }
  );
  return data;
}

function interpolate(template, vars) {
  return template.replace(/\{(\w+)\}/g, (_, key) => vars[key] ?? `{${key}}`);
}

module.exports = { sendText, sendMedia, interpolate, formatPhone };
