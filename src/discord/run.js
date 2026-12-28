// Point d'entrée Discord seul : npm run start:discord
import { config } from '../config.js';
import { createDb } from '../db.js';
import { log } from '../logger.js';
import { startDiscordBot } from './bot.js';

const db = createDb(config.dbFile);
startDiscordBot(config, db, log);
