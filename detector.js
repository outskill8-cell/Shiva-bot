'use strict';
// Detector de comprovativos M-Pesa / e-Mola (texto e, opcionalmente, foto com OCR).
// O leitor (parseReceipt) vem do NEXBOT LABS 8: percebe vários formatos de SMS.
// Detetar não é confirmar: o comprovativo fica "pendente" até um admin usar .compra
const db = require('./db');
const { numDe, fmtDataHora, ultimos9 } = require('./utils');

let tess = null;
try { tess = require('tesseract.js'); } catch { tess = null; }
const ocrDisponivel = () => !!tess;

function toAmount(s) {
  s = String(s).trim().replace(/\s/g, '');
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) return parseFloat(s.replace(/,/g, ''));
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) return parseFloat(s.replace(/\./g, '').replace(',', '.'));
  const v = parseFloat(s.replace(',', '.'));
  return Number.isFinite(v) ? v : null;
}
const pad = n => String(n).padStart(2, '0');
function to24(h, ap) {
  h = parseInt(h, 10);
  if (ap) { ap = ap.toUpperCase(); if (ap === 'PM' && h < 12) h += 12; if (ap === 'AM' && h === 12) h = 0; }
  return h;
}
const fmtT = (h, mi, s, ap) => `${pad(to24(h, ap))}:${pad(mi)}${s !== undefined && s !== null && s !== '' ? ':' + pad(s) : ''}`;
const fmtD = (d, m, y) => `${pad(d)}/${pad(m)}/${y}`;

function parseReceipt(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const t = raw.replace(/\u00a0/g, ' ').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (t.length < 25) return null;

  const emolaId = t.match(/\b([A-Z]{2}\d{6}\.\d{3,4}\.[A-Za-z0-9]{4,10})\b/);
  const isEmola = !!emolaId || /ID\s+da\s+transa[cç][aã]o/i.test(t) || /e-?mola/i.test(t);
  const isMpesa = /m-?pesa/i.test(t) || /\bConfirmad[oa]\b\s+[A-Z0-9]*\d[A-Z0-9]*\b/.test(t);
  if (!isEmola && !isMpesa) return null;
  const operator = isEmola ? 'e-Mola' : 'M-Pesa';

  // ID
  let id = null;
  if (emolaId) id = emolaId[1];
  if (!id && isEmola) {
    const m = t.match(/ID\s+da\s+transa[cç][aã]o\s*[:\-]?\s*([A-Za-z0-9]+(?:\.[A-Za-z0-9]+)*)/i);
    if (m) id = m[1];
  }
  if (!id) {
    const m = t.match(/(?:[Cc]onfirmad[oa]|ID(?:\s+(?:da\s+)?(?:[Tt]ransa[cç][aã]o))?|Transaction\s+ID)\s*[:\-]?\s*((?=[A-Z0-9]*\d)(?=[A-Z0-9]*[A-Z])[A-Z0-9]{8,12})\b/);
    if (m) id = m[1];
  }

  // Valor
  let amount = null;
  const am = t.match(/(?:Transferiste|Enviaste|Pagaste|Recebeste|Levantaste|Compraste|Depositaste|Transfer[eê]ncia(?:\s+de)?|Valor)\s*:?\s*(\d[\d.,]*)\s*(?:MT|MZN|Mt|meticais)/i);
  if (am) amount = toAmount(am[1]);
  if (amount === null) {
    const re = /(\d[\d.,]*)\s*(?:MT|MZN)\b/gi; let m;
    while ((m = re.exec(t))) {
      const before = t.slice(Math.max(0, m.index - 30), m.index).toLowerCase();
      if (/taxa|saldo/.test(before)) continue;
      amount = toAmount(m[1]); break;
    }
  }

  // Taxa
  let fee = null;
  const fm = t.match(/taxa(?:\s+(?:foi\s+)?(?:de)?)?\s*[:\-]?\s*(\d[\d.,]*)\s*(?:MT|MZN)/i);
  if (fm) fee = toAmount(fm[1]);

  // Destinatário
  let number = null, recipient = null, direction = 'out';
  const tail = '\\s+(?:aos?|[aà]s|em)\\s+\\d';
  let m = t.match(new RegExp('\\bpara\\s+(?:a\\s+conta\\s+|conta\\s+|o\\s+n[uú]mero\\s+|n[uú]mero\\s+)?(?:\\+?258)?(\\d{9})\\b\\s*[-–:,]?\\s*(?:nome\\s*:?\\s*)?(.+?)' + tail, 'i'));
  if (m) { number = m[1]; recipient = m[2].trim(); }
  if (!number) {
    m = t.match(/\bpara\s+(?:a\s+conta\s+|conta\s+|o\s+n[uú]mero\s+|n[uú]mero\s+)?(?:\+?258)?(\d{9})\b/i);
    if (m) {
      number = m[1];
      const nm = t.match(/nome\s*:?\s*([A-Za-zÀ-ÿ' ]{2,60}?)(?=\s+(?:aos?|[aà]s|em)\s+\d|[.,]|$)/i);
      if (nm) recipient = nm[1].trim();
    }
  }
  if (!number && /Recebeste/i.test(t)) {
    m = t.match(new RegExp('\\bde\\s+(?:\\+?258)?(\\d{9})\\b\\s*[-–:,]?\\s*(?:nome\\s*:?\\s*)?(.+?)' + tail, 'i'));
    if (m) { number = m[1]; recipient = m[2].trim(); direction = 'in'; }
  }
  if (recipient) recipient = recipient.replace(/[.,;:\-–\s]+$/, '').trim() || null;

  // Data e hora (sem o ID para não confundir)
  const tt = id ? t.replace(id, ' ') : t;
  let date = null, time = null;
  m = tt.match(/(?:aos?|em|do dia)\s+(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})\s+(?:[aà]s\s+)?(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?/i);
  if (m) { date = fmtD(m[1], m[2], m[3]); time = fmtT(m[4], m[5], m[6], m[7]); }
  if (!date) {
    m = tt.match(/[aà]s\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?\s+(?:de|do dia|em|a)\s+(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/i);
    if (m) { time = fmtT(m[1], m[2], m[3], m[4]); date = fmtD(m[5], m[6], m[7]); }
  }
  if (!date) {
    const d = tt.match(/\b(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})\b/);
    if (d) date = fmtD(d[1], d[2], d[3]);
    const h = tt.match(/\b(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?/i);
    if (h) time = fmtT(h[1], h[2], h[3], h[4]);
  }

  if (!id || amount === null) return null;
  return { operator, id, amount, fee, number, recipient, date, time, direction };
}

// epoch aproximado do comprovativo (hora de Moçambique, UTC+2)
function receiptEpoch(r) {
  if (!r || !r.date) return null;
  const d = r.date.match(/^(\d{2})\/(\d{2})\/(\d{2,4})$/);
  if (!d) return null;
  let y = +d[3]; if (y < 100) y += 2000;
  const t = (r.time || '00:00').split(':').map(Number);
  return Date.UTC(y, +d[2] - 1, +d[1], t[0] || 0, t[1] || 0, t[2] || 0) - 2 * 3600000;
}

let cadeia = Promise.resolve();
function ocr(buffer) {
  if (!tess) return Promise.resolve(null);
  const job = cadeia.then(async () => {
    const { data } = await tess.recognize(buffer, 'eng', { logger: () => {} });
    return data && data.text ? data.text : '';
  });
  cadeia = job.catch(() => {});
  return job;
}

const normNome = (s) =>
  String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim();
const nomesBatem = (a, b) => {
  const x = normNome(a), y = normNome(b);
  return !!x && !!y && (x === y || x.includes(y) || y.includes(x));
};

function resumo(r, estado) {
  return [
    '🧾 *COMPROVATIVO ANALISADO*', '',
    `📱 Operadora: ${r.operator}`,
    `🆔 ID: ${r.id}`,
    `💰 Valor: ${r.amount.toFixed(2)} MT`,
    `💸 Taxa: ${r.fee === null ? 'n/d' : `${r.fee.toFixed(2)} MT`}`,
    `📞 Número: ${r.number || 'n/d'}`,
    `👤 Destinatário: ${r.recipient || 'n/d'}`,
    `📅 Data: ${r.date || 'n/d'}`,
    `🕐 Hora: ${r.time || 'n/d'}`, '',
    `⏳ Estado: ${estado}`,
  ].join('\n');
}

// Última linha da mensagem que seja só um número de telemóvel = número que vai receber os megas
function numeroReceber(texto) {
  const linhas = String(texto).split('\n').map((l) => l.trim());
  for (let i = linhas.length - 1; i >= 0; i--) {
    const m = linhas[i].match(/^(?:\+?258)?(8[2-7]\d{7})$/);
    if (m) return m[1];
  }
  return null;
}

// Devolve true se a mensagem era um comprovativo (e já respondeu)
async function tratar(x, g, texto, fonte = 'texto') {
  const r = parseReceipt(texto);
  if (!r) return false;
  const id = r.id.toUpperCase();
  const mencoes = [x.sender];

  const dup = db.dados.comprovantes[id];
  if (dup) {
    const por = dup.por ? numDe(dup.por) : null;
    await x.resp(`⚠️ *TRANSAÇÃO DUPLICADA*\n\n🆔 ID: ${id}\nEste comprovativo já foi analisado em ${fmtDataHora(dup.ts)}${por ? ` (enviado por @${por})` : ''}.\n📌 Estado: ${dup.estado || 'pendente'}\n❌ Não será registado outra vez.`, por ? [x.sender, dup.por] : mencoes);
    return true;
  }

  const contas = [...g.contas.mpesa, ...g.contas.emola];
  const avisos = [];
  if (contas.length && r.number) {
    const conta = contas.find((c) => ultimos9(c.numero) === ultimos9(r.number));
    if (!conta) {
      await x.resp(`❌ *Comprovativo recusado*\n\n📛 O pagamento não foi feito para uma conta registada neste grupo.\n☎️ Número: ${r.number}${r.recipient ? `\n👤 Nome: ${r.recipient}` : ''}\n\n🔐 Só são aceites pagamentos para as contas do grupo (${'`.contas`'}).`, mencoes);
      return true;
    }
    if (r.recipient && !nomesBatem(conta.nome, r.recipient)) avisos.push(`O nome do destinatário (${r.recipient}) é diferente do registado (${conta.nome}).`);
  }
  if (r.direction === 'in') avisos.push('O comprovativo parece ser de dinheiro RECEBIDO, não enviado.');

  if (g.antiburlador) {
    const ep = receiptEpoch(r);
    if (ep && Date.now() - ep > 48 * 3600000) avisos.push('O comprovativo tem mais de 48h.');
    if (ep && ep - Date.now() > 10 * 60000) avisos.push('A data/hora do comprovativo está no futuro.');
    const precos = Object.values(g.precos);
    if (precos.length && !precos.some((p) => Math.abs(p.preco - r.amount) < 0.01)) avisos.push(`O valor ${r.amount.toFixed(2)} MT não corresponde a nenhum preço da tabela.`);
  }

  const receber = numeroReceber(texto);
  db.dados.comprovantes[id] = {
    codigo: id, tipo: r.operator, valor: r.amount, taxa: r.fee, numero: r.number, destinatario: r.recipient,
    data: r.date, hora: r.time, grupo: x.from, por: x.sender, msgId: x.m.key.id, estado: 'pendente',
    receber, ts: Date.now(), fonte,
  };
  db.marcar();

  let t = `${resumo(r, 'Pendente (analisado, ainda NÃO confirmado)')}\n`;
  if (receber) t += `\n📲 Número a receber: *${receber}*`;
  t += `\n\n👮 Um administrador confirma com: .compra ${id} [MB]\n(ou responde ao cliente com .compra 520)`;
  if (avisos.length) t += `\n\n🚨 *ATENÇÃO*\n${avisos.map((a) => `• ${a}`).join('\n')}`;
  await x.resp(t, mencoes);
  return true;
}

// Foto: só funciona se o tesseract.js estiver instalado
async function tratarImagem(x, g) {
  if (!tess) return false;
  let buf;
  try {
    const { downloadMediaMessage } = require('@whiskeysockets/baileys');
    buf = await downloadMediaMessage(x.m, 'buffer', {}, { logger: require('pino')({ level: 'silent' }), reuploadRequest: x.sock.updateMediaMessage });
  } catch { return false; }
  const texto = await ocr(buf).catch(() => null);
  if (!texto || !parseReceipt(texto)) return false;
  if (!g.foto && !x.ehDono && !(await x.eAdmin())) {
    if (await x.botEAdmin()) { try { await x.sock.sendMessage(x.from, { delete: x.m.key }); } catch { /* ignora */ } }
    await x.resp('🚫 Comprovativos em *foto* não são aceites neste grupo.\nEnvia o *texto do SMS* (copia e cola a mensagem do M-Pesa/e-Mola).', [x.sender]);
    return true;
  }
  return tratar(x, g, texto, 'foto');
}

module.exports = { parseReceipt, receiptEpoch, tratar, tratarImagem, ocrDisponivel, nomesBatem };
