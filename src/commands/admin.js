// ------------------------------------------------------------
// commands/admin.js — gestion pour les admins du bot
// (commandes, rendez-vous, réponse aux clients, messages programmés, stats)
// ------------------------------------------------------------
import { digits, formatDateTime, isGroupJid, parseWhen, toJid } from '../utils.js';

function commandes(ctx) {
  const rows = ctx.db.listOrders(10);
  if (!rows.length) return ctx.reply('Aucune commande pour le moment.');
  const lines = rows.map((o) => `#${o.id} — ${o.product} × ${o.qty} = ${o.total ?? '?'} — ${o.name || '?'} (+${digits(o.jid)})\n    📍 ${o.address || '-'}`);
  return ctx.reply(`🛒 *10 dernières commandes*\n\n${lines.join('\n')}`);
}

function rdvs(ctx) {
  const rows = ctx.db.listAppointments(10);
  if (!rows.length) return ctx.reply('Aucun rendez-vous pour le moment.');
  const lines = rows.map((a) => `#${a.id} — ${a.when_text} — ${a.reason || '-'} — ${a.name || '?'} (+${digits(a.jid)})`);
  return ctx.reply(`📅 *10 derniers rendez-vous*\n\n${lines.join('\n')}`);
}

/** /repondre 237612345678 Bonjour, votre commande est prête */
async function repondre(ctx) {
  const number = digits(ctx.args[0]);
  const text = ctx.args.slice(1).join(' ').trim();
  if (number.length < 8 || !text) return ctx.reply(`Usage : ${ctx.config.prefix}repondre 237XXXXXXXXX votre message`);
  await ctx.say(toJid(number), text);
  // Tant qu'un humain répond, le bot reste silencieux pour ce client
  ctx.db.setHandoff(toJid(number), Date.now() + ctx.config.handoffHours * 3600e3);
  return ctx.reply(`✅ Message envoyé à +${number}. Le bot reste silencieux pour lui (${ctx.config.prefix}fin ${number} pour rendre la main).`);
}

/** /fin 237612345678 */
async function fin(ctx) {
  const number = digits(ctx.args[0]);
  if (number.length < 8) return ctx.reply(`Usage : ${ctx.config.prefix}fin 237XXXXXXXXX`);
  ctx.db.setHandoff(toJid(number), 0);
  await ctx.say(toJid(number), "✅ Votre demande a été traitée. Je reprends la main : tapez *menu* si besoin 🐇");
  return ctx.reply(`✅ Le bot reprend la main avec +${number}.`);
}

/** /programmer ici 18:00 Message …   |   /programmer 237612345678 2h Message …   |   /programmer 1203…@g.us 1j … */
async function programmer(ctx) {
  const [target, ...rest] = ctx.args;
  const when = parseWhen(rest, Date.now(), ctx.config.timezoneOffsetMin);
  const text = rest.slice(when?.consumed ?? 0).join(' ').trim();
  if (!target || !when || !text) {
    const p = ctx.config.prefix;
    return ctx.reply(`Usage : ${p}programmer <ici|numéro|id-groupe> <quand> <message>\nEx : ${p}programmer ici 18:00 Réunion ce soir !\nEx : ${p}programmer 237612345678 2h Votre commande est prête`);
  }
  if (when.dueAt <= Date.now()) return ctx.reply('⚠️ Cette date est déjà passée.');

  let jid;
  if (target.toLowerCase() === 'ici') jid = ctx.chat;
  else if (isGroupJid(target)) jid = target;
  else if (digits(target).length >= 8) jid = toJid(target);
  else return ctx.reply('Destinataire invalide : utilisez « ici », un numéro ou un identifiant de groupe.');

  const id = ctx.db.addReminder(jid, text, when.dueAt, ctx.sender);
  return ctx.reply(`✅ Message *#${id}* programmé pour le ${formatDateTime(when.dueAt, ctx.config.timezoneOffsetMin)}.`);
}

function stats(ctx) {
  const s = ctx.db.stats();
  return ctx.reply(
    `📊 *Statistiques*\n\nClients : ${s.users}\nCommandes : ${s.orders}\nRendez-vous : ${s.appointments}\nRappels en attente : ${s.reminders}\nListe noire : ${s.blacklist}\nAdmins du bot : ${s.admins + 1}`,
  );
}

export const adminCommands = [
  { names: ['commandes', 'orders'], admin: true, run: commandes },
  { names: ['rdvs'], admin: true, run: rdvs },
  { names: ['repondre', 'reply'], admin: true, run: repondre },
  { names: ['fin', 'end'], admin: true, run: fin },
  { names: ['programmer', 'schedule'], admin: true, run: programmer },
  { names: ['stats'], admin: true, run: stats },
];
