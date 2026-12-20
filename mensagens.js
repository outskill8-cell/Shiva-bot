const { normalizeMessageContent, getContentType } = require('@whiskeysockets/baileys');
const cfg = require('../config');
const db = require('./db');
const { numDe, semPlano, semPlanoPrivado } = require('./utils');
const { obterMeta, limparMeta, ehAdminNoMeta } = require('./grupos');
const detector = require('./detector');
const personalidade = require('./personalidade');
const { executar } = require('./comandos');
const revelar = require('./revelar');

const RE_LINK_WA = /(chat\.whatsapp\.com\/[A-Za-z0-9]+|whatsapp\.com\/channel\/)/i;
const RE_LINK_TODOS = /(https?:\/\/|www\.|chat\.whatsapp\.com|whatsapp\.com\/channel)/i;
const SEM_PLANO_OK = ['id', 'meuid', 'status', 'ping', 'dono'];
const FLOOD_JANELA = 8000;
const FLOOD_MAX = 6;
const PALAVROES = ['puta', 'caralho', 'merda', 'foda-se', 'fodase', 'fdp', 'filho da puta', 'porra', 'cabrao', 'otario', 'idiota', 'cona', 'buceta', 'vai te foder'];

// Evita repetir avisos em loop
const ultimoAviso = new Map();
function podeAvisar(chave, ms) {
  const t = ultimoAviso.get(chave) || 0;
  if (Date.now() - t < ms) return false;
  ultimoAviso.set(chave, Date.now());
  return true;
}

const flood = new Map();
const cacheMsgs = new Map(); // para o antidelete

const semAcentos = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function temPalavrao(g, texto) {
  const t = ` ${semAcentos(texto).replace(/[^a-z0-9\- ]/g, ' ').replace(/\s+/g, ' ')} `;
  return [...PALAVROES, ...g.palavras].some((w) => t.includes(` ${semAcentos(w).trim()} `));
}

function candidatosDe(m) {
  const k = m.key;
  return [k.participant, k.participantAlt, k.participantPn, k.remoteJidAlt, m.participant, k.remoteJid]
    .filter(Boolean)
    .filter((j) => !String(j).endsWith('@g.us') && !String(j).endsWith('@broadcast'));
}

function eDonoId(j) {
  const n = numDe(j);
  return n === cfg.dono.codigoPais + cfg.dono.numero || n === cfg.dono.numero || cfg.donoIdsExtra.includes(n);
}

// Regista um aviso; ao chegar ao máximo, remove (se .autoremover estiver ativo)
async function avisar(x, g, motivo) {
  const key = numDe(x.sender);
  const w = g.avisos[key] || (g.avisos[key] = { n: 0, motivo: '' });
  w.n++; w.motivo = motivo; db.marcar();
  const max = g.maxavisos || 3;
  const m = [x.sender];
  if (w.n >= max) {
    if (g.autoremover) {
      try {
        await x.sock.groupParticipantsUpdate(x.from, [x.sender], 'remove');
        limparMeta(x.from);
        w.n = 0; db.marcar();
        return x.sock.sendMessage(x.from, { text: `🚫 @${key} atingiu ${max}/${max} avisos (${motivo}) e foi removido automaticamente.`, mentions: m });
      } catch { /* cai para o aviso */ }
    }
    return x.sock.sendMessage(x.from, { text: `🚨 @${key} atingiu o limite de avisos (${w.n}/${max}). Motivo: ${motivo}.${g.autoremover ? '' : '\nℹ️ Ativa .autoremover on para remover automaticamente.'}`, mentions: m });
  }
  return x.sock.sendMessage(x.from, { text: `⚠️ @${key} aviso ${w.n}/${max}\n📌 Motivo: ${motivo}`, mentions: m });
}

async function processar(sock, m) {
  const from = m.key.remoteJid;
  if (!from || from === 'status@broadcast' || m.key.fromMe || !m.message) return;
  const ts = Number(m.messageTimestamp || 0);
  if (ts && Date.now() / 1000 - ts > 120) return; // ignora mensagens antigas

  const conteudo = normalizeMessageContent(m.message);
  if (!conteudo) return;
  const tipo = getContentType(conteudo);
  const texto = (
    conteudo.conversation ||
    conteudo.extendedTextMessage?.text ||
    conteudo.imageMessage?.caption ||
    conteudo.videoMessage?.caption || ''
  ).trim();

  const ehGrupo = from.endsWith('@g.us');
  const candidatos = candidatosDe(m);
  const sender = m.key.participant || from;
  const ehDono = candidatos.some(eDonoId);
  const ehComando = texto.startsWith(cfg.prefixo) && texto.length > cfg.prefixo.length;

  let metaCache = null;
  const x = {
    sock, m, from, ehGrupo, sender, candidatos, conteudo, tipo, texto, ehDono, eDonoId,
    nome: m.pushName || numDe(sender),
    args: [], cmd: '',
    resp: (t, mentions = []) => sock.sendMessage(from, { text: t, mentions }, { quoted: m }),
    meta: async () => (metaCache = metaCache || (await obterMeta(sock, from))),
    eAdmin: async () => { try { return ehAdminNoMeta(await x.meta(), candidatos); } catch { return false; } },
    botEAdmin: async () => {
      try { return ehAdminNoMeta(await x.meta(), [sock.user?.id, sock.user?.lid].filter(Boolean)); } catch { return false; }
    },
  };

  if (ehComando) {
    const partes = texto.slice(cfg.prefixo.length).trim().split(/\s+/);
    x.cmd = partes.shift().toLowerCase();
    x.args = partes;
  }

  // ---------- Conversa privada ----------
  if (!ehGrupo) {
    await revelar.guardar(sock, m, conteudo);
    if (!ehComando) return;
    if (ehDono) return executar(x);
    if (podeAvisar(`pv:${from}`, 3600000)) await sock.sendMessage(from, { text: semPlanoPrivado() });
    return;
  }

  // ---------- Grupo banido pelo dono ----------
  if ((db.dados.global.gruposBanidos || {})[from] && !(ehDono && ehComando)) return;

  // Guarda mídias de visualização única (para o .revelar) ANTES de qualquer verificação de plano
  // ou proteção, para o dono também poder revelar em grupos sem plano.
  await revelar.guardar(sock, m, conteudo);

  // ---------- Grupo sem plano ----------
  const g = db.grupo(from);
  if (!db.temPlano(g)) {
    if (ehComando) {
      if (ehDono || SEM_PLANO_OK.includes(x.cmd)) return executar(x);
      if (podeAvisar(`gp:${from}`, 300000)) await sock.sendMessage(from, { text: semPlano(g) }, { quoted: m });
    }
    return;
  }

  // ---------- Grupo com plano ativo ----------
  const numSender = numDe(sender);

  // Antidelete: guarda as últimas mensagens e reenvia as que forem apagadas
  if (g.antidelete) {
    const pm = conteudo.protocolMessage;
    if (pm && (pm.type === 0 || pm.type === 'REVOKE') && pm.key?.id) {
      const orig = cacheMsgs.get(pm.key.id);
      if (orig && numDe(orig.key.participant) === numSender && !eDonoId(sender)) {
        await sock.sendMessage(from, { text: `🗑️ @${numSender} apagou esta mensagem:`, mentions: [sender] });
        await sock.sendMessage(from, { forward: orig }).catch(() => {});
      }
      return;
    }
    if (tipo !== 'protocolMessage' && m.key.id) {
      cacheMsgs.set(m.key.id, m);
      if (cacheMsgs.size > 400) cacheMsgs.delete(cacheMsgs.keys().next().value);
    }
  }

  g.msgs[numSender] = (g.msgs[numSender] || 0) + 1;
  db.marcar();

  // ----- Proteções -----
  if (!ehDono) {
    const raw = m.message;
    const viewOnce = revelar.ehUnica(raw);
    const silenciado = candidatos.some((c) => g.silenciados[numDe(c)]);

    let floodou = false;
    if (g.antiflood) {
      const k = `${from}|${numSender}`;
      const agora = Date.now();
      const arr = (flood.get(k) || []).filter((t) => agora - t < FLOOD_JANELA);
      arr.push(agora);
      flood.set(k, arr);
      if (arr.length > FLOOD_MAX) { flood.set(k, []); floodou = true; }
    }

    let motivo = null;
    let imediato = false;
    if (silenciado) motivo = 'silenciado';
    else if (floodou) motivo = 'flood (muitas mensagens seguidas)';
    else if (g.antilinkhard && RE_LINK_TODOS.test(texto)) motivo = 'envio de link';
    else if (g.antilink !== 'off' && (g.antilink === 'todos' ? RE_LINK_TODOS : RE_LINK_WA).test(texto)) { motivo = 'envio de link'; imediato = cfg.antilinkRemover; }
    else if (g.antiviewonce && viewOnce) motivo = 'mídia de visualização única';
    else if (g.antifoto && tipo === 'imageMessage') motivo = 'envio de foto';
    else if (g.antivideo && tipo === 'videoMessage') motivo = 'envio de vídeo';
    else if (g.antiaudio && tipo === 'audioMessage') motivo = 'envio de áudio';
    else if (g.antisticker && tipo === 'stickerMessage') motivo = 'envio de sticker';
    else if (g.antidocumento && (tipo === 'documentMessage' || tipo === 'documentWithCaptionMessage')) motivo = 'envio de documento';
    else if (g.antipalavrao && texto && temPalavrao(g, texto)) motivo = 'palavrão';
    else if (g.antistatus && (raw.groupStatusMentionMessage || conteudo.groupStatusMentionMessage || tipo === 'groupStatusMentionMessage' || /\bwa\.me\//i.test(texto))) motivo = 'menção de status';

    if (motivo && !(await x.eAdmin()) && (await x.botEAdmin())) {
      try { await sock.sendMessage(from, { delete: m.key }); } catch { /* ignora */ }
      if (motivo === 'silenciado') return;
      if (imediato) {
        try { await sock.groupParticipantsUpdate(from, [sender], 'remove'); limparMeta(from); } catch { /* ignora */ }
        await sock.sendMessage(from, { text: `🚫 @${numSender} enviou *link* e foi removido.`, mentions: [sender] });
      } else {
        await avisar(x, g, motivo);
      }
      return;
    }
  }

  // ----- Detector de comprovativos -----
  if (g.detector) {
    if (texto && (await detector.tratar(x, g, texto, 'texto'))) return;
    if (tipo === 'imageMessage' && (await detector.tratarImagem(x, g))) return;
  }

  // ----- Nano comandos (respostas automáticas) -----
  if (!ehComando && texto && g.nano && g.gatilhos.length) {
    const t = texto.toLowerCase().trim();
    const hit = g.gatilhos.find((q) =>
      (q.tipo === 'exato' && t === q.gatilho) ||
      (q.tipo === 'comeca' && t.startsWith(q.gatilho)) ||
      (q.tipo === 'termina' && t.endsWith(q.gatilho)));
    if (hit && podeAvisar(`nano:${from}:${hit.gatilho}`, 3000)) {
      await sock.sendMessage(from, { text: hit.resposta }, { quoted: m });
    }
  }

  // ----- Saudação automática -----
  if (!ehComando && g.saudacao && texto && texto.length <= 25) {
    const s = semAcentos(texto).replace(/[^a-z ]/g, '').trim();
    const resp = /^bom dia\b/.test(s) ? '☀️ Bom dia' : /^boa tarde\b/.test(s) ? '🌤️ Boa tarde' : /^boa noite\b/.test(s) ? '🌙 Boa noite' : null;
    if (resp && podeAvisar(`sd:${from}:${numSender}`, 6 * 3600000)) {
      await sock.sendMessage(from, { text: `${resp} @${numSender}!`, mentions: [sender] }, { quoted: m });
    }
  }

  // ----- Personalidade (reações com falas próprias) -----
  if (!ehComando) await personalidade.reagir(x, g).catch(() => {});

  if (ehComando) await executar(x);
}

// ---------- Eventos de grupo ----------
async function eventosGrupo(sock, u) {
  const id = u.id;
  const lista = (u.participants || []).map((p) => (typeof p === 'string' ? { id: p } : p));
  limparMeta(id);
  const g = db.grupo(id);

  const botNums = [sock.user?.id, sock.user?.lid].filter(Boolean).map(numDe);
  const idsP = (p) => [p.id, p.phoneNumber, p.lid].filter(Boolean).map(numDe);
  const incluiBot = lista.some((p) => idsP(p).some((n) => botNums.includes(n)));

  // O próprio bot foi adicionado a um grupo
  if (u.action === 'add' && incluiBot) {
    if (!db.temPlano(g)) await sock.sendMessage(id, { text: semPlano(g) });
    return;
  }
  if (!db.temPlano(g) || (db.dados.global.gruposBanidos || {})[id]) return;

  let nomeGrupo = g.nome;
  if (g.bemvindo || g.saidas) { try { nomeGrupo = (await obterMeta(sock, id)).subject; } catch { /* ignora */ } }
  const preencher = (base, p) => base.split('@user').join(`@${numDe(p.id)}`).split('@grupo').join(nomeGrupo || 'grupo').split('{grupo}').join(nomeGrupo || 'grupo');

  if (u.action === 'remove') {
    if (!g.saidas || incluiBot) return;
    for (const p of lista) {
      await sock.sendMessage(id, { text: preencher(g.textoSaida || '🚪 @user saiu do grupo *@grupo*. Até logo!', p), mentions: [p.id] });
    }
    return;
  }
  if (u.action !== 'add') return;

  for (const p of lista) {
    const ids = idsP(p);
    const dono = ids.some(eDonoId);

    // Banido anteriormente -> remove
    if (!dono && ids.some((n) => g.banidos[n])) {
      try {
        await sock.groupParticipantsUpdate(id, [p.id], 'remove');
        await sock.sendMessage(id, { text: `🔨 @${numDe(p.id)} está *banido* deste grupo e foi removido automaticamente.`, mentions: [p.id] });
      } catch { /* ignora */ }
      continue;
    }

    // Antifake: só prefixos de países permitidos
    if (g.antifake && !dono) {
      const pn = [p.phoneNumber, p.id].filter(Boolean).find((j) => String(j).endsWith('@s.whatsapp.net'));
      const num = pn ? numDe(pn) : null;
      if (num && !cfg.antifakePrefixos.some((pre) => num.startsWith(pre))) {
        try {
          await sock.groupParticipantsUpdate(id, [p.id], 'remove');
          await sock.sendMessage(id, { text: `🚫 *ANTIFAKE*: +${num} foi removido (prefixo de país não permitido).` });
        } catch { /* ignora */ }
        continue;
      }
    }

    // Anticoncorrência: remove concorrentes da base quando entram
    if (g.anticoncorrencia && !dono && ids.some((n) => db.dados.concorrentes[n])) {
      await sock.sendMessage(id, {
        text: `🚫 *Concorrente detetado* 🚫\n\nO número @${numDe(p.id)} está na nossa lista de concorrentes e será removido.`,
        mentions: [p.id],
      });
      await sock.groupParticipantsUpdate(id, [p.id], 'remove').catch((e) => console.log('Falha ao remover concorrente:', e.message));
      continue;
    }

    if (g.bemvindo) {
      const t = preencher(g.textoBemvindo || '👋 Bem-vindo(a) @user ao grupo *@grupo*!\n\nEsperamos que aproveites 🚀', p);
      let foto = null;
      try { foto = await sock.profilePictureUrl(p.id, 'image'); } catch { /* sem foto */ }
      if (foto) await sock.sendMessage(id, { image: { url: foto }, caption: t, mentions: [p.id] });
      else await sock.sendMessage(id, { text: t, mentions: [p.id] });
    }
  }
}

module.exports = { processar, eventosGrupo };
