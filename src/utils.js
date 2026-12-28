// ------------------------------------------------------------
// utils.js — petites fonctions utilitaires (numéros, texte, dates)
// ------------------------------------------------------------
import fs from 'node:fs';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Ne garde que les chiffres : "+237 655-08" -> "23765508" */
export const digits = (s) => String(s ?? '').replace(/\D/g, '');

/** "237655085721:12@s.whatsapp.net" -> "237655085721" */
export const numberOf = (jid) => digits(String(jid ?? '').split('@')[0].split(':')[0]);

/** "237655085721" -> "237655085721@s.whatsapp.net" */
export const toJid = (number) => `${digits(number)}@s.whatsapp.net`;

export const isGroupJid = (jid) => String(jid ?? '').endsWith('@g.us');
export const isLid = (jid) => String(jid ?? '').endsWith('@lid');

/** Minuscules, sans accents, sans ponctuation : "Où êtes-vous ?" -> "ou etes vous" */
export function normalize(text) {
  return String(text ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function readJson(file, fallback = []) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

// ---------- Lecture des messages WhatsApp ----------

const WRAPPERS = [
  'ephemeralMessage',
  'viewOnceMessage',
  'viewOnceMessageV2',
  'viewOnceMessageV2Extension',
  'documentWithCaptionMessage',
  'editedMessage',
];

/** Les messages peuvent être "emballés" (messages temporaires, vue unique…). On les déballe. */
export function unwrapMessage(message) {
  let m = message ?? {};
  for (let i = 0; i < 5; i++) {
    const key = WRAPPERS.find((k) => m[k]?.message);
    if (!key) break;
    m = m[key].message;
  }
  return m;
}

export function extractText(message) {
  const m = unwrapMessage(message);
  return (
    m.conversation ||
    m.extendedTextMessage?.text ||
    m.imageMessage?.caption ||
    m.videoMessage?.caption ||
    m.documentMessage?.caption ||
    m.buttonsResponseMessage?.selectedButtonId ||
    m.listResponseMessage?.singleSelectReply?.selectedRowId ||
    m.templateButtonReplyMessage?.selectedId ||
    ''
  ).trim();
}

/** contextInfo = mentions (@personne) et message cité (réponse) */
export function getContextInfo(message) {
  const m = unwrapMessage(message);
  for (const part of Object.values(m)) {
    if (part && typeof part === 'object' && part.contextInfo) return part.contextInfo;
  }
  return null;
}

/** Détecte image / vidéo / vocal / document / sticker */
export function mediaKind(message) {
  const m = unwrapMessage(message);
  if (m.imageMessage) return { kind: 'image', mimetype: m.imageMessage.mimetype };
  if (m.videoMessage) return { kind: 'video', mimetype: m.videoMessage.mimetype };
  if (m.audioMessage) {
    return { kind: m.audioMessage.ptt ? 'voice' : 'audio', mimetype: m.audioMessage.mimetype };
  }
  if (m.documentMessage) {
    return {
      kind: 'document',
      mimetype: m.documentMessage.mimetype,
      fileName: m.documentMessage.fileName,
    };
  }
  if (m.stickerMessage) return { kind: 'sticker', mimetype: m.stickerMessage.mimetype };
  return null;
}

// ---------- Dates et durées ----------

const UNITS = { m: 60e3, min: 60e3, h: 3600e3, j: 86400e3, d: 86400e3 };

/** "30m" -> 1800000 ; "2h" ; "1j" (jour) ; sinon null */
export function parseDuration(token) {
  const m = /^(\d{1,4})\s*(m|min|h|j|d)$/i.exec(token ?? '');
  return m ? Number(m[1]) * UNITS[m[2].toLowerCase()] : null;
}

function localToUtc(y, mo, d, h, mi, offsetMin) {
  const date = new Date(Date.UTC(y, mo - 1, d, h, mi));
  // Refuse les dates impossibles (31/02, 25h70…)
  if (date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d || h > 23 || mi > 59) return null;
  return date.getTime() - offsetMin * 60e3;
}

/**
 * Comprend, au début d'une liste de mots :
 *   30m | 2h | 1j            -> dans 30 minutes / 2 heures / 1 jour
 *   18:00 | 18h30            -> aujourd'hui (ou demain si l'heure est passée)
 *   2026-10-25 14:30         -> date précise (heure locale)
 *   25/10/2026 14:30         -> idem
 * Retourne { dueAt (ms UTC), consumed (nb de mots utilisés) } ou null.
 */
export function parseWhen(tokens, now = Date.now(), offsetMin = 60) {
  const [a, b] = tokens;
  if (!a) return null;

  const dur = parseDuration(a);
  if (dur) return { dueAt: now + dur, consumed: 1 };

  const timeRe = /^(\d{1,2})[:h](\d{2})$/i;
  const local = new Date(now + offsetMin * 60e3); // on lit ses champs UTC comme heure locale

  let m = timeRe.exec(a);
  if (m) {
    const y = local.getUTCFullYear(), mo = local.getUTCMonth() + 1, d = local.getUTCDate();
    let due = localToUtc(y, mo, d, Number(m[1]), Number(m[2]), offsetMin);
    if (due === null) return null;
    if (due <= now) due += 86400e3;
    return { dueAt: due, consumed: 1 };
  }

  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(a);
  const fr = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(a);
  const t = timeRe.exec(b ?? '');
  if ((iso || fr) && t) {
    const [y, mo, d] = iso ? [+iso[1], +iso[2], +iso[3]] : [+fr[3], +fr[2], +fr[1]];
    const due = localToUtc(y, mo, d, Number(t[1]), Number(t[2]), offsetMin);
    return due === null ? null : { dueAt: due, consumed: 2 };
  }
  return null;
}

export function formatDateTime(ms, offsetMin = 60) {
  const d = new Date(ms + offsetMin * 60e3);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} à ${p(d.getUTCHours())}h${p(d.getUTCMinutes())}`;
}
