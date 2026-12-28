// ------------------------------------------------------------
// faq.js — réponses automatiques par mots-clés (data/faq.json)
// ------------------------------------------------------------
import path from 'node:path';
import { normalize, readJson } from '../utils.js';

export function loadFaq(dataDir) {
  return readJson(path.join(dataDir, 'faq.json'), []);
}

/**
 * Cherche la meilleure réponse. Chaque mot-clé trouvé (mot entier ou expression)
 * rapporte des points ; les expressions longues comptent plus.
 */
export function matchFaq(text, faq) {
  const padded = ` ${normalize(text)} `;
  if (padded.trim() === '') return null;

  let best = null;
  let bestScore = 0;
  for (const entry of faq) {
    let score = 0;
    for (const kw of entry.keywords ?? []) {
      const k = normalize(kw);
      if (k && padded.includes(` ${k} `)) score += k.split(' ').length;
    }
    if (score > bestScore) {
      best = entry;
      bestScore = score;
    }
  }
  return best;
}

export function faqList(faq, prefix = '/') {
  const lines = faq.map((e, i) => `${i + 1}. ${e.title}`);
  return `❓ *Questions fréquentes*\n\n${lines.join('\n')}\n\n_Posez simplement votre question avec vos mots (ex : « Vous livrez ? »). Pour une autre demande : ${prefix}humain._`;
}
