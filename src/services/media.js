// ------------------------------------------------------------
// media.js — enregistrement des images / PDF / vocaux reçus
// (le téléchargement lui-même est fait par index.js via Baileys)
// ------------------------------------------------------------
import fs from 'node:fs/promises';
import path from 'node:path';

const EXT = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp',
  'video/mp4': 'mp4',
  'audio/ogg': 'ogg', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a',
  'application/pdf': 'pdf',
};

const LABEL = { image: '📷 image', video: '🎬 vidéo', voice: '🎤 message vocal', audio: '🎵 audio', document: '📄 document', sticker: '🏷️ sticker' };
export const kindLabel = (k) => LABEL[k] ?? k;

/**
 * Télécharge (via la fonction `download`) et enregistre le média dans media/<numéro>/.
 * Retourne le chemin du fichier ou null en cas d'échec.
 */
export async function saveIncomingMedia({ download, msg, info, number, mediaDir, log }) {
  try {
    const buffer = await download(msg);
    if (!buffer?.length) return null;
    const mime = (info.mimetype ?? '').split(';')[0].trim();
    const ext = EXT[mime] ?? (info.fileName?.split('.').pop() || 'bin');
    const dir = path.join(mediaDir, number);
    await fs.mkdir(dir, { recursive: true });
    const file = path.join(dir, `${Date.now()}-${info.kind}.${ext}`);
    await fs.writeFile(file, buffer);
    return file;
  } catch (err) {
    log.error({ err }, 'téléchargement du média impossible');
    return null;
  }
}

/** Lit media/<nom> s'il existe (ex. media/catalogue.pdf) */
export async function readMediaFile(mediaDir, name) {
  try {
    return await fs.readFile(path.join(mediaDir, name));
  } catch {
    return null;
  }
}
