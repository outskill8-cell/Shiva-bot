const db = require('./db');
const { numDe } = require('./utils');

const cache = new Map();

async function obterMeta(sock, jid) {
  const c = cache.get(jid);
  if (c && Date.now() - c.t < 60000) return c.meta;
  const meta = await sock.groupMetadata(jid);
  cache.set(jid, { t: Date.now(), meta });
  const g = db.grupo(jid);
  if (meta.subject && g.nome !== meta.subject) { g.nome = meta.subject; db.marcar(); }
  return meta;
}

const limparMeta = (jid) => cache.delete(jid);

const idsDe = (p) => [p.id, p.phoneNumber, p.lid].filter(Boolean).map(numDe);

// true se algum dos IDs for admin do grupo
function ehAdminNoMeta(meta, ids) {
  const nums = new Set(ids.map(numDe));
  return meta.participants.some((p) => p.admin && idsDe(p).some((n) => nums.has(n)));
}

module.exports = { obterMeta, limparMeta, ehAdminNoMeta, idsDe };
