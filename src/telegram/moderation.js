// ------------------------------------------------------------
// telegram/moderation.js — kick, ban, liste noire, admins, avertissements
// Repose sur les droits natifs Telegram (banChatMember / unbanChatMember).
// Limite : pour cibler quelqu'un il faut RÉPONDRE à son message, ou donner
// directement son identifiant numérique Telegram (un bot ne peut pas
// résoudre un @pseudo tant que la personne ne lui a pas déjà écrit).
// ------------------------------------------------------------
const PLATFORM = 'telegram';

export function isAdmin(config, db, id) {
  return String(id) === config.telegram.adminId || db.isModAdmin(PLATFORM, id);
}

function targetFromMessage(ctx) {
  const reply = ctx.message?.reply_to_message;
  if (reply?.from) return { id: String(reply.from.id), name: reply.from.first_name || reply.from.username || '?' };
  const arg = ctx.args?.[0];
  if (arg && /^\d{5,}$/.test(arg)) return { id: arg, name: arg };
  return null;
}

async function botIsAdmin(ctx) {
  try {
    const me = await ctx.telegram.getChatMember(ctx.chat.id, ctx.botInfo.id);
    return me.status === 'administrator' || me.status === 'creator';
  } catch { return false; }
}

export async function kick(ctx) {
  if (ctx.chat.type === 'private') return ctx.reply('Cette commande fonctionne uniquement dans un groupe.');
  const t = targetFromMessage(ctx);
  if (!t) return ctx.reply(`Usage : répondez au message de la personne avec ${ctx.config.prefix}kick (ou ${ctx.config.prefix}kick <id Telegram>).`);
  if (!(await botIsAdmin(ctx))) return ctx.reply("⚠️ Je ne suis pas admin de ce groupe. Nommez-moi admin puis réessayez.");
  try {
    await ctx.telegram.banChatMember(ctx.chat.id, Number(t.id));
    await ctx.telegram.unbanChatMember(ctx.chat.id, Number(t.id));
    return ctx.reply(`👢 ${t.name} a été retiré du groupe.`);
  } catch (err) {
    ctx.log.warn({ err }, 'kick telegram impossible');
    return ctx.reply('⚠️ Impossible de retirer ce membre (droits insuffisants ?).');
  }
}

export async function ban(ctx) {
  const t = targetFromMessage(ctx);
  if (!t) return ctx.reply(`Usage : répondez au message de la personne avec ${ctx.config.prefix}ban [raison] (ou ${ctx.config.prefix}ban <id Telegram> [raison]).`);
  const reasonArgs = /^\d{5,}$/.test(ctx.args?.[0] || '') ? ctx.args.slice(1) : ctx.args;
  const reason = reasonArgs.join(' ');
  ctx.db.addModBlacklist(PLATFORM, t.id, reason, String(ctx.from.id));
  let suffix = '';
  if (ctx.chat.type !== 'private' && (await botIsAdmin(ctx))) {
    try { await ctx.telegram.banChatMember(ctx.chat.id, Number(t.id)); suffix = ' et banni du groupe'; }
    catch { suffix = ' (bannissement du groupe impossible)'; }
  }
  return ctx.reply(`🚫 ${t.name} *banni*${suffix} et ajouté à la liste noire du bot.${reason ? `\nRaison : ${reason}` : ''}`, { parse_mode: 'Markdown' });
}

export async function unban(ctx) {
  const id = ctx.args?.[0];
  if (!id || !/^\d{5,}$/.test(id)) return ctx.reply(`Usage : ${ctx.config.prefix}unban <id Telegram>`);
  const was = ctx.db.removeModBlacklist(PLATFORM, id);
  let unbanned = false;
  if (ctx.chat.type !== 'private') {
    try { await ctx.telegram.unbanChatMember(ctx.chat.id, Number(id)); unbanned = true; } catch {}
  }
  return ctx.reply(was || unbanned ? `✅ ${id} débanni.` : `${id} n'était pas banni.`);
}

export function blacklist(ctx) {
  const list = ctx.db.listModBlacklist(PLATFORM);
  if (!list.length) return ctx.reply('✅ La liste noire est vide.');
  const lines = list.map((r) => `• ${r.id}${r.reason ? ` — ${r.reason}` : ''}`);
  return ctx.reply(`🚫 *Liste noire (${list.length})*\n\n${lines.join('\n')}`, { parse_mode: 'Markdown' });
}

export async function warn(ctx) {
  const t = targetFromMessage(ctx);
  if (!t) return ctx.reply(`Usage : répondez au message de la personne avec ${ctx.config.prefix}warn.`);
  const count = ctx.db.addModWarn(PLATFORM, ctx.chat.id, t.id);
  if (count >= ctx.config.maxWarns) {
    ctx.db.addModBlacklist(PLATFORM, t.id, `${count} avertissements`, String(ctx.from.id));
    ctx.db.resetModWarns(PLATFORM, ctx.chat.id, t.id);
    let suffix = '';
    if (await botIsAdmin(ctx)) { try { await ctx.telegram.banChatMember(ctx.chat.id, Number(t.id)); suffix = ' et banni'; } catch {} }
    return ctx.reply(`🚫 ${t.name} a atteint ${count} avertissements${suffix}.`);
  }
  return ctx.reply(`⚠️ ${t.name} est averti (${count}/${ctx.config.maxWarns}).`);
}

export function unwarn(ctx) {
  const t = targetFromMessage(ctx);
  if (!t) return ctx.reply(`Usage : répondez au message de la personne avec ${ctx.config.prefix}unwarn.`);
  ctx.db.resetModWarns(PLATFORM, ctx.chat.id, t.id);
  return ctx.reply('✅ Avertissements remis à zéro.');
}

export async function addAdmin(ctx) {
  const t = targetFromMessage(ctx);
  if (!t) return ctx.reply(`Usage : répondez au message de la personne avec ${ctx.config.prefix}addadmin.`);
  const ok = ctx.db.addModAdmin(PLATFORM, t.id, String(ctx.from.id));
  return ctx.reply(ok ? `✅ ${t.name} est maintenant admin du bot.` : `${t.name} est déjà admin.`);
}

export function delAdmin(ctx) {
  const t = targetFromMessage(ctx);
  if (!t) return ctx.reply(`Usage : répondez au message de la personne avec ${ctx.config.prefix}deladmin.`);
  if (t.id === ctx.config.telegram.adminId) return ctx.reply('⛔ Le super-admin ne peut pas être retiré.');
  const ok = ctx.db.removeModAdmin(PLATFORM, t.id);
  return ctx.reply(ok ? `✅ ${t.name} n'est plus admin du bot.` : `${t.name} n'était pas admin.`);
}

export function admins(ctx) {
  const list = [ctx.config.telegram.adminId, ...ctx.db.listModAdmins(PLATFORM)].filter(Boolean);
  const lines = list.map((id, i) => `• ${id}${i === 0 ? ' (super-admin)' : ''}`);
  return ctx.reply(`👑 *Admins du bot*\n\n${lines.join('\n')}`, { parse_mode: 'Markdown' });
}
