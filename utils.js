const cfg = require('../config');

const numDe = (j) => String(j || '').split('@')[0].split(':')[0];
const pad = (n) => String(n).padStart(2, '0');
const local = (ts = Date.now()) => new Date(ts + cfg.fusoHoras * 3600000);
const fmtData = (ts) => { const d = local(ts); return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`; };
const fmtHora = (ts) => { const d = local(ts); return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`; };
const fmtDataHora = (ts) => `${fmtData(ts)} às ${fmtHora(ts)}`;
const chaveDia = (ts = Date.now()) => local(ts).toISOString().slice(0, 10);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const ultimos9 = (s) => String(s || '').replace(/\D/g, '').slice(-9);
const numConc = (s) => { let d = String(s || '').replace(/\D/g, ''); if (/^8[2-7]\d{7}$/.test(d)) d = '258' + d; return d; };
const linkDono = () => `https://wa.me/${cfg.dono.codigoPais}${cfg.dono.numero}`;

// ---------- Textos ----------
function semPlano(g) {
  const expirou = g && g.plano && g.plano.expira > 0;
  const topo = expirou
    ? `⏰ *${cfg.nomeBot}*\n\nO plano deste grupo *expirou* em ${fmtData(g.plano.expira)}.`
    : `🚫 *${cfg.nomeBot}*\n\nEste grupo *não possui plano ativo*, por isso o bot não pode funcionar aqui.`;
  return `${topo}\n\n👑 Para ${expirou ? 'renovar' : 'ativar'}, contacte o dono:\n*${cfg.dono.nome}*\n📞 ${linkDono()}`;
}

function semPlanoPrivado() {
  return `🤖 *${cfg.nomeBot}*\n\nO bot funciona em grupos com plano ativo.\nPara contratar ou renovar, contacte o dono:\n*${cfg.dono.nome}*\n📞 ${linkDono()}`;
}

module.exports = {
  numDe, pad, local, fmtData, fmtHora, fmtDataHora, chaveDia, espera, ultimos9, linkDono, numConc,
  semPlano, semPlanoPrivado,
};
