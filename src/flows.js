// ------------------------------------------------------------
// flows.js — conversations guidées en plusieurs étapes
//   • commande   : produit -> quantité -> adresse -> confirmation
//   • rdv        : date/heure souhaitée -> motif -> confirmation
// L'état de la conversation est gardé dans la table "sessions".
// ------------------------------------------------------------
import path from 'node:path';
import { normalize, readJson } from './utils.js';

const YES = ['oui', 'o', 'yes', 'y', 'ok', 'confirmer', 'confirme', 'd accord'];
const NO = ['non', 'n', 'no'];
const CANCEL = ['annuler', 'annule', 'stop', 'cancel', 'quitter'];

export const loadCatalog = (config) => readJson(path.join(config.dataDir, 'catalog.json'), []);

export function catalogText(items) {
  const lines = items.map(
    (it, i) => `*${i + 1}.* ${it.name} — ${it.price} ${it.currency ?? 'FCFA'}${it.description ? `\n    _${it.description}_` : ''}`,
  );
  return `🛍️ *Catalogue*\n\n${lines.join('\n')}`;
}

export async function startFlow(ctx, flow) {
  const { db, chat, reply, config } = ctx;
  if (flow === 'commande') {
    const items = loadCatalog(config);
    if (!items.length) return reply("Le catalogue est vide pour le moment. Tapez *humain* pour parler à l'équipe.");
    db.setSession(chat, 'commande', 'product', {});
    return reply(`${catalogText(items)}\n\nRépondez avec le *numéro* du produit voulu (ou *annuler*).`);
  }
  if (flow === 'rdv') {
    db.setSession(chat, 'rdv', 'when', {});
    return reply("📅 *Prise de rendez-vous*\n\nQuand souhaitez-vous venir ? (ex : « samedi à 10h » ou « 25/10 à 15h »)\n_Tapez *annuler* pour arrêter._");
  }
}

/** Retourne true si le message a été traité par une conversation en cours. */
export async function handleFlow(ctx) {
  const { db, chat, reply, text, config } = ctx;
  const session = db.getSession(chat);
  if (!session) return false;

  const norm = normalize(text);
  if (CANCEL.includes(norm)) {
    db.clearSession(chat);
    await reply('❌ Annulé. Tapez *menu* pour revenir au menu.');
    return true;
  }

  const { flow, step, data } = session;

  // ---------- COMMANDE ----------
  if (flow === 'commande') {
    if (step === 'product') {
      const items = loadCatalog(config);
      const item = items[Number.parseInt(text, 10) - 1];
      if (!item) {
        await reply(`Numéro invalide. Choisissez un nombre entre 1 et ${items.length}, ou tapez *annuler*.`);
        return true;
      }
      db.setSession(chat, flow, 'qty', { product: item.name, price: item.price, currency: item.currency ?? 'FCFA' });
      await reply(`👍 *${item.name}* — combien en voulez-vous ? (un nombre, ex : 2)`);
      return true;
    }
    if (step === 'qty') {
      const qty = Number.parseInt(text, 10);
      if (!Number.isInteger(qty) || qty < 1 || qty > 99) {
        await reply('Indiquez une quantité entre 1 et 99.');
        return true;
      }
      db.setSession(chat, flow, 'address', { ...data, qty });
      await reply('📍 Quelle est votre adresse de livraison ? (ou écrivez *retrait* pour venir chercher sur place)');
      return true;
    }
    if (step === 'address') {
      if (text.trim().length < 3) {
        await reply('Merci de préciser votre adresse (ou *retrait*).');
        return true;
      }
      const next = { ...data, address: text.trim() };
      db.setSession(chat, flow, 'confirm', next);
      const total = next.price * next.qty;
      await reply(
        `🧾 *Récapitulatif*\n\nProduit : ${next.product}\nQuantité : ${next.qty}\nTotal : ${total} ${next.currency}\nLivraison : ${next.address}\n\nConfirmez-vous ? Répondez *oui* ou *non*.`,
      );
      return true;
    }
    if (step === 'confirm') {
      if (YES.includes(norm)) {
        const total = data.price * data.qty;
        const id = db.addOrder({ jid: ctx.userJid, name: ctx.name, product: data.product, qty: data.qty, total, address: data.address });
        db.clearSession(chat);
        await reply(`✅ Commande *#${id}* enregistrée ! Notre équipe vous contacte très vite pour le paiement (Mobile Money ou espèces) et la livraison. Merci 🐇`);
        await ctx.notifyAdmins(
          `🛒 *Nouvelle commande #${id}*\nClient : ${ctx.name || '?'} (+${ctx.sender})\n${data.product} × ${data.qty} = ${total} ${data.currency}\nLivraison : ${data.address}\n\n↩️ ${config.prefix}repondre ${ctx.sender} votre message`,
        );
      } else if (NO.includes(norm)) {
        db.clearSession(chat);
        await reply('❌ Commande annulée. Tapez *menu* pour recommencer.');
      } else {
        await reply('Répondez *oui* pour confirmer ou *non* pour annuler.');
      }
      return true;
    }
  }

  // ---------- RENDEZ-VOUS ----------
  if (flow === 'rdv') {
    if (step === 'when') {
      if (text.trim().length < 3 || text.length > 120) {
        await reply('Indiquez un jour et une heure, par exemple « samedi à 10h ».');
        return true;
      }
      db.setSession(chat, flow, 'reason', { when: text.trim() });
      await reply('📝 Quel est le motif du rendez-vous ? (en quelques mots)');
      return true;
    }
    if (step === 'reason') {
      const next = { ...data, reason: text.trim().slice(0, 200) };
      db.setSession(chat, flow, 'confirm', next);
      await reply(`🧾 *Récapitulatif*\n\nQuand : ${next.when}\nMotif : ${next.reason}\n\nConfirmez-vous ? Répondez *oui* ou *non*.`);
      return true;
    }
    if (step === 'confirm') {
      if (YES.includes(norm)) {
        const id = db.addAppointment({ jid: ctx.userJid, name: ctx.name, when: data.when, reason: data.reason });
        db.clearSession(chat);
        await reply(`✅ Demande de rendez-vous *#${id}* enregistrée. Nous vous confirmons le créneau très vite. Merci 🐇`);
        await ctx.notifyAdmins(
          `📅 *Nouveau rendez-vous #${id}*\nClient : ${ctx.name || '?'} (+${ctx.sender})\nQuand : ${data.when}\nMotif : ${data.reason}\n\n↩️ ${config.prefix}repondre ${ctx.sender} votre message`,
        );
      } else if (NO.includes(norm)) {
        db.clearSession(chat);
        await reply('❌ Rendez-vous annulé. Tapez *menu* pour recommencer.');
      } else {
        await reply('Répondez *oui* pour confirmer ou *non* pour annuler.');
      }
      return true;
    }
  }

  // Étape inconnue (ne devrait pas arriver) : on repart de zéro
  db.clearSession(chat);
  return false;
}
