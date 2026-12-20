// ================= CONFIGURAÇÃO DO SHIVA BOT =================
module.exports = {
  nomeBot: process.env.SHIVA_BOT_NAME || 'Shiva Bot',
  versao: process.env.SHIVA_BOT_VERSION || '1.2V',            // aparece no menu, .sobre, .bot e .status (muda com .versao)
  prefixo: '.',

  dono: {
    nome: process.env.SHIVA_OWNER_NAME || 'Dono do Shiva',
    numero: (process.env.SHIVA_OWNER_NUMBER || '').replace(/\D/g, ''), // sem indicativo do país
    codigoPais: process.env.SHIVA_COUNTRY_CODE || '258',
  },

  // Se o bot não reconhecer o dono num grupo, usa .meuid e põe aqui o ID que aparecer
  donoIdsExtra: (process.env.SHIVA_OWNER_IDS || '').split(',').map((v) => v.trim()).filter(Boolean),

  fusoHoras: 2,              // Maputo = UTC+2
  antifakePrefixos: ['258'],  // .antifake on: só entram números destes prefixos de país
  // Palavras que deixam a personalidade Yandere com ciúmes quando o dono as diz (outros bots)
  botsRivais: ['nexbot', 'nazuna', 'luffy', 'zoro', 'oolong', 'devs-bot', 'desconhecido bot', 'outro bot', 'outros bots', 'melhor bot'],
  antilinkRemover: true,     // remove quem enviar link (se false, só apaga a mensagem)
  menuImagem: './media/menu.jpg', // opcional: se existir, o menu vai com esta imagem
};
