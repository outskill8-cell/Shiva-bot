'use strict';
// Comandos portados do NEXBOT LABS 8: membros, grupo, mensagens e proteções.
const cfg = require('../config');
const db = require('./db');
const { numDe, fmtData, fmtDataHora } = require('./utils');
const { limparMeta, idsDe } = require('./grupos');
const detector = require('./detector');
const { voz } = require('./personalidade');

const P = cfg.prefixo;
const tag = (j) => '@' + numDe(j);

module.exports = function (H) {
  const { cmd, C, onoff, alvos, restante } = H;

  // ---------- Auxiliares ----------
  const botNums = (x) => [x.sock.user?.id, x.sock.user?.lid].filter(Boolean).map(numDe);

  async function alvoMembro(x) {
    const jid = alvos(x)[0];
    if (!jid) return null;
    const meta = await x.meta();
    const n = numDe(jid);
    const part = meta.participants.find((p) => idsDe(p).includes(n)) || null;
    return { jid: part ? part.id : jid, part, noGrupo: !!part, ids: part ? idsDe(part) : [n] };
  }
  const precisaAlvo = (x) => x.resp(`❗ Marca o membro, responde à mensagem dele ou escreve o número.\nExemplo: ${P}${x.cmd} @membro`);
  const protegido = (x, a) => {
    if (a.ids.some((n) => botNums(x).includes(n))) return 'o próprio bot';
    if (a.ids.some((n) => x.eDonoId(n))) return 'um dos donos do bot';
    return null;
  };
  const proteger = (x, prot) => { if (prot !== 'um dos donos do bot') return ''; const f = voz(x, 'proteger'); return f ? `\n${f}` : ''; };
  const okStatus = (r) => !r || !r[0] || String(r[0].status) === '200';

  // ================= MEMBROS =================
  cmd('ban', { grupo: true, admin: true, botAdmin: true }, async (x) => {
    const a = await alvoMembro(x);
    if (!a) return precisaAlvo(x);
    const prot = protegido(x, a);
    if (prot) return x.resp(`🚫 Não posso banir ${prot}.${proteger(x, prot)}`);
    const motivo = x.args.filter((t) => !t.startsWith('@') && !/^\+?\d{9,}$/.test(t)).join(' ') || 'sem motivo';
    const g = db.grupo(x.from);
    for (const n of new Set(a.ids)) g.banidos[n] = { motivo, ts: Date.now(), por: numDe(x.sender) };
    db.marcar();
    let removido = false;
    if (a.noGrupo) {
      try { removido = okStatus(await x.sock.groupParticipantsUpdate(x.from, [a.jid], 'remove')); } catch { /* ignora */ }
      limparMeta(x.from);
    }
    return x.resp(`🔨 ${tag(a.jid)} foi *banido*${removido ? ' e removido do grupo' : a.noGrupo ? ' (registado, mas não consegui removê-lo)' : ' (registado; será removido se voltar a entrar)'}.\n📌 Motivo: ${motivo}`, [a.jid]);
  });

  cmd(['kick', 'remover'], { grupo: true, admin: true, botAdmin: true }, async (x) => {
    const a = await alvoMembro(x);
    if (!a) return precisaAlvo(x);
    const prot = protegido(x, a);
    if (prot) return x.resp(`🚫 Não posso remover ${prot}.${proteger(x, prot)}`);
    if (!a.noGrupo) return x.resp('❌ Esse número não está no grupo.');
    const r = await x.sock.groupParticipantsUpdate(x.from, [a.jid], 'remove');
    limparMeta(x.from);
    return x.resp(okStatus(r) ? `👢 ${tag(a.jid)} foi removido do grupo.` : '⚠️ Não consegui remover (talvez seja o criador do grupo).', [a.jid]);
  });

  cmd('unban', { grupo: true, admin: true }, async (x) => {
    const g = db.grupo(x.from);
    const ids = alvos(x).map(numDe);
    for (const t of x.args) { const d = t.replace(/\D/g, ''); if (d.length >= 9) ids.push(d.length === 9 ? '258' + d : d); }
    let n = 0;
    for (const i of new Set(ids)) if (g.banidos[i]) { delete g.banidos[i]; n++; }
    db.marcar();
    return x.resp(n ? '✅ Membro *desbanido*.' : 'ℹ️ Esse membro não estava banido neste grupo.');
  });

  cmd(['banlist', 'bans'], { grupo: true, admin: true }, (x) => {
    const l = Object.entries(db.grupo(x.from).banidos);
    return x.resp(`🔨 *MEMBROS BANIDOS NESTE GRUPO* (${l.length})\n${l.length ? l.slice(0, 60).map(([n, b]) => `• +${n} — ${b.motivo} (${fmtData(b.ts)})`).join('\n') : '— nenhum —'}`);
  });

  cmd('add', { grupo: true, admin: true, botAdmin: true }, async (x) => {
    let num = String(x.args[0] || '').replace(/\D/g, '');
    if (/^8[2-7]\d{7}$/.test(num)) num = '258' + num;
    if (!/^\d{11,15}$/.test(num)) return x.resp(`❗ Uso: ${P}add [número]\nExemplo: ${P}add 258841234567`);
    const g = db.grupo(x.from);
    if (g.banidos[num]) return x.resp(`🚫 Este número está *banido* neste grupo. Usa ${P}unban primeiro.`);
    const jid = `${num}@s.whatsapp.net`;
    let r;
    try { r = await x.sock.groupParticipantsUpdate(x.from, [jid], 'add'); } catch { return x.resp('⚠️ O WhatsApp recusou a operação.'); }
    const st = String((r && r[0] && r[0].status) || '');
    if (st === '200') return x.resp(`✅ +${num} adicionado ao grupo.`);
    if (st === '409') return x.resp('ℹ️ Esse número já está no grupo.');
    if (['403', '408', '401'].includes(st)) {
      try {
        const code = await x.sock.groupInviteCode(x.from);
        await x.sock.sendMessage(jid, { text: `👋 Foste convidado(a) para um grupo.\nEntra por aqui: https://chat.whatsapp.com/${code}` });
        return x.resp(`📨 +${num} tem a privacidade restrita. Enviei o *convite por mensagem privada*.`);
      } catch { return x.resp(`⚠️ Não foi possível adicionar +${num} (privacidade/convite recusado).`); }
    }
    if (st === '404') return x.resp('❌ Esse número não tem WhatsApp.');
    return x.resp(`⚠️ Não foi possível adicionar (código ${st || 'desconhecido'}).`);
  });

  C.rebaixar = C.demote;
  C.promote = C.promover;

  cmd('mute', { grupo: true, admin: true }, async (x) => {
    const a = await alvoMembro(x);
    if (!a) return precisaAlvo(x);
    const prot = protegido(x, a);
    if (prot) return x.resp(`🚫 Não posso silenciar ${prot}.${proteger(x, prot)}`);
    if (a.part && a.part.admin) return x.resp('🚫 Não é possível silenciar administradores.');
    const g = db.grupo(x.from);
    for (const n of a.ids) g.silenciados[n] = Date.now();
    db.marcar();
    return x.resp(`🔇 ${tag(a.jid)} foi *silenciado*.\nℹ️ O WhatsApp não tem silêncio individual: o bot apaga as mensagens dele${await x.botEAdmin() ? '.' : ' (mas precisa de ser administrador).'}`, [a.jid]);
  });

  cmd('unmute', { grupo: true, admin: true }, async (x) => {
    const a = await alvoMembro(x);
    if (!a) return precisaAlvo(x);
    const g = db.grupo(x.from);
    let n = 0;
    for (const i of a.ids) if (g.silenciados[i]) { delete g.silenciados[i]; n++; }
    db.marcar();
    return x.resp(n ? `🔊 ${tag(a.jid)} já pode falar novamente.` : 'ℹ️ Esse membro não estava silenciado.', [a.jid]);
  });

  cmd(['panico', 'panic'], { grupo: true, admin: true, botAdmin: true }, async (x) => {
    const g = db.grupo(x.from);
    const v = onoff(x.args[0]);
    if (v === null) return x.resp(`🚨 Modo pânico: *${g.panico ? 'ATIVO' : 'desligado'}*\nUso: ${P}panico on/off`);
    const nomes = ['antilinkhard', 'antiflood', 'antifake'];
    if (v) {
      if (g.panico) return x.resp('🚨 O modo pânico já está ativo.');
      const meta = await x.meta();
      g.panicoPrev = { announce: !!meta.announce };
      for (const n of nomes) { g.panicoPrev[n] = g[n]; g[n] = true; }
      g.panico = true; db.marcar();
      await x.sock.groupSettingUpdate(x.from, 'announcement');
      limparMeta(x.from);
      return x.resp('🚨 *MODO PÂNICO ATIVADO*\n\n🔒 Grupo fechado (só admins falam)\n🛡️ antilinkhard, antiflood e antifake ligados\n\nPara terminar: .panico off');
    }
    if (!g.panico) return x.resp('ℹ️ O modo pânico não estava ativo.');
    const prev = g.panicoPrev || {};
    for (const n of nomes) g[n] = !!prev[n];
    g.panico = false; db.marcar();
    if (!prev.announce) await x.sock.groupSettingUpdate(x.from, 'not_announcement');
    limparMeta(x.from);
    return x.resp('✅ *Modo pânico desligado.* As proteções e o estado do grupo voltaram ao que estavam antes.');
  });

  cmd(['admins', 'adms'], { grupo: true }, async (x) => {
    const meta = await x.meta();
    const a = meta.participants.filter((p) => p.admin);
    return x.resp(`👑 *ADMINISTRADORES* (${a.length})\n\n${a.map((p, i) => `${i + 1}. ${tag(p.id)}${p.admin === 'superadmin' ? ' 👑 criador' : ''}`).join('\n')}`, a.map((p) => p.id));
  });

  cmd(['membros', 'members'], { grupo: true }, async (x) => {
    const meta = await x.meta();
    const ps = meta.participants;
    const l = ps.slice(0, 150);
    return x.resp(`👥 *MEMBROS*: ${ps.length}\n👑 Admins: ${ps.filter((p) => p.admin).length}\n\n${l.map((p, i) => `${i + 1}. ${tag(p.id)}`).join('\n')}${ps.length > l.length ? `\n… e mais ${ps.length - l.length}` : ''}`, l.map((p) => p.id));
  });

  cmd('rank', { grupo: true }, (x) => {
    const g = db.grupo(x.from);
    const med = ['🥇', '🥈', '🥉'];
    const act = Object.entries(g.msgs).sort((a, b) => b[1] - a[1]).slice(0, 10);
    const buy = Object.values(g.vendas.clientes).filter((d) => d.Megas > 0).sort((a, b) => b.Megas - a.Megas).slice(0, 10);
    const linha = (i, quem, v) => `${med[i] || `${i + 1}.`} @${quem} — ${v}`;
    const mentions = [...act.map(([k]) => `${k}@s.whatsapp.net`), ...buy.map((b) => b.jid).filter(Boolean)];
    return x.resp(['🏆 *RANKING DO GRUPO*', '', '💬 *Mais ativos*',
      ...(act.length ? act.map(([k, v], i) => linha(i, k, `${v} msgs`)) : ['— sem dados —']), '', '🛒 *Maiores compradores*',
      ...(buy.length ? buy.map((b, i) => linha(i, b.jid ? numDe(b.jid) : '?', `${(b.Megas / 1024).toFixed(2)}GB`)) : ['— sem dados —'])].join('\n'), mentions);
  });

  cmd('avisos', { grupo: true, admin: true }, async (x) => {
    const g = db.grupo(x.from);
    const a = await alvoMembro(x);
    if (!a) {
      const l = Object.entries(g.avisos).filter(([, v]) => v.n > 0).sort((p, q) => q[1].n - p[1].n).slice(0, 20);
      return x.resp(`⚠️ *AVISOS* (máx. ${g.maxavisos})\n\n${l.length ? l.map(([k, v]) => `• @${k}: ${v.n}`).join('\n') : '— ninguém tem avisos —'}`, l.map(([k]) => `${k}@s.whatsapp.net`));
    }
    if (x.args.some((t) => /^(reset|limpar|zerar)$/i.test(t))) {
      for (const n of a.ids) delete g.avisos[n];
      db.marcar();
      return x.resp(`✅ Avisos de ${tag(a.jid)} zerados.`, [a.jid]);
    }
    const w = g.avisos[a.ids.find((n) => g.avisos[n])];
    return x.resp(`⚠️ ${tag(a.jid)}: ${w ? w.n : 0}/${g.maxavisos} avisos${w && w.motivo ? `\nÚltimo motivo: ${w.motivo}` : ''}\n\nPara zerar: ${P}avisos @user reset`, [a.jid]);
  });

  // ================= GRUPO =================
  cmd('abrir', { grupo: true, admin: true, botAdmin: true }, async (x) => {
    await x.sock.groupSettingUpdate(x.from, 'not_announcement'); limparMeta(x.from);
    return x.resp('🔓 *Grupo aberto!* Todos podem enviar mensagens.');
  });
  cmd('fechar', { grupo: true, admin: true, botAdmin: true }, async (x) => {
    await x.sock.groupSettingUpdate(x.from, 'announcement'); limparMeta(x.from);
    return x.resp('🔒 *Grupo fechado!* Só os administradores podem enviar mensagens.');
  });

  const horario = (lado, rotulo) => (x) => {
    const g = db.grupo(x.from);
    const a = (x.args[0] || '').toLowerCase();
    if (['off', 'cancelar'].includes(a)) {
      if (g.alarme) { delete g.alarme[lado]; if (!g.alarme.abrir && !g.alarme.fechar) g.alarme = null; }
      db.marcar();
      return x.resp(`🗑️ Agendamento de ${rotulo} cancelado.`);
    }
    if (!/^([01]?\d|2[0-3]):[0-5]\d$/.test(a)) {
      const cur = g.alarme && g.alarme[lado];
      return x.resp(`⏰ Uso: ${P}${x.cmd} HH:MM (hora de Moçambique)\nExemplo: ${P}${x.cmd} 07:00\nPara cancelar: ${P}${x.cmd} off${cur ? `\nAtual: ${cur}` : ''}`);
    }
    const [h, m] = a.split(':');
    if (!g.alarme) g.alarme = { ativo: true };
    g.alarme.ativo = true;
    g.alarme[lado] = `${h.padStart(2, '0')}:${m}`;
    db.marcar();
    return x.resp(`⏰ O grupo será ${rotulo} todos os dias às *${g.alarme[lado]}* (Africa/Maputo).`);
  };
  cmd('abrirhorario', { grupo: true, admin: true }, horario('abrir', 'aberto'));
  cmd('fecharhorario', { grupo: true, admin: true }, horario('fechar', 'fechado'));

  cmd('nome', { grupo: true, admin: true, botAdmin: true }, async (x) => {
    const n = x.args.join(' ').trim();
    if (!n) return x.resp(`❗ Uso: ${P}nome [novo nome]`);
    if (n.length > 100) return x.resp('❌ O nome pode ter no máximo 100 caracteres.');
    await x.sock.groupUpdateSubject(x.from, n); limparMeta(x.from);
    return x.resp(`✅ Nome do grupo alterado para: *${n}*`);
  });
  cmd(['desc', 'descricao'], { grupo: true, admin: true, botAdmin: true }, async (x) => {
    const d = x.texto.slice(cfg.prefixo.length + x.cmd.length).trim();
    if (!d) return x.resp(`❗ Uso: ${P}desc [nova descrição]`);
    if (d.length > 2048) return x.resp('❌ A descrição pode ter no máximo 2048 caracteres.');
    await x.sock.groupUpdateDescription(x.from, d); limparMeta(x.from);
    return x.resp('✅ Descrição do grupo atualizada.');
  });
  cmd(['novolink', 'resetlink', 'revogar'], { grupo: true, admin: true, botAdmin: true }, async (x) => {
    const code = await x.sock.groupRevokeInvite(x.from);
    return x.resp(`♻️ *Novo link gerado* (o anterior deixou de funcionar)\nhttps://chat.whatsapp.com/${code}`);
  });

  cmd(['infogp', 'infogrupo', 'groupinfo'], { grupo: true }, async (x) => {
    const g = db.grupo(x.from);
    const m = await x.meta();
    const s = (v) => (v ? 'on' : 'off');
    const prots = ['antilink', 'antilinkhard', 'antifoto', 'antivideo', 'antiaudio', 'antisticker', 'antidocumento', 'antiviewonce', 'antistatus', 'antifake', 'antiflood', 'antipalavrao', 'antidelete', 'autoremover', 'antiburlador', 'anticoncorrencia']
      .filter((n) => g[n] && g[n] !== 'off');
    const plano = db.temPlano(g) ? `✅ ativo — ${restante(g.plano.expira)} (expira ${fmtData(g.plano.expira)})` : g.plano.expira > 0 ? `⌛ expirado em ${fmtData(g.plano.expira)}` : '❌ sem plano';
    const al = g.alarme ? [g.alarme.abrir && `abrir ${g.alarme.abrir}`, g.alarme.fechar && `fechar ${g.alarme.fechar}`].filter(Boolean).join(', ') : '';
    return x.resp([
      '📋 *INFORMAÇÕES DO GRUPO*', '', `📛 Nome: ${m.subject}`, `🆔 ID: ${x.from}`,
      `📅 Criado: ${m.creation ? fmtDataHora(m.creation * 1000) : 'n/d'}`,
      `👥 Membros: ${m.participants.length}`, `👑 Admins: ${m.participants.filter((p) => p.admin).length}`,
      `💬 Mensagens: ${m.announce ? '🔒 só admins' : '🔓 todos'}`, `🤖 Bot é admin: ${(await x.botEAdmin()) ? 'sim' : 'não'}`, '',
      `👋 Boas-vindas: ${s(g.bemvindo)}  |  🚪 Saídas: ${s(g.saidas)}`,
      `🧠 NANO: ${s(g.nano)} (${g.gatilhos.length} gatilhos)  |  🧾 Detector: ${s(g.detector)}`,
      `🕗 Agendamentos: ${al || 'nenhum'}`,
      `🛡️ Proteções: ${prots.length ? prots.join(', ') : 'nenhuma'} (máx. avisos ${g.maxavisos})`,
      `🎭 Brincadeiras: ${s(g.brincadeiras)}`, `🛒 Clientes: ${Object.keys(g.vendas.clientes).length}`, `💳 Plano: ${plano}`,
      m.desc ? `\n📝 Descrição:\n${m.desc}` : '',
    ].join('\n'));
  });

  // ================= MENSAGENS =================
  const alternar = (campo, rotulo, ligado, desligado) => (x) => {
    const v = onoff(x.args[0]);
    const g = db.grupo(x.from);
    if (v === null) return x.resp(`${rotulo}: *${g[campo] ? 'ATIVADO' : 'desativado'}*\nUso: ${P}${x.cmd} on/off`);
    g[campo] = v; db.marcar();
    return x.resp(v ? ligado : desligado);
  };
  cmd('saidas', { grupo: true, admin: true }, alternar('saidas', '🚪 Mensagem de saída', '✅ Mensagem de saída *ativada*.', '❌ Mensagem de saída *desativada*.'));
  cmd('saudacao', { grupo: true, admin: true }, alternar('saudacao', '🌅 Saudação automática', '✅ Saudação automática *ativada* (responde a "bom dia/boa tarde/boa noite").', '❌ Saudação automática *desativada*.'));

  cmd(['nanosaida', 'setsaida'], { grupo: true, admin: true }, (x) => {
    const t = x.texto.slice(cfg.prefixo.length + x.cmd.length).trim();
    const g = db.grupo(x.from);
    if (!t) return x.resp(`✏️ Uso: ${P}nanosaida [mensagem]\n\nVariáveis: @user (membro), @grupo (nome do grupo)\nPara repor o padrão: ${P}nanosaida padrao\n\nAtual:\n${g.textoSaida || '🚪 @user saiu do grupo *@grupo*. Até logo!'}`);
    if (/^(padrao|padrão|reset)$/i.test(t)) { g.textoSaida = ''; db.marcar(); return x.resp('♻️ Mensagem reposta para o padrão.'); }
    if (t.length > 1500) return x.resp('❌ Mensagem demasiado longa (máx. 1500 caracteres).');
    g.textoSaida = t; db.marcar();
    return x.resp(`✅ Mensagem de saída guardada!\n\n${t}`);
  });

  cmd(['hidetag', 'totag'], { grupo: true, admin: true }, async (x) => {
    const ci = x.conteudo?.extendedTextMessage?.contextInfo || {};
    const t = x.texto.slice(cfg.prefixo.length + x.cmd.length).trim() || ci.quotedMessage?.conversation || ci.quotedMessage?.extendedTextMessage?.text || '';
    if (!t) return x.resp(`❗ Uso: ${P}hidetag [texto]`);
    const meta = await x.meta();
    return x.sock.sendMessage(x.from, { text: t, mentions: meta.participants.map((p) => p.id) });
  });
  C.marcar = C.todos;

  cmd(['delete', 'del', 'apagar'], { grupo: true, admin: true }, async (x) => {
    const ci = x.conteudo?.extendedTextMessage?.contextInfo || {};
    if (!ci.stanzaId) return x.resp(`❗ Responde à mensagem que queres apagar com ${P}delete`);
    const botMsg = ci.participant && botNums(x).includes(numDe(ci.participant));
    if (!botMsg && !(await x.botEAdmin())) return x.resp('🤖 Preciso de ser administrador para apagar mensagens de outros membros.');
    await x.sock.sendMessage(x.from, { delete: { remoteJid: x.from, fromMe: !!botMsg, id: ci.stanzaId, participant: ci.participant } });
    try { await x.sock.sendMessage(x.from, { delete: x.m.key }); } catch { /* ignora */ }
  });

  cmd('id', {}, (x) => x.resp(x.ehGrupo ? `🆔 *ID do grupo:*\n${x.from}` : `🆔 *ID da conversa:*\n${x.from}`));

  cmd('foto', { grupo: true, admin: true }, (x) => {
    const g = db.grupo(x.from);
    const v = onoff(x.args[0]);
    if (v === null) return x.resp(`📸 Comprovativos em foto: *${g.foto ? 'PERMITIDOS' : 'BLOQUEADOS'}*\nUso: ${P}foto on/off`);
    g.foto = v; db.marcar();
    return x.resp(v ? '📸 Comprovativos enviados como *foto* agora são permitidos.'
      : `🚫 Comprovativos enviados como *foto* agora são bloqueados (o bot apaga a foto e pede o texto do SMS).${detector.ocrDisponivel() ? '' : '\n\n⚠️ O OCR (tesseract.js) não está instalado, por isso o bot não reconhece comprovativos dentro de fotos. Instala com: npm i tesseract.js'}`);
  });

  // ================= PROTEÇÕES =================
  const INFO = {
    antilinkhard: ['Antilink HARD', 'apaga QUALQUER link e dá aviso'],
    antisticker: ['Antisticker', 'apaga stickers e dá aviso'],
    antidocumento: ['Antidocumento', 'apaga documentos e dá aviso'],
    antiviewonce: ['Anti-visualização única', 'apaga mídia de visualização única e dá aviso'],
    antifake: ['Antifake', 'remove números de países não permitidos que entrem no grupo'],
    antiflood: ['Antiflood', 'apaga mensagens enviadas em rajada e dá aviso'],
    antipalavrao: ['Antipalavrão', 'apaga mensagens com palavrões e dá aviso'],
    antidelete: ['Antidelete', 'reenvia mensagens que membros apagarem'],
    autoremover: ['Autoremover', 'remove o membro ao atingir o máximo de avisos'],
    antiburlador: ['Antiburlador', 'verifica referências duplicadas, valores incompatíveis e comprovativos suspeitos'],
  };
  for (const nome of Object.keys(INFO)) {
    const [rotulo, desc] = INFO[nome];
    cmd(nome, { grupo: true, admin: true }, async (x) => {
      const g = db.grupo(x.from);
      const v = onoff(x.args[0]);
      if (v === null) return x.resp(`🛡️ ${rotulo}: *${g[nome] ? 'ATIVADO' : 'desativado'}*\n_${desc}_\nUso: ${P}${nome} on/off`);
      g[nome] = v; db.marcar();
      let extra = '';
      if (v && nome !== 'antiburlador' && !(await x.botEAdmin())) extra = '\n\n⚠️ Para funcionar o bot precisa de ser *administrador* do grupo.';
      if (v && nome === 'antidelete') extra += '\nℹ️ Só consigo reenviar mensagens recebidas depois de ativares isto.';
      return x.resp(`${v ? '✅' : '❌'} ${rotulo} *${v ? 'ativado' : 'desativado'}* — ${desc}.${extra}`);
    });
  }

  cmd('maxavisos', { grupo: true, admin: true }, (x) => {
    const g = db.grupo(x.from);
    const n = parseInt(x.args[0], 10);
    if (!n) return x.resp(`⚠️ Máximo de avisos atual: *${g.maxavisos}*\nUso: ${P}maxavisos [1-20]\nAo atingir o limite: ${g.autoremover ? 'o membro é removido' : `só é avisado (ativa ${P}autoremover on para remover)`}.`);
    if (n < 1 || n > 20) return x.resp('❌ Escolhe um número entre 1 e 20.');
    g.maxavisos = n; db.marcar();
    return x.resp(`✅ Máximo de avisos definido para *${n}*.`);
  });

  cmd('addpalavra', { grupo: true, admin: true }, (x) => {
    const w = x.args.join(' ').toLowerCase().trim();
    if (!w) return x.resp(`❗ Uso: ${P}addpalavra [palavra ou expressão]`);
    const g = db.grupo(x.from);
    if (!g.palavras.includes(w)) { g.palavras.push(w); db.marcar(); }
    return x.resp(`✅ "${w}" adicionada à lista de palavras proibidas deste grupo.`);
  });
  cmd('delpalavra', { grupo: true, admin: true }, (x) => {
    const w = x.args.join(' ').toLowerCase().trim();
    const g = db.grupo(x.from);
    if (!g.palavras.includes(w)) return x.resp('❌ Essa palavra não está na lista personalizada.');
    g.palavras = g.palavras.filter((p) => p !== w); db.marcar();
    return x.resp('🗑️ Palavra removida.');
  });
  cmd('palavras', { grupo: true, admin: true }, (x) => {
    const g = db.grupo(x.from);
    return x.resp(`🤬 *Palavras proibidas*\n\nPersonalizadas (${g.palavras.length}): ${g.palavras.join(', ') || '—'}\nPadrão: lista embutida.\n\n${P}addpalavra / ${P}delpalavra`);
  });

  // ================= NANO (extras) =================
  cmd('addnanos', { grupo: true, admin: true }, (x) => {
    const g = db.grupo(x.from);
    const linhas = x.texto.slice(cfg.prefixo.length + x.cmd.length).split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    if (!linhas.length) return x.resp(`❗ Uso (um por linha):\n${P}addnanos\noi, Olá! 👋\npreço, Vê o ${P}tabela\nhorário, Das 8h às 20h`);
    let ok = 0; const mal = [];
    for (const l of linhas) {
      const i = l.indexOf(',');
      const gat = i > 0 ? l.slice(0, i).trim().toLowerCase() : '';
      const resp = i > 0 ? l.slice(i + 1).trim() : '';
      if (!gat || !resp || gat.length > 60 || resp.length > 1500 || g.gatilhos.length >= 200) { mal.push(l); continue; }
      g.gatilhos = g.gatilhos.filter((q) => !(q.gatilho === gat && q.tipo === 'exato'));
      g.gatilhos.push({ tipo: 'exato', gatilho: gat, resposta: resp });
      ok++;
    }
    db.marcar();
    return x.resp(`✅ ${ok} gatilho(s) adicionados.${mal.length ? `\n⚠️ ${mal.length} linha(s) ignoradas (formato: gatilho, resposta):\n${mal.slice(0, 5).map((b) => `• ${b.slice(0, 40)}`).join('\n')}` : ''}`);
  });
  C.nanolist = C.listanano;
};
