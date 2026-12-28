// Point d'entrée Telegram seul : npm run start:telegram
import { config } from '../config.js';
import { createDb } from '../db.js';
import { log } from '../logger.js';
import { startTelegramBot } from './bot.js';

const db = createDb(config.dbFile);
startTelegramBot(config, db, log);
