// ------------------------------------------------------------
// index.js — point d'entrée : connexion à WhatsApp + démarrage du bot
// Lancement : npm start
// ------------------------------------------------------------
import makeWASocket, {
  Browsers,
  DisconnectReason,
  downloadMediaMessage,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  useMultiFileAuthState,
} from '@whiskeysockets/baileys';
import qrcode from 'qrcode-terminal';
import fs from 'node:fs';
import { config } from './config.js';
import { createDb } from './db.js';
import { createHandler } from './handler.js';
import { log, waLog } from './logger.js';
import { createScheduler } from './services/scheduler.js';

fs.mkdirSync(config.dataDir, { recursive: true });
fs.mkdirSync(config.mediaDir, { recursive: true });

const db = createDb(config.dbFile);

let currentSock = null; // non-null uniquement quand WhatsApp est connecté
let announced = false; // pour n'annoncer "en ligne" qu'une fois par lancement
let retries = 0;

const scheduler = createScheduler({ db, getSock: () => currentSock, log });
scheduler.start();

async function start() {
  const { state, saveCreds } = await useMultiFileAuthState(config.authDir);

  let version;
  try {
    ({ version } = await fetchLatestBaileysVersion());
  } catch (err) {
    log.warn({ err }, 'version WhatsApp non récupérée : version par défaut utilisée');
  }

  const sock = makeWASocket({
    version,
    auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys, waLog) },
    logger: waLog,
    browser: Browsers.ubuntu(config.botName),
    markOnlineOnConnect: false,
    syncFullHistory: false,
  });

  const handler = createHandler({
    sock,
    db,
    log,
    config,
    download: (msg) =>
      downloadMediaMessage(msg, 'buffer', {}, { logger: waLog, reuploadRequest: sock.updateMediaMessage }),
  });

  sock.ev.on('creds.update', saveCreds);

  // --- Connexion par code (alternative au QR code) ---
  if (config.usePairingCode && !sock.authState.creds.registered) {
    if (!config.botNumber) {
      log.error('USE_PAIRING_CODE=true mais BOT_NUMBER est vide dans .env');
      process.exit(1);
    }
    setTimeout(async () => {
      try {
        const code = await sock.requestPairingCode(config.botNumber);
        console.log(`\n🔑 Code d'appairage : ${code}\nWhatsApp > Appareils connectés > Connecter un appareil > "Se connecter avec le numéro de téléphone"\n`);
      } catch (err) {
        log.error({ err }, "impossible d'obtenir le code d'appairage");
      }
    }, 3000);
  }

  sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
    if (qr && !config.usePairingCode) {
      console.log('\n📱 Scannez ce QR code : WhatsApp > Appareils connectés > Connecter un appareil\n');
      qrcode.generate(qr, { small: true });
    }

    if (connection === 'open') {
      currentSock = sock;
      retries = 0;
      log.info({ id: sock.user?.id }, `✅ ${config.botName} est connecté à WhatsApp`);
      if (!announced) {
        announced = true;
        handler.notifyAdmins(`✅ *${config.botName}* est en ligne. Tapez ${config.prefix}aide.`).catch(() => {});
      }
    }

    if (connection === 'close') {
      currentSock = null;
      const code = lastDisconnect?.error?.output?.statusCode;
      if (code === DisconnectReason.loggedOut) {
        log.error('Déconnecté depuis le téléphone. Supprimez le dossier auth/ puis relancez pour vous reconnecter.');
        process.exit(1);
      }
      const delay = Math.min(30_000, 2_000 * 2 ** retries++);
      log.warn({ code, delay }, 'connexion perdue, nouvelle tentative…');
      setTimeout(() => start().catch((err) => log.error({ err }, 'reconnexion échouée')), delay);
    }
  });

  sock.ev.on('messages.upsert', ({ messages, type }) => {
    if (type !== 'notify') return;
    for (const msg of messages) {
      handler.onMessage(msg).catch((err) => log.error({ err }, 'erreur de traitement du message'));
    }
  });

  sock.ev.on('group-participants.update', (update) => {
    handler.onGroupUpdate(update).catch((err) => log.error({ err }, 'erreur événement groupe'));
  });
}

process.on('unhandledRejection', (err) => log.error({ err }, 'promesse non gérée'));
process.on('uncaughtException', (err) => log.error({ err }, 'exception non gérée'));
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    log.info('arrêt du bot');
    scheduler.stop();
    db.close();
    process.exit(0);
  });
}

log.info(`🐇 Démarrage de ${config.botName} (admin : +${config.superAdmin})`);
start().catch((err) => {
  log.error({ err }, 'démarrage impossible');
  process.exit(1);
});
