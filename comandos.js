const fs = require('fs');
const cfg = require('../config');
const db = require('./db');
const { numDe, fmtData, fmtHora, fmtDataHora, chaveDia, espera, ultimos9, linkDono, semPlano, numConc } = require('./utils');
const { montarMenu, listarEstilos, totalEstilos } = require('./menu');
const { voz } = require('./personalidade');
const { limparMeta, ehAdminNoMeta, idsDe } = require('./grupos');

const P = cfg.prefixo;
const DIA = 86400000;
const C = {};
const cmd = (nomes, opts, fn) => { for (const n of [].concat(nomes)) C[n] = { ...opts, fn }; };

// ---------- Auxiliares ----------
const onoff = (v) => {
  v = String(v || '').toLowerCase();
  if (['on', 'ativar', 'ligar', '1', 'sim'].includes(v)) return true;
  if (['off', 'desativar', 'desligar', '0', 'nao', 'não'].includes(v)) return false;
  return null;
};

function alvos(x) {
  const ci = x.conteudo?.extendedTextMessage?.contextInfo || {};
  const lista = [...(ci.mentionedJid || [])];
  if (!lista.length && ci.participant) lista.push(ci.participant);
  if (!lista.length && /^\d{8,15}$/.test(x.args[0] || '')) lista.push(`${x.args[0]}@s.whatsapp.net`);
  return lista;
}

const fmtGB = (mb) => (mb / 1024).toFixed(2);

const estiloAtual = (x) => (x.ehGrupo && db.grupo(x.from).estiloMenu) || db.dados.global.estiloMenu || 1;

function jidGrupo(x, arg) {
  if (arg) {
    if (arg.endsWith('@g.us')) return arg;
    if (/^\d{10,25}$/.test(arg)) return `${arg}@g.us`;
  }
  return x.ehGrupo ? x.from : null;
}

function darPlano(jid, dias) {
  const g = db.grupo(jid);
  g.plano.expira = Math.max(Date.now(), g.plano.expira || 0) + dias * DIA;
  g.avisoExpirado = false;
  g.avisoVespera = dias <= 1;
  db.marcar();
  return g.plano.expira;
}

function restante(ts) {
  const ms = ts - Date.now();
  const d = Math.floor(ms / DIA);
  const h = Math.floor((ms % DIA) / 3600000);
  return d > 0 ? `${d}d ${h}h` : `${h}h`;
}

// ================= GERAL =================
cmd(['menu', 'help', 'ajuda'], {}, async (x) => {
  const fala = voz(x, 'menu');
  const texto = montarMenu(estiloAtual(x), { user: x.nome, ehDono: x.ehDono }) + (fala ? `\n\n${fala}` : '');
  const foto = [(x.ehGrupo && db.grupo(x.from).menuFoto), db.dados.global.menuFoto, cfg.menuImagem].find((p) => p && fs.existsSync(p));
  if (foto) {
    try { return await x.sock.sendMessage(x.from, { image: fs.readFileSync(foto), caption: texto }, { quoted: x.m }); } catch { /* cai para texto */ }
  }
  return x.resp(texto);
});

cmd(['style-menu', 'stylemenu', 'menustyle'], {}, async (x) => {
  const atual = estiloAtual(x);
  if (!x.args[0]) return x.resp(listarEstilos(atual));
  const n = parseInt(x.args[0], 10);
  if (!(n >= 1 && n <= totalEstilos)) return x.resp(`❌ Escolhe um número de 1 a ${totalEstilos}.\n\n${listarEstilos(atual)}`);
  if (x.ehGrupo) {
    if (!x.ehDono && !(await x.eAdmin())) return x.resp('❌ Só administradores podem mudar o estilo do menu.');
    db.grupo(x.from).estiloMenu = n;
  } else {
    if (!x.ehDono) return;
    db.dados.global.estiloMenu = n;
  }
  db.marcar();
  await x.resp(`✅ Estilo do menu alterado para o *${n}*. Vê como ficou:`);
  return C.menu.fn(x);
});

cmd('ping', {}, (x) => { const f = voz(x, 'ping'); return x.resp(`🏓 Pong! Bot online ✅${f ? `\n\n${f}` : ''}`); });

cmd('dono', {}, async (x) => {
  const tel = cfg.dono.codigoPais + cfg.dono.numero;
  await x.resp(`👑 *Dono do ${cfg.nomeBot}*\n\n*${cfg.dono.nome}*\n📞 ${linkDono()}`);
  const vcard = `BEGIN:VCARD\nVERSION:3.0\nFN:${cfg.dono.nome}\nTEL;type=CELL;waid=${tel}:+${tel}\nEND:VCARD`;
  return x.sock.sendMessage(x.from, { contacts: { displayName: cfg.dono.nome, contacts: [{ vcard }] } });
});

cmd('plano', { grupo: true }, (x) => {
  const g = db.grupo(x.from);
  if (!db.temPlano(g)) return x.resp(semPlano(g));
  return x.resp(`✅ *Plano ativo*\n\n📅 Válido até: ${fmtDataHora(g.plano.expira)}\n⏳ Restam: ${restante(g.plano.expira)}`);
});

cmd('meuid', {}, (x) => x.resp(`🆔 IDs detetados:\n${x.candidatos.map((j) => `• ${j}`).join('\n')}`));

// ================= GRUPO =================
cmd('grupo', { grupo: true, admin: true, botAdmin: true }, async (x) => {
  const a = (x.args[0] || '').toLowerCase();
  if (['abrir', 'open', 'a'].includes(a)) {
    await x.sock.groupSettingUpdate(x.from, 'not_announcement');
    return x.resp('🔓 Grupo *aberto*. Todos podem enviar mensagens.');
  }
  if (['fechar', 'close', 'f'].includes(a)) {
    await x.sock.groupSettingUpdate(x.from, 'announcement');
    return x.resp('🔒 Grupo *fechado*. Só admins podem enviar mensagens.');
  }
  return x.resp(`Use: ${P}grupo abrir  ou  ${P}grupo fechar`);
});

cmd('alarme', { grupo: true, admin: true }, async (x) => {
  const g = db.grupo(x.from);
  if (!x.args[0]) {
    return x.resp(g.alarme && g.alarme.ativo
      ? `⏰ Alarme ativo\n🔓 Abre às ${g.alarme.abrir || '—'}\n🔒 Fecha às ${g.alarme.fechar || '—'}\n\nDesativar: ${P}alarme off`
      : `⏰ Alarme desativado.\nUso: ${P}alarme 06:00 22:00  (abre e fecha)`);
  }
  if (onoff(x.args[0]) === false) { g.alarme = null; db.marcar(); return x.resp('⏰ Alarme desativado.'); }
  const ok = (t) => /^\d{1,2}:\d{2}$/.test(t || '') && +t.split(':')[0] < 24 && +t.split(':')[1] < 60;
  if (!ok(x.args[0]) || !ok(x.args[1])) return x.resp(`❌ Formato inválido.\nExemplo: ${P}alarme 06:00 22:00`);
  const fmt = (t) => t.split(':').map((n) => n.padStart(2, '0')).join(':');
  g.alarme = { abrir: fmt(x.args[0]), fechar: fmt(x.args[1]), ativo: true };
  db.marcar();
  return x.resp(`✅ Alarme definido (o bot precisa ser admin)\n🔓 Abre às ${g.alarme.abrir}\n🔒 Fecha às ${g.alarme.fechar}`);
});

cmd(['todos', 'tagall'], { grupo: true, admin: true }, async (x) => {
  const meta = await x.meta();
  const jids = meta.participants.map((p) => p.id);
  const msg = x.args.join(' ') || 'Atenção a todos!';
  return x.resp(`📢 *${msg}*\n\n${jids.map((j) => `➜ @${numDe(j)}`).join('\n')}`, jids);
});

async function mexerMembro(x, acao, textoOk) {
  const lista = alvos(x);
  if (!lista.length) return x.resp(`❌ Marca ou responde ao membro.\nExemplo: ${P}${x.cmd} @membro`);
  const meta = await x.meta();
  const botIds = [x.sock.user?.id, x.sock.user?.lid].filter(Boolean);
  const feitos = [];
  for (const j of lista) {
    const proibido = acao === 'remove' && (ehAdminNoMeta(meta, [j]) || botIds.some((b) => numDe(b) === numDe(j)) || x.eDonoId(j));
    if (proibido) continue;
    await x.sock.groupParticipantsUpdate(x.from, [j], acao);
    feitos.push(j);
  }
  limparMeta(x.from);
  if (!feitos.length) return x.resp('⚠️ Não posso fazer isso com admins, com o bot ou com o dono.');
  return x.resp(`${textoOk}: ${feitos.map((j) => `@${numDe(j)}`).join(' ')}`, feitos);
}
cmd(['ban', 'remover', 'kick'], { grupo: true, admin: true, botAdmin: true }, (x) => mexerMembro(x, 'remove', '🚫 Removido(s)'));
cmd('promover', { grupo: true, admin: true, botAdmin: true }, (x) => mexerMembro(x, 'promote', '⬆️ Promovido(s) a admin'));
cmd('demote', { grupo: true, admin: true, botAdmin: true }, (x) => mexerMembro(x, 'demote', '⬇️ Admin removido de'));

cmd('link', { grupo: true, admin: true, botAdmin: true }, async (x) => {
  const code = await x.sock.groupInviteCode(x.from);
  return x.resp(`🔗 https://chat.whatsapp.com/${code}`);
});

cmd('inativos', { grupo: true, admin: true }, async (x) => {
  const g = db.grupo(x.from);
  const meta = await x.meta();
  const f = meta.participants.filter((p) => !p.admin && !idsDe(p).some((n) => g.msgs[n] > 0));
  if (!f.length) return x.resp('👻 Nenhum fantasma encontrado.');
  const lista = f.slice(0, 60);
  return x.resp(`👻 *Membros sem mensagens* (inativos) (${f.length})\n_Contagem desde que o plano foi ativado._\n\n${lista.map((p) => `• @${numDe(p.id)}`).join('\n')}`, lista.map((p) => p.id));
});

cmd(['bemvindo', 'boasvindas'], { grupo: true, admin: true }, (x) => {
  const v = onoff(x.args[0]);
  if (v === null) return x.resp(`Uso: ${P}bemvindo on|off`);
  db.grupo(x.from).bemvindo = v; db.marcar();
  return x.resp(v ? '👋 Boas-vindas *ativadas*.' : '👋 Boas-vindas *desativadas*.');
});

cmd(['setbemvindo', 'bsvindo', 'nanobemvindo'], { grupo: true, admin: true }, (x) => {
  const t = x.args.join(' ');
  if (!t) return x.resp(`Uso: ${P}setbemvindo Bem-vindo @user ao {grupo}!\n\n@user = membro novo\n{grupo} = nome do grupo`);
  db.grupo(x.from).textoBemvindo = t; db.marcar();
  return x.resp('✅ Texto de boas-vindas guardado.');
});

// ================= PROTEÇÕES =================
cmd('antilink', { grupo: true, admin: true }, (x) => {
  const a = (x.args[0] || '').toLowerCase();
  const g = db.grupo(x.from);
  if (a === 'todos') g.antilink = 'todos';
  else if (onoff(a) === true) g.antilink = 'on';
  else if (onoff(a) === false) g.antilink = 'off';
  else return x.resp(`Uso: ${P}antilink on (links de WhatsApp) | todos (qualquer link) | off\nEstado: *${g.antilink}*`);
  db.marcar();
  return x.resp(`🔗 Antilink: *${g.antilink}*${g.antilink !== 'off' ? '\n(o bot precisa ser admin)' : ''}`);
});

for (const [nome, campo, rotulo] of [['antifoto', 'antifoto', 'Antifoto'], ['antivideo', 'antivideo', 'Antivídeo'], ['antiaudio', 'antiaudio', 'Antiáudio'], ['antistatus', 'antistatus', 'Antistatus']]) {
  cmd(nome, { grupo: true, admin: true }, (x) => {
    const v = onoff(x.args[0]);
    if (v === null) return x.resp(`Uso: ${P}${nome} on|off`);
    db.grupo(x.from)[campo] = v; db.marcar();
    return x.resp(`🛡️ ${rotulo}: *${v ? 'ativado' : 'desativado'}*${v ? '\n(o bot precisa ser admin)' : ''}`);
  });
}

// ----- Anticoncorrência (por número/ID, como no NANOBOT) -----
cmd('anticoncorrencia', { grupo: true, admin: true }, (x) => {
  const v = onoff(x.args[0]);
  if (v === null) return x.resp(`Uso: ${P}anticoncorrencia on|off`);
  db.grupo(x.from).anticoncorrencia = v; db.marcar();
  return x.resp(`🕵️ Anticoncorrência: *${v ? 'ativada' : 'desativada'}*${v ? '\nConcorrentes da lista são removidos quando entram no grupo (o bot precisa ser admin).' : ''}`);
});

function idsDoTexto(x) {
  const ids = new Set(alvos(x).map((j) => numConc(numDe(j))));
  for (const t of x.args.join(' ').split(/[\s,]+/)) {
    const d = t.replace(/@.*$/, '').replace(/\D/g, '');
    if (d.length >= 8) ids.add(numConc(d));
  }
  ids.delete('');
  return [...ids];
}

cmd('addconcorrente', { grupo: true, admin: true }, (x) => {
  const ids = idsDoTexto(x).filter((n) => !x.eDonoId(n));
  if (!ids.length) return x.resp(`Uso: ${P}addconcorrente 258XXXXXXXXX\nou ${P}addconcorrente 194558394654885@lid\nou responde à mensagem do concorrente.`);
  let novos = 0;
  for (const n of ids) if (!db.dados.concorrentes[n]) { db.dados.concorrentes[n] = true; novos++; }
  db.marcar();
  return x.resp(`✅ ${novos} concorrente(s) adicionado(s) à base.`);
});

cmd('removeconcorrente', { grupo: true, admin: true }, (x) => {
  const ids = idsDoTexto(x);
  if (!ids.length) return x.resp(`Uso: ${P}removeconcorrente 258XXXXXXXXX`);
  let n = 0;
  for (const i of ids) if (db.dados.concorrentes[i]) { delete db.dados.concorrentes[i]; n++; }
  db.marcar();
  return x.resp(n ? `✅ ${n} concorrente(s) removido(s) da base.` : '⚠️ Não encontrei na base.');
});

cmd('concorrentes', { grupo: true, admin: true }, (x) => {
  const l = Object.keys(db.dados.concorrentes);
  if (!l.length) return x.resp('🕵️ A base de concorrentes está vazia.');
  return x.resp(`🕵️ *Base de concorrentes* (${l.length})\n${l.slice(-30).map((n) => `• ${n}`).join('\n')}${l.length > 30 ? '\n_...mostrando os últimos 30_' : ''}`);
});

cmd('capturaconcorencia', { grupo: true, admin: true }, async (x) => {
  const t = x.args.join(' ').split(/[,\s]+/).filter(Boolean);
  const modo = (t[1] || '').toLowerCase();
  if (!t[0] || !['geral', 'admin'].includes(modo)) {
    return x.resp(`❌ Informa o ID do grupo e o modo (geral/admin).\nExemplo:\n${P}capturaconcorencia 120363421228229250@g.us,admin`);
  }
  const gid = t[0].includes('@') ? t[0] : `${t[0]}@g.us`;
  const meta = await x.sock.groupMetadata(gid).catch(() => null);
  if (!meta) return x.resp('❌ Não consegui obter esse grupo. O bot precisa estar dentro dele.');
  const aqui = await x.meta();
  const protegidos = new Set(aqui.participants.filter((p) => p.admin).flatMap(idsDe).map(numConc));
  [x.sock.user?.id, x.sock.user?.lid].filter(Boolean).forEach((b) => protegidos.add(numConc(numDe(b))));
  const alvo = modo === 'admin' ? meta.participants.filter((p) => p.admin) : meta.participants;
  let novos = 0;
  for (const p of alvo) {
    for (const n of idsDe(p).map(numConc)) {
      if (!n || protegidos.has(n) || x.eDonoId(n)) continue;
      if (!db.dados.concorrentes[n]) { db.dados.concorrentes[n] = true; novos++; }
    }
  }
  db.marcar();
  return x.resp(`🔍 Grupo *${meta.subject}* (modo ${modo})\n✅ ${novos} ID(s) novo(s) adicionados à base de concorrentes.\n_Os admins deste grupo e o dono nunca são adicionados._`);
});

cmd('certificarconcorencia', { grupo: true, admin: true }, async (x) => {
  const g = db.grupo(x.from);
  if (!g.anticoncorrencia) return x.resp(`❌ A anticoncorrência não está ativa neste grupo.\nAtiva com ${P}anticoncorrencia on`);
  if (!Object.keys(db.dados.concorrentes).length) return x.resp('🤖 ✅ A base de concorrentes está vazia.');
  const meta = await x.meta();
  const achados = meta.participants.filter((p) => idsDe(p).some((n) => db.dados.concorrentes[numConc(n)]));
  if (!achados.length) return x.resp('🤖 ✅ Não há concorrentes neste grupo neste momento.');
  const remover = (x.args[0] || '').toLowerCase() === 'remover';
  let texto = `⚠️ *Concorrentes detetados neste grupo!* (${achados.length})\n\n${achados.map((p) => `• @${numDe(p.id)}${p.admin ? ' (admin)' : ''}`).join('\n')}`;
  const jids = achados.map((p) => p.id);
  if (remover) {
    if (!(await x.botEAdmin())) return x.resp('❌ Preciso de ser admin para remover.');
    const fora = achados.filter((p) => !p.admin).map((p) => p.id);
    if (fora.length) await x.sock.groupParticipantsUpdate(x.from, fora, 'remove');
    limparMeta(x.from);
    texto += `\n\n🚫 Removidos: ${fora.length} (admins não são removidos).`;
  } else {
    texto += `\n\nPara os remover: ${P}certificarconcorencia remover`;
  }
  return x.resp(texto, jids);
});

// ================= VENDAS =================
cmd(['detector', 'dectetor', 'detetor'], { grupo: true, admin: true }, (x) => {
  const v = onoff(x.args[0]);
  if (v === null) return x.resp(`Uso: ${P}detector on|off`);
  db.grupo(x.from).detector = v; db.marcar();
  return x.resp(`🧾 Detector de comprovativos: *${v ? 'ativado' : 'desativado'}*`);
});

function addConta(tipo) {
  return (x) => {
    const m = x.args.join(' ').match(/^(\+?\d[\d\s]{7,13}\d)\s*[-–]\s*(.+)$/);
    if (!m) return x.resp(`Uso: ${P}${x.cmd} 84xxxxxxx-Nome Completo`);
    const numero = ultimos9(m[1]);
    const nome = m[2].trim();
    const g = db.grupo(x.from);
    if (g.contas[tipo].some((c) => c.numero === numero)) return x.resp('⚠️ Esse número já está registado.');
    g.contas[tipo].push({ numero, nome }); db.marcar();
    return x.resp(`✅ Conta ${tipo === 'mpesa' ? 'M-Pesa' : 'e-Mola'} registada\n☎️ ${numero}\n👤 ${nome}`);
  };
}
function delConta(tipo) {
  return (x) => {
    const n = ultimos9(x.args[0]);
    const g = db.grupo(x.from);
    const antes = g.contas[tipo].length;
    g.contas[tipo] = g.contas[tipo].filter((c) => c.numero !== n);
    if (g.contas[tipo].length === antes) return x.resp('⚠️ Conta não encontrada.');
    db.marcar();
    return x.resp('✅ Conta removida.');
  };
}
cmd('addmpesa', { grupo: true, admin: true }, addConta('mpesa'));
cmd(['addmola', 'addemola'], { grupo: true, admin: true }, addConta('emola'));
cmd('delmpesa', { grupo: true, admin: true }, delConta('mpesa'));
cmd(['delmola', 'delemola'], { grupo: true, admin: true }, delConta('emola'));

cmd('contas', { grupo: true, admin: true }, (x) => {
  const g = db.grupo(x.from);
  const l = (arr) => (arr.length ? arr.map((c) => `• ${c.numero} — ${c.nome}`).join('\n') : '_nenhuma_');
  return x.resp(`🏦 *Contas do grupo*\n\n*M-Pesa*\n${l(g.contas.mpesa)}\n\n*e-Mola*\n${l(g.contas.emola)}`);
});

const doGrupo = (x) => Object.values(db.dados.comprovantes).filter((c) => c.grupo === x.from);

cmd('comprovativos', { grupo: true, admin: true }, (x) => {
  const todos = (x.args[0] || '').toLowerCase() === 'tudo';
  const hoje = chaveDia();
  const lista = doGrupo(x).filter((c) => todos || chaveDia(c.ts) === hoje).sort((a, b) => a.ts - b.ts);
  if (!lista.length) return x.resp(todos ? '🛒 Ainda não há compras registadas.' : '🛒 Sem compras hoje.');
  const total = lista.reduce((s, c) => s + c.valor, 0);
  const linhas = lista.slice(-40).map((c, i) => `${i + 1}. ${fmtHora(c.ts)} • ${c.valor}MT • ${c.receber || '—'} • \`${c.codigo}\``).join('\n');
  return x.resp(`🛒 *Compras ${todos ? '(todas)' : 'de hoje'}* — ${lista.length}\n💰 Total: *${total} MT*\n\n${linhas}\n\n_Para ver tudo: ${P}comprovativos tudo_`);
});

cmd('anularcomp', { grupo: true, admin: true }, (x) => {
  const cod = (x.args[0] || '').toUpperCase();
  const c = db.dados.comprovantes[cod];
  if (!cod || !c || c.grupo !== x.from) return x.resp(`❌ Comprovativo não encontrado neste grupo.\nUso: ${P}anularcomp CODIGO`);
  delete db.dados.comprovantes[cod]; db.marcar();
  return x.resp(`✅ Comprovativo \`${cod}\` anulado.`);
});

// ================= SISTEMA DE COMPRAS (MB / GB / SALDO) =================
const virarDia = (g) => {
  const hoje = chaveDia();
  if (g.vendas.dia !== hoje) {
    for (const u of Object.values(g.vendas.clientes)) { u.Megashoje = 0; u.Saldohoje = 0; }
    g.vendas.dia = hoje;
  }
};
const lerQtd = (t) => {
  const m = String(t || '').trim().match(/^([\d.,]+)\s*(mb|gb|saldo)$/i);
  return m ? { valor: parseFloat(m[1].replace(',', '.')), un: m[2].toLowerCase() } : null;
};
function compradorDe(x) {
  const ci = x.conteudo?.extendedTextMessage?.contextInfo || {};
  let jid = ci.participant || null;
  let qtd = x.args.join(' ').trim();
  if (qtd.includes(',')) {
    const [a, b] = qtd.split(',');
    qtd = a.trim();
    const d = (b || '').replace(/\D/g, '');
    if (d) jid = `${d.length === 9 ? '258' + d : d}@s.whatsapp.net`;
  }
  return { jid, qtd };
}
const novoCliente = (jid) => ({ Megas: 0, Megashoje: 0, Saldo: 0, Saldohoje: 0, data: 0, jid });
const rankingDe = (g, campo) =>
  Object.entries(g.vendas.clientes).filter(([, d]) => (d[campo] || 0) > 0).sort((a, b) => b[1][campo] - a[1][campo]).map(([k]) => k);

cmd('compras', { grupo: true, admin: true }, (x) => {
  const g = db.grupo(x.from);
  const a = (x.args[0] || '').toLowerCase();
  if (a === 'off') {
    g.vendas.ativo = false; g.vendas.tipos = {}; db.marcar();
    return x.resp('🤖 ❌ Sistema de compras *desativado* neste grupo.\n_(os dados dos clientes ficam guardados)_');
  }
  if (a === 'on') {
    const raw = x.args.slice(1).join(' ').trim();
    if (!raw.startsWith('(') || !raw.endsWith(')')) {
      return x.resp(`❌ Indica o tipo entre parênteses!\n\n${P}compras on (mb)\n${P}compras on (gb)\n${P}compras on (saldo)\n${P}compras on (mb,gb,saldo)`);
    }
    const tipos = raw.slice(1, -1).split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
    const invalidos = tipos.filter((t) => !['mb', 'gb', 'saldo'].includes(t));
    if (!tipos.length || invalidos.length) return x.resp(`❌ Tipo(s) inválido(s): ${invalidos.join(', ') || '(vazio)'}\n\nUsa só: (mb), (gb), (saldo) ou (mb,gb,saldo)`);
    g.vendas.ativo = true;
    for (const t of tipos) g.vendas.tipos[t] = true;
    db.marcar();
    return x.resp(`✅ Sistema de compras ativado para: *${tipos.map((t) => t.toUpperCase()).join(', ')}*`);
  }
  return x.resp(`🛒 *Sistema de compras*\n\n${P}compras on (mb)\n${P}compras on (gb)\n${P}compras on (saldo)\n${P}compras on (mb,gb,saldo)\n${P}compras off`);
});

cmd('compra', { grupo: true, admin: true }, async (x) => {
  const g = db.grupo(x.from);
  if (!g.vendas.ativo) {
    return x.resp(`❌ O sistema de compras está desativado neste grupo.\n\nPara ativar:\n${P}compras on (mb)\n${P}compras on (gb)\n${P}compras on (saldo)\n\n*Só administradores podem ativar.*`);
  }
  const { jid, qtd } = compradorDe(x);
  if (!jid || !qtd) {
    return x.resp(`❌ Responde à mensagem do comprador ou indica o número.\n\nExemplos:\n${P}compra 500MB (respondendo à mensagem)\n${P}compra 620MB,258852800194`);
  }
  const q = lerQtd(qtd);
  if (!q) return x.resp(`❌ Formato inválido.\n\nUsa:\n${P}compra 500MB\n${P}compra 1GB\n${P}compra 50saldo`);
  if (!g.vendas.tipos[q.un]) return x.resp(`❌ O sistema de compras para (${q.un.toUpperCase()}) não está ativo neste grupo.`);

  virarDia(g);
  const key = numDe(jid);
  const cl = g.vendas.clientes;
  if (!cl[key]) cl[key] = novoCliente(jid);
  const u = cl[key];
  u.jid = jid;

  let dias = 0;
  if (u.data) {
    dias = Math.floor((Date.parse(chaveDia()) - Date.parse(chaveDia(u.data))) / DIA);
    if (dias >= 2) { u.Megashoje = 0; u.Saldohoje = 0; } else dias = 0;
  }

  let exibir;
  if (q.un === 'saldo') { u.Saldo += Math.round(q.valor); u.Saldohoje++; exibir = `${Math.round(q.valor)}SALDO`; }
  else if (q.un === 'gb') { u.Megas += Math.round(q.valor * 1024); u.Megashoje++; exibir = `${q.valor}GB`; }
  else { u.Megas += Math.round(q.valor); u.Megashoje++; exibir = `${Math.round(q.valor)}MB`; }
  u.data = Date.now();
  db.marcar();

  const hoje = (u.Megashoje || 0) + (u.Saldohoje || 0);
  const campo = q.un === 'saldo' ? 'Saldo' : 'Megas';
  const rank = rankingDe(g, campo);
  const pos = rank.indexOf(key) + 1;
  const fmtTotal = (d) => (q.un === 'saldo' ? `${d.Saldo}SALDO` : `${fmtGB(d.Megas)}GB`);
  let t = `Obrigado @${key} por comprar *${exibir}!*`;
  t += hoje === 1 ? '\nVocê está fazendo a sua primeira compra do dia!' : `\nVocê já fez ${hoje} compras hoje.`;
  if (dias >= 2) t += `\nHá ${dias} dias que você não comprava. Bom tê-lo(a) de volta!`;
  if (pos === 1) {
    t += `\nVocê é o comprador nº 1 do grupo, com um total acumulado de ${fmtTotal(u)}!\n🏆 Mantenha a liderança!`;
  } else {
    t += `\nVocê é o comprador nº ${pos} do grupo, com um total acumulado de ${fmtTotal(u)}.\nO maior comprador já acumulou ${fmtTotal(cl[rank[0]])}.\n🚀 *Rumo ao topo para desbloquear bónus!*`;
  }
  return x.resp(t, [jid]);
});

cmd('anular', { grupo: true, admin: true }, async (x) => {
  const g = db.grupo(x.from);
  const { jid, qtd } = compradorDe(x);
  if (!jid || !qtd) return x.resp(`❌ Usa:\n${P}anular 500MB (respondendo à mensagem)\n${P}anular 1GB,258852800194\n${P}anular 100saldo`);
  const q = lerQtd(qtd);
  if (!q) return x.resp('❌ Formato inválido. Exemplo: .anular 500MB');
  const key = numDe(jid);
  const u = g.vendas.clientes[key];
  if (!u) return x.resp('❌ Este utilizador não tem compras registadas.');
  if (q.un === 'saldo') {
    const v = Math.round(q.valor);
    if (u.Saldo < v) return x.resp('❌ O utilizador não tem esse saldo para anular.');
    u.Saldo -= v; if (u.Saldohoje > 0) u.Saldohoje--;
  } else {
    const mb = q.un === 'gb' ? Math.round(q.valor * 1024) : Math.round(q.valor);
    if (u.Megas < mb) return x.resp('❌ O utilizador não tem essa quantidade de MB para anular.');
    u.Megas -= mb; if (u.Megashoje > 0) u.Megashoje--;
  }
  db.marcar();
  return x.resp(`✅ *Compra anulada*\n👤 @${key}\n📶 Total agora: ${u.Megas}MB (${fmtGB(u.Megas)}GB) • 💰 ${u.Saldo} saldo`, [u.jid || jid]);
});

cmd('clientes', { grupo: true, admin: true }, async (x) => {
  const g = db.grupo(x.from);
  const cl = g.vendas.clientes;
  if (!Object.keys(cl).length) return x.resp('❌ Não há clientes registados neste grupo.');
  const rmb = rankingDe(g, 'Megas').map((k, i) => `${i + 1}) @${k}\n• ${cl[k].Megas}MB (${fmtGB(cl[k].Megas)}GB)`);
  const rsa = rankingDe(g, 'Saldo').map((k, i) => `${i + 1}) @${k}\n• ${cl[k].Saldo} Saldo`);
  const t = `🛒 *Clientes — Ranking por produto*\n\n📊 *MB*\n${rmb.length ? rmb.join('\n\n') : 'Nenhum cliente comprou MB.'}\n\n💰 *Saldo*\n${rsa.length ? rsa.join('\n\n') : 'Nenhum cliente comprou Saldo.'}`;
  await x.resp(`✅ @${numDe(x.sender)} estou a enviar a lista de clientes no teu privado...`, [x.sender]);
  return x.sock.sendMessage(x.sender, { text: t, mentions: Object.values(cl).map((c) => c.jid).filter(Boolean) });
});

function textoPosicao(g, key, proprio) {
  const u = g.vendas.clientes[key];
  if (!u) return null;
  const pm = rankingDe(g, 'Megas').indexOf(key) + 1;
  const ps = rankingDe(g, 'Saldo').indexOf(key) + 1;
  let t = `✅ *Ranking ${proprio ? 'da tua posição' : 'do membro'}* 🇲🇿\n╔════════════════════╗\n`;
  if (!proprio) t += `👤 @${key}\n`;
  if (u.Megas > 0) t += `📶 *Megas:* ${u.Megas}MB (${fmtGB(u.Megas)}GB)\n🏆 *Posição em Megas:* ${pm}º lugar\n`;
  if (u.Saldo > 0) t += `💰 *Saldo:* ${u.Saldo}\n🏆 *Posição em Saldo:* ${ps}º lugar\n`;
  return t + '╚════════════════════╝';
}

cmd('pp', { grupo: true, admin: true }, (x) => {
  const g = db.grupo(x.from);
  const jid = alvos(x)[0];
  if (!jid) return x.resp('❌ Usa este comando respondendo à mensagem do utilizador.');
  const t = textoPosicao(g, numDe(jid), false);
  return t ? x.resp(t, [jid]) : x.resp('❌ Este utilizador não tem compras registadas.');
});

cmd('p', { grupo: true }, (x) => {
  const g = db.grupo(x.from);
  const key = x.candidatos.map(numDe).find((n) => g.vendas.clientes[n]);
  const t = key && textoPosicao(g, key, true);
  return t ? x.resp(t) : x.resp('❌ Ainda não tens compras registadas.');
});

async function semCompras(x) {
  const g = db.grupo(x.from);
  const meta = await x.meta();
  const ativos = new Set(Object.keys(g.vendas.clientes).filter((k) => g.vendas.clientes[k].Megas > 0 || g.vendas.clientes[k].Saldo > 0));
  return { g, lista: meta.participants.filter((p) => !p.admin && !idsDe(p).some((n) => ativos.has(n))), ativos };
}

cmd('rentanas', { grupo: true, admin: true }, async (x) => {
  const { lista } = await semCompras(x);
  if (!lista.length) return x.resp('✅ Todos os membros já têm compras registadas.');
  const l = lista.slice(0, 80);
  return x.resp(`🤖 *Membros sem compras*\n\n${l.map((p, i) => `${i + 1}. @${numDe(p.id)}`).join('\n')}\n\n📌 Total: *${lista.length}* membros`, l.map((p) => p.id));
});

cmd('fantasmas', { grupo: true, admin: true, botAdmin: true }, async (x) => {
  const qtd = parseInt(x.args[0], 10);
  if (!(qtd >= 1)) return x.resp(`❌ Usa: ${P}fantasmas 10\n_(remove até 10 membros sem compras; veja antes com ${P}rentanas)_`);
  const g = db.grupo(x.from);
  if (!Object.keys(g.vendas.clientes).length) {
    return x.resp(`⚠️ Por segurança, só funciona depois de haver clientes registados.\nRegista as compras com ${P}compra e confere a lista com ${P}rentanas.`);
  }
  const { lista } = await semCompras(x);
  const remover = lista.filter((p) => !x.eDonoId(p.id)).slice(0, Math.min(qtd, 100));
  if (!remover.length) return x.resp('✅ Nenhum membro sem compras encontrado.');
  const ids = remover.map((p) => p.id);
  await x.sock.groupParticipantsUpdate(x.from, ids, 'remove');
  limparMeta(x.from);
  return x.resp(`🤖 *Fantasmas removidos*\n\n${remover.map((p, i) => `${i + 1}. @${numDe(p.id)}`).join('\n')}\n\n🗑️ Total removido: *${remover.length}*`, ids);
});

cmd('resetcompras', { grupo: true, admin: true }, (x) => {
  if ((x.args[0] || '').toLowerCase() !== 'confirmar') {
    return x.resp(`⚠️ Isto apaga *todas* as compras e o ranking deste grupo.\nPara confirmar: ${P}resetcompras confirmar`);
  }
  const g = db.grupo(x.from);
  g.vendas.clientes = {}; db.marcar();
  return x.resp('🗑️ Compras do grupo apagadas.');
});

// ================= NANO COMANDOS (respostas automáticas) =================
cmd(['nanoativar', 'nano'], { grupo: true, admin: true }, (x) => {
  const v = onoff(x.args[0]);
  if (v === null) return x.resp(`❌ Usa ${P}nanoativar on ou ${P}nanoativar off`);
  db.grupo(x.from).nano = v; db.marcar();
  return x.resp(`🤖 ${v ? '✅ Sistema de nano comandos *ATIVADO*' : '❌ Sistema de nano comandos *DESATIVADO*'} neste grupo!`);
});

cmd(['nanoadd', 'addgatilho'], { grupo: true, admin: true }, (x) => {
  const g = db.grupo(x.from);
  if (!g.nano) return x.resp(`❌ O sistema de nano comandos não está ativo neste grupo.\nAtiva com ${P}nanoativar on`);
  const raw = x.texto.slice(cfg.prefixo.length + x.cmd.length).trim();
  let gat, resposta;
  let m = raw.match(/^\(([^)]+)\)\s*,?\s*\{([\s\S]+)\}$/);
  if (m) { gat = m[1].trim(); resposta = m[2].trim(); }
  else {
    const i = raw.indexOf(',');
    if (i > 0) { gat = raw.slice(0, i).trim(); resposta = raw.slice(i + 1).trim(); }
  }
  if (!gat || !resposta) {
    return x.resp(`❌ Formato incorreto.\n\n🤖 Uso:\n${P}nanoadd oi,Olá 👋\n${P}nanoadd (menu), {Bem-vindo}\n${P}nanoadd (*ola), {começa com ola}\n${P}nanoadd (tchau*), {termina com tchau}`);
  }
  let tipo = 'exato';
  if (gat.startsWith('*')) { tipo = 'comeca'; gat = gat.slice(1); }
  else if (gat.endsWith('*')) { tipo = 'termina'; gat = gat.slice(0, -1); }
  gat = gat.trim().toLowerCase();
  if (!gat) return x.resp('❌ Gatilho vazio.');
  if (g.gatilhos.length >= 200) return x.resp('❌ Limite de 200 nano comandos neste grupo.');
  g.gatilhos = g.gatilhos.filter((q) => !(q.gatilho === gat && q.tipo === tipo));
  g.gatilhos.push({ tipo, gatilho: gat, resposta });
  db.marcar();
  return x.resp(`🤖 ✅ Nano comando criado!\n\n🔑 Gatilho: *${gat}* (${tipo})\n💬 Resposta: *${resposta}*`);
});

cmd(['nanodel', 'delgatilho'], { grupo: true, admin: true }, (x) => {
  const g = db.grupo(x.from);
  const gat = x.args.join(' ').trim().toLowerCase().replace(/^\(|\)$/g, '').replace(/^\*|\*$/g, '');
  const antes = g.gatilhos.length;
  g.gatilhos = g.gatilhos.filter((q) => q.gatilho !== gat);
  if (g.gatilhos.length === antes) return x.resp(`❌ O gatilho *${gat}* não foi encontrado neste grupo.`);
  db.marcar();
  return x.resp(`🤖 ✅ Nano comando removido: *${gat}*`);
});

cmd(['listanano', 'gatilhos'], { grupo: true, admin: true }, (x) => {
  const g = db.grupo(x.from);
  if (!g.gatilhos.length) return x.resp('🤖 Ainda não há nano comandos neste grupo.');
  const marca = { exato: '', comeca: ' (começa com)', termina: ' (termina com)' };
  return x.resp(`🧠 *Nano comandos* (${g.gatilhos.length}) — ${g.nano ? '✅ ativo' : '❌ desativado'}\n\n${g.gatilhos.slice(0, 60).map((q, i) => `${i + 1}. *${q.gatilho}*${marca[q.tipo]} → ${q.resposta.slice(0, 40)}`).join('\n')}`);
});

cmd('limparnanos', { grupo: true, admin: true }, (x) => {
  db.grupo(x.from).gatilhos = []; db.marcar();
  return x.resp('🗑️ Todos os nano comandos deste grupo foram apagados.');
});

// ================= INFORMAÇÃO =================
cmd('status', { grupo: true, admin: true }, (x) => {
  const g = db.grupo(x.from);
  const s = (v) => (v ? '✅ ativo' : '❌ desativado');
  const tipos = Object.keys(g.vendas.tipos).filter((k) => g.vendas.tipos[k]).map((t) => t.toUpperCase()).join(', ');
  return x.resp(
    `🤖 ✅ *Status dos sistemas*\n\n` +
    `📅 Plano: ${db.temPlano(g) ? `até ${fmtData(g.plano.expira)} (${restante(g.plano.expira)})` : '❌ sem plano'}\n` +
    `🔗 Antilink: ${g.antilink === 'off' ? '❌ desativado' : `✅ ${g.antilink}`}\n` +
    `🖼️ Antifoto: ${s(g.antifoto)}\n🎬 Antivídeo: ${s(g.antivideo)}\n🎙️ Antiáudio: ${s(g.antiaudio)}\n📵 Antistatus: ${s(g.antistatus)}\n` +
    `🕵️ Anticoncorrência: ${s(g.anticoncorrencia)}\n🧾 Detector: ${s(g.detector)}\n👋 Boas-vindas: ${s(g.bemvindo)}\n🧠 Nano comandos: ${s(g.nano)} (${g.gatilhos.length})\n` +
    `🛒 Compras: ${g.vendas.ativo ? `✅ ${tipos}` : '❌ desativado'}\n` +
    `⏰ Alarme: ${g.alarme && g.alarme.ativo ? `✅ abre ${g.alarme.abrir} / fecha ${g.alarme.fechar}` : '❌ desativado'}\n\n` +
    `👑 Pedido por: @${numDe(x.sender)}`, [x.sender]);
});

cmd('bot', { grupo: true }, (x) => {
  const g = db.grupo(x.from);
  if (!db.temPlano(g)) return x.resp(semPlano(g));
  return x.resp(`🤖 *Informações do bot* 🌟\n\n📛 ${cfg.nomeBot} ${cfg.versao}\n👑 Dono: ${cfg.dono.nome}\n📅 Plano até: ${fmtDataHora(g.plano.expira)}\n⏳ Dias restantes: *${restante(g.plano.expira)}*\n👤 Pedido por: @${numDe(x.sender)}`, [x.sender]);
});

cmd('limpar', { grupo: true, admin: true }, (x) => x.resp('🤖\n💨💨\n' + '\u200E\n'.repeat(80) + '❲❗❳ Limpeza de chat concluída ✅'));

// ================= DONO =================
function cmdAtivar(x) {
  const tk = x.args.join(' ').split(/[,\s]+/).filter(Boolean);
  const dias = parseInt(tk[0], 10);
  if (!(dias >= 1 && dias <= 3650)) return x.resp(`❌ Uso: ${P}${x.cmd} 30  (dias)\nOu fora do grupo: ${P}${x.cmd} 30 IDdoGrupo`);
  const jid = jidGrupo(x, tk[1]);
  if (!jid) return x.resp(`❌ Usa dentro do grupo ou: ${P}${x.cmd} 30 IDdoGrupo\n(IDs com ${P}grupos)`);
  const exp = darPlano(jid, dias);
  const aviso = `✅ *Plano ativado!* 🎉\n\n📅 Válido até: *${fmtDataHora(exp)}*\n⏳ Restam: ${restante(exp)}\n\nUse *${P}menu* para ver os comandos.\nPara vendas: ${P}addmpesa, ${P}addmola e ${P}detector on`;
  if (jid === x.from) return x.resp(aviso);
  x.sock.sendMessage(jid, { text: aviso }).catch(() => {});
  return x.resp(`✅ Plano de ${dias} dia(s) ativado em ${db.grupo(jid).nome || jid}\n📅 Até ${fmtDataHora(exp)}`);
}
cmd(['ativar', 'renovar', 'addplano', 'on'], { dono: true }, cmdAtivar);

cmd(['desativar', 'delplano', 'off'], { dono: true }, async (x) => {
  const jid = jidGrupo(x, x.args[0]);
  if (!jid) return x.resp(`❌ Usa dentro do grupo ou: ${P}desativar IDdoGrupo`);
  const g = db.grupo(jid);
  g.plano.expira = 0; g.avisoExpirado = true; db.marcar();
  x.sock.sendMessage(jid, { text: `🚫 O plano deste grupo foi *desativado*.\nContacte o dono: ${linkDono()}` }).catch(() => {});
  return jid === x.from ? undefined : x.resp('✅ Plano desativado.');
});

cmd('planos', { dono: true }, (x) => {
  const l = Object.entries(db.dados.grupos).filter(([, g]) => g.plano.expira > 0).sort((a, b) => a[1].plano.expira - b[1].plano.expira);
  if (!l.length) return x.resp('📭 Nenhum grupo com plano.');
  const ativos = l.filter(([, g]) => db.temPlano(g)).length;
  const linhas = l.slice(0, 50).map(([id, g]) => `${db.temPlano(g) ? '🟢' : '🔴'} ${g.nome || id.split('@')[0]}\n   até ${fmtData(g.plano.expira)} (${db.temPlano(g) ? restante(g.plano.expira) : 'expirado'})`).join('\n');
  return x.resp(`📋 *Planos* — ${ativos} ativo(s) de ${l.length}\n\n${linhas}`);
});

cmd('grupos', { dono: true }, async (x) => {
  const todos = Object.values(await x.sock.groupFetchAllParticipating());
  if (!todos.length) return x.resp('O bot não está em nenhum grupo.');
  const linhas = todos.map((gm, i) => {
    const g = db.grupo(gm.id);
    if (gm.subject && g.nome !== gm.subject) { g.nome = gm.subject; db.marcar(); }
    return `${i + 1}. ${db.temPlano(g) ? '🟢' : '⚪'} *${gm.subject}*\n   ${gm.id.split('@')[0]}`;
  });
  for (let i = 0; i < linhas.length; i += 25) {
    await x.resp(`👥 *Grupos* (${todos.length})${i ? ' — continuação' : ''}\n\n${linhas.slice(i, i + 25).join('\n')}`);
  }
});

cmd('avisar', { dono: true }, async (x) => {
  const t = x.args.join(' ');
  if (!t) return x.resp(`Uso: ${P}avisar texto`);
  const alvo = Object.entries(db.dados.grupos).filter(([, g]) => db.temPlano(g));
  await x.resp(`📣 A enviar para ${alvo.length} grupo(s)...`);
  let ok = 0;
  for (const [jid] of alvo) {
    try { await x.sock.sendMessage(jid, { text: `📣 *Aviso do dono*\n\n${t}` }); ok++; } catch { /* ignora */ }
    await espera(2000);
  }
  return x.resp(`✅ Enviado para ${ok}/${alvo.length} grupo(s).`);
});

cmd('sair', { dono: true, grupo: true }, async (x) => {
  await x.resp('👋 Até logo!');
  return x.sock.groupLeave(x.from);
});

// ================= EXECUTAR =================
async function executar(x) {
  const def = C[x.cmd];
  if (!def) return;
  if (def.dono && !x.ehDono) { const f = voz(x, 'negado'); return x.resp(`❌ Comando exclusivo do dono.${f ? `\n${f}` : ''}`); }
  if (def.grupo && !x.ehGrupo) return x.resp('❌ Usa este comando dentro de um grupo.');
  if (def.admin && !x.ehDono && !(await x.eAdmin())) return x.resp('❌ Só administradores do grupo podem usar este comando.');
  if (def.botAdmin && !(await x.botEAdmin())) return x.resp('❌ Preciso de ser *administrador* do grupo para fazer isso.');
  try {
    await def.fn(x);
  } catch (e) {
    console.error(`Erro no comando ${x.cmd}:`, e.message);
    await x.resp('⚠️ Ocorreu um erro ao executar o comando.').catch(() => {});
  }
}

// ---------- Comandos portados do NEXBOT LABS 8 ----------
const H = { cmd, C, onoff, alvos, restante, darPlano, jidGrupo, lerQtd, virarDia, novoCliente, rankingDe, fmtGB };
require('./comandos2')(H);
require('./comandos3')(H);
require('./comandos4')(H);
require('./comandos5')(H);
require('./revelar')(H); // .revelar e .entrar

module.exports = { executar };
