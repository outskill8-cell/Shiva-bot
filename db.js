const fs = require('fs');
const path = require('path');

const DIR = process.env.SHIVA_DATA_DIR || './dados';
const FILE = path.join(DIR, 'db.json');

// Objeto único (mantém sempre a mesma referência)
const dados = { grupos: {}, comprovantes: {}, global: {}, concorrentes: {} };

fs.mkdirSync(DIR, { recursive: true });
if (fs.existsSync(FILE)) {
  try {
    Object.assign(dados, JSON.parse(fs.readFileSync(FILE, 'utf8')));
  } catch (e) {
    fs.copyFileSync(FILE, `${FILE}.corrompido-${Date.now()}`);
    console.log('⚠️ A base de dados estava corrompida. Foi feito um backup e começou uma nova.');
  }
}

let sujo = false;
let timer = null;
function salvarAgora() {
  if (!sujo) return;
  sujo = false;
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(dados));
  fs.renameSync(tmp, FILE);
}
function marcar() {
  sujo = true;
  if (!timer) timer = setTimeout(() => { timer = null; salvarAgora(); }, 3000);
}
process.on('exit', salvarAgora);
process.on('SIGINT', () => { salvarAgora(); process.exit(0); });
process.on('SIGTERM', () => { salvarAgora(); process.exit(0); });

const PADRAO = () => ({
  nome: '',
  plano: { expira: 0 },
  avisoExpirado: false,
  avisoVespera: false,
  estiloMenu: 0,
  antilink: 'off',          // off | on (só links de WhatsApp) | todos
  antifoto: false,
  antivideo: false,
  antiaudio: false,
  antistatus: false,
  anticoncorrencia: false,
  nano: false,
  gatilhos: [],             // { tipo: exato|comeca|termina, gatilho, resposta }
  vendas: { ativo: false, tipos: {}, dia: '', clientes: {} },
  bemvindo: false,
  textoBemvindo: '',
  detector: false,
  contas: { mpesa: [], emola: [] },
  alarme: null,             // { abrir, fechar, ativo, ultimoAbrir, ultimoFechar }
  msgs: {},                 // contagem de mensagens por membro (para .inativos / .rank)
  banidos: {},              // número -> { motivo, ts, por }
  silenciados: {},          // número -> ts
  avisos: {},               // número -> { n, motivo }
  maxavisos: 3,
  antilinkhard: false,
  antisticker: false,
  antidocumento: false,
  antiviewonce: false,
  antifake: false,
  antiflood: false,
  antipalavrao: false,
  antidelete: false,
  autoremover: false,
  antiburlador: false,
  palavras: [],             // palavrões extra deste grupo
  saidas: false,
  textoSaida: '',
  saudacao: false,
  foto: true,               // comprovativos em foto permitidos
  panico: false,
  panicoPrev: null,
  precos: {},               // PACOTE -> { mb, preco }
  carteira: {},             // número -> { saldo, movs: [] }
  historico: [],            // compras: { ref, mb, saldo, key, jid, por, ts, dia, hora }
  envios: [],               // envios manuais registados
  brincadeiras: false,
  pontos: {},               // pontos dos jogos
  menuFoto: '',
});

function grupo(jid) {
  if (!dados.grupos[jid]) dados.grupos[jid] = {};
  const g = dados.grupos[jid];
  const base = PADRAO();
  for (const k of Object.keys(base)) if (!(k in g)) g[k] = base[k];
  return g;
}

const temPlano = (g) => !!(g && g.plano && g.plano.expira > Date.now());

module.exports = { dados, grupo, temPlano, marcar, salvarAgora };
