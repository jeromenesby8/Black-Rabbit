// ------------------------------------------------------------
// logger.js — journalisation : console + fichier logs/bot.log
// ------------------------------------------------------------
import fs from 'node:fs';
import path from 'node:path';
import pino from 'pino';
import { config } from './config.js';

fs.mkdirSync(config.logsDir, { recursive: true });

export const log = pino(
  { level: config.logLevel, timestamp: pino.stdTimeFunctions.isoTime },
  pino.multistream([
    { stream: process.stdout },
    { stream: pino.destination({ dest: path.join(config.logsDir, 'bot.log'), sync: false, mkdir: true }) },
  ]),
);

// Logger de la librairie WhatsApp : on ne garde que les avertissements (sinon c'est très bavard)
export const waLog = log.child({ module: 'baileys' }, { level: 'warn' });
