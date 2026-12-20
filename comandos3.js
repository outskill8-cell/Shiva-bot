'use strict';
// Comandos portados do NEXBOT LABS 8: compras com referência, pagamentos, preços, carteira e relatórios.
const cfg = require('../config');
const db = require('./db');
const { numDe, fmtData, fmtHora, fmtDataHora, chaveDia, ultimos9, semPlano } = require('./utils');

const P = cfg.prefixo;
const DIA = 86400000;
const fmtMoney = (v) => `${Number(v).toFixed(2)} MT`;
const fmtMB = (mb) => (mb >= 1024 ? `${(mb / 1024).toFixed(2).replace(/\.00$/, '')}GB (${mb}MB)` : `${mb}MB`);

// "500", "500MB", "1GB", "1,5gb" -> MB
function parseMB(s) {
  const m = String(s || '').trim().match(/^(\d+(?:[.,]\d+)?)\s*(mb|gb|g|m)?$/i);
  if (!m) return null;
  const v = parseFloat(m[1].replace(',', '.'));
  const gb = m[2] && m[2].toLowerCase().startsWith('g');
  const mb = Math.round(gb ? v * 1024 : v);
  return mb > 0 ? mb : null;
}
const parseMoney = (s) => { const v = parseFloat(String(s || '').replace(',', '.')); return Number.isFinite(v) ? v : null; };

// segunda-feira 00:00 (hora de Maputo)
function inicioSemana() {
  const d = new Date(Date.now() + cfg.fusoHoras * 3600000);
  const dow = (d.getUTCDay() + 6) % 7;
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - dow) - cfg.fusoHoras * 3600000;
}
const horaDe = (ts) => new Date(ts + cfg.fusoHoras * 3600000).getUTCHours();
const ordinal = (n) => (n > 0 ? `${n}º` : '—');

module.exports = function (H) {
  const { cmd, C, onoff, alvos, virarDia, novoCliente, rankingDe, fmtGB } = H;

  const receitaPorMsg = (grupo, msgId) => Object.values(db.dados.comprovantes).find((c) => c.grupo === grupo && c.msgId === msgId);

  // ================= COMPRA (referência + MB, ou quantidade com unidade) =================
  cmd('compra', { grupo: true, admin: true }, async (x) => {
    const g = db.grupo(x.from);
    const ci = x.conteudo?.extendedTextMessage?.contextInfo || {};
    let jid = ci.participant || null;
    let raw = x.args.join(' ').trim();
    if (raw.includes(',')) {
      const [a, b] = raw.split(',');
      raw = a.trim();
      const d = (b || '').replace(/\D/g, '');
      if (d) jid = `${d.length === 9 ? '258' + d : d}@s.whatsapp.net`;
    }
    let tk = raw.split(/\s+/).filter(Boolean);
    if (tk.length === 2 && /^(mb|gb|saldo)$/i.test(tk[1])) tk = [tk.join('')];
    let ref = null; let qtd;
    if (tk.length >= 2) { ref = tk[0].slice(0, 60); qtd = tk.slice(1).join(''); } else qtd = tk[0];

    if (!jid || !qtd) {
      return x.resp(`❗ Responde à *mensagem do cliente* com:\n${P}compra [ref] [MB]\nExemplo: ${P}compra REF123 520\n\nOu só a quantidade:\n${P}compra 500MB\n${P}compra 1GB\n${P}compra 50saldo\n${P}compra 620MB,258852800194`);
    }
    if ([x.sock.user?.id, x.sock.user?.lid].filter(Boolean).map(numDe).includes(numDe(jid))) {
      return x.resp('❌ Não podes registar compra em mensagens do bot.');
    }

    let un; let valor;
    const mq = String(qtd).match(/^([\d.,]+)\s*(mb|gb|saldo)$/i);
    if (mq) { valor = parseFloat(mq[1].replace(',', '.')); un = mq[2].toLowerCase(); }
    else { const mb = parseMB(qtd); if (mb) { valor = mb; un = 'mb'; } }
    if (!un || !(valor > 0)) return x.resp('❌ Valor inválido. Usa MB (ex: 520), GB (ex: 1GB) ou saldo (ex: 50saldo).');
    if (g.vendas.ativo && !g.vendas.tipos[un]) return x.resp(`❌ O sistema de compras para (${un.toUpperCase()}) não está ativo neste grupo.`);

    const rc = (ref && db.dados.comprovantes[ref.toUpperCase()]) || (ci.stanzaId && receitaPorMsg(x.from, ci.stanzaId)) || null;
    if (!ref && rc) ref = rc.codigo;

    const mbTotal = un === 'gb' ? Math.round(valor * 1024) : un === 'mb' ? Math.round(valor) : 0;
    if (ref) {
      const dup = g.historico.find((h) => h.ref && h.ref.toLowerCase() === ref.toLowerCase());
      if (dup) return x.resp(`⚠️ *COMPRA DUPLICADA*\nA referência *${ref}* já foi registada em ${fmtDataHora(dup.ts)} (${dup.mb ? fmtMB(dup.mb) : `${dup.saldo} saldo`}).\n❌ Nada foi registado.`);
    }

    const avisos = [];
    if (g.antiburlador && ref) {
      if (!rc) avisos.push('Não existe comprovativo analisado com esta referência.');
      else {
        if (rc.por && numDe(rc.por) !== numDe(jid)) avisos.push('O comprovativo foi enviado por outro membro, não pelo cliente.');
        const pr = Object.entries(g.precos);
        const par = mbTotal && pr.find(([, p]) => p.mb && Math.abs(p.mb - mbTotal) < 1);
        if (par && Math.abs(par[1].preco - rc.valor) > 0.01) avisos.push(`O comprovativo mostra ${fmtMoney(rc.valor)} mas o pacote ${par[0]} custa ${par[1].preco} MT.`);
        if (!par && pr.length && mbTotal) avisos.push(`${fmtMB(mbTotal)} não existe na tabela de preços.`);
      }
    }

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
    if (un === 'saldo') { u.Saldo += Math.round(valor); u.Saldohoje++; exibir = `${Math.round(valor)}SALDO`; }
    else { u.Megas += mbTotal; u.Megashoje++; exibir = un === 'gb' ? `${valor}GB` : `${mbTotal}MB`; }
    u.data = Date.now();
    const agora = Date.now();
    g.historico.push({ ref, mb: mbTotal, saldo: un === 'saldo' ? Math.round(valor) : 0, key, jid, por: numDe(x.sender), ts: agora, dia: chaveDia(agora), hora: horaDe(agora) });
    if (g.historico.length > 5000) g.historico.splice(0, g.historico.length - 5000);
    if (rc) rc.estado = 'confirmado';
    db.marcar();

    const hoje = (u.Megashoje || 0) + (u.Saldohoje || 0);
    const campo = un === 'saldo' ? 'Saldo' : 'Megas';
    const rank = rankingDe(g, campo);
    const pos = rank.indexOf(key) + 1;
    const total = (d) => (un === 'saldo' ? `${d.Saldo}SALDO` : `${fmtGB(d.Megas)}GB`);
    let t = `Obrigado @${key} por comprar *${exibir}!*`;
    if (ref) t += `\n🧾 Ref: ${ref} ✅ confirmada`;
    t += hoje === 1 ? '\nVocê está fazendo a sua primeira compra do dia!' : `\nVocê já fez ${hoje} compras hoje.`;
    if (dias >= 2) t += `\nHá ${dias} dias que você não comprava. Bom tê-lo(a) de volta!`;
    if (pos === 1) t += `\nVocê é o comprador nº 1 do grupo, com um total acumulado de ${total(u)}!\n🏆 Mantenha a liderança!`;
    else t += `\nVocê é o comprador nº ${pos} do grupo, com um total acumulado de ${total(u)}.\nO maior comprador já acumulou ${total(cl[rank[0]])}.\n🚀 *Rumo ao topo para desbloquear bónus!*`;
    if (avisos.length) t += `\n\n🚨 *ANTIBURLADOR*\n${avisos.map((a) => `• ${a}`).join('\n')}`;
    return x.resp(t, [jid]);
  });

  cmd('rejeitar', { grupo: true, admin: true }, (x) => {
    const ci = x.conteudo?.extendedTextMessage?.contextInfo || {};
    if (!ci.participant) return x.resp(`❗ Responde ao *comprovativo* com ${P}rejeitar [motivo]`);
    const motivo = x.args.join(' ') || 'sem motivo indicado';
    const rc = receitaPorMsg(x.from, ci.stanzaId);
    if (rc) { rc.estado = 'rejeitado'; db.marcar(); }
    return x.resp(`❌ *COMPROVATIVO REJEITADO*\n\n👤 Cliente: @${numDe(ci.participant)}\n📌 Motivo: ${motivo}\n👮 Por: @${numDe(x.sender)}`, [ci.participant, x.sender]);
  });

  // `.compras on (mb,gb,saldo)` / `.compras off`  |  `.compras @user`
  cmd('compras', { grupo: true, admin: true }, async (x) => {
    const g = db.grupo(x.from);
    const a = (x.args[0] || '').toLowerCase();
    if (a === 'off') {
      g.vendas.ativo = false; g.vendas.tipos = {}; db.marcar();
      return x.resp('🤖 ❌ Restrições de compras *removidas* (aceita MB, GB e saldo).\n_(os dados dos clientes ficam guardados)_');
    }
    if (a === 'on') {
      const raw = x.args.slice(1).join(' ').trim();
      if (!raw.startsWith('(') || !raw.endsWith(')')) {
        return x.resp(`❌ Indica o tipo entre parênteses!\n\n${P}compras on (mb)\n${P}compras on (gb)\n${P}compras on (saldo)\n${P}compras on (mb,gb,saldo)`);
      }
      const tipos = raw.slice(1, -1).split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
      const mau = tipos.filter((t) => !['mb', 'gb', 'saldo'].includes(t));
      if (!tipos.length || mau.length) return x.resp(`❌ Tipo(s) inválido(s): ${mau.join(', ') || '(vazio)'}\n\nUsa só: (mb), (gb), (saldo) ou (mb,gb,saldo)`);
      g.vendas.ativo = true;
      for (const t of tipos) g.vendas.tipos[t] = true;
      db.marcar();
      return x.resp(`✅ Sistema de compras ativado para: *${tipos.map((t) => t.toUpperCase()).join(', ')}*`);
    }
    const jid = alvos(x)[0];
    if (!jid) {
      return x.resp(`🛒 *Compras*\n\n${P}compras @user — ver as compras de um cliente\n${P}compras on (mb,gb,saldo) — limitar os tipos aceites\n${P}compras off — aceitar todos os tipos`);
    }
    const key = numDe(jid);
    const c = g.vendas.clientes[key];
    if (!c) return x.resp(`📭 @${key} ainda não tem compras.`, [jid]);
    const hist = g.historico.filter((h) => h.key === key);
    const hoje = hist.filter((h) => h.dia === chaveDia()).reduce((s, h) => s + h.mb, 0);
    const ult = hist.slice(-5).reverse().map((h) => `• ${fmtDataHora(h.ts)} — ${h.mb ? fmtMB(h.mb) : `${h.saldo} saldo`}${h.ref ? ` (${h.ref})` : ''}`);
    return x.resp(`🛒 *COMPRAS DE* @${key}\n\n🔢 Nº de compras: ${hist.length}\n📊 Total: ${fmtMB(c.Megas)} • 💰 ${c.Saldo} saldo\n📅 Hoje: ${fmtMB(hoje)}\n🕐 Última: ${c.data ? fmtDataHora(c.data) : '—'}\n\n*Últimas compras*\n${ult.join('\n') || '—'}`, [jid]);
  });

  // `.anular` = anular compra (admins)  |  `.anular IDgrupo` = suspender o plano (dono)
  const anularCompra = C.anular.fn;
  cmd('anular', {}, async (x) => {
    const a0 = x.args[0] || '';
    if (/@g\.us$/.test(a0) || /^\d{15,}$/.test(a0)) {
      if (!x.ehDono) return x.resp('❌ Comando exclusivo do dono.');
      const jid = a0.includes('@') ? a0 : `${a0}@g.us`;
      const g = db.grupo(jid);
      if (!g.plano.expira) return x.resp('❌ Esse grupo não tem plano registado.');
      g.plano.expira = 0; g.avisoExpirado = true; db.marcar();
      x.sock.sendMessage(jid, { text: semPlano(g) }).catch(() => {});
      return x.resp(`🛑 Plano de ${jid} *anulado/suspenso*. O bot deixa de responder aos membros desse grupo.`);
    }
    if (!x.ehGrupo) return x.resp('❌ Usa este comando dentro de um grupo.');
    if (!x.ehDono && !(await x.eAdmin())) return x.resp('❌ Só administradores do grupo podem usar este comando.');
    return anularCompra(x);
  });

  cmd(['relatorio', 'relatório', 'report'], { grupo: true, admin: true }, async (x) => {
    const g = db.grupo(x.from);
    const ws = inicioSemana();
    const semana = g.historico.filter((h) => h.ts >= ws);
    const por = {};
    for (const h of semana) { por[h.key] = por[h.key] || { mb: 0, n: 0, jid: h.jid }; por[h.key].mb += h.mb; por[h.key].n++; }
    const top = Object.entries(por).sort((a, b) => b[1].mb - a[1].mb).slice(0, 10);
    const totalMb = semana.reduce((s, h) => s + h.mb, 0);
    const meta = await x.meta();
    const compraram = new Set(Object.keys(g.vendas.clientes));
    const nunca = meta.participants.filter((p) => !p.admin && !idsOf(p).some((n) => compraram.has(n)));
    const med = ['🥇', '🥈', '🥉'];
    const shown = nunca.slice(0, 60);
    const t = ['📈 *RELATÓRIO SEMANAL* (segunda a domingo)', `📅 ${fmtData(ws)} → ${fmtData(Date.now())}`, '',
      `💰 Total vendido: ${fmtMB(totalMb)} em ${semana.length} compra(s)`, '', '🏆 *Maiores compradores*',
      ...(top.length ? top.map(([k, v], i) => `${med[i] || `${i + 1}.`} @${k} — ${fmtMB(v.mb)} (${v.n}x)`) : ['— sem compras esta semana —']), '',
      `😴 *Nunca compraram* (${nunca.length})`, ...shown.map((p) => `• @${numDe(p.id)}`),
      ...(nunca.length > shown.length ? [`… e mais ${nunca.length - shown.length}`] : [])].join('\n');
    return x.resp(t, [...top.map(([k, v]) => v.jid || `${k}@s.whatsapp.net`), ...shown.map((p) => p.id)]);
  });
  const idsOf = (p) => [p.id, p.phoneNumber, p.lid].filter(Boolean).map(numDe);

  cmd('picos', { grupo: true, admin: true }, (x) => {
    const g = db.grupo(x.from);
    const dia = chaveDia();
    const hoje = g.historico.filter((h) => h.dia === dia);
    const por = {};
    for (const h of hoje) { por[h.key] = por[h.key] || { mb: 0, n: 0, jid: h.jid }; por[h.key].mb += h.mb; por[h.key].n++; }
    const top = Object.entries(por).sort((a, b) => b[1].mb - a[1].mb).slice(0, 5);
    const conta = (lista) => { const m = {}; for (const h of lista) { m[h.hora] = m[h.hora] || { n: 0, mb: 0 }; m[h.hora].n++; m[h.hora].mb += h.mb; } return Object.entries(m).sort((a, b) => b[1].n - a[1].n || b[1].mb - a[1].mb); };
    const hrsHoje = conta(hoje).slice(0, 5);
    const hrsHist = conta(g.historico).slice(0, 3);
    const med = ['🥇', '🥈', '🥉'];
    return x.resp(['⚡ *PICOS DE HOJE*', '', '🏆 *Maiores compradores do dia*',
      ...(top.length ? top.map(([k, v], i) => `${med[i] || `${i + 1}.`} @${k} — ${fmtMB(v.mb)} (${v.n}x)`) : ['— sem compras hoje —']), '',
      '🕐 *Horários de maior movimento (hoje)*',
      ...(hrsHoje.length ? hrsHoje.map(([h, v]) => `• ${String(h).padStart(2, '0')}h — ${v.n} compra(s), ${fmtMB(v.mb)}`) : ['— sem dados —']), '',
      '📊 *Horas mais fortes (histórico)*',
      ...(hrsHist.length ? hrsHist.map(([h, v]) => `• ${String(h).padStart(2, '0')}h — ${v.n} compra(s)`) : ['— sem dados —'])].join('\n'),
    top.map(([k, v]) => v.jid || `${k}@s.whatsapp.net`));
  });

  // ================= PAGAMENTOS =================
  function addConta(tipo, rotulo, prefixos) {
    return (x) => {
      const raw = x.args.join(' ').trim();
      let num; let nome;
      const m = raw.match(/^(\+?\d{9,12})\s*[-–]\s*(.+)$/);
      if (m) { num = m[1]; nome = m[2]; } else { const tk = raw.split(/\s+/); num = tk[0]; nome = tk.slice(1).join(' ').replace(/^[-–]\s*/, ''); }
      num = String(num || '').replace(/\D/g, '').replace(/^258(?=\d{9}$)/, '');
      nome = (nome || '').trim();
      if (!/^\d{9}$/.test(num) || !nome) return x.resp(`❗ Uso: ${P}${x.cmd} [número] [nome]\nExemplo: ${P}${x.cmd} 841234567 Maria Silva`);
      if (!prefixos.some((p) => num.startsWith(p))) return x.resp(`❌ Números ${rotulo} começam por ${prefixos.join(' ou ')}. Verifica o número.`);
      if (nome.length > 60) return x.resp('❌ Nome demasiado longo (máx. 60).');
      const g = db.grupo(x.from);
      const lista = g.contas[tipo];
      const i = lista.findIndex((c) => c.numero === num);
      if (i >= 0) lista[i].nome = nome; else lista.push({ numero: num, nome });
      db.marcar();
      return x.resp(`✅ Conta ${rotulo} ${i >= 0 ? 'atualizada' : 'registada'}!\n\n📞 ${num}\n👤 ${nome}`);
    };
  }
  cmd('addmpesa', { grupo: true, admin: true }, addConta('mpesa', 'M-Pesa', ['84', '85']));
  cmd(['addemola', 'addmola'], { grupo: true, admin: true }, addConta('emola', 'e-Mola', ['86', '87']));

  cmd(['contas', 'pagamento', 'pagamentos'], { grupo: true }, (x) => {
    const g = db.grupo(x.from);
    const l = (arr) => (arr.length ? arr.map((c) => `📞 ${c.numero} — ${c.nome}`).join('\n') : '—');
    if (!g.contas.mpesa.length && !g.contas.emola.length) return x.resp(`📭 Nenhuma conta de pagamento registada. Admins: ${P}addmpesa [nº] [nome] / ${P}addemola [nº] [nome]`);
    return x.resp(`💳 *CONTAS DE PAGAMENTO*\n\n🔴 *M-Pesa*\n${l(g.contas.mpesa)}\n\n🟠 *e-Mola*\n${l(g.contas.emola)}`);
  });

  cmd('enviar', { grupo: true, admin: true }, (x) => {
    const raw = x.args.join(' ');
    let qtd; let num;
    if (raw.includes(',')) { const i = raw.indexOf(','); qtd = raw.slice(0, i).trim(); num = raw.slice(i + 1).trim(); } else { qtd = x.args[0]; num = x.args[1]; }
    const mb = parseMB(qtd);
    const n = String(num || '').replace(/\D/g, '').slice(-9);
    if (!mb || !/^8[2-7]\d{7}$/.test(n)) return x.resp(`❗ Uso: ${P}enviar [quantidade], [número]\nExemplo: ${P}enviar 1GB, 841234567`);
    const g = db.grupo(x.from);
    g.envios.push({ qtd: fmtMB(mb), numero: n, por: numDe(x.sender), ts: Date.now() });
    if (g.envios.length > 1000) g.envios.shift();
    db.marcar();
    return x.resp(`📝 *ENVIO MANUAL REGISTADO* #${g.envios.length}\n\n📦 Quantidade: ${fmtMB(mb)}\n📞 Número: ${n}\n👮 Admin: @${numDe(x.sender)}\n🕐 ${fmtDataHora(Date.now())}\n\nℹ️ Isto apenas *regista* o envio. O bot não envia megas nem confirma a entrega.`, [x.sender]);
  });

  // ================= PREÇOS =================
  function lerLinha(l) {
    const m = l.trim().match(/^(.+?)\s*[-–=:]\s*(\d+(?:[.,]\d+)?)\s*(?:mt|mzn|meticais)?\s*$/i);
    if (!m) return null;
    const pkg = m[1].trim().replace(/^[•▪▫*\-\s]+/, '').toUpperCase().replace(/\s+/g, '');
    const preco = parseMoney(m[2]);
    if (!pkg || pkg.length > 30 || !(preco > 0)) return null;
    return { pkg, mb: parseMB(pkg), preco };
  }
  const tabela = (g) => Object.entries(g.precos).sort((a, b) => (a[1].mb || 1e12) - (b[1].mb || 1e12) || a[1].preco - b[1].preco);

  cmd('config', { grupo: true, admin: true }, (x) => {
    const g = db.grupo(x.from);
    const linhas = x.texto.slice(cfg.prefixo.length + x.cmd.length).split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    if (!linhas.length) {
      const t = tabela(g);
      return x.resp(`⚙️ *CONFIGURAR PREÇOS*\n\nEnvia um pacote por linha:\n${P}config\n500MB - 25\n1GB - 45\n2GB - 85\n\n${t.length ? `Tabela atual:\n${t.map(([k, v]) => `• ${k} - ${v.preco}`).join('\n')}` : 'Ainda não há tabela.'}`);
    }
    let ok = 0; const mal = [];
    for (const l of linhas) { const p = lerLinha(l); if (p) { g.precos[p.pkg] = { mb: p.mb, preco: p.preco }; ok++; } else mal.push(l); }
    db.marcar();
    const t = tabela(g);
    return x.resp(`✅ ${ok} pacote(s) guardados.${mal.length ? `\n⚠️ Linhas ignoradas (formato: pacote - preço):\n${mal.slice(0, 5).map((b) => `• ${b.slice(0, 40)}`).join('\n')}` : ''}\n\n${ok ? `💰 *TABELA DE PREÇOS*\n\n${t.map(([k, v]) => `📦 ${k} ➜ *${v.preco} MT*`).join('\n')}` : ''}`);
  });

  cmd('editarconfig', { grupo: true, admin: true }, (x) => {
    const p = lerLinha(x.args.join(' '));
    if (!p) return x.resp(`❗ Uso: ${P}editarconfig [pacote] - [preço]\nExemplo: ${P}editarconfig 1GB - 50`);
    const g = db.grupo(x.from);
    const antes = g.precos[p.pkg];
    if (!antes) return x.resp(`❌ O pacote ${p.pkg} não existe. Adiciona-o com ${P}config`);
    g.precos[p.pkg] = { mb: p.mb, preco: p.preco }; db.marcar();
    return x.resp(`✅ ${p.pkg}: ${antes.preco} MT ➜ *${p.preco} MT*`);
  });

  const confirmacoes = new Map();
  cmd('removerconfig', { grupo: true, admin: true }, (x) => {
    const g = db.grupo(x.from);
    const k = `${x.from}|${numDe(x.sender)}`;
    const n = Object.keys(g.precos).length;
    if (!n) return x.resp('📭 Não há tabela de preços para remover.');
    if (/^(confirmar|sim)$/i.test(x.args[0] || '') && confirmacoes.get(k) && Date.now() - confirmacoes.get(k) < 60000) {
      confirmacoes.delete(k); g.precos = {}; db.marcar();
      return x.resp('🗑️ Tabela de preços removida.');
    }
    confirmacoes.set(k, Date.now());
    return x.resp(`⚠️ Vais remover a tabela com *${n}* pacote(s).\nPara confirmar (em 60s): *${P}removerconfig confirmar*`);
  });

  cmd(['tabela', 'precos', 'preços', 'precario'], { grupo: true }, (x) => {
    const t = tabela(db.grupo(x.from));
    return x.resp(t.length ? `💰 *TABELA DE PREÇOS*\n\n${t.map(([k, v]) => `📦 ${k} ➜ *${v.preco} MT*`).join('\n')}\n\n💳 Pagamentos: ${P}contas` : `📭 Este grupo ainda não tem tabela de preços. (Admins: ${P}config)`);
  });

  // ================= CARTEIRA =================
  const conta = (g, key) => { if (!g.carteira[key]) g.carteira[key] = { saldo: 0, movs: [] }; return g.carteira[key]; };

  cmd(['carteira', 'saldo', 'wallet'], { grupo: true }, async (x) => {
    const g = db.grupo(x.from);
    let jid = x.sender;
    const alvo = alvos(x)[0];
    if (alvo && numDe(alvo) !== numDe(x.sender)) {
      if (!x.ehDono && !(await x.eAdmin())) return x.resp('🔒 Só administradores podem ver a carteira de outros membros.');
      jid = alvo;
    }
    const c = g.carteira[numDe(jid)] || { saldo: 0, movs: [] };
    const mv = c.movs.slice(-5).reverse().map((m) => `• ${fmtDataHora(m.ts)} — ${m.valor >= 0 ? '+' : ''}${fmtMoney(m.valor)} (${m.nota})`);
    return x.resp(`👛 *CARTEIRA* de @${numDe(jid)}\n\n💰 Saldo: *${fmtMoney(c.saldo)}*${mv.length ? `\n\n🧾 *Últimos movimentos*\n${mv.join('\n')}` : ''}`, [jid]);
  });

  cmd(['deposit', 'depositar', 'deposito'], { grupo: true, admin: true }, (x) => {
    const jid = alvos(x)[0];
    if (!jid) return x.resp(`❗ Marca o membro ou responde à mensagem dele:\n${P}deposit [valor]\nExemplo: ${P}deposit 100`);
    const v = parseMoney(x.args.find((a) => !a.startsWith('@') && a.replace(/\D/g, '').length < 9 && parseMoney(a) !== null));
    if (!v || v <= 0 || v > 1000000) return x.resp(`❌ Valor inválido. Usa um número positivo (ex: ${P}deposit 100).`);
    const g = db.grupo(x.from);
    const c = conta(g, numDe(jid));
    c.saldo += v;
    c.movs.push({ tipo: 'depósito', valor: v, ts: Date.now(), nota: 'depósito por admin' });
    if (c.movs.length > 50) c.movs.shift();
    db.marcar();
    return x.resp(`✅ *DEPÓSITO REGISTADO*\n\n👤 @${numDe(jid)}\n➕ ${fmtMoney(v)}\n💰 Novo saldo: *${fmtMoney(c.saldo)}*\n👮 Admin: @${numDe(x.sender)}`, [jid, x.sender]);
  });

  H.parseMB = parseMB;
};
