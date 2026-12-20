const cfg = require('../config');
const { fmtData, fmtHora } = require('./utils');

const P = cfg.prefixo;
const BOT_ = () => `${cfg.nomeBot.toUpperCase()} ${cfg.versao}`;

const CATEGORIAS = [
  { e: '📋', t: 'GERAL', c: [
    ['menu', 'mostra este menu'], ['style-menu [1-5]', 'estilo do menu'], ['fotomenu', 'foto do menu'],
    ['bot', 'dias restantes'], ['plano', 'plano do grupo'], ['status', 'diagnóstico'], ['sobre', 'sobre o bot'],
    ['changebot', 'personalidade: yandere/mordomo/safada'], ['escolher a, b, c', 'o bot escolhe por ti'],
    ['versao', 'versão do bot'], ['dono', 'contacto do dono'], ['ping', 'testar o bot'], ['horas', 'hora em Moçambique'],
    ['perfil', 'perfil divertido'], ['id', 'ID do grupo'], ['meuid', 'o teu ID'],
  ] },
  { e: '👥', t: 'MEMBROS', c: [
    ['ban @user', 'bane e remove'], ['kick @user', 'remove'], ['unban @user', 'desbane'], ['banlist', 'lista de banidos'],
    ['add número', 'adiciona ao grupo'], ['promover @user', 'dá admin'], ['rebaixar @user', 'tira admin'],
    ['mute @user', 'silencia'], ['unmute @user', 'tira o silêncio'], ['panico on/off', 'modo pânico'],
    ['admins', 'lista de admins'], ['membros', 'lista de membros'], ['rank', 'ranking do grupo'],
    ['avisos @user', 'ver/zerar avisos'], ['inativos', 'membros sem mensagens'],
  ] },
  { e: '🏠', t: 'GRUPO', c: [
    ['abrir', 'abre o grupo'], ['fechar', 'fecha o grupo'], ['grupo a|f', 'abrir ou fechar'],
    ['abrirhorario HH:MM', 'abrir todos os dias'], ['fecharhorario HH:MM', 'fechar todos os dias'],
    ['alarme 06:00 22:00', 'abrir e fechar'], ['nome texto', 'muda o nome'], ['desc texto', 'muda a descrição'],
    ['link', 'link do grupo'], ['novolink', 'gera novo link'], ['infogp', 'informações do grupo'], ['limpar', 'limpa o chat'],
  ] },
  { e: '💬', t: 'MENSAGENS', c: [
    ['bemvindo on/off', 'boas-vindas'], ['nanobemvindo texto', 'texto de boas-vindas'],
    ['saidas on/off', 'mensagem de saída'], ['nanosaida texto', 'texto de saída'],
    ['saudacao on/off', 'responde a bom dia/tarde/noite'], ['todos [texto]', 'menciona todos'],
    ['hidetag texto', 'menção oculta'], ['delete', 'apaga a mensagem respondida'],
    ['revelar', 'revela foto/vídeo/áudio de visualização única (responde)'], ['revelar pv', 'envia a mídia revelada no teu privado'],
  ] },
  { e: '🧠', t: 'NANO (auto-respostas)', c: [
    ['nanoativar on/off', 'liga/desliga'], ['nanoadd gatilho, resposta', 'cria resposta'],
    ['addnanos', 'várias, uma por linha'], ['nanodel gatilho', 'apaga uma'], ['nanolist', 'lista'], ['limparnanos', 'apaga todas'],
  ] },
  { e: '🛡️', t: 'PROTEÇÕES', c: [
    ['antilink on|todos|off', 'links de WhatsApp / todos'], ['antilinkhard on/off', 'qualquer link'],
    ['antifoto on/off', 'fotos'], ['antivideo on/off', 'vídeos'], ['antiaudio on/off', 'áudios'],
    ['antisticker on/off', 'stickers'], ['antidocumento on/off', 'documentos'], ['antiviewonce on/off', 'visualização única'],
    ['antistatus on/off', 'menção de status'], ['antifake on/off', 'números de outros países'],
    ['antiflood on/off', 'mensagens em rajada'], ['antipalavrao on/off', 'palavrões'], ['antidelete on/off', 'reenvia apagadas'],
    ['autoremover on/off', 'remove ao máx. de avisos'], ['maxavisos n', 'máximo de avisos'],
    ['addpalavra / delpalavra / palavras', 'palavrões do grupo'], ['aluguelinfo', 'info do plano'],
  ] },
  { e: '🕵️', t: 'CONCORRÊNCIA', c: [
    ['anticoncorrencia on/off', 'remove concorrentes que entram'], ['addconcorrente número', 'adiciona à base'],
    ['removeconcorrente número', 'remove da base'], ['concorrentes', 'ver a base'],
    ['certificarconcorencia', 'verifica o grupo'], ['capturaconcorencia id,admin', 'captura outro grupo'],
  ] },
  { e: '🧾', t: 'PAGAMENTOS', c: [
    ['detector on/off', 'detector de comprovativos'], ['foto on/off', 'comprovativos em foto'],
    ['addmpesa nº nome', 'conta M-Pesa'], ['addemola nº nome', 'conta e-Mola'],
    ['delmpesa / delmola número', 'remove conta'], ['contas', 'contas de pagamento'],
    ['antiburlador on/off', 'verificações extra'], ['comprovativos', 'comprovativos de hoje'],
    ['anularcomp código', 'anula comprovativo'], ['enviar 1GB, número', 'regista envio manual'],
  ] },
  { e: '🛒', t: 'COMPRAS', c: [
    ['compra ref MB', 'confirma compra (responde ao cliente)'], ['compra 620mb', 'regista compra'],
    ['rejeitar motivo', 'rejeita comprovativo'], ['anular 500mb', 'anula compra'],
    ['compras @user', 'compras de um cliente'], ['compras on (mb,gb,saldo)', 'limita os tipos'],
    ['clientes', 'ranking (no privado)'], ['relatorio', 'relatório semanal'], ['picos', 'picos de hoje'],
    ['p / pp', 'a tua posição / de um membro'], ['rentanas', 'membros sem compras'],
    ['fantasmas 10', 'remove sem compras'], ['resetcompras', 'apaga as compras'],
  ] },
  { e: '💰', t: 'PREÇOS E CARTEIRA', c: [
    ['config', 'define a tabela (um pacote por linha)'], ['editarconfig pacote - preço', 'edita'],
    ['removerconfig', 'remove a tabela'], ['tabela', 'tabela de preços'],
    ['carteira', 'o teu saldo'], ['deposit valor', 'depósito (admin)'],
  ] },
  { e: '🎮', t: 'JOGOS', c: [
    ['dado', 'dado'], ['moeda', 'cara ou coroa'], ['jokenpo pedra/papel/tesoura', 'contra o bot'],
    ['8ball pergunta', 'bola mágica'], ['adivinha / chute n', 'adivinha o número'],
    ['quiz [categoria]', 'pergunta'], ['resposta A-D', 'responde ao quiz'], ['ranking', 'pontos'],
  ] },
  { e: '🎭', t: 'BRINCADEIRAS', c: [
    ['brincadeiras on/off', 'liga/desliga'], ['beijar @user', ''], ['lutar @user', ''], ['socar @user', ''],
    ['abraçar @user', ''], ['jantar @user', ''],
  ] },
  { e: '👑', t: 'DONO', soDono: true, c: [
    ['alugar dias', 'ativa/renova (ou .ativar / .on)'], ['tirardias dias', 'retira dias'],
    ['desativar', 'remove o plano (ou .off)'], ['anular IDgrupo', 'suspende o plano'],
    ['alugueis', 'grupos com plano'], ['planos', 'igual ao alugueis'], ['grupos', 'todos os grupos do bot'],
    ['bangp IDgrupo', 'bane um grupo'], ['unban IDgrupo', 'reativa um grupo'],
    ['nomebot nome', 'muda o nome do bot'], ['versao 1.3V', 'muda a versão'], ['addrival / delrival / rivais', 'bots rivais (ciúmes)'],
    ['avisar texto', 'aviso a todos os grupos'], ['entrar link [dias]', 'o bot entra num grupo pelo link'], ['sair', 'o bot sai do grupo'],
  ] },
];

const linhas = (c, fn) => c.c.map(([a, d]) => fn(a, d)).join('\n');

const ESTILOS = {
  1: {
    nome: 'Clássico',
    topo: (x) => `╭━━━〔 🔱 *${BOT_()}* 〕━━━╮\n┃ 👤 ${x.user}\n┃ 🕐 ${x.hora} • ${x.data}\n┃ 👑 ${cfg.dono.nome}\n╰━━━━━━━━━━━━━━━━━━╯`,
    cat: (c) => `\n╭─「 ${c.e} *${c.t}* 」\n${linhas(c, (a) => `│ ➜ ${P}${a}`)}\n╰──────────────`,
    fim: () => `\n🔱 _${cfg.nomeBot}_`,
  },
  2: {
    nome: 'Minimalista',
    topo: (x) => `*${BOT_()}*\nOlá, ${x.user} • ${x.hora}\n`,
    cat: (c) => `\n*${c.e} ${c.t}*\n${linhas(c, (a, d) => `• ${P}${a}${d ? ` — _${d}_` : ''}`)}`,
    fim: () => `\n_Dono: ${cfg.dono.nome}_`,
  },
  3: {
    nome: 'Neon',
    topo: (x) => `⚡━━━━━━━━━━━━━━━━━⚡\n   ✦ *${BOT_()}* ✦\n⚡━━━━━━━━━━━━━━━━━⚡\n✦ Utilizador: ${x.user}\n✦ Hora: ${x.hora}\n✦ Data: ${x.data}`,
    cat: (c) => `\n⚡ *${c.t}* ${c.e}\n${linhas(c, (a) => `  ✦ ${P}${a}`)}`,
    fim: () => `\n⚡━━━━━━━━━━━━━━━━━⚡\n✦ By ${cfg.dono.nome}`,
  },
  4: {
    nome: 'Royal',
    topo: (x) => `👑 ═════ *${BOT_()}* ═════ 👑\n◈ Bem-vindo(a), ${x.user}\n◈ ${x.data} • ${x.hora}\n◈ Dono: ${cfg.dono.nome}`,
    cat: (c) => `\n◆━━ ${c.e} *${c.t}* ━━◆\n${linhas(c, (a, d) => `◈ ${P}${a}${d ? `\n   ╰ _${d}_` : ''}`)}`,
    fim: () => `\n👑 ═══════════════ 👑`,
  },
  5: {
    nome: 'Terminal',
    topo: (x) => `\`\`\`┌──[ shiva@bot ]\n│ user : ${x.user}\n│ time : ${x.hora}\n│ date : ${x.data}\n└─$ menu\`\`\``,
    cat: (c) => `\n\`\`\`[ ${c.t} ]\n${linhas(c, (a) => `[+] ${P}${a}`)}\`\`\``,
    fim: () => `\n\`\`\`$ owner: ${cfg.dono.nome}\`\`\``,
  },
};

const totalEstilos = Object.keys(ESTILOS).length;

function montarMenu(n, { user, ehDono }) {
  const e = ESTILOS[n] || ESTILOS[1];
  const x = { user, hora: fmtHora(Date.now()), data: fmtData(Date.now()) };
  const cats = CATEGORIAS.filter((c) => !c.soDono || ehDono);
  return e.topo(x) + cats.map((c) => e.cat(c)).join('') + e.fim();
}

function listarEstilos(atual) {
  const l = Object.entries(ESTILOS).map(([n, e]) => `${Number(n) === atual ? '✅' : '▫️'} *${n}* — ${e.nome}`).join('\n');
  return `🎨 *Estilos do menu*\n\n${l}\n\nPara mudar: \`${P}style-menu 3\``;
}

module.exports = { montarMenu, listarEstilos, totalEstilos };
