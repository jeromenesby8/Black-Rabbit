// ------------------------------------------------------------
// telegram/bot.js — bot Telegram Black Rabbit
// Commandes préfixées par config.prefix (• par défaut), ex : •menu
// ------------------------------------------------------------
import { Telegraf } from 'telegraf';
import { genericMenuText } from '../messages.js';
import { solve } from '../core/ai.js';
import { stickerToImage, AnimatedStickerError } from '../core/stickers.js';
import * as mod from './moderation.js';

export function startTelegramBot(config, db, log) {
  if (!config.telegram.token) {
    log.warn('TELEGRAM_BOT_TOKEN manquant : bot Telegram non démarré (voir .env).');
    return null;
  }

  const bot = new Telegraf(config.telegram.token);
  const p = config.prefix;
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  // Toutes les commandes marchent AVEC ou SANS slash : "•menu" et "/•menu" ->
  // on accepte simplement un message texte qui commence par le préfixe.
  bot.use((ctx, next) => {
    ctx.config = config;
    ctx.db = db;
    ctx.log = log;
    return next();
  });

  bot.on('text', async (ctx, next) => {
    const text = ctx.message.text.trim();
    if (!text.startsWith(p)) return next();
    const rest = text.slice(p.length).trim();
    const [cmdRaw, ...args] = rest.split(/\s+/);
    const cmd = (cmdRaw || '').toLowerCase();
    ctx.args = rest.includes(' ') ? rest.slice(cmdRaw.length).trim().split(/\s+/).filter(Boolean) : [];
    ctx.argText = rest.slice(cmdRaw.length).trim();
    ctx.isAdmin = mod.isAdmin(config, db, ctx.from.id);

    try {
      switch (cmd) {
        case 'menu':
        case 'aide':
        case 'help':
          return ctx.reply(genericMenuText(config, 'Telegram'), { parse_mode: 'Markdown' });
        case 'ping':
          return ctx.reply('🐇 pong !');
        case 'resoudre':
        case 'solve':
        case 'probleme': {
          if (!ctx.argText) return ctx.reply(`🧠 Écrivez votre question après la commande, ex : ${p}resoudre combien font 15% de 340 ?`);
          await ctx.sendChatAction('typing').catch(() => {});
          const answer = await solve(ctx.argText, config);
          return ctx.reply(`🧠 ${answer}`);
        }
        case 'sticker':
        case 'img': {
          const rs = ctx.message.reply_to_message?.sticker;
          if (!rs) return ctx.reply(`🖼️ Répondez (reply) à un sticker avec ${p}sticker pour en récupérer l'image.`);
          if (rs.is_animated || rs.is_video) return ctx.reply('⚠️ Ce sticker est animé : je ne peux récupérer que des stickers statiques.');
          const link = await ctx.telegram.getFileLink(rs.file_id);
          const res = await fetch(link.href);
          const buffer = Buffer.from(await res.arrayBuffer());
          const png = await stickerToImage(buffer);
          return ctx.replyWithPhoto({ source: png }, { caption: '🖼️ Image récupérée depuis le sticker.' });
        }
        // ---- modération ----
        case 'kick': return mod.kick(ctx);
        case 'ban': return mod.ban(ctx);
        case 'unban': return mod.unban(ctx);
        case 'blacklist': return mod.blacklist(ctx);
        case 'warn': return mod.warn(ctx);
        case 'unwarn': return mod.unwarn(ctx);
        case 'addadmin':
          if (!ctx.isAdmin) return ctx.reply('⛔ Réservé aux admins.');
          return mod.addAdmin(ctx);
        case 'deladmin':
          if (!ctx.isAdmin) return ctx.reply('⛔ Réservé aux admins.');
          return mod.delAdmin(ctx);
        case 'admins':
          return mod.admins(ctx);
        default:
          return ctx.reply(`❓ Commande inconnue. Tapez ${p}aide pour la liste des commandes.`);
      }
    } catch (err) {
      log.error({ err }, 'erreur commande telegram');
      return ctx.reply('⚠️ Une erreur est survenue, réessayez.').catch(() => {});
    }
  });

  // Récupération d'image via un sticker ENVOYÉ DIRECTEMENT (sans commande),
  // pratique : on répond juste si on reçoit un sticker en privé.
  bot.on('sticker', async (ctx) => {
    if (ctx.chat.type !== 'private') return; // en groupe, il faut taper •sticker en reply
    const s = ctx.message.sticker;
    if (s.is_animated || s.is_video) return;
    try {
      const link = await ctx.telegram.getFileLink(s.file_id);
      const res = await fetch(link.href);
      const buffer = Buffer.from(await res.arrayBuffer());
      const png = await stickerToImage(buffer);
      await ctx.replyWithPhoto({ source: png }, { caption: `🖼️ Image du sticker (tapez ${esc(p)}aide pour plus de commandes).` });
    } catch (err) {
      if (!(err instanceof AnimatedStickerError)) log.warn({ err }, 'sticker telegram direct');
    }
  });

  bot.catch((err, ctx) => log.error({ err, update: ctx.update }, 'erreur bot telegram'));

  bot.launch();
  log.info('🤖 Bot Telegram démarré.');
  process.once('SIGINT', () => bot.stop('SIGINT'));
  process.once('SIGTERM', () => bot.stop('SIGTERM'));
  return bot;
}
