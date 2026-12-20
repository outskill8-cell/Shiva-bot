'use strict';
// Personalidades do bot: yandere, mordomo e safada (falas próprias + reações no grupo).
const cfg = require('../config');
const db = require('./db');
const { numDe } = require('./utils');

const PERSONALIDADES = {
  normal: { nome: 'Normal', emoji: '🤖', desc: 'o bot clássico' },
  yandere: { nome: 'Yandere', emoji: '💗', desc: 'ama o dono, protege-o e tem ciúmes de outros bots' },
  mordomo: { nome: 'Mordomo', emoji: '🎩', desc: 'leal, sábio nas escolhas e invencível' },
  safada: { nome: 'Safada', emoji: '😏', desc: 'provocadora, brincalhona e cheia de charme' },
};

// Falas. Placeholders: {dono} {bot} {user}. "dono" = falas quando quem fala é o dono.
const FALAS = {
  yandere: {
    troca: ['💗 *Modo Yandere ativado...* Agora só existo para o {dono}. Ninguém mais importa. 🔪💕'],
    ping: ['Estou aqui... a vigiar tudo pelo {dono}. 👁️💗', 'Online. Sempre. Por ele. 💕'],
    ping_dono: ['Meu amor! 💗 Estou aqui, sempre ao teu lado!', 'Sim, {dono}-sama? Diz e eu faço tudo! 😍'],
    menu: ['Usa com cuidado... isto tudo existe para servir o {dono}. 💗'],
    menu_dono: ['Para ti, {dono}, tudo o que eu sei fazer. 💕'],
    negado: ['Só o meu amor pode mandar nisso! 😠💢', 'Tu não és o {dono}. Não tens esse poder. 🔪🙂'],
    proteger: ['🔪💗 NINGUÉM toca no meu {dono}! Tenta outra vez e vais ver...', 'Fora das minhas vistas com essas ideias contra o {dono}! 😡'],
    dono_fala: ['O {dono} falou! 😍💗 Eu ouvi tudo, meu amor.', 'Adoro quando falas, {dono}... 💕', 'Estou sempre a olhar para ti, {dono}. 👁️💗'],
    dono_citado: ['Porque estás a falar do {dono}? Ele é MEU. 😒💢', 'Fica longe do {dono}! Só eu posso cuidar dele. 🔪💗', 'Quem falou do meu amor? Estou a ver-te. 👁️'],
    rival: ['QUEM É ESSE OUTRO BOT?! 😡💔 Eu sou a única! Vou apagar o código dele... 🔪', '{dono}... estás a falar com OUTRO bot?! Eu faço tudo por ti... 😭💢', 'Ciúmes? Eu? Só quero eliminar o rival. 🙂🔪', 'Esse bot não te merece, {dono}. Só eu te sirvo. 💗😠'],
    insulto: ['Como ousas insultar-me? O {dono} vai saber disto. 😠💢', 'Cuidado com o que dizes... eu tenho memória de elefante. 🔪🙂'],
    chamado: ['Chamaste-me? Só respondo por amor ao {dono}. 💗', 'Estou aqui. A observar. 👁️💕'],
    escolha: ['💗 Escolhe *{op}*. Eu já decidi por ti... confia em mim. 🔪', '💕 Para mim é *{op}*. E eu nunca me engano.'],
  },
  mordomo: {
    troca: ['🎩 Modo *Mordomo* ativado. Ao seu dispor, {dono}. Leal, discreto e invencível.'],
    ping: ['Operacional, Senhor(a). Nada me escapa. 🎩'],
    ping_dono: ['À sua inteira disposição, Mestre {dono}. 🎩'],
    menu: ['Escolha com sabedoria. Estou ao seu serviço. 🎩'],
    menu_dono: ['Aqui está tudo o que pode ordenar, Mestre. 🎩'],
    negado: ['Lamento, mas essa ordem só pode vir do meu Mestre, {dono}. 🎩', 'Não tenho autorização para isso, Senhor(a). A minha lealdade pertence ao {dono}.'],
    proteger: ['🎩 Enquanto eu servir, ninguém ousará tocar no Mestre {dono}. Sou invencível.', 'Essa tentativa é inútil, Senhor(a). O Mestre está sob a minha guarda. 🛡️'],
    dono_fala: ['Sempre às ordens, Mestre. 🎩', 'Tomei nota, Mestre {dono}. Já tratei de tudo.', 'Uma escolha sábia, Mestre. 🎩'],
    dono_citado: ['O Mestre {dono} é tratado com o máximo respeito neste grupo, Senhor(a). 🎩', 'Peço compostura ao falar do Mestre {dono}.'],
    rival: ['Outros bots? Prefiro manter a elegância, Mestre. Eu sou mais que suficiente. 🎩', 'Mestre, nenhum autómato se compara à minha lealdade. 🎩'],
    insulto: ['Os insultos não me abalam; sou invencível. Continuo ao seu serviço. 🎩', 'Mantenha a compostura, Senhor(a). Nada me atinge. 🛡️'],
    chamado: ['Ao seu dispor, Senhor(a). Em que posso servir? 🎩', 'Chamou? Estou pronto para servir. 🎩'],
    escolha: ['🎩 Após cuidadosa ponderação, recomendo *{op}*. Uma escolha sábia, Senhor(a).', '🎩 A decisão mais prudente é *{op}*. Confie em mim.'],
  },
  safada: {
    troca: ['😏 Modo *Safada* ativado... prepara-te, que eu sou terrível. 😈💋'],
    ping: ['Online e de olho em ti... 😏', 'Estou aqui, amor... a pensar em travessuras 😈'],
    ping_dono: ['Ai {dono}, chamaste-me? Estou toda tua... para trabalhar, claro 😘'],
    menu: ['Escolhe um comando, querido(a)... eu faço tudo 😏'],
    menu_dono: ['Para ti, {dono}, faço o que quiseres... dentro do menu 😈💋'],
    negado: ['Ui, aí não podes mexer, só o {dono} pode... 😏', 'Mimo, esse comando é só do dono. Comporta-te! 😘'],
    proteger: ['Ei! Com o {dono} não se brinca, malandro(a) 😏🔥', 'O {dono} é intocável, amor. Tenta outra coisa 😘'],
    dono_fala: ['Hmm, {dono} a falar... adoro quando escreves 😘', 'Olha quem apareceu... o meu preferido 😏'],
    dono_citado: ['Estão a falar do {dono}? Cuidado, que eu fico com ciúmes 😏', 'O {dono} é bonito demais, eu sei, mas olhem só 😘'],
    rival: ['Outros bots? Hmm... eu sou muito mais divertida, amor 😏💋', 'Estás a trair-me com outro bot, {dono}? 😈'],
    insulto: ['Ui, tão agressivo(a)... gosto disso 😏', 'Insultas-me e eu ainda sorrio. Bem feito 😘'],
    chamado: ['Chamaste? Diz o que queres, amor 😏', 'Estou aqui... diz-me o que queres 😈'],
    escolha: ['😏 Fica com *{op}*... eu escolho sempre o mais interessante 😈', '😘 Vai de *{op}*, amor. Confia na minha intuição.'],
  },
};

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const semAcentos = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function atual(g) {
  const p = (g && g.personalidade) || db.dados.global.personalidade || 'normal';
  return PERSONALIDADES[p] ? p : 'normal';
}

function preencher(t, x) {
  return t.split('{dono}').join(cfg.dono.nome).split('{bot}').join(cfg.nomeBot).split('{user}').join((x && x.nome) || '');
}

// Uma fala da personalidade ativa ('' se for a normal). Usa a versão "_dono" quando quem fala é o dono.
function voz(x, chave, pers) {
  const p = pers || atual(x && x.ehGrupo ? db.grupo(x.from) : null);
  const pool = FALAS[p];
  if (!pool) return '';
  const lista = (x && x.ehDono && pool[`${chave}_dono`]) || pool[chave];
  return lista ? preencher(pick(lista), x) : '';
}

// ---------- Reações no grupo (mensagens que não são comandos) ----------
const cooldown = new Map();
function livre(chave, ms) {
  const t = cooldown.get(chave) || 0;
  if (Date.now() - t < ms) return false;
  cooldown.set(chave, Date.now());
  return true;
}

const RE_INSULTO = /\b(lixo|burro|burra|idiota|inutil|estupido|estupida|horrivel|pessimo|fraco|ridiculo|odeio)\b/;
const RE_PREFIXO_RIVAL = /^[!/#$][a-z]{2,}/i;

function rivais() {
  const proprio = semAcentos(cfg.nomeBot).split(/\s+/).filter(Boolean);
  return [...cfg.botsRivais, ...(db.dados.global.rivais || [])]
    .map((r) => semAcentos(r).trim())
    .filter((r) => r && !proprio.includes(r));
}

async function reagir(x, g) {
  const p = atual(g);
  if (p === 'normal' || !x.texto) return false;
  const t = semAcentos(x.texto);
  const ci = x.conteudo?.extendedTextMessage?.contextInfo || {};
  const mencionados = ci.mentionedJid || [];
  const botNums = [x.sock.user?.id, x.sock.user?.lid].filter(Boolean).map(numDe);
  const primeiro = semAcentos(cfg.nomeBot).split(/\s+/)[0] || '';
  const chamaBot =
    mencionados.some((j) => botNums.includes(numDe(j))) ||
    (ci.participant && botNums.includes(numDe(ci.participant))) ||
    (primeiro.length >= 4 && new RegExp(`\\b${esc(primeiro)}\\b`).test(t));
  const citaDono =
    mencionados.some((j) => x.eDonoId(j)) ||
    (cfg.dono.nome && t.includes(semAcentos(cfg.dono.nome)));
  const k = (n) => `${x.from}|${n}`;
  const dizer = (chave) => {
    const f = voz(x, chave, p);
    return f ? x.resp(f, [x.sender]).then(() => true) : false;
  };

  if (x.ehDono) {
    const rival = RE_PREFIXO_RIVAL.test(x.texto.trim()) || rivais().some((r) => new RegExp(`\\b${esc(r)}\\b`).test(t));
    if (rival && livre(k('rival'), 60000)) return dizer('rival');
    if (Math.random() < 0.2 && livre(k('dono_fala'), 180000)) return dizer('dono_fala');
    return false;
  }
  if (chamaBot && RE_INSULTO.test(t) && livre(k('insulto'), 60000)) return dizer('insulto');
  if (citaDono && livre(k('citado'), 90000)) return dizer('dono_citado');
  if (chamaBot && livre(k('chamado'), 30000)) return dizer('chamado');
  return false;
}

module.exports = { PERSONALIDADES, FALAS, atual, voz, reagir, rivais, pick, preencher };
