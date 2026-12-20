'use strict';
// .revelar  -> revela foto / vídeo / áudio de "visualização única" (no grupo ou no privado)
// .entrar   -> o bot entra num grupo através do link de convite
const { downloadMediaMessage, normalizeMessageContent } = require('@whiskeysockets/baileys');
const pino = require('pino');
const cfg = require('../config');
const db = require('./db');
const { fmtData, espera } = require('./utils');

const P = cfg.prefixo;
const LOG = pino({ level: 'silent' });

// ---------- Cache das mídias de visualização única ----------
// O bot descarrega a mídia ASSIM QUE ELA CHEGA (antes de qualquer proteção a apagar),
// por isso o .revelar funciona mesmo que a mensagem já tenha sido apagada.
const cache = new Map();            // id da mensagem -> { buf, tipo, mimetype, caption, ptt, ts }
const pendentes = new Map();        // id da mensagem -> Promise (download ainda a decorrer)
const MAX_ITENS = 50;
const MAX_TAM = 40 * 1024 * 1024;   // ignora mídias acima de 40 MB
const VALIDADE = 60 * 60 * 1000;    // 1 hora

const TIPOS = ['imageMessage', 'videoMessage', 'audioMessage'];
const ENV_UNICA = ['viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension'];
const ENVOLTORIOS = [...ENV_UNICA, 'ephemeralMessage', 'documentWithCaptionMessage', 'editedMessage'];

// Descobre se a mensagem é de "visualização única".
// O WhatsApp marca isto de formas diferentes conforme a versão: ora no envoltório
// (viewOnceMessage / V2 / V2Extension), ora na própria mídia (viewOnce: true).
// Por isso olhamos para os dois, e também para envoltórios dentro de envoltórios.
function ehUnica(raw) {
  let cur = raw;
  for (let i = 0; i < 6 && cur; i++) {
    if (ENV_UNICA.some((k) => cur[k])) return true;
    const k = ENVOLTORIOS.find((n) => cur[n]?.message);
    if (!k) break;
    cur = cur[k].message;
  }
  return !!cur && TIPOS.some((t) => cur[t]?.viewOnce);
}

function infoMidia(conteudo) {
  if (!conteudo) return null;
  const tipo = TIPOS.find((t) => conteudo[t]);
  if (!tipo) return null;
  return { tipo, mid: conteudo[tipo] };
}

const baixar = (msg, sock) => Promise.race([
  downloadMediaMessage(msg, 'buffer', {}, { logger: LOG, reuploadRequest: sock.updateMediaMessage }),
  new Promise((_, rej) => setTimeout(() => rej(new Error('tempo esgotado')), 25000)),
]);

// Tenta 2 vezes (falhas de rede / CDN são comuns no telemóvel)
async function baixarSeguro(msg, sock) {
  try {
    return await baixar(msg, sock);
  } catch (e1) {
    await espera(1500);
    return await baixar(msg, sock);
  }
}

function limparVelhos() {
  const agora = Date.now();
  for (const [k, v] of cache) if (agora - v.ts > VALIDADE) cache.delete(k);
}

// Devolve a mídia guardada; se ainda estiver a ser descarregada, espera por ela.
async function obter(id) {
  limparVelhos();
  if (cache.has(id)) return cache.get(id);
  if (pendentes.has(id)) { try { await pendentes.get(id); } catch { /* ignora */ } }
  return cache.get(id) || null;
}

// Chamado em mensagens.js para cada mensagem recebida
async function guardar(sock, m, conteudo) {
  const id = m.key?.id;
  if (!id || cache.has(id) || pendentes.has(id)) return;
  const i = infoMidia(conteudo);
  if (!i || !ehUnica(m.message)) return;
  if (Number(i.mid.fileLength || 0) > MAX_TAM) return;

  const tarefa = (async () => {
    try {
      const buf = await baixarSeguro({ key: m.key, message: { [i.tipo]: i.mid } }, sock);
      cache.set(id, {
        buf, tipo: i.tipo, mimetype: i.mid.mimetype, caption: i.mid.caption || '', ptt: !!i.mid.ptt, ts: Date.now(),
      });
      while (cache.size > MAX_ITENS) cache.delete(cache.keys().next().value);
      console.log(`👁️ Revelar: mídia de visualização única guardada (${i.tipo}, ${Math.round(buf.length / 1024)} KB).`);
    } catch (e) {
      console.log('Revelar: não consegui guardar a mídia de visualização única:', e.message);
    }
  })();
  pendentes.set(id, tarefa);
  try { await tarefa; } finally { pendentes.delete(id); }
}

function montarEnvio(it) {
  const legenda = `👁️ *Revelado*${it.caption ? `\n\n${it.caption}` : ''}`;
  if (it.tipo === 'imageMessage') return { image: it.buf, caption: legenda };
  if (it.tipo === 'videoMessage') return { video: it.buf, caption: legenda, mimetype: it.mimetype || 'video/mp4' };
  return { audio: it.buf, mimetype: it.mimetype || 'audio/ogg; codecs=opus', ptt: it.ptt };
}

// ---------- Erros ao entrar num grupo ----------
function erroLink(e) {
  const t = `${e?.message || ''} ${e?.output?.statusCode || ''} ${JSON.stringify(e?.data || '')}`.toLowerCase();
  if (/gone|410|revoked|expired/.test(t)) return '❌ Esse link *expirou ou foi revogado*. Pede um link novo ao admin do grupo.';
  if (/conflict|409/.test(t)) return 'ℹ️ Eu *já estou* nesse grupo.';
  if (/forbidden|403/.test(t)) return '🚫 Não posso entrar: fui *removido* desse grupo antes (ou o número está bloqueado nele).';
  if (/resource-limit|full|507|406/.test(t)) return '🚫 Esse grupo está *cheio* (ou não aceita mais membros).';
  if (/not-found|404|bad-request|400|invalid/.test(t)) return '❌ Link *inválido*. Confirma se copiaste o link completo.';
  if (/not-authorized|401/.test(t)) return '⏳ Esse grupo exige *aprovação de admin*. O pedido pode ter sido enviado; pede ao admin para me aprovar.';
  return `⚠️ Não consegui entrar: ${e?.message || 'erro desconhecido'}`;
}

module.exports = function (H) {
  const { cmd, darPlano } = H;

  // ================= .revelar =================
  // Responde a uma foto/vídeo/áudio de visualização única com:
  //   .revelar       -> o bot mostra a mídia no próprio chat
  //   .revelar pv    -> o bot envia a mídia no PRIVADO de quem usou o comando
  cmd(['revelar', 'rvo', 'revelarpv', 'rvopv'], {}, async (x) => {
    if (x.ehGrupo && !x.ehDono && !(await x.eAdmin())) {
      return x.resp('❌ Só administradores do grupo podem usar o comando de revelar.');
    }
    const uso = `👁️ *Revelar mídia*\n\nResponde a uma foto, vídeo ou áudio de visualização única com:\n• *${P}revelar* — mostra aqui\n• *${P}revelar pv* — envia no teu privado`;
    // O contextInfo pode vir em qualquer tipo de mensagem (texto, imagem com legenda, etc.)
    const ci = Object.values(x.conteudo || {}).map((v) => v && typeof v === 'object' ? v.contextInfo : null).find((c) => c && c.stanzaId) || {};
    const id = ci.stanzaId;
    if (!id) return x.resp(uso);

    const pv = /pv$/.test(x.cmd) || /^(pv|priv|privado|dm)$/i.test(x.args[0] || '');

    // 1) mídia já guardada quando chegou; 2) tenta descarregar a partir da mensagem respondida
    let it = await obter(id);
    if (!it) {
      const q = normalizeMessageContent(ci.quotedMessage);
      const i = infoMidia(q);
      if (!i) return x.resp(`❌ Isso não é foto, vídeo ou áudio de visualização única (ou eu não a recebi a tempo).\n\n${uso}`);
      try {
        const buf = await baixarSeguro({ key: { remoteJid: x.from, id, participant: ci.participant }, message: { [i.tipo]: i.mid } }, x.sock);
        it = { buf, tipo: i.tipo, mimetype: i.mid.mimetype, caption: i.mid.caption || '', ptt: !!i.mid.ptt, ts: Date.now() };
      } catch (e) {
        console.log('Revelar: falha ao abrir a mídia respondida:', e.message);
        return x.resp('⚠️ Não consegui abrir essa mídia. Ela já pode ter expirado no WhatsApp ou foi enviada antes de eu estar ligado neste chat. Funciona nas mídias que chegam *depois* do bot estar ligado.');
      }
    }

    // Destinos possíveis (no privado tenta primeiro o número normal, depois os outros IDs)
    const envio = montarEnvio(it);
    let destinos = [x.from];
    if (pv && x.ehGrupo) {
      const pn = x.candidatos.filter((j) => String(j).endsWith('@s.whatsapp.net'));
      destinos = [...new Set([...pn, ...x.candidatos, x.sender])].filter((j) => j && !String(j).endsWith('@g.us'));
    }

    let enviado = false;
    let ultimoErro = null;
    for (const d of destinos) {
      try {
        await x.sock.sendMessage(d, envio, d === x.from ? { quoted: x.m } : {});
        enviado = true;
        break;
      } catch (e) {
        ultimoErro = e;
      }
    }
    if (!enviado) {
      console.log('Erro ao revelar:', ultimoErro?.message);
      return x.resp(pv
        ? '⚠️ Não consegui enviar no teu privado. Manda uma mensagem ao bot no privado primeiro e tenta de novo.'
        : '⚠️ Não consegui enviar a mídia revelada.');
    }
    if (pv && x.ehGrupo) await x.resp('📩 Enviei a mídia no teu *privado*.');
  });

  // ================= .entrar =================
  // `.entrar https://chat.whatsapp.com/XXXX`            -> entra no grupo
  // `.entrar https://chat.whatsapp.com/XXXX 30`         -> entra e já ativa 30 dias de plano
  // Também funciona a responder a uma mensagem que contenha o link.
  cmd(['entrar', 'join', 'entrarlink'], { dono: true }, async (x) => {
    const ci = x.conteudo?.extendedTextMessage?.contextInfo || {};
    const q = ci.quotedMessage ? normalizeMessageContent(ci.quotedMessage) : null;
    const fonte = [x.texto, q?.conversation, q?.extendedTextMessage?.text, q?.imageMessage?.caption, q?.videoMessage?.caption]
      .filter(Boolean).join('\n');
    const m = fonte.match(/chat\.whatsapp\.com\/([A-Za-z0-9_-]{10,})/i);
    if (!m) {
      return x.resp(`❌ Envia o link do grupo.\n\nExemplo:\n${P}entrar https://chat.whatsapp.com/XXXXXXXXXXXXXXXXXXXXXX\n\nPara já ativar plano: ${P}entrar [link] 30\n(também podes responder a uma mensagem que tenha o link)`);
    }
    const code = m[1];
    const diasArg = x.args.find((a) => /^\d{1,3}$/.test(a));
    const dias = diasArg ? Math.min(365, Number(diasArg)) : 0;

    let info = null;
    try { info = await x.sock.groupGetInviteInfo(code); } catch (e) { return x.resp(erroLink(e)); }

    let jid;
    try {
      jid = await x.sock.groupAcceptInvite(code);
    } catch (e) {
      return x.resp(erroLink(e));
    }
    const nome = info?.subject || 'o grupo';

    if (!jid) {
      return x.resp(`⏳ Pedi para entrar em *${nome}*, mas o grupo exige *aprovação de um admin*. Assim que aprovarem, eu entro.`);
    }

    if (info?.subject) { const g0 = db.grupo(jid); g0.nome = info.subject; db.marcar(); }

    let extra = `\n\n📌 Torna-me *administrador* para eu poder proteger o grupo.`;
    if (dias > 0 && darPlano) {
      const exp = darPlano(jid, dias);
      extra = `\n\n✅ Plano ativo por *${dias} dia(s)* (até ${fmtData(exp)}).\n📌 Torna-me *administrador* para eu poder proteger o grupo.`;
      try { await x.sock.sendMessage(jid, { text: `🔱 *${cfg.nomeBot}* chegou ao grupo!\n\nPlano ativo por ${dias} dia(s). Usa *${P}menu* para ver os comandos.` }); } catch { /* ignora */ }
    } else {
      extra += `\n💳 Para ativar plano: ${P}alugar 30 ${jid}`;
    }
    return x.resp(`✅ Entrei no grupo *${nome}*${info?.size ? ` (${info.size} membros)` : ''}!${extra}`);
  });
};

module.exports.guardar = guardar;
module.exports.ehUnica = ehUnica;
