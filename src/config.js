// ------------------------------------------------------------
// config.js — lit le fichier .env et expose les réglages du bot
// ------------------------------------------------------------
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const envFile = path.join(ROOT, '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

const env = process.env;
const digits = (s) => String(s ?? '').replace(/\D/g, '');
const int = (v, fallback) => (Number.isFinite(Number(v)) && v !== undefined && v !== '' ? Number(v) : fallback);
const bool = (v, fallback) => (v === undefined || v === '' ? fallback : v === 'true');

export const config = {
  botName: env.BOT_NAME || 'Black Rabbit',
  prefix: env.PREFIX || '•',

  superAdmin: digits(env.ADMIN_NUMBER) || '237675249697',

  botNumber: digits(env.BOT_NUMBER),
  usePairingCode: env.USE_PAIRING_CODE === 'true',

  timezoneOffsetMin: int(env.TZ_OFFSET_MIN, 60),
  maxWarns: int(env.MAX_WARNS, 3),
  handoffHours: int(env.HANDOFF_HOURS, 12),
  typingDelayMs: int(env.TYPING_DELAY_MS, 700),
  logLevel: env.LOG_LEVEL || 'info',

  business: {
    name: env.BUSINESS_NAME || 'Black Rabbit',
    hours: env.BUSINESS_HOURS || 'Lundi - Samedi, 8h - 18h',
    address: env.BUSINESS_ADDRESS || 'Douala, Cameroun',
    phone: env.BUSINESS_PHONE || '+237 675 24 96 97',
    email: env.BUSINESS_EMAIL || 'contact@exemple.com',
  },

  platforms: {
    whatsapp: bool(env.ENABLE_WHATSAPP, true),
    telegram: bool(env.ENABLE_TELEGRAM, false),
    discord: bool(env.ENABLE_DISCORD, false),
  },

  telegram: {
    token: env.TELEGRAM_BOT_TOKEN || '',
    adminId: digits(env.TELEGRAM_ADMIN_ID),
  },

  discord: {
    token: env.DISCORD_BOT_TOKEN || '',
    clientId: env.DISCORD_CLIENT_ID || '',
    adminId: digits(env.DISCORD_ADMIN_ID),
    adminRoleId: env.DISCORD_ADMIN_ROLE_ID || '',
  },

  ai: {
    apiKey: env.GROQ_API_KEY || '',
    model: env.AI_MODEL || 'llama-3.3-70b-versatile',
  },

  root: ROOT,
  dataDir: path.join(ROOT, 'data'),
  authDir: path.join(ROOT, 'auth'),
  mediaDir: path.join(ROOT, 'media'),
  logsDir: path.join(ROOT, 'logs'),
  dbFile: path.join(ROOT, 'data', 'blackrabbit.db'),
};
