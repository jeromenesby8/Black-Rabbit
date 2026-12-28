// ------------------------------------------------------------
// core/stickers.js — récupérer l'image d'un sticker statique
// ------------------------------------------------------------
import sharp from 'sharp';

export class AnimatedStickerError extends Error {
  constructor() {
    super("Ce sticker est animé : je ne peux récupérer que des stickers statiques (image fixe).");
    this.name = 'AnimatedStickerError';
  }
}

export async function stickerToImage(buffer) {
  const img = sharp(buffer, { animated: false });
  const meta = await img.metadata().catch(() => null);
  if (meta?.pages && meta.pages > 1) throw new AnimatedStickerError();
  try {
    return await img.png().toBuffer();
  } catch (err) {
    if (/animat/i.test(String(err?.message))) throw new AnimatedStickerError();
    throw err;
  }
}
