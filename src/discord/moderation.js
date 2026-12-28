// ------------------------------------------------------------
// discord/moderation.js — kick, ban (natif, empêche déjà de revenir),
// liste noire locale, avertissements, admins du bot, rôle "admin serveur".
// ------------------------------------------------------------
const PLATFORM = 'discord';

export function isAdmin(config, db, id) {
  return String(id) === config.discord.adminId || db.isModAdmin(PLATFORM, id);
}

function targetMember(message) {
  const mentioned = message.mentions.members?.first();
  if (mentioned) return mentioned;
  if (message.reference) return null; // résolu de façon async ailleurs si besoin
  return null;
}

export async function kick(message, args, ctx) {
  if (!message.guild) return message.reply('Cette commande fonctionne uniquement sur un serveur.');
  const member = targetMember(message);
  if (!member) return message.reply(`Usage : ${ctx.config.prefix}kick @membre`);
  if (!message.guild.members.me.permissions.has('KickMembers')) return message.reply('⚠️ Je n\'ai pas la permission "Expulser des membres".');
  try {
    await member.kick(args.slice(1).join(' ') || 'Expulsé par un admin');
    return message.reply(`👢 ${member.user.tag} a été expulsé du serveur.`);
  } catch (err) {
    ctx.log.warn({ err }, 'kick discord impossible');
    return message.reply('⚠️ Impossible d\'expulser ce membre (rôle trop élevé ?).');
  }
}

export async function ban(message, args, ctx) {
  const member = targetMember(message);
  if (!member) return message.reply(`Usage : ${ctx.config.prefix}ban @membre [raison]`);
  const reason = args.slice(1).join(' ');
  ctx.db.addModBlacklist(PLATFORM, member.id, reason, message.author.id);
  if (!message.guild.members.me.permissions.has('BanMembers')) {
    return message.reply('⚠️ Ajouté à la liste noire du bot, mais je n\'ai pas la permission "Bannir des membres" pour le bannir du serveur.');
  }
  try {
    await member.ban({ reason: reason || 'Banni par un admin' });
    return message.reply(`🚫 ${member.user.tag} *banni* du serveur et ajouté à la liste noire du bot.${reason ? `\nRaison : ${reason}` : ''}`);
  } catch (err) {
    ctx.log.warn({ err }, 'ban discord impossible');
    return message.reply('⚠️ Ajouté à la liste noire, mais le bannissement Discord a échoué (rôle trop élevé ?).');
  }
}

export async function unban(message, args, ctx) {
  const id = args[0];
  if (!id || !/^\d{5,}$/.test(id)) return message.reply(`Usage : ${ctx.config.prefix}unban <id Discord>`);
  const was = ctx.db.removeModBlacklist(PLATFORM, id);
  let unbanned = false;
  try { await message.guild.members.unban(id); unbanned = true; } catch {}
  return message.reply(was || unbanned ? `✅ ${id} débanni.` : `${id} n'était pas banni.`);
}

export function blacklist(message, args, ctx) {
  const list = ctx.db.listModBlacklist(PLATFORM);
  if (!list.length) return message.reply('✅ La liste noire est vide.');
  const lines = list.map((r) => `• <@${r.id}> (${r.id})${r.reason ? ` — ${r.reason}` : ''}`);
  return message.reply(`🚫 **Liste noire (${list.length})**\n\n${lines.join('\n')}`);
}

export async function warn(message, args, ctx) {
  const member = targetMember(message);
  if (!member) return message.reply(`Usage : ${ctx.config.prefix}warn @membre`);
  const count = ctx.db.addModWarn(PLATFORM, message.channel.id, member.id);
  if (count >= ctx.config.maxWarns) {
    ctx.db.addModBlacklist(PLATFORM, member.id, `${count} avertissements`, message.author.id);
    ctx.db.resetModWarns(PLATFORM, message.channel.id, member.id);
    let suffix = '';
    try { await member.ban({ reason: `${count} avertissements` }); suffix = ' et banni'; } catch {}
    return message.reply(`🚫 ${member.user.tag} a atteint ${count} avertissements${suffix}.`);
  }
  return message.reply(`⚠️ ${member.user.tag} est averti (${count}/${ctx.config.maxWarns}).`);
}

export function unwarn(message, args, ctx) {
  const member = targetMember(message);
  if (!member) return message.reply(`Usage : ${ctx.config.prefix}unwarn @membre`);
  ctx.db.resetModWarns(PLATFORM, message.channel.id, member.id);
  return message.reply('✅ Avertissements remis à zéro.');
}

export async function promote(message, args, ctx) {
  const member = targetMember(message);
  if (!member) return message.reply(`Usage : ${ctx.config.prefix}promote @membre`);
  if (!ctx.config.discord.adminRoleId) return message.reply('⚠️ Configurez DISCORD_ADMIN_ROLE_ID dans le .env pour utiliser cette commande.');
  try {
    await member.roles.add(ctx.config.discord.adminRoleId);
    return message.reply(`⬆️ ${member.user.tag} a reçu le rôle admin.`);
  } catch (err) {
    ctx.log.warn({ err }, 'promote discord impossible');
    return message.reply('⚠️ Impossible d\'ajouter ce rôle (vérifiez mes permissions et la position du rôle).');
  }
}

export async function demote(message, args, ctx) {
  const member = targetMember(message);
  if (!member) return message.reply(`Usage : ${ctx.config.prefix}demote @membre`);
  if (!ctx.config.discord.adminRoleId) return message.reply('⚠️ Configurez DISCORD_ADMIN_ROLE_ID dans le .env pour utiliser cette commande.');
  try {
    await member.roles.remove(ctx.config.discord.adminRoleId);
    return message.reply(`⬇️ ${member.user.tag} a perdu le rôle admin.`);
  } catch (err) {
    ctx.log.warn({ err }, 'demote discord impossible');
    return message.reply('⚠️ Impossible de retirer ce rôle.');
  }
}

export function addAdmin(message, args, ctx) {
  const member = targetMember(message);
  if (!member) return message.reply(`Usage : ${ctx.config.prefix}addadmin @membre`);
  const ok = ctx.db.addModAdmin(PLATFORM, member.id, message.author.id);
  return message.reply(ok ? `✅ ${member.user.tag} est maintenant admin du bot.` : `${member.user.tag} est déjà admin.`);
}

export function delAdmin(message, args, ctx) {
  const member = targetMember(message);
  if (!member) return message.reply(`Usage : ${ctx.config.prefix}deladmin @membre`);
  if (member.id === ctx.config.discord.adminId) return message.reply('⛔ Le super-admin ne peut pas être retiré.');
  const ok = ctx.db.removeModAdmin(PLATFORM, member.id);
  return message.reply(ok ? `✅ ${member.user.tag} n'est plus admin du bot.` : `${member.user.tag} n'était pas admin.`);
}

export function admins(message, args, ctx) {
  const list = [ctx.config.discord.adminId, ...ctx.db.listModAdmins(PLATFORM)].filter(Boolean);
  const lines = list.map((id, i) => `• <@${id}>${i === 0 ? ' (super-admin)' : ''}`);
  return message.reply(`👑 **Admins du bot**\n\n${lines.join('\n')}`);
}
