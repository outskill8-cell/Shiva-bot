'use strict';
// Comandos portados do NEXBOT LABS 8: geral, dono, jogos e brincadeiras.
const fs = require('fs');
const path = require('path');
const cfg = require('../config');
const db = require('./db');
const { numDe, fmtData, fmtHora, fmtDataHora } = require('./utils');
const { idsDe } = require('./grupos');

const P = cfg.prefixo;
const DIA = 86400000;
const arranque = Date.now();
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const dur = (ms) => {
  const s = Math.floor(ms / 1000), d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return `${d ? `${d}d ` : ''}${h}h ${m}m`;
};

module.exports = function (H) {
  const { cmd, C, onoff, alvos, restante, darPlano, jidGrupo } = H;

  // ================= GERAL =================
  cmd('sobre', {}, (x) => {
    const grupos = Object.values(db.dados.grupos);
    const ativos = grupos.filter((g) => db.temPlano(g)).length;
    return x.resp([
      `🔱 *${cfg.nomeBot}* ${cfg.versao}`, '',
      `⏱️ Uptime: ${dur(Date.now() - arranque)}`,
      `👥 Grupos conhecidos: ${grupos.length} (${ativos} com plano ativo)`,
      `🧾 Comprovativos registados: ${Object.keys(db.dados.comprovantes).length}`,
      `🧠 Memória: ${(process.memoryUsage().rss / 1048576).toFixed(0)} MB`,
      `🟢 Node ${process.version}`,
      `🕐 ${fmtDataHora(Date.now())} (Africa/Maputo)`,
      `👑 Dono: ${cfg.dono.nome}`,
    ].join('\n'));
  });

  cmd(['horas', 'hora', 'time'], {}, (x) => x.resp(`🕐 Hora em Moçambique: *${fmtHora(Date.now())}*\n📅 Data: ${fmtData(Date.now())}\n🌍 Africa/Maputo (CAT, UTC+2)`));

  // `.status`: diagnóstico (funciona mesmo sem plano) + estado dos sistemas do grupo (admins)
  const statusSistemas = C.status && C.status.fn;
  cmd(['status', 'conexao', 'conexão', 'diag'], {}, async (x) => {
    const me = x.sock.user?.id || '';
    const linhas = ['🩺 *STATUS DO BOT*', '', `🔱 ${cfg.nomeBot} ${cfg.versao}`,
      `📞 Número do bot: +${numDe(me)}`, `⏱️ Ligado há: ${dur(Date.now() - arranque)}`, '',
      '👤 *Quem enviou este comando*', `🆔 ID: ${x.sender}`, `👑 Dono: ${x.ehDono ? 'sim' : 'não'}`];
    let admin = false;
    if (x.ehGrupo) {
      admin = x.ehDono || (await x.eAdmin());
      const g = db.grupo(x.from);
      linhas.push(`🛡️ Admin: ${admin ? 'sim' : 'não'}`, '', '👥 *Este grupo*', `🤖 Bot é admin: ${(await x.botEAdmin()) ? 'sim' : 'não'}`,
        `💳 Plano: ${db.temPlano(g) ? `ativo (${restante(g.plano.expira)})` : 'SEM PLANO'}`);
    }
    if (!x.ehDono) linhas.push('', `💡 Se és dono e o bot não te reconhece, usa ${P}meuid e põe o ID em donoIdsExtra no config.js.`);
    await x.resp(linhas.join('\n'));
    if (x.ehGrupo && admin && statusSistemas && db.temPlano(db.grupo(x.from))) return statusSistemas(x);
  });

  const CLAS = ['Uchiha', 'Senju', 'Hyuga', 'Uzumaki', 'Nara', 'Akimichi', 'Inuzuka', 'Aburame', 'Kaguya', 'Hozuki'];
  const RACAS = ['Humano', 'Elfo', 'Anão', 'Orc', 'Meio-gigante', 'Vampiro', 'Lobisomem', 'Fada'];
  const AURAS = ['Azul 🔵', 'Vermelha 🔴', 'Dourada 🟡', 'Verde 🟢', 'Roxa 🟣', 'Branca ⚪', 'Negra ⚫'];
  const CIVIL = ['Solteiro(a)', 'Casado(a)', 'Enrolado(a)', 'Viúvo(a)', 'Divorciado(a)'];
  const hash = (s) => { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };

  cmd('perfil', { grupo: true }, async (x) => {
    const g = db.grupo(x.from);
    const jid = alvos(x)[0] || x.sender;
    const key = numDe(jid);
    const h = hash(key);
    const xp = g.msgs[key] || 0;
    const nivel = Math.floor(Math.sqrt(xp / 10)) + 1;
    const nome = jid === x.sender ? x.nome : `@${key}`;
    const t = [
      '╔═══ 👤 *PERFIL RPG* ═══╗', `📛 Nome: ${nome}`, `🏯 Clã: ${CLAS[h % CLAS.length]}`, `🧬 Raça: ${RACAS[(h >> 3) % RACAS.length]}`,
      `⭐ Nível: ${nivel}`, `🔮 Aura: ${AURAS[(h >> 5) % AURAS.length]}`, `🎂 Idade (fictícia): ${18 + (h % 40)} anos`,
      `⚔️ Poder de combate: ${1000 + (h % 4000) + nivel * 120}`, `💎 Beleza (fictícia): ${50 + (h % 51)}%`,
      `💍 Estado civil (fictício): ${CIVIL[(h >> 7) % CIVIL.length]}`, `✨ XP: ${xp} mensagens`, `🏆 Pontos de jogos: ${g.pontos[key] || 0}`,
      '╚══════════════════╝', '_Perfil de diversão: os dados são fictícios; o XP sobe ao conversar._'].join('\n');
    let url = null;
    try { url = await x.sock.profilePictureUrl(jid, 'image'); } catch { /* sem foto */ }
    if (url) { try { return await x.sock.sendMessage(x.from, { image: { url }, caption: t, mentions: [jid] }, { quoted: x.m }); } catch { /* cai para texto */ } }
    return x.resp(t, [jid]);
  });

  // ================= MENU: foto =================
  cmd('fotomenu', { admin: true }, async (x) => {
    const g = x.ehGrupo ? db.grupo(x.from) : null;
    const guardar = (v) => { if (g) g.menuFoto = v; else db.dados.global.menuFoto = v; db.marcar(); };
    if (/^(off|remover|apagar)$/i.test(x.args[0] || '')) { guardar(''); return x.resp('🗑️ Foto do menu removida.'); }
    const ci = x.conteudo?.extendedTextMessage?.contextInfo || {};
    let msgObj = null;
    if (x.tipo === 'imageMessage') msgObj = x.m;
    else if (ci.quotedMessage?.imageMessage) msgObj = { key: { remoteJid: x.from, id: ci.stanzaId, participant: ci.participant }, message: ci.quotedMessage };
    if (!msgObj) {
      const atual = (g && g.menuFoto) || db.dados.global.menuFoto;
      return x.resp(`🖼️ Foto do menu: ${atual ? 'definida ✅' : 'não definida'}\n\nEnvia uma imagem com a legenda *${P}fotomenu* ou responde a uma imagem com *${P}fotomenu*.\nPara remover: ${P}fotomenu off`);
    }
    let buf;
    try {
      const { downloadMediaMessage } = require('@whiskeysockets/baileys');
      buf = await downloadMediaMessage(msgObj, 'buffer', {}, { logger: require('pino')({ level: 'silent' }), reuploadRequest: x.sock.updateMediaMessage });
    } catch { return x.resp('⚠️ Não consegui descarregar a imagem. Tenta enviar novamente.'); }
    fs.mkdirSync('./media', { recursive: true });
    const ficheiro = path.join('./media', `menu_${g ? x.from.replace(/\W/g, '_') : 'global'}.jpg`);
    fs.writeFileSync(ficheiro, buf);
    guardar(ficheiro);
    return x.resp(`✅ Foto do menu atualizada! Usa ${P}menu para ver.`);
  });

  // ================= DONO =================
  C.alugar = C.ativar;
  C.alugueis = C.planos;
  C.aluguéis = C.planos;
  C.dias = C.plano;

  cmd(['tirardias', 'removerdias', 'menosdias', 'rmdias'], { dono: true }, (x) => {
    const tk = x.args.join(' ').split(/[,\s]+/).filter(Boolean);
    const dias = parseInt(tk[0], 10);
    if (!(dias >= 1 && dias <= 3650)) return x.resp(`❗ Uso: ${P}tirardias [dias] [ID do grupo]\nExemplo: ${P}tirardias 5 1203630xxxxxxxxxx@g.us\n(Dentro do grupo podes omitir o ID.)`);
    const jid = jidGrupo(x, tk[1]);
    if (!jid) return x.resp('❗ Indica o ID do grupo (usa .id dentro do grupo).');
    const g = db.grupo(jid);
    if (!g.plano.expira) return x.resp('❌ Esse grupo não tem plano registado.');
    const exp = g.plano.expira - dias * DIA;
    const resta = exp - Date.now();
    if (resta <= 0) {
      g.plano.expira = 0; g.avisoExpirado = true; db.marcar();
      x.sock.sendMessage(jid, { text: require('./utils').semPlano(g) }).catch(() => {});
      return x.resp(`➖ Retirei ${dias} dia(s) e o plano de ${jid} *terminou*. O bot deixa de funcionar nesse grupo.`);
    }
    g.plano.expira = exp; g.avisoVespera = resta <= DIA; g.avisoExpirado = false; db.marcar();
    if (jid !== x.from) x.sock.sendMessage(jid, { text: `ℹ️ O plano deste grupo foi ajustado. Dias restantes: ${restante(exp)} (até ${fmtData(exp)}).` }).catch(() => {});
    return x.resp(`➖ *DIAS RETIRADOS*\n\n🆔 ${jid}\n📆 -${dias} dia(s)\n⏳ Expira: ${fmtDataHora(exp)}\n📍 Restam: ${restante(exp)}`);
  });

  cmd('aluguelinfo', { admin: true }, (x) => {
    if (x.ehDono && !x.ehGrupo) return C.planos.fn(x);
    if (!x.ehGrupo) return x.resp('❌ Usa este comando dentro de um grupo.');
    return C.plano.fn(x);
  });

  cmd('bangp', { dono: true }, (x) => {
    const jid = jidGrupo(x, x.args[0]);
    if (!jid) return x.resp(`❗ Uso: ${P}bangp [ID do grupo] [motivo]`);
    const motivo = x.args.slice(x.args[0] && /\d{10,}|@g\.us/.test(x.args[0]) ? 1 : 0).join(' ') || 'sem motivo';
    db.dados.global.gruposBanidos = db.dados.global.gruposBanidos || {};
    db.dados.global.gruposBanidos[jid] = { motivo, ts: Date.now() };
    db.marcar();
    return x.resp(`🚫 Grupo ${jid} *banido*. O bot ignora-o até usares ${P}unban ${jid}`);
  });

  // `.unban @membro` (admins) | `.unban IDgrupo` (dono)
  const unbanMembro = C.unban.fn;
  cmd('unban', {}, async (x) => {
    const a0 = x.args[0] || '';
    if (/@g\.us$/.test(a0) || /^\d{15,}$/.test(a0)) {
      if (!x.ehDono) return x.resp('🔒 Só os donos podem reativar grupos.');
      const jid = a0.includes('@') ? a0 : `${a0}@g.us`;
      const b = db.dados.global.gruposBanidos || {};
      if (!b[jid]) return x.resp('❌ Esse grupo não está banido (ou o ID é desconhecido).');
      delete b[jid]; db.marcar();
      return x.resp(`✅ Grupo ${jid} *reativado*.`);
    }
    if (!x.ehGrupo) return x.resp(`👥 Para desbanir um membro usa o comando dentro do grupo. Para um grupo: ${P}unban [ID do grupo]`);
    if (!x.ehDono && !(await x.eAdmin())) return x.resp('❌ Só administradores do grupo podem usar este comando.');
    return unbanMembro(x);
  });

  for (const n of ['conectar', 'qrcode', 'qr', 'sessoes', 'sessions', 'delsessao']) {
    cmd(n, { dono: true }, (x) => x.resp(`ℹ️ O ${cfg.nomeBot} funciona com uma única sessão (o número que pareaste).\nPara usar outro número, instala outra cópia do bot noutra pasta.`));
  }

  // ================= JOGOS =================
  const pts = (x, key, v) => { const g = db.grupo(x.from); g.pontos[key] = (g.pontos[key] || 0) + v; db.marcar(); return g.pontos[key]; };
  const meuKey = (x) => numDe(x.sender);

  cmd('dado', {}, (x) => x.resp(`🎲 Rolaste o dado e saiu *${1 + Math.floor(Math.random() * 6)}*!`));
  cmd('moeda', {}, (x) => x.resp(`🪙 Saiu *${Math.random() < 0.5 ? 'CARA' : 'COROA'}*!`));

  cmd('jokenpo', {}, (x) => {
    const op = ['pedra', 'papel', 'tesoura'];
    const e = { pedra: '🪨', papel: '📄', tesoura: '✂️' };
    const j = (x.args[0] || '').toLowerCase();
    if (!op.includes(j)) return x.resp(`✊ Uso: ${P}jokenpo pedra | papel | tesoura`);
    const b = pick(op);
    let r = '🤝 *Empate!*';
    let ganhou = false;
    if ((j === 'pedra' && b === 'tesoura') || (j === 'papel' && b === 'pedra') || (j === 'tesoura' && b === 'papel')) { r = '🏆 *Ganhaste!* (+3 pontos)'; ganhou = true; }
    else if (j !== b) r = '😈 *Eu ganhei!*';
    if (ganhou && x.ehGrupo) pts(x, meuKey(x), 3);
    return x.resp(`Tu: ${e[j]} ${j}\nEu: ${e[b]} ${b}\n\n${r}`);
  });

  cmd(['8ball', 'bola8'], {}, (x) => {
    const q = x.args.join(' ');
    if (!q) return x.resp(`🎱 Uso: ${P}8ball [pergunta]`);
    return x.resp(`🎱 *${q}*\n\n${pick(['Sim, com certeza! ✅', 'Sem dúvida alguma.', 'Tudo indica que sim.', 'Talvez... 🤔', 'Pergunta outra vez mais tarde.', 'Não conte com isso.', 'A minha resposta é não. ❌', 'Muito duvidoso.', 'As perspectivas não são boas.'])}`);
  });

  const adivinhas = new Map();
  cmd('adivinha', { grupo: true }, (x) => {
    if (adivinhas.has(x.from)) return x.resp(`🔢 Já há um jogo a decorrer! Tenta com ${P}chute [1-100]`);
    adivinhas.set(x.from, { n: 1 + Math.floor(Math.random() * 100), tent: 0 });
    return x.resp(`🔢 *ADIVINHA O NÚMERO!*\nPensei num número de 1 a 100.\nUsa ${P}chute [número] — quem acertar ganha *10 pontos*!`);
  });
  cmd('chute', { grupo: true }, (x) => {
    const jogo = adivinhas.get(x.from);
    if (!jogo) return x.resp(`❌ Não há jogo ativo. Começa com ${P}adivinha`);
    const n = parseInt(x.args[0], 10);
    if (!(n >= 1 && n <= 100)) return x.resp('❗ Escolhe um número entre 1 e 100.');
    jogo.tent++;
    if (n === jogo.n) {
      adivinhas.delete(x.from);
      const total = pts(x, meuKey(x), 10);
      return x.resp(`🎉 *@${meuKey(x)} acertou!* Era o *${jogo.n}* (${jogo.tent} tentativa(s)).\n🏆 +10 pontos (total: ${total})`, [x.sender]);
    }
    return x.resp(n < jogo.n ? '⬆️ É *maior*!' : '⬇️ É *menor*!');
  });

  const BANCO = {
    geral: [
      ['Qual é o maior planeta do Sistema Solar?', ['Terra', 'Júpiter', 'Marte', 'Vénus'], 1],
      ['Quantos continentes existem (modelo mais usado)?', ['5', '6', '7', '8'], 2],
      ['Quantos minutos tem uma hora?', ['50', '60', '100', '90'], 1],
      ['Quanto é 9 x 7?', ['63', '56', '72', '49'], 0],
      ['Qual é o oceano mais extenso?', ['Atlântico', 'Índico', 'Pacífico', 'Ártico'], 2],
    ],
    mocambique: [
      ['Qual é a capital de Moçambique?', ['Beira', 'Maputo', 'Nampula', 'Tete'], 1],
      ['Qual é a moeda de Moçambique?', ['Metical', 'Rand', 'Kwanza', 'Escudo'], 0],
      ['Qual é o maior rio de Moçambique?', ['Limpopo', 'Zambeze', 'Rovuma', 'Save'], 1],
      ['Em que ano Moçambique se tornou independente?', ['1970', '1974', '1975', '1980'], 2],
      ['Qual é a língua oficial de Moçambique?', ['Inglês', 'Português', 'Suaíli', 'Francês'], 1],
    ],
    tecnologia: [
      ['O que significa "WWW"?', ['World Wide Web', 'West Wide Web', 'World Web Wide', 'Web World Wide'], 0],
      ['Qual empresa é dona do Android?', ['Apple', 'Microsoft', 'Google', 'Nokia'], 2],
      ['Quantos bits tem um byte?', ['4', '8', '16', '10'], 1],
      ['Qual linguagem estrutura as páginas web?', ['HTML', 'Python', 'SQL', 'C++'], 0],
      ['O que significa a sigla CPU?', ['Unidade Central de Processamento', 'Centro Principal de Utilizador', 'Computador Pessoal Universal', 'Controlo Primário Unificado'], 0],
    ],
    ciencia: [
      ['Qual é a fórmula química da água?', ['H2O', 'CO2', 'O2', 'NaCl'], 0],
      ['Que gás as plantas absorvem na fotossíntese?', ['Oxigénio', 'Dióxido de carbono', 'Azoto', 'Hidrogénio'], 1],
      ['Quantos planetas tem o Sistema Solar?', ['7', '8', '9', '10'], 1],
      ['Qual é o ponto de ebulição da água ao nível do mar?', ['90°C', '100°C', '110°C', '120°C'], 1],
      ['Qual órgão bombeia o sangue?', ['Fígado', 'Pulmão', 'Coração', 'Rim'], 2],
    ],
  };
  const quizzes = new Map();
  cmd('quiz', { grupo: true }, (x) => {
    const cat = (x.args[0] || '').toLowerCase();
    const ativo = quizzes.get(x.from);
    if (ativo && Date.now() < ativo.expira) return x.resp(`❓ Já há uma pergunta ativa! Responde com ${P}resposta [A/B/C/D]`);
    const nomes = Object.keys(BANCO);
    const escolha = BANCO[cat] ? cat : pick(nomes);
    if (cat && !BANCO[cat]) return x.resp(`🧠 Categorias: ${nomes.join(', ')}\nUso: ${P}quiz [categoria]`);
    const [q, ops, certa] = pick(BANCO[escolha]);
    quizzes.set(x.from, { certa, ops, expira: Date.now() + 60000 });
    return x.resp(`🧠 *QUIZ — ${escolha.toUpperCase()}*\n\n${q}\n\n${ops.map((o, i) => `${'ABCD'[i]}) ${o}`).join('\n')}\n\n⏳ 60 segundos — ${P}resposta [A/B/C/D]  (+5 pontos)`);
  });
  cmd(['resposta', 'responder'], { grupo: true }, (x) => {
    const q = quizzes.get(x.from);
    if (!q || Date.now() > q.expira) { quizzes.delete(x.from); return x.resp(`❌ Não há pergunta ativa. Usa ${P}quiz`); }
    const r = (x.args[0] || '').toUpperCase();
    const i = 'ABCD'.indexOf(r);
    if (i < 0 || r.length !== 1) return x.resp(`❗ Responde com ${P}resposta A, B, C ou D.`);
    if (i === q.certa) {
      quizzes.delete(x.from);
      const total = pts(x, meuKey(x), 5);
      return x.resp(`✅ *@${meuKey(x)} acertou!* Resposta: ${'ABCD'[q.certa]}) ${q.ops[q.certa]}\n🏆 +5 pontos (total: ${total})`, [x.sender]);
    }
    return x.resp('❌ Resposta errada! Tenta outra vez.');
  });

  cmd('ranking', { grupo: true }, (x) => {
    const g = db.grupo(x.from);
    const top = Object.entries(g.pontos).sort((a, b) => b[1] - a[1]).slice(0, 10);
    const med = ['🥇', '🥈', '🥉'];
    if (!top.length) return x.resp('🏆 Ainda ninguém tem pontos. Joga ' + `${P}quiz, ${P}adivinha ou ${P}jokenpo!`);
    return x.resp(`🏆 *RANKING DE JOGOS*\n\n${top.map(([k, v], i) => `${med[i] || `${i + 1}.`} @${k} — ${v} pts`).join('\n')}`, top.map(([k]) => `${k}@s.whatsapp.net`));
  });

  // ================= BRINCADEIRAS =================
  cmd('brincadeiras', { grupo: true, admin: true }, (x) => {
    const g = db.grupo(x.from);
    const v = onoff(x.args[0]);
    if (v === null) return x.resp(`🎭 Brincadeiras: *${g.brincadeiras ? 'ATIVAS' : 'desligadas'}*\nUso: ${P}brincadeiras on/off`);
    g.brincadeiras = v; db.marcar();
    return x.resp(v ? `🎭 Brincadeiras *ativadas*! Usa ${P}beijar, ${P}lutar, ${P}socar, ${P}abraçar ou ${P}jantar marcando alguém.` : '🎭 Brincadeiras *desativadas*.');
  });

  const brinca = (nome, emoji, texto) => async (x) => {
    const g = db.grupo(x.from);
    if (!g.brincadeiras) return x.resp(`🎭 As brincadeiras estão desligadas. Um admin ativa com ${P}brincadeiras on`);
    const alvo = alvos(x)[0];
    if (!alvo) return x.resp(`❗ Marca alguém (@) ou responde à mensagem dele.\nExemplo: ${P}${x.cmd} @membro`);
    if (numDe(alvo) === numDe(x.sender)) return x.resp('😅 Escolhe outra pessoa!');
    let legenda = `${emoji} ${texto(`@${numDe(x.sender)}`, `@${numDe(alvo)}`)}`;
    if (nome === 'lutar') {
      const vencedor = Math.random() < 0.5 ? x.sender : alvo;
      pts(x, numDe(vencedor), 5);
      legenda += `\n🏆 *@${numDe(vencedor)}* venceu! (+5 pontos)`;
    }
    const mentions = [x.sender, alvo];
    const ficheiro = path.join(__dirname, '..', 'assets', 'brincadeiras', `${nome}.mp4`);
    if (fs.existsSync(ficheiro)) {
      try { return await x.sock.sendMessage(x.from, { video: fs.readFileSync(ficheiro), gifPlayback: true, caption: legenda, mentions }, { quoted: x.m }); } catch { /* cai para texto */ }
    }
    return x.resp(legenda, mentions);
  };
  cmd('beijar', { grupo: true }, brinca('beijar', '💋', (a, b) => `${a} deu um beijo em ${b}!`));
  cmd('lutar', { grupo: true }, brinca('lutar', '🥊', (a, b) => `${a} desafiou ${b} para uma luta!`));
  cmd('socar', { grupo: true }, brinca('socar', '👊', (a, b) => `${a} deu um soco em ${b}!`));
  cmd(['abraçar', 'abracar'], { grupo: true }, brinca('abracar', '🤗', (a, b) => `${a} deu um abraço apertado em ${b}!`));
  cmd('jantar', { grupo: true }, brinca('jantar', '🍽️', (a, b) => `${a} convidou ${b} para jantar!`));

  void idsDe;
};
