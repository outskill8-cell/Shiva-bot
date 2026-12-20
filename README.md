# 🔱 Shiva Bot 1.2V

Bot de WhatsApp baseado em Node.js e Baileys.

## Preparações incluídas

- Configuração por variáveis de ambiente, evitando colocar dados pessoais no código.
- Diretórios configuráveis para sessão Baileys e base de dados.
- Emparelhamento por variáveis de ambiente em servidores sem terminal interativo.
- `.gitignore` para impedir o envio de sessão, base de dados local e `.env` para o GitHub.
- `Dockerfile` para serviços que executam containers Node.js.

## Importante

O GitHub guarda o código, mas não mantém o bot ligado. Para executar continuamente, usa o Termux ou um serviço de alojamento.

## 📲 Instalação no Termux (Android)

**1. Instala o Termux** (de preferência pelo F-Droid).

**2. Cola estes comandos, um de cada vez:**

    pkg update -y && pkg upgrade -y

    pkg install git nodejs ffmpeg -y

    git clone https://github.com/outskill8-cell/Shiva-bot

    cd Shiva-bot

    npm install

**3. Inicia o bot:**

    node index.js

**4. Liga o WhatsApp:** escolhe a ligação por código, digita o teu número com 258 e, no WhatsApp, vai a Aparelhos conectados > Conectar com número de telefone e põe o código.

## 🔄 Manter o bot ligado

    pkg install tmux -y

    tmux new -s bot

    node index.js

Para sair sem desligar: CTRL + B e depois D.

## 📦 Sem Git

Toca em Code > Download ZIP, extrai o ficheiro e entra na pasta pelo Termux com:

    cd /sdcard/Download/Shiva-bot-main

## ⚠️ Segurança

Nunca partilhes a pasta de sessão do bot.
