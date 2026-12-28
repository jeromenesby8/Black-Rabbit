// ------------------------------------------------------------
// discord/bot.js — bot Discord Black Rabbit
// Commandes préfixées par config.prefix (• par défaut), ex : •menu
// ------------------------------------------------------------
import { Client, GatewayIntentBits, Partials } from 'discord.js';
import { genericMenuText } from '../messages.js';
import { solve } from '../core/ai.js';
import { stickerToImage, AnimatedStickerError } from '../core/stickers.js';
import * as mod from './moderation.js';

export function startDiscordBot(config, db, log) {
  if (!config.discord.token) {
    log.warn('DISCORD_BOT_TOKEN manquant : bot Discord non démarré (voir .env).');
    return null;
  }

  const client = new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.MessageContent,
      GatewayIntentBits.GuildMembers,
    ],
    partials: [Partials.Message, Partials.Channel],
  });

  const ctx = { config, db, log };
  const p = config.prefix;

  client.once('clientReady', () => log.info(`🤖 Bot Discord démarré (${client.user.tag}).`));

  client.on('messageCreate', async (message) => {
    try {
      // --- Stickers Discord envoyés directement (sans commande) ---
      if (message.stickers?.size) {
        for (const sticker of message.stickers.values()) {
          try {
            const res = await fetch(sticker.url);
            const buffer = Buffer.from(await res.arrayBuffer());
            const png = await stickerToImage(buffer);
            await message.reply({ content: '🖼️ Image récupérée du sticker.', files: [{ attachment: png, name: 'sticker.png' }] });
          } catch (err) {
            if (!(err instanceof AnimatedStickerError)) log.warn({ err }, 'sticker discord direct');
          }
        }
      }

      if (message.author.bot) return;
      if (!message.content.startsWith(p)) return;

      const rest = message.content.slice(p.length).trim();
      const [cmdRaw, ...args] = rest.split(/\s+/);
      const cmd = (cmdRaw || '').toLowerCase();
      const argText = rest.slice(cmdRaw.length).trim();
      const isAdmin = mod.isAdmin(config, db, message.author.id);

      switch (cmd) {
        case 'menu':
        case 'aide':
        case 'help':
          return message.reply(genericMenuText(config, 'Discord'));
        case 'ping':
          return message.reply('🐇 pong !');
        case 'resoudre':
        case 'solve':
        case 'probleme': {
          if (!argText) return message.reply(`🧠 Écrivez votre question après la commande, ex : ${p}resoudre combien font 15% de 340 ?`);
          await message.channel.sendTyping().catch(() => {});
          const answer = await solve(argText, config);
          return message.reply(`🧠 ${answer}`.slice(0, 1990));
        }
        case 'sticker':
        case 'img': {
          const ref = message.reference ? await message.fetchReference().catch(() => null) : null;
          const sticker = ref?.stickers?.first();
          if (!sticker) return message.reply(`🖼️ Répondez (reply) à un message contenant un sticker avec ${p}sticker.`);
          const res = await fetch(sticker.url);
          const buffer = Buffer.from(await res.arrayBuffer());
          const png = await stickerToImage(buffer);
          return message.reply({ content: '🖼️ Image récupérée depuis le sticker.', files: [{ attachment: png, name: 'sticker.png' }] });
        }
        // ---- modération ----
        case 'kick': return mod.kick(message, args, ctx);
        case 'ban': return mod.ban(message, args, ctx);
        case 'unban': return mod.unban(message, args, ctx);
        case 'blacklist': return mod.blacklist(message, args, ctx);
        case 'warn': return mod.warn(message, args, ctx);
        case 'unwarn': return mod.unwarn(message, args, ctx);
        case 'promote': return mod.promote(message, args, ctx);
        case 'demote': return mod.demote(message, args, ctx);
        case 'addadmin':
          if (!isAdmin) return message.reply('⛔ Réservé aux admins.');
          return mod.addAdmin(message, args, ctx);
        case 'deladmin':
          if (!isAdmin) return message.reply('⛔ Réservé aux admins.');
          return mod.delAdmin(message, args, ctx);
        case 'admins':
          return mod.admins(message, args, ctx);
        default:
          return message.reply(`❓ Commande inconnue. Tapez ${p}aide pour la liste des commandes.`);
      }
    } catch (err) {
      log.error({ err }, 'erreur commande discord');
      message.reply('⚠️ Une erreur est survenue, réessayez.').catch(() => {});
    }
  });

  client.on('error', (err) => log.error({ err }, 'erreur client discord'));
  client.login(config.discord.token);
  return client;
}
