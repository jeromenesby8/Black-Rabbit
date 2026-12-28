import { contactText, helpText, infosText, menuText, botBack } from '../messages.js';
import { faqList, loadFaq } from '../services/faq.js';
import { readMediaFile } from '../services/media.js';
import { catalogText, loadCatalog, startFlow } from '../flows.js';
import { formatDateTime, normalize, parseWhen, getContextInfo } from '../utils.js';
import { solve } from '../core/ai.js';
import { stickerToImage, AnimatedStickerError } from '../core/stickers.js';

async function catalogue(ctx) {
  const items = loadCatalog(ctx.config);
  await ctx.reply(items.length ? `${catalogText(items)}\n\n_Pour commander : ${ctx.config.prefix}commander_` : 'Le catalogue est vide pour le moment.');
  const pdf = await readMediaFile(ctx.config.mediaDir, 'catalogue.pdf');
  if (pdf) await ctx.reply({ document: pdf, mimetype: 'application/pdf', fileName: 'catalogue.pdf' });
}

async function rappel(ctx) {
  const { args, config, db, reply } = ctx;
  const p = config.prefix;
  if (['annuler', 'supprimer'].includes(normalize(args[0]))) {
    const ok = db.deleteReminder(Number.parseInt(args[1], 10), ctx.chat);
    return reply(ok ? '🗑️ Rappel supprimé.' : `Rappel introuvable (voir ${p}rappels).`);
  }
  const when = parseWhen(args, Date.now(), config.timezoneOffsetMin);
  const text = args.slice(when?.consumed ?? 0).join(' ').trim();
  if (!when || !text) {
    return reply(`⏰ *Créer un rappel*\n\n${p}rappel 30m Appeler Paul\n${p}rappel 2h Sortir le pain\n${p}rappel 1j Payer la facture\n${p}rappel 18:00 Réunion\n${p}rappel 25/10/2026 14:30 Anniversaire\n\n_m = minutes, h = heures, j = jours_`);
  }
  if (when.dueAt <= Date.now()) return reply('⚠️ Cette date est déjà passée.');
  const id = db.addReminder(ctx.chat, `⏰ *Rappel* : ${text}`, when.dueAt, ctx.sender);
  return reply(`✅ Rappel *#${id}* enregistré pour le ${formatDateTime(when.dueAt, config.timezoneOffsetMin)}.`);
}

function rappels(ctx) {
  const list = ctx.db.pendingReminders(ctx.chat);
  if (!list.length) return ctx.reply('Aucun rappel en attente.');
  const lines = list.map((r) => `#${r.id} — ${formatDateTime(r.due_at, ctx.config.timezoneOffsetMin)} — ${r.text.replace('⏰ *Rappel* : ', '')}`);
  return ctx.reply(`⏰ *Rappels en attente*\n\n${lines.join('\n')}\n\n_Supprimer : ${ctx.config.prefix}rappel annuler <numéro>_`);
}

async function meteo(ctx) {
  const city = ctx.argText.trim();
  if (!city) return ctx.reply(`🌍 Indiquez une ville, par exemple : ${ctx.config.prefix}meteo Douala`);
  try {
    const text = await ctx.getWeather(city);
    return ctx.reply(text ?? `Je ne trouve pas la ville « ${city} ». Vérifiez l'orthographe.`);
  } catch (err) {
    ctx.log.warn({ err }, 'météo indisponible');
    return ctx.reply("⚠️ Le service météo ne répond pas pour l'instant. Réessayez dans quelques minutes.");
  }
}

async function resoudre(ctx) {
  const question = ctx.argText.trim();
  if (!question) return ctx.reply(`🧠 Posez votre question après la commande.\nEx : ${ctx.config.prefix}resoudre combien font 15% de 340 ?\nEx : ${ctx.config.prefix}resoudre comment réduire les inégalités sociales dans une petite ville ?`);
  if (ctx.sock?.sendPresenceUpdate) await ctx.sock.sendPresenceUpdate('composing', ctx.chat).catch(() => {});
  const answer = await solve(question, ctx.config);
  return ctx.reply(`🧠 ${answer}`);
}

async function stickerCmd(ctx) {
  const ci = getContextInfo(ctx.msg.message);
  const quotedSticker = ci?.quotedMessage?.stickerMessage;
  if (!quotedSticker) return ctx.reply(`🖼️ Répondez (quote) à un sticker avec *${ctx.config.prefix}sticker* pour en récupérer l'image.`);
  const fakeMsg = { key: { remoteJid: ctx.chat, id: ci.stanzaId, participant: ci.participant, fromMe: false }, message: ci.quotedMessage };
  try {
    const buffer = await ctx.download(fakeMsg);
    const png = await stickerToImage(buffer);
    return ctx.reply({ image: png, caption: '🖼️ Image récupérée depuis le sticker.' });
  } catch (err) {
    if (err instanceof AnimatedStickerError) return ctx.reply(`⚠️ ${err.message}`);
    ctx.log.warn({ err }, 'conversion sticker -> image impossible');
    return ctx.reply('⚠️ Impossible de récupérer ce sticker (format non pris en charge).');
  }
}

export const general = [
  { names: ['aide', 'help'], run: (ctx) => ctx.reply(helpText(ctx.config, ctx.isAdmin)) },
  { names: ['menu', 'start'], run: (ctx) => ctx.reply(menuText(ctx.config)) },
  { names: ['infos', 'info'], run: (ctx) => ctx.reply(infosText(ctx.config)) },
  { names: ['contact'], run: (ctx) => ctx.reply(contactText(ctx.config)) },
  { names: ['faq'], run: (ctx) => ctx.reply(faqList(loadFaq(ctx.config.dataDir), ctx.config.prefix)) },
  { names: ['catalogue', 'catalog', 'produits'], run: catalogue },
  { names: ['commander', 'commande', 'order'], private: true, run: (ctx) => startFlow(ctx, 'commande') },
  { names: ['rdv', 'rendezvous'], private: true, run: (ctx) => startFlow(ctx, 'rdv') },
  { names: ['rappel', 'remind'], run: rappel },
  { names: ['rappels', 'reminders'], run: rappels },
  { names: ['meteo', 'weather'], run: meteo },
  { names: ['resoudre', 'solve', 'probleme'], run: resoudre },
  { names: ['sticker', 'img', 'image'], run: stickerCmd },
  { names: ['humain', 'agent', 'human'], private: true, run: (ctx) => ctx.startHandoff() },
  { names: ['bot'], private: true, run: async (ctx) => { ctx.db.setHandoff(ctx.userJid, 0); await ctx.reply(botBack()); } },
  { names: ['annuler', 'cancel'], run: (ctx) => { ctx.db.clearSession(ctx.chat); return ctx.reply('❌ Action annulée.'); } },
  { names: ['ping'], run: (ctx) => ctx.reply('🐇 pong !') },
];
