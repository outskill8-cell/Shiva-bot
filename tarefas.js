const db = require('./db');
const { semPlano, fmtHora, chaveDia, linkDono } = require('./utils');

const DIA = 86400000;

// Corre a cada 30 segundos
async function tarefas(sock) {
  const agora = Date.now();
  const hhmm = fmtHora(agora);
  const dia = chaveDia(agora);

  for (const [jid, g] of Object.entries(db.dados.grupos)) {
    const ativo = db.temPlano(g);

    // ----- Alarme de abrir/fechar -----
    if (ativo && g.alarme && g.alarme.ativo) {
      try {
        if (hhmm === g.alarme.abrir && g.alarme.ultimoAbrir !== dia) {
          g.alarme.ultimoAbrir = dia; db.marcar();
          await sock.groupSettingUpdate(jid, 'not_announcement');
          await sock.sendMessage(jid, { text: '🔓 *Grupo aberto automaticamente* ⏰\nHorário programado 🇲🇿' });
        }
        if (hhmm === g.alarme.fechar && g.alarme.ultimoFechar !== dia) {
          g.alarme.ultimoFechar = dia; db.marcar();
          await sock.groupSettingUpdate(jid, 'announcement');
          await sock.sendMessage(jid, { text: '🔒 *Grupo fechado automaticamente* ⏰\nHorário programado 🇲🇿' });
        }
      } catch (e) {
        console.log(`Alarme falhou em ${jid}: ${e.message}`);
      }
    }

    // ----- Aviso de expiração do plano -----
    if (g.plano.expira > 0) {
      try {
        if (g.plano.expira <= agora && !g.avisoExpirado) {
          g.avisoExpirado = true; db.marcar();
          await sock.sendMessage(jid, { text: semPlano(g) });
        } else if (g.plano.expira > agora && g.plano.expira - agora < DIA && !g.avisoVespera) {
          g.avisoVespera = true; db.marcar();
          await sock.sendMessage(jid, {
            text: `⏳ *Atenção!* O plano deste grupo termina em menos de 24 horas.\n\nPara renovar, contacte o dono:\n📞 ${linkDono()}`,
          });
        }
      } catch (e) {
        console.log(`Aviso de plano falhou em ${jid}: ${e.message}`);
      }
    }
  }
}

module.exports = { tarefas };
