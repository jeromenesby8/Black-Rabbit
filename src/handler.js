// ------------------------------------------------------------
// handler.js — le "cerveau" : reçoit chaque message et décide quoi faire
//
//  Message reçu
//   ├─ commence par "/" ?  -> commande (aide, ban, rappel…)
//   ├─ en groupe ?         -> on ignore (sauf commandes + liste noire)
//   └─ en privé ?          -> humain en cours ? -> conversation guidée ? ->
//                            menu (1-6) -> FAQ -> sinon "pas compris" -> humain
//
// Le "sock" (connexion WhatsApp), la base de données, etc. sont INJECTÉS :
// ça permet de tester tout le bot sans WhatsApp (voir dossier test/).
// ------------------------------------------------------------
import path from 'node:path';
import { findCommand } from './commands/index.js';
import { handleFlow, startFlow } from './flows.js';
import * as M from './messages.js';
import { faqList, loadFaq, matchFaq } from './services/faq.js';
import { kindLabel, saveIncomingMedia } from './services/media.js';
import { getWeather as defaultWeather } from './services/weather.js';
import {
  extractText, isGroupJid, isLid, mediaKind, normalize, numberOf, sleep, toJid, unwrapMessage,
} from './utils.js';

const GREETINGS = new Set(['bonjour', 'bonsoir', 'salut', 'hello', 'hi', 'hey', 'coucou', 'slt', 'bjr', 'bsr', 'cc', 'salam', 'yo']);
const isGreeting = (norm) => norm.split(' ').length <= 3 && GREETINGS.has(norm.split(' ')[0]);
const isBye = (norm) => /^(merci|au revoir|bye|a bientot|a plus|bonne journee|bonne soiree|bonne nuit)/.test(norm);

export function createHandler({ sock, db, log, config, download, getWeather = defaultWeather }) {
  /** Numéros récemment retirés par le bot (pour ne pas dire "au revoir" à quelqu'un qu'on vient de bannir) */
  const recentKicks = new Set();
  const markKick = (...ids) => {
    for (const id of ids) {
      const key = numberOf(id);
      recentKicks.add(key);
      setTimeout(() => recentKicks.delete(key), 30_000).unref?.();
    }
  };

  const isAdminNumber = (n) => n === config.superAdmin || db.isDbAdmin(n);

  // ---------- Envoi ----------
  async function say(chat, content, quoted) {
    try {
      if (config.typingDelayMs > 0) {
        await sock.sendPresenceUpdate?.('composing', chat);
        await sleep(config.typingDelayMs);
      }
      const payload = typeof content === 'string' ? { text: content } : content;
      return await sock.sendMessage(chat, payload, quoted ? { quoted } : undefined);
    } catch (err) {
      log.error({ err, chat }, "envoi d'un message impossible");
    }
  }

  async function notifyAdmins(text) {
    const numbers = [...new Set([config.superAdmin, ...db.listAdmins()])];
    for (const n of numbers) await say(toJid(n), text);
  }

  // ---------- Qui écrit ? ----------
  async function resolveSender(msg) {
    const key = msg.key;
    const group = isGroupJid(key.remoteJid);
    if (key.fromMe) return { jid: sock.user?.id, number: numberOf(sock.user?.id) };

    // Les versions récentes de WhatsApp utilisent parfois un identifiant "LID" au lieu du numéro :
    // on cherche le vrai numéro dans les champs "Alt"/"Pn".
    const candidates = group
      ? [key.participantAlt, key.participantPn, key.participant]
      : [key.remoteJidAlt, key.senderPn, key.remoteJid];
    const pn = candidates.find((j) => j && !isLid(j));
    if (pn) return { jid: pn, number: numberOf(pn) };

    const lid = candidates.find(Boolean);
    try {
      const mapped = await sock.signalRepository?.lidMapping?.getPNForLID?.(lid);
      if (mapped) return { jid: mapped, number: numberOf(mapped) };
    } catch { /* pas de correspondance connue */ }
    return { jid: lid, number: numberOf(lid) };
  }

  // ---------- Humain ----------
  async function startHandoff(ctx) {
    const until = Date.now() + config.handoffHours * 3600e3;
    ctx.db.setHandoff(ctx.userJid, until);
    await ctx.reply(M.handoffToUser(config));
    await notifyAdmins(
      `👤 *Demande d'assistance*\nClient : ${ctx.name || '?'} (+${ctx.sender})\nDernier message : « ${ctx.text.slice(0, 300)} »\n\n↩️ Répondre : ${config.prefix}repondre ${ctx.sender} votre message\n✅ Terminer : ${config.prefix}fin ${ctx.sender}`,
    );
  }

  // ---------- Menu ----------
  async function menuAction(ctx, n) {
    const p = config.prefix;
    switch (n) {
      case 1: return ctx.reply(faqList(loadFaq(config.dataDir), p));
      case 2: return startFlow(ctx, 'commande');
      case 3: return startFlow(ctx, 'rdv');
      case 4: return ctx.reply(`⏰ Pour créer un rappel, écrivez par exemple :\n${p}rappel 30m Appeler Paul\n${p}rappel 18:00 Réunion\n\nTapez ${p}rappel seul pour plus d'exemples.`);
      case 5: return ctx.reply(`🌍 Envoyez le nom d'une ville, par exemple :\n${p}meteo Douala`);
      case 6: return startHandoff(ctx);
      case 7: return resoudreMenu(ctx);
      default: return ctx.reply(M.menuText(config));
    }
  }

  async function resoudreMenu(ctx) {
    return ctx.reply(`🧠 Écrivez votre question avec ${config.prefix}resoudre, par exemple :\n${config.prefix}resoudre combien font 15% de 340 ?`);
  }

  // ---------- Médias reçus (image, PDF, vocal…) ----------
  async function handleMedia(ctx, info, silent) {
    const file = await saveIncomingMedia({ download, msg: ctx.msg, info, number: ctx.sender, mediaDir: config.mediaDir, log });
    log.info({ from: ctx.sender, kind: info.kind, file }, 'média reçu');

    if (!ctx.isAdmin) {
      await notifyAdmins(
        `📎 ${kindLabel(info.kind)} reçu de ${ctx.name || '?'} (+${ctx.sender})${file ? `\n💾 ${path.relative(config.root, file)}` : ''}${ctx.text ? `\n💬 ${ctx.text}` : ''}`,
      );
      try {
        await sock.sendMessage(toJid(config.superAdmin), { forward: ctx.msg });
      } catch (err) {
        log.warn({ err }, 'transfert du média impossible');
      }
    }
    if (silent) return;
    const replies = {
      image: '📷 Image bien reçue, merci ! Notre équipe va la consulter.',
      video: '🎬 Vidéo bien reçue, merci !',
      voice: '🎤 Message vocal bien reçu ! Je ne sais pas encore écouter les vocaux : un membre de l\'équipe va l\'écouter et vous répondre.',
      audio: '🎵 Audio bien reçu : un membre de l\'équipe va l\'écouter.',
      document: '📄 Document bien reçu, merci ! Notre équipe va le consulter.',
      sticker: '😄',
    };
    await ctx.reply(replies[info.kind] ?? '✅ Bien reçu, merci !');
  }

  // ---------- Conversation privée ----------
  async function handlePrivate(ctx, media) {
    const { db: store } = ctx;
    const { isNew, user } = store.touchUser(ctx.userJid, ctx.name);
    const handoffActive = !ctx.isAdmin && user.handoff_until > Date.now();
    const norm = normalize(ctx.text);

    if (media) return handleMedia(ctx, media, handoffActive);

    // Un humain a la main : le bot se tait et fait suivre les messages aux admins
    if (handoffActive) {
      if (['bot', 'menu', 'retour'].includes(norm)) {
        store.setHandoff(ctx.userJid, 0);
        await ctx.reply(M.botBack());
        return ctx.reply(M.menuText(config));
      }
      return notifyAdmins(`💬 *${ctx.name || '?'}* (+${ctx.sender}) :\n${ctx.text}\n\n↩️ ${config.prefix}repondre ${ctx.sender} votre message`);
    }

    if (await handleFlow(ctx)) return;

    if (isNew) {
      await ctx.reply(M.welcomePrivate(config, ctx.name));
      await ctx.reply(M.menuText(config));
      if (isGreeting(norm) || norm === 'menu') return;
    }

    if (norm === 'menu') return ctx.reply(M.menuText(config));
    if (/^[1-7]$/.test(ctx.text)) return menuAction(ctx, Number(ctx.text));

    if (isGreeting(norm)) {
      await ctx.reply(M.welcomePrivate(config, ctx.name));
      return ctx.reply(M.menuText(config));
    }
    if (isBye(norm)) return ctx.reply(M.goodbyePrivate(config));

    const hit = matchFaq(ctx.text, loadFaq(config.dataDir));
    if (hit) {
      store.resetFails(ctx.userJid);
      return ctx.reply(hit.answer);
    }

    // Le bot ne comprend pas
    if (ctx.isAdmin) return ctx.reply(`Je n'ai pas compris. Tapez ${config.prefix}aide pour voir les commandes.`);
    if (store.addFail(ctx.userJid) >= 2) return startHandoff(ctx);
    return ctx.reply(M.fallbackFirst(config));
  }

  // ---------- Point d'entrée : un message ----------
  async function onMessage(msg) {
    const key = msg.key;
    if (!msg.message || !key?.remoteJid) return;
    const chat = key.remoteJid;
    if (chat === 'status@broadcast' || chat.endsWith('@broadcast') || chat.endsWith('@newsletter')) return;

    const inner = unwrapMessage(msg.message);
    if (inner.protocolMessage || inner.reactionMessage || inner.pollUpdateMessage || inner.senderKeyDistributionMessage && Object.keys(inner).length === 1) return;

    const text = extractText(msg.message);
    const media = mediaKind(msg.message);
    if (!text && !media) return;

    // Messages envoyés depuis le téléphone du bot lui-même : on ne traite que les commandes
    if (key.fromMe && !text.startsWith(config.prefix)) return;

    const group = isGroupJid(chat);
    const sender = await resolveSender(msg);
    const name = msg.pushName || '';
    log.info({ chat, from: sender.number, name, group, text: text.slice(0, 200), media: media?.kind }, 'message reçu');

    // Liste noire
    if (!key.fromMe && db.isBlacklisted(sender.number)) {
      log.info({ number: sender.number }, 'message ignoré : liste noire');
      if (group) {
        try {
          markKick(key.participant ?? sender.jid, sender.number);
          await sock.groupParticipantsUpdate(chat, [key.participant ?? sender.jid], 'remove');
        } catch (err) {
          log.warn({ err }, "retrait d'un membre en liste noire impossible (le bot est-il admin ?)");
        }
      }
      return;
    }

    const ctx = {
      sock, db, log, config, msg, chat, group, name, text, getWeather, download,
      sender: sender.number,
      senderJid: sender.jid,
      userJid: toJid(sender.number),
      isAdmin: isAdminNumber(sender.number),
      args: [],
      argText: '',
      say,
      reply: (content) => say(chat, content, msg),
      notifyAdmins,
      markKick,
      getMeta: () => (group ? sock.groupMetadata(chat) : Promise.resolve(null)),
    };
    ctx.startHandoff = () => startHandoff(ctx);

    // ----- Commandes -----
    if (text.startsWith(config.prefix)) {
      const [rawName = '', ...args] = text.slice(config.prefix.length).trim().split(/\s+/);
      ctx.args = args;
      ctx.argText = args.join(' ');
      const cmd = findCommand(rawName);

      if (!cmd) {
        if (!group) await ctx.reply(`Commande inconnue. Tapez ${config.prefix}aide pour voir la liste.`);
        return;
      }
      if (cmd.admin && !ctx.isAdmin) return ctx.reply('⛔ Cette commande est réservée aux admins du bot.');
      if (cmd.group && !group) return ctx.reply('Cette commande fonctionne uniquement dans un groupe.');
      if (cmd.private && group) return ctx.reply('Écrivez-moi en privé pour cette commande 🙂');

      try {
        await cmd.run(ctx);
      } catch (err) {
        log.error({ err, command: rawName }, 'erreur dans une commande');
        await ctx.reply("⚠️ Oups, une erreur est survenue. L'équipe a été prévenue.");
      }
      return;
    }

    // ----- Hors commande : en groupe on ne dit rien -----
    if (group) return;

    try {
      await handlePrivate(ctx, media);
    } catch (err) {
      log.error({ err }, 'erreur dans la conversation privée');
      await ctx.reply("⚠️ Oups, une erreur est survenue. Tapez *menu* ou *humain*.");
    }
  }

  // ---------- Arrivées / départs dans un groupe ----------
  async function onGroupUpdate({ id: groupJid, participants, action }) {
    if (action !== 'add' && action !== 'remove') return;
    let subject = 'ce groupe';
    try { subject = (await sock.groupMetadata(groupJid)).subject || subject; } catch { /* le bot n'est peut-être plus dans le groupe */ }
    const botNum = numberOf(sock.user?.id);

    for (const raw of participants ?? []) {
      const p = typeof raw === 'string' ? { id: raw } : raw;
      const pid = p.id;
      const number = numberOf([p.phoneNumber, p.jid, pid].find((j) => j && !isLid(j)) ?? pid);
      if (number === botNum) continue;

      if (action === 'add') {
        if (db.isBlacklisted(number)) {
          log.info({ number, groupJid }, 'liste noire : retrait automatique');
          try {
            markKick(pid, number);
            await sock.groupParticipantsUpdate(groupJid, [pid], 'remove');
            await say(groupJid, { text: `🚫 @${numberOf(pid)} est sur la liste noire : retiré automatiquement.`, mentions: [pid] });
          } catch (err) {
            log.warn({ err }, 'retrait automatique impossible (le bot est-il admin du groupe ?)');
          }
          continue;
        }
        await say(groupJid, { text: M.groupWelcome(config, { mention: `@${numberOf(pid)}`, group: subject }), mentions: [pid] });
      } else if (!recentKicks.has(numberOf(pid)) && !recentKicks.has(number)) {
        await say(groupJid, { text: M.groupGoodbye(config, { mention: `@${numberOf(pid)}` }), mentions: [pid] });
      }
    }
  }

  return { onMessage, onGroupUpdate, notifyAdmins, say };
}
