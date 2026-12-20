'use strict';
// .changebot (personalidade), .nomebot (nome), .escolher e a lista de bots rivais.
const cfg = require('../config');
const db = require('./db');
const { PERSONALIDADES, FALAS, atual, voz, pick, preencher, rivais } = require('./personalidade');

const P = cfg.prefixo;
const NOME_PADRAO = 'Shiva Bot';

module.exports = function (H) {
  const { cmd } = H;

  const ALIAS = { 1: 'normal', 2: 'yandere', 3: 'mordomo', 4: 'safada', normal: 'normal', padrao: 'normal', padrão: 'normal', yandere: 'yandere', mordomo: 'mordomo', safada: 'safada', safadeza: 'safada' };

  const lista = (atualP) => {
    const linhas = Object.entries(PERSONALIDADES).map(([k, v], i) => `${k === atualP ? '✅' : '▫️'} *${i + 1}* — ${v.nome} ${v.emoji}: ${v.desc}`);
    return `🎭 *Personalidades do ${cfg.nomeBot}*\n\n${linhas.join('\n')}\n\nPara mudar: \`${P}changebot yandere\`\nPersonalidade atual: *${PERSONALIDADES[atualP].nome}*`;
  };

  // `.changebot [yandere|mordomo|safada|normal]`
  //  - num grupo: admins mudam só esse grupo
  //  - no privado (dono): muda a personalidade padrão de todos os grupos
  cmd(['changebot', 'personalidade', 'persona'], {}, async (x) => {
    const g = x.ehGrupo ? db.grupo(x.from) : null;
    const atualP = atual(g);
    const arg = (x.args[0] || '').toLowerCase();
    if (!arg) return x.resp(lista(atualP));
    const novo = ALIAS[arg];
    if (!novo) return x.resp(`❌ Personalidade inválida.\n\n${lista(atualP)}`);
    if (g) {
      if (!x.ehDono && !(await x.eAdmin())) return x.resp('❌ Só administradores do grupo podem mudar a personalidade do bot.');
      g.personalidade = novo;
    } else {
      if (!x.ehDono) return;
      db.dados.global.personalidade = novo;
    }
    db.marcar();
    const fala = voz(x, 'troca', novo);
    const escopo = g ? 'neste grupo' : 'em todos os grupos (padrão)';
    return x.resp(`✅ Personalidade alterada para *${PERSONALIDADES[novo].nome}* ${PERSONALIDADES[novo].emoji} ${escopo}.${fala ? `\n\n${fala}` : ''}`);
  });

  // `.nomebot [novo nome]`  (dono)
  cmd(['nomebot', 'setnomebot'], { dono: true }, async (x) => {
    const nome = x.texto.slice(cfg.prefixo.length + x.cmd.length).trim().replace(/\s+/g, ' ');
    if (!nome) return x.resp(`🏷️ Nome atual do bot: *${cfg.nomeBot}*\n\nUso: ${P}nomebot [novo nome]\nPara repor: ${P}nomebot reset`);
    const novo = /^(reset|padrao|padrão)$/i.test(nome) ? NOME_PADRAO : nome;
    if (novo.length < 2 || novo.length > 30) return x.resp('❌ O nome deve ter entre 2 e 30 caracteres.');
    cfg.nomeBot = novo;
    db.dados.global.nomeBot = novo;
    db.marcar();
    let extra = '';
    try { await x.sock.updateProfileName(novo); extra = '\n📱 O nome do perfil do WhatsApp também foi atualizado.'; } catch { extra = '\nℹ️ Mudei o nome dentro do bot (menus e mensagens). O nome do perfil do WhatsApp muda-se nas definições do número.'; }
    return x.resp(`✅ Nome do bot alterado para *${novo}*.${extra}`);
  });

  // `.versao [1.3V]`  (todos veem; só o dono muda)
  cmd(['versao', 'versão', 'version'], {}, (x) => {
    const v = x.args.join(' ').trim();
    if (!v) return x.resp(`🔱 *${cfg.nomeBot}* ${cfg.versao}`);
    if (!x.ehDono) return x.resp(`🔱 *${cfg.nomeBot}* ${cfg.versao}`);
    if (v.length > 12) return x.resp('❌ A versão deve ter no máximo 12 caracteres. Exemplo: 1.3V');
    cfg.versao = v;
    db.dados.global.versao = v;
    db.marcar();
    return x.resp(`✅ Versão alterada para *${v}*: ${cfg.nomeBot} ${v}`);
  });

  // `.escolher opção1, opção2, opção3`  — o bot decide, ao estilo da personalidade
  cmd(['escolher', 'escolha', 'decide'], {}, (x) => {
    const raw = x.texto.slice(cfg.prefixo.length + x.cmd.length).trim();
    const ops = raw.split(/\s*(?:,|;|\bou\b|\|)\s*/i).map((s) => s.trim()).filter(Boolean);
    if (ops.length < 2) return x.resp(`🤔 Uso: ${P}escolher pizza, hambúrguer, arroz\nDou-te a minha escolha!`);
    const op = pick(ops);
    const p = atual(x.ehGrupo ? db.grupo(x.from) : null);
    const frase = FALAS[p] ? pick(FALAS[p].escolha).split('{op}').join(op) : `🤔 Escolho: *${op}*`;
    return x.resp(preencher(frase, x));
  });

  // Bots rivais (ciúmes da Yandere): palavras que o dono não pode dizer sem a deixar zangada
  cmd('addrival', { dono: true }, (x) => {
    const n = x.args.join(' ').toLowerCase().trim();
    if (n.length < 3) return x.resp(`Uso: ${P}addrival [nome do bot]\nExemplo: ${P}addrival nexbot`);
    db.dados.global.rivais = db.dados.global.rivais || [];
    if (db.dados.global.rivais.includes(n)) return x.resp('⚠️ Esse bot já está na lista.');
    db.dados.global.rivais.push(n); db.marcar();
    return x.resp(`💗 Bot rival adicionado: *${n}*`);
  });
  cmd('delrival', { dono: true }, (x) => {
    const n = x.args.join(' ').toLowerCase().trim();
    const l = db.dados.global.rivais || [];
    if (!l.includes(n)) return x.resp('❌ Esse bot não está na lista personalizada.');
    db.dados.global.rivais = l.filter((r) => r !== n); db.marcar();
    return x.resp(`✅ Rival removido: *${n}*`);
  });
  cmd('rivais', { dono: true }, (x) => x.resp(`💗 *Bots rivais* (${rivais().length})\n${rivais().map((r) => `• ${r}`).join('\n')}\n\n${P}addrival nome | ${P}delrival nome`));
};
