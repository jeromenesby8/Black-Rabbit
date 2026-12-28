// ------------------------------------------------------------
// start.js — lance les plateformes activées dans le .env
// (ENABLE_WHATSAPP / ENABLE_TELEGRAM / ENABLE_DISCORD)
//
// WhatsApp tourne dans un PROCESS SÉPARÉ (il affiche son propre QR code
// / code d'appairage dans le terminal et gère sa propre base). Telegram et
// Discord tournent directement ici, dans ce process.
// ------------------------------------------------------------
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { createDb } from './db.js';
import { log } from './logger.js';
import { startTelegramBot } from './telegram/bot.js';
import { startDiscordBot } from './discord/bot.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const enabled = [];

if (config.platforms.whatsapp) {
  enabled.push('whatsapp');
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(here, 'index.js')], {
    stdio: 'inherit',
  });
  child.on('exit', (code) => log.warn(`Process WhatsApp terminé (code ${code}).`));
}

if (config.platforms.telegram) {
  enabled.push('telegram');
  startTelegramBot(config, createDb(config.dbFile), log);
}

if (config.platforms.discord) {
  enabled.push('discord');
  startDiscordBot(config, createDb(config.dbFile), log);
}

if (!enabled.length) {
  log.error('Aucune plateforme activée ! Réglez ENABLE_WHATSAPP / ENABLE_TELEGRAM / ENABLE_DISCORD dans le .env.');
} else {
  log.info(`🐇 Black Rabbit démarre sur : ${enabled.join(', ')}`);
}
