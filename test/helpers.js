// Faux WhatsApp pour tester le bot sans connexion
import { config as realConfig } from '../src/config.js';
import { createDb } from '../src/db.js';
import { createHandler } from '../src/handler.js';

const silent = { info() {}, warn() {}, error() {}, debug() {} };

export const BOT = '237600000000';
export const ADMIN = realConfig.superAdmin; // 237655085721
export const CLIENT = '237611111111';
export const GROUP = '120363000000000000@g.us';

export function setup({ participants } = {}) {
  const sent = [];
  const calls = [];
  const meta = {
    subject: 'Groupe Test',
    participants: participants ?? [
      { id: `${BOT}@s.whatsapp.net`, admin: 'admin' },
      { id: `${ADMIN}@s.whatsapp.net`, admin: 'superadmin' },
      { id: `${CLIENT}@s.whatsapp.net` },
      { id: '237622222222@s.whatsapp.net' },
    ],
  };
  const sock = {
    user: { id: `${BOT}:5@s.whatsapp.net` },
    sendPresenceUpdate: async () => {},
    sendMessage: async (jid, content, opts) => { sent.push({ jid, content, opts }); return { key: { id: 'x' } }; },
    groupMetadata: async () => meta,
    groupParticipantsUpdate: async (jid, ids, action) => { calls.push({ jid, ids, action }); return ids.map((id) => ({ status: '200', jid: id })); },
  };
  const db = createDb(':memory:');
  const config = { ...realConfig, typingDelayMs: 0, mediaDir: '/tmp/br-test-media' };
  const handler = createHandler({
    sock, db, log: silent, config,
    download: async () => Buffer.from('fake'),
    getWeather: async (city) => (city === 'Nulle' ? null : `Météo ${city}`),
  });

  const texts = (to) => sent.filter((s) => !to || s.jid === to).map((s) => (typeof s.content === 'string' ? s.content : s.content.text ?? JSON.stringify(Object.keys(s.content))));
  const last = (to) => texts(to).at(-1);

  const dm = (from, text, extra = {}) =>
    handler.onMessage({ key: { remoteJid: `${from}@s.whatsapp.net`, fromMe: false, id: String(Math.random()) }, pushName: 'Paul', message: { conversation: text }, ...extra });

  const grp = (from, text, { mentions, quotedParticipant } = {}) =>
    handler.onMessage({
      key: { remoteJid: GROUP, participant: `${from}@s.whatsapp.net`, fromMe: false, id: String(Math.random()) },
      pushName: 'Chef',
      message: {
        extendedTextMessage: {
          text,
          contextInfo: {
            ...(mentions ? { mentionedJid: mentions.map((n) => `${n}@s.whatsapp.net`) } : {}),
            ...(quotedParticipant ? { participant: `${quotedParticipant}@s.whatsapp.net`, quotedMessage: { conversation: 'x' } } : {}),
          },
        },
      },
    });

  return { sock, db, config, handler, sent, calls, texts, last, dm, grp, meta };
}
