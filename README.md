# 🔱 Shiva Bot 1.2V — preparado para alojamento

Bot de WhatsApp baseado em Node.js e Baileys.

## Preparações incluídas
- Configuração por variáveis de ambiente, evitando colocar dados pessoais no código.
- Diretórios configuráveis para sessão Baileys e base de dados.
- Emparelhamento por variáveis de ambiente em servidores sem terminal interactivo.
- `.gitignore` para impedir o envio de sessão, base de dados local e `.env` para o GitHub.
- `Dockerfile` para serviços que executam containers Node.js.

## Importante
O GitHub guarda o código; não mantém o bot ligado. Para executar continuamente, escolhe um alojamento que suporte processos Node.js permanentes e armazenamento persistente. O Vercel pode alojar um painel/API separado, mas não é adequado para executar a sessão Baileys como processo permanente.

## Publicar no GitHub
1. Cria um repositório novo e privado.
2. Extrai este ZIP e envia o conteúdo da pasta do projecto para a raiz do repositório.
3. Confirma que `.env`, `sessao/`, `dados/db.json` e `node_modules/` não foram enviados.
4. Liga o repositório ao serviço de alojamento e define as variáveis de ambiente abaixo.

## Variáveis
- `SHIVA_BOT_NAME`: nome do bot.
- `SHIVA_OWNER_NAME`: nome apresentado como dono.
- `SHIVA_OWNER_NUMBER`: número do dono sem indicativo do país.
- `SHIVA_COUNTRY_CODE`: indicativo do país (Moçambique: `258`).
- `SHIVA_PAIRING_MODE`: `code` ou `qr`.
- `SHIVA_PAIRING_NUMBER`: número completo da conta WhatsApp do bot, com indicativo.
- `SHIVA_DATA_DIR`: pasta persistente para a base de dados.
- `SHIVA_AUTH_DIR`: pasta persistente para a sessão.

`SHIVA_PAIRING_NUMBER` é o número da conta do bot. `SHIVA_OWNER_NUMBER` é o número do dono; podem ser diferentes.

## Persistência
Configura um volume/disco persistente e aponta `SHIVA_DATA_DIR` e `SHIVA_AUTH_DIR` para dentro dele. Sem volume persistente, um reinício ou novo deployment pode apagar a sessão e os dados. Faz cópias de segurança seguras.

## Executar localmente
```bash
npm install
npm start
```
Na primeira execução local, o programa pergunta o modo e o número no terminal. Em servidor sem terminal, define `SHIVA_PAIRING_MODE=code` e `SHIVA_PAIRING_NUMBER`.

## Segurança
Nunca publiques o código de pareamento, QR, credenciais, `sessao/`, `.env` ou `dados/db.json`. Se algum segredo for exposto, revoga-o/gera outro. A disponibilidade 24/7 depende do serviço, do plano e do volume persistente.

## 📲 Instalação no Termux (Android)

1. Instala o Termux (de preferência pelo F-Droid).

2. Cola estes comandos, um de cada vez:

pkg update -y && pkg upgrade -y
pkg install git nodejs ffmpeg -y
git clone https://github.com/outskill8-cell/Shiva-bot
cd Shiva-bot
npm install

3. Inicia o bot:

node index.js

4. Escolhe a ligação por código, digita o teu número com 258 e,
   no WhatsApp, vai a Aparelhos conectados > Conectar com número
   de telefone e põe o código.

## 🔄 Manter o bot ligado

pkg install tmux -y
tmux new -s bot
node index.js

Para sair sem desligar: CTRL + B e depois D.

## 📦 Sem Git

Toca em Code > Download ZIP, extrai o ficheiro e entra na pasta
pelo Termux com: cd /sdcard/Download/Shiva-bot-main

## ⚠️ Importante
Nunca partilhes a pasta de sessão do bot.
