const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
} = require('@whiskeysockets/baileys');
const pino = require('pino');
const fs = require('fs');
const readline = require('readline');
const qrcode = require('qrcode-terminal');
const cfg = require('./config');
const db = require('./src/db');
if (db.dados.global.nomeBot) cfg.nomeBot = db.dados.global.nomeBot; // nome definido com .nomebot
if (db.dados.global.versao) cfg.versao = db.dados.global.versao;   // versão definida com .versao
const { processar, eventosGrupo } = require('./src/mensagens');
const { tarefas } = require('./src/tarefas');

const SESSAO = process.env.SHIVA_AUTH_DIR || './sessao';
let sockAtual = null;
let conectado = false;
let modo = null;      // '1' = código de pareamento, '2' = QR code
let numero = null;

process.on('unhandledRejection', (e) => console.log('⚠️ Erro não tratado:', e?.message || e));
process.on('uncaughtException', (e) => console.log('⚠️ Erro:', e?.message || e));

function perguntar(texto) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((res) => rl.question(texto, (r) => { rl.close(); res(r.trim()); }));
}

function banner() {
  console.log('\n=============================================');
  console.log(`   🔱  ${cfg.nomeBot.toUpperCase()} ${cfg.versao}  🔱`);
  console.log(`   👑 Dono: ${cfg.dono.nome}`);
  console.log('=============================================\n');
}

async function conectar() {
  const { state, saveCreds } = await useMultiFileAuthState(SESSAO);
  const { version } = await fetchLatestBaileysVersion();

  if (!state.creds.registered && !modo) {
    if (process.env.SHIVA_PAIRING_MODE) {
      modo = process.env.SHIVA_PAIRING_MODE.toLowerCase() === 'qr' ? '2' : '1';
      numero = (process.env.SHIVA_PAIRING_NUMBER || '').replace(/\D/g, '');
      if (modo === '1' && !numero) throw new Error('Define SHIVA_PAIRING_NUMBER com o número completo do WhatsApp (ex.: 25884xxxxxxx).');
    } else if (!process.stdin.isTTY) {
      throw new Error('Primeira ligação sem terminal: define SHIVA_PAIRING_MODE=code e SHIVA_PAIRING_NUMBER no ambiente.');
    } else {
      console.log('1. Ligar com Código de Pareamento (recomendado)');
      console.log('2. Ligar com QR Code\n');
      modo = (await perguntar('Escolha (1 ou 2): ')) === '2' ? '2' : '1';
      if (modo === '1') {
        numero = (await perguntar('Número do WhatsApp do bot (ex: 25884xxxxxxx): ')).replace(/\D/g, '');
      }
    }
  }

  const sock = makeWASocket({
    version,
    auth: state,
    logger: pino({ level: 'silent' }),
    browser: ['Ubuntu', 'Chrome', '20.0.04'],
    printQRInTerminal: false,
    markOnlineOnConnect: false,
    syncFullHistory: false,
  });
  sockAtual = sock;

  if (!state.creds.registered && modo === '1') {
    setTimeout(async () => {
      try {
        const codigo = await sock.requestPairingCode(numero);
        console.log(`\n✅ O TEU CÓDIGO É: ${codigo}\n`);
        console.log('WhatsApp → Dispositivos ligados → Ligar com número de telefone → põe o código.\n');
      } catch (e) {
        console.log('❌ Não consegui pedir o código:', e.message);
      }
    }, 3000);
  }

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
    if (qr && modo === '2') {
      console.log('\n📲 Lê este QR Code em: WhatsApp → Dispositivos ligados → Ligar um dispositivo\n');
      qrcode.generate(qr, { small: true });
    }
    if (connection === 'open') {
      conectado = true;
      console.log(`✅ ${cfg.nomeBot} ligado e pronto!`);
    }
    if (connection === 'close') {
      conectado = false;
      const code = lastDisconnect?.error?.output?.statusCode;
      if (code === DisconnectReason.loggedOut) {
        console.log('🚪 Sessão terminada no WhatsApp. A apagar a sessão... Corre "npm start" de novo para parear.');
        fs.rmSync(SESSAO, { recursive: true, force: true });
        process.exit(0);
      } else {
        console.log(`🔄 Ligação fechada (${code || 'sem código'}). A reconectar...`);
        setTimeout(conectar, 3000);
      }
    }
  });

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;
    for (const m of messages) {
      try { await processar(sock, m); } catch (e) { console.log('Erro ao processar mensagem:', e.message); }
    }
  });

  sock.ev.on('group-participants.update', async (u) => {
    try { await eventosGrupo(sock, u); } catch (e) { console.log('Erro em evento de grupo:', e.message); }
  });
}

banner();
setInterval(() => {
  if (sockAtual && conectado) tarefas(sockAtual).catch((e) => console.log('Erro nas tarefas:', e.message));
}, 30000);
conectar();
