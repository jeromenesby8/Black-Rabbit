// ------------------------------------------------------------
// commands/moderation.js — retirer, bannir, liste noire, admins, avertissements
//
// Règles de sécurité :
//  • seuls les admins du bot peuvent utiliser ces commandes ;
//  • le super-admin, les admins du bot et le bot lui-même sont protégés ;
//  • pour retirer/promouvoir quelqu'un, le BOT doit être admin du groupe.
// ------------------------------------------------------------
import { digits, getContextInfo, isLid, numberOf, toJid } from '../utils.js';

/**
 * Bloque (ou débloque) réellement le numéro au niveau WhatsApp, via la fonction
 * native de Baileys. C'est ce qui rend le ban "définitif" : la personne ne peut
 * plus écrire au bot en privé, et ce quel que soit le groupe.
 * Renvoie true/false selon le succès ; ne lève jamais d'erreur (dépend de la version
 * de Baileys / WhatsApp, donc on reste tolérant si la fonction n'existe pas).
 */
async function setWhatsappBlock(ctx, jid, block) {
  try {
    if (typeof ctx.sock.updateBlockStatus !== 'function') return false;
    await ctx.sock.updateBlockStatus(jid, block ? 'block' : 'unblock');
    return true;
  } catch (err) {
    ctx.log.warn({ err, jid, block }, 'blocage WhatsApp impossible');
    return false;
  }
}

// ---------- Aides ----------

/** Tous les identifiants possibles d'un participant (selon la version de WhatsApp) */
const idsOf = (p) => [p?.id, p?.phoneNumber, p?.jid, p?.lid].filter(Boolean);

const findParticipant = (meta, number) =>
  meta?.participants?.find((p) => idsOf(p).some((j) => numberOf(j) === number));

/** Numéro de téléphone réel (pas l'identifiant LID) d'un participant */
function phoneNumberOf(p, fallbackJid) {
  const pn = [p?.phoneNumber, p?.jid, p?.id, fallbackJid].find((j) => j && !isLid(j));
  return numberOf(pn ?? p?.id ?? fallbackJid);
}

const botNumbers = (ctx) => [numberOf(ctx.sock.user?.id), numberOf(ctx.sock.user?.lid)].filter(Boolean);

function botIsGroupAdmin(ctx, meta) {
  const nums = botNumbers(ctx);
  const me = meta?.participants?.find((p) => idsOf(p).some((j) => nums.includes(numberOf(j))));
  return !!me?.admin;
}

/**
 * Trouve les personnes visées : @mentions, sinon message cité (réponse),
 * sinon numéros écrits dans la commande (ex : /ban 237612345678).
 */
export function resolveTargets(ctx, meta) {
  const ci = getContextInfo(ctx.msg.message);
  let jids = [];
  if (ci?.mentionedJid?.length) jids = ci.mentionedJid;
  else if (ci?.quotedMessage && ci.participant) jids = [ci.participant];
  else {
    jids = ctx.args
      .map((a) => digits(a))
      .filter((d) => d.length >= 8 && d.length <= 15)
      .map(toJid);
  }

  const seen = new Set();
  const out = [];
  for (const jid of jids) {
    const participant = findParticipant(meta, numberOf(jid));
    const number = phoneNumberOf(participant, jid);
    if (seen.has(number)) continue;
    seen.add(number);
    out.push({ jid: participant?.id ?? jid, number, participant });
  }
  return out;
}

/** Retourne une raison si la cible ne doit PAS être touchée, sinon null */
function protectedReason(ctx, t) {
  if (t.number === ctx.config.superAdmin) return 'super-admin';
  if (ctx.db.isDbAdmin(t.number)) return 'admin du bot (retirez-le d\'abord avec deladmin)';
  const me = botNumbers(ctx);
  if (me.includes(t.number) || me.includes(numberOf(t.jid))) return 'le bot lui-même';
  return null;
}

async function removeFromGroup(ctx, t) {
  ctx.markKick(t.jid, t.number);
  const res = await ctx.sock.groupParticipantsUpdate(ctx.chat, [t.jid], 'remove');
  return !res?.[0] || String(res[0].status) === '200';
}

const say = (ctx, text, ...jids) => ctx.reply({ text, mentions: jids.filter(Boolean) });

async function needBotAdmin(ctx, meta) {
  if (botIsGroupAdmin(ctx, meta)) return true;
  await ctx.reply("⚠️ Je ne suis pas *admin de ce groupe*. Passez-moi admin (infos du groupe → moi → « Nommer admin ») puis recommencez.");
  return false;
}

// ---------- Commandes ----------

async function kick(ctx) {
  const meta = await ctx.getMeta();
  const targets = resolveTargets(ctx, meta);
  if (!targets.length) return ctx.reply(`Usage : ${ctx.config.prefix}kick @personne  (ou répondez à son message)`);
  if (!(await needBotAdmin(ctx, meta))) return;

  for (const t of targets) {
    const why = protectedReason(ctx, t);
    if (why) { await ctx.reply(`⛔ +${t.number} est protégé : ${why}.`); continue; }
    if (!t.participant) { await ctx.reply(`+${t.number} n'est pas dans ce groupe.`); continue; }
    const ok = await removeFromGroup(ctx, t);
    await say(ctx, ok ? `👢 @${numberOf(t.jid)} a été retiré du groupe.` : `⚠️ Impossible de retirer @${numberOf(t.jid)}.`, t.jid);
  }
}

async function ban(ctx) {
  const meta = await ctx.getMeta(); // null en conversation privée
  const targets = resolveTargets(ctx, meta);
  if (!targets.length) return ctx.reply(`Usage : ${ctx.config.prefix}ban @personne [raison]  (ou ${ctx.config.prefix}ban 237XXXXXXXXX)`);
  const reason = ctx.args.filter((a) => !/^@?\+?\d{6,}$/.test(a)).join(' ');
  const botAdmin = meta ? botIsGroupAdmin(ctx, meta) : false;

  for (const t of targets) {
    const why = protectedReason(ctx, t);
    if (why) { await ctx.reply(`⛔ +${t.number} est protégé : ${why}.`); continue; }

    ctx.db.addBlacklist(t.number, reason, ctx.sender);
    ctx.log.info({ number: t.number, by: ctx.sender, reason }, 'ban définitif (liste noire + blocage WhatsApp)');

    // Blocage définitif au niveau WhatsApp : la personne ne peut plus écrire au bot,
    // dans aucun groupe ni en privé, tant qu'un admin ne fait pas /unban.
    const blocked = await setWhatsappBlock(ctx, toJid(t.number), true);

    let suffix = '';
    if (meta && t.participant) {
      if (botAdmin) suffix = (await removeFromGroup(ctx, t)) ? ' et retiré du groupe' : ' (retrait du groupe impossible)';
      else suffix = " (je ne suis pas admin du groupe : retrait impossible)";
    }
    const blockSuffix = blocked ? ' + bloqué sur WhatsApp' : ' (⚠️ blocage WhatsApp indisponible sur cette version)';
    await say(ctx, `🚫 +${t.number} *banni définitivement*${suffix}${blockSuffix}.${reason ? `\nRaison : ${reason}` : ''}`);
  }
}

async function unban(ctx) {
  const targets = resolveTargets(ctx, null);
  if (!targets.length) return ctx.reply(`Usage : ${ctx.config.prefix}unban 237XXXXXXXXX`);
  const lines = [];
  for (const t of targets) {
    const was = ctx.db.removeBlacklist(t.number);
    const unblocked = await setWhatsappBlock(ctx, toJid(t.number), false);
    if (!was && !unblocked) { lines.push(`+${t.number} n'était pas banni.`); continue; }
    lines.push(`✅ +${t.number} débanni${unblocked ? ' et débloqué sur WhatsApp' : ''}.`);
  }
  return ctx.reply(lines.join('\n'));
}

function blacklist(ctx) {
  const list = ctx.db.listBlacklist();
  if (!list.length) return ctx.reply('✅ La liste noire est vide.');
  const lines = list.map((r) => `• +${r.number}${r.reason ? ` — ${r.reason}` : ''}`);
  return ctx.reply(`🚫 *Liste noire (${list.length})*\n\n${lines.join('\n')}`);
}

async function warn(ctx) {
  const meta = await ctx.getMeta();
  const targets = resolveTargets(ctx, meta);
  if (!targets.length) return ctx.reply(`Usage : ${ctx.config.prefix}warn @personne`);

  for (const t of targets) {
    const why = protectedReason(ctx, t);
    if (why) { await ctx.reply(`⛔ +${t.number} est protégé : ${why}.`); continue; }
    const count = ctx.db.addWarn(ctx.chat, t.number);
    if (count >= ctx.config.maxWarns) {
      ctx.db.addBlacklist(t.number, `${count} avertissements`, ctx.sender);
      ctx.db.resetWarns(ctx.chat, t.number);
      let removed = '';
      if (t.participant && botIsGroupAdmin(ctx, meta)) removed = (await removeFromGroup(ctx, t)) ? ' et retiré du groupe' : '';
      await say(ctx, `🚫 @${numberOf(t.jid)} a atteint ${count} avertissements : banni${removed}.`, t.jid);
    } else {
      await say(ctx, `⚠️ @${numberOf(t.jid)} est averti (${count}/${ctx.config.maxWarns}).`, t.jid);
    }
  }
}

async function unwarn(ctx) {
  const targets = resolveTargets(ctx, await ctx.getMeta());
  if (!targets.length) return ctx.reply(`Usage : ${ctx.config.prefix}unwarn @personne`);
  for (const t of targets) ctx.db.resetWarns(ctx.chat, t.number);
  return ctx.reply('✅ Avertissements remis à zéro.');
}

function groupRole(action, okText) {
  return async (ctx) => {
    const meta = await ctx.getMeta();
    const targets = resolveTargets(ctx, meta).filter((t) => t.participant);
    if (!targets.length) return ctx.reply(`Usage : ${ctx.config.prefix}${action} @personne`);
    if (!(await needBotAdmin(ctx, meta))) return;
    const res = await ctx.sock.groupParticipantsUpdate(ctx.chat, targets.map((t) => t.jid), action);
    const ok = !res?.[0] || String(res[0].status) === '200';
    await say(ctx, ok ? `${okText} ${targets.map((t) => '@' + numberOf(t.jid)).join(' ')}` : '⚠️ WhatsApp a refusé la modification.', ...targets.map((t) => t.jid));
  };
}

// ----- Admins du bot -----

async function addAdmin(ctx) {
  const targets = resolveTargets(ctx, await ctx.getMeta());
  if (!targets.length) return ctx.reply(`Usage : ${ctx.config.prefix}addadmin @personne  (ou ${ctx.config.prefix}addadmin 237XXXXXXXXX)`);
  const lines = targets.map((t) =>
    ctx.db.addAdmin(t.number, ctx.sender) ? `✅ +${t.number} est maintenant admin du bot.` : `+${t.number} est déjà admin.`,
  );
  return ctx.reply(lines.join('\n'));
}

async function delAdmin(ctx) {
  const targets = resolveTargets(ctx, await ctx.getMeta());
  if (!targets.length) return ctx.reply(`Usage : ${ctx.config.prefix}deladmin @personne`);
  const lines = targets.map((t) => {
    if (t.number === ctx.config.superAdmin) return '⛔ Le super-admin ne peut pas être retiré.';
    return ctx.db.removeAdmin(t.number) ? `✅ +${t.number} n'est plus admin du bot.` : `+${t.number} n'était pas admin.`;
  });
  return ctx.reply(lines.join('\n'));
}

function admins(ctx) {
  const list = [ctx.config.superAdmin, ...ctx.db.listAdmins()];
  const lines = list.map((n, i) => `• +${n}${i === 0 ? ' (super-admin)' : ''}`);
  return ctx.reply(`👑 *Admins du bot*\n\n${lines.join('\n')}`);
}

export const moderation = [
  { names: ['kick', 'retirer', 'expulser'], admin: true, group: true, run: kick },
  { names: ['ban', 'bannir'], admin: true, run: ban },
  { names: ['unban', 'debannir'], admin: true, run: unban },
  { names: ['blacklist', 'listenoire'], admin: true, run: blacklist },
  { names: ['warn', 'avertir'], admin: true, group: true, run: warn },
  { names: ['unwarn', 'resetwarn'], admin: true, group: true, run: unwarn },
  { names: ['promote', 'promouvoir'], admin: true, group: true, run: groupRole('promote', '⬆️ Nouvel admin du groupe :') },
  { names: ['demote', 'retrograder'], admin: true, group: true, run: groupRole('demote', '⬇️ N\'est plus admin du groupe :') },
  { names: ['addadmin', 'ajoutadmin'], admin: true, run: addAdmin },
  { names: ['deladmin', 'retiradmin'], admin: true, run: delAdmin },
  { names: ['admins'], admin: true, run: admins },
];
