import test from 'node:test';
import assert from 'node:assert/strict';
import { createScheduler } from '../src/services/scheduler.js';
import { ADMIN, BOT, CLIENT, GROUP, setup } from './helpers.js';

const adminJid = `${ADMIN}@s.whatsapp.net`;
const clientJid = `${CLIENT}@s.whatsapp.net`;

test('premier contact : accueil + menu, puis menu 1 = FAQ', async () => {
  const t = setup();
  await t.dm(CLIENT, 'Bonjour');
  const msgs = t.texts(clientJid);
  assert.match(msgs[0], /bienvenue/i);
  assert.match(msgs[1], /Menu principal/);
  await t.dm(CLIENT, '1');
  assert.match(t.last(clientJid), /Questions fréquentes/);
});

test('FAQ : réponse automatique', async () => {
  const t = setup();
  await t.dm(CLIENT, 'Bonjour');
  await t.dm(CLIENT, 'Quels sont vos horaires ?');
  assert.match(t.last(clientJid), /lundi au samedi/);
});

test('incompréhension x2 => transfert à un humain, admin prévenu, bot muet ensuite', async () => {
  const t = setup();
  await t.dm(CLIENT, 'Bonjour');
  await t.dm(CLIENT, 'xqzv plop');
  assert.match(t.last(clientJid), /pas compris/);
  await t.dm(CLIENT, 'wxyz glub');
  assert.match(t.last(clientJid), /membre de l'équipe/);
  assert.match(t.last(adminJid), /Demande d'assistance/);

  const before = t.texts(clientJid).length;
  await t.dm(CLIENT, 'Allô ?');
  assert.equal(t.texts(clientJid).length, before, 'le bot ne répond plus au client');
  assert.match(t.last(adminJid), /Allô/);

  // L'admin répond, puis rend la main
  await t.dm(ADMIN, `!repondre ${CLIENT} Bonjour, je vous écoute`);
  assert.equal(t.last(clientJid), 'Bonjour, je vous écoute');
  await t.dm(ADMIN, `!fin ${CLIENT}`);
  assert.match(t.last(clientJid), /reprends la main/);
  await t.dm(CLIENT, 'horaires');
  assert.match(t.last(clientJid), /lundi au samedi/);
});

test('commande complète', async () => {
  const t = setup();
  await t.dm(CLIENT, 'Bonjour');
  await t.dm(CLIENT, '2');
  assert.match(t.last(clientJid), /Catalogue/);
  await t.dm(CLIENT, '9');
  assert.match(t.last(clientJid), /invalide/);
  await t.dm(CLIENT, '2');
  await t.dm(CLIENT, '3');
  await t.dm(CLIENT, 'Bonamoussadi, Douala');
  assert.match(t.last(clientJid), /Total : 36000/);
  await t.dm(CLIENT, 'oui');
  assert.match(t.last(clientJid), /Commande \*#1\*/);
  assert.match(t.last(adminJid), /Nouvelle commande #1/);
  assert.equal(t.db.listOrders()[0].total, 36000);
});

test('rendez-vous + annulation', async () => {
  const t = setup();
  await t.dm(CLIENT, 'Bonjour');
  await t.dm(CLIENT, '3');
  await t.dm(CLIENT, 'samedi à 10h');
  await t.dm(CLIENT, 'Consultation');
  await t.dm(CLIENT, 'oui');
  assert.match(t.last(adminJid), /Nouveau rendez-vous #1/);
  await t.dm(CLIENT, '!rdv');
  await t.dm(CLIENT, 'annuler');
  assert.match(t.last(clientJid), /Annulé/);
  assert.equal(t.db.getSession(clientJid), null);
});

test('rappels : création, liste et envoi à l’heure', async () => {
  const t = setup();
  await t.dm(CLIENT, '!rappel 10m Appeler Paul');
  assert.match(t.last(clientJid), /Rappel \*#1\* enregistré/);
  await t.dm(CLIENT, '!rappels');
  assert.match(t.last(clientJid), /Appeler Paul/);
  await t.dm(CLIENT, '!rappel 2020-01-01 10:00 passé');
  assert.match(t.last(clientJid), /déjà passée/);

  const sched = createScheduler({ db: t.db, getSock: () => t.sock, log: { info() {}, error() {} } });
  assert.equal(await sched.tick(Date.now()), 0);
  assert.equal(await sched.tick(Date.now() + 11 * 60e3), 1);
  assert.match(t.last(clientJid), /⏰ \*Rappel\* : Appeler Paul/);
  assert.equal(await sched.tick(Date.now() + 20 * 60e3), 0, 'pas de doublon');
});

test('commandes /meteo, /infos, /contact, /aide', async () => {
  const t = setup();
  await t.dm(CLIENT, '!meteo Douala');
  assert.equal(t.last(clientJid), 'Météo Douala');
  await t.dm(CLIENT, '!meteo Nulle');
  assert.match(t.last(clientJid), /ne trouve pas/);
  await t.dm(CLIENT, '!infos');
  assert.match(t.last(clientJid), /Horaires/);
  await t.dm(CLIENT, '!aide');
  assert.doesNotMatch(t.last(clientJid), /liste noire/i, 'un client ne voit pas les commandes admin');
  await t.dm(ADMIN, '!aide');
  assert.match(t.last(adminJid), /liste noire/i);
});

test('médias : image et vocal enregistrés, admin prévenu', async () => {
  const t = setup();
  await t.dm(CLIENT, 'Bonjour');
  await t.dm(CLIENT, '', { message: { imageMessage: { mimetype: 'image/jpeg', caption: 'ma photo' } } });
  assert.match(t.last(clientJid), /Image bien reçue/);
  assert.match(t.texts(adminJid).join('\n'), /image reçu/);
  await t.dm(CLIENT, '', { message: { audioMessage: { mimetype: 'audio/ogg; codecs=opus', ptt: true } } });
  assert.match(t.last(clientJid), /vocal/);
});

test('sécurité : un client ne peut pas utiliser les commandes admin', async () => {
  const t = setup();
  await t.dm(CLIENT, 'Bonjour');
  await t.dm(CLIENT, '!ban 237622222222');
  assert.match(t.last(clientJid), /réservée aux admins/);
  assert.equal(t.db.isBlacklisted('237622222222'), false);
  await t.grp(CLIENT, '!kick @x', { mentions: ['237622222222'] });
  assert.equal(t.calls.length, 0);
});

test('groupe : /kick par mention', async () => {
  const t = setup();
  await t.grp(ADMIN, '!kick @237622222222', { mentions: ['237622222222'] });
  assert.deepEqual(t.calls[0], { jid: GROUP, ids: ['237622222222@s.whatsapp.net'], action: 'remove' });
});

test('groupe : /ban par réponse à un message => liste noire + retrait, et pas d’"au revoir"', async () => {
  const t = setup();
  await t.grp(ADMIN, '!ban spam répété', { quotedParticipant: CLIENT });
  assert.equal(t.db.isBlacklisted(CLIENT), true);
  assert.equal(t.calls[0].action, 'remove');
  assert.equal(t.db.listBlacklist()[0].reason, 'spam répété');
  const before = t.sent.length;
  await t.handler.onGroupUpdate({ id: GROUP, participants: [clientJid], action: 'remove' });
  assert.equal(t.sent.length, before, "pas de message d'au revoir pour un membre banni");
});

test('groupe : /ban par numéro, personne absente du groupe => seulement liste noire', async () => {
  const t = setup();
  await t.grp(ADMIN, '!ban 237699999999');
  assert.equal(t.db.isBlacklisted('237699999999'), true);
  assert.equal(t.calls.length, 0);
});

test('protection : super-admin, bot et admins du bot', async () => {
  const t = setup();
  t.db.addAdmin('237622222222', ADMIN);
  await t.grp(ADMIN, '!ban @a', { mentions: [ADMIN] });
  await t.grp(ADMIN, '!kick @b', { mentions: [BOT] });
  await t.grp(ADMIN, '!kick @c', { mentions: ['237622222222'] });
  assert.equal(t.calls.length, 0);
  assert.equal(t.db.isBlacklisted(ADMIN), false);
});

test('le bot non admin du groupe ne peut pas retirer', async () => {
  const t = setup({
    participants: [{ id: `${BOT}@s.whatsapp.net` }, { id: clientJid }, { id: `${ADMIN}@s.whatsapp.net` }],
  });
  await t.grp(ADMIN, '!kick @x', { mentions: [CLIENT] });
  assert.equal(t.calls.length, 0);
  assert.match(t.last(GROUP), /pas \*admin/);
});

test('ban en privé + unban + liste noire', async () => {
  const t = setup();
  await t.dm(ADMIN, '!ban 237633333333 arnaque');
  assert.equal(t.db.isBlacklisted('237633333333'), true);
  await t.dm(ADMIN, '!blacklist');
  assert.match(t.last(adminJid), /237633333333.*arnaque/);
  await t.dm(ADMIN, '!unban 237633333333');
  assert.equal(t.db.isBlacklisted('237633333333'), false);
});

test('un numéro en liste noire est ignoré en privé et retiré s’il rejoint un groupe', async () => {
  const t = setup();
  t.db.addBlacklist(CLIENT, 'test', ADMIN);
  await t.dm(CLIENT, 'Bonjour');
  assert.equal(t.texts(clientJid).length, 0);

  await t.handler.onGroupUpdate({ id: GROUP, participants: [clientJid], action: 'add' });
  assert.equal(t.calls[0].action, 'remove');
  assert.match(t.last(GROUP), /liste noire/);

  // Un message de ce numéro dans un groupe déclenche aussi le retrait
  t.calls.length = 0;
  await t.grp(CLIENT, 'coucou');
  assert.equal(t.calls[0].action, 'remove');
});

test('accueil et au revoir dans un groupe', async () => {
  const t = setup();
  await t.handler.onGroupUpdate({ id: GROUP, participants: ['237644444444@s.whatsapp.net'], action: 'add' });
  assert.match(t.last(GROUP), /Bienvenue @237644444444 dans \*Groupe Test\*/);
  assert.deepEqual(t.sent.at(-1).content.mentions, ['237644444444@s.whatsapp.net']);
  await t.handler.onGroupUpdate({ id: GROUP, participants: ['237644444444@s.whatsapp.net'], action: 'remove' });
  assert.match(t.last(GROUP), /a quitté le groupe/);
});

test('avertissements : ban automatique au 3e', async () => {
  const t = setup();
  for (let i = 0; i < 2; i++) await t.grp(ADMIN, '!warn @x', { mentions: [CLIENT] });
  assert.match(t.last(GROUP), /averti \(2\/3\)/);
  assert.equal(t.calls.length, 0);
  await t.grp(ADMIN, '!warn @x', { mentions: [CLIENT] });
  assert.equal(t.db.isBlacklisted(CLIENT), true);
  assert.equal(t.calls[0].action, 'remove');
});

test('promote / demote / addadmin / deladmin', async () => {
  const t = setup();
  await t.grp(ADMIN, '!promote @x', { mentions: [CLIENT] });
  assert.equal(t.calls.at(-1).action, 'promote');
  await t.grp(ADMIN, '!demote @x', { mentions: [CLIENT] });
  assert.equal(t.calls.at(-1).action, 'demote');

  await t.dm(ADMIN, '!addadmin 237677777777');
  assert.equal(t.db.isDbAdmin('237677777777'), true);
  // le nouvel admin peut modérer
  await t.dm('237677777777', '!ban 237688888888');
  assert.equal(t.db.isBlacklisted('237688888888'), true);
  await t.dm(ADMIN, '!deladmin 237677777777');
  assert.equal(t.db.isDbAdmin('237677777777'), false);
  await t.dm(ADMIN, `!deladmin ${ADMIN}`);
  assert.match(t.last(adminJid), /ne peut pas être retiré/);
  await t.dm(ADMIN, '!admins');
  assert.match(t.last(adminJid), /super-admin/);
});

test('!programmer vers un numéro', async () => {
  const t = setup();
  await t.dm(ADMIN, '!programmer 237699999999 2h Votre commande est prête');
  assert.match(t.last(adminJid), /programmé/);
  const sched = createScheduler({ db: t.db, getSock: () => t.sock, log: { info() {}, error() {} } });
  await sched.tick(Date.now() + 3 * 3600e3);
  assert.equal(t.last('237699999999@s.whatsapp.net'), 'Votre commande est prête');
});

test('identifiant LID : le numéro est retrouvé via les champs Alt', async () => {
  const t = setup();
  await t.handler.onMessage({
    key: { remoteJid: '99999999999@lid', remoteJidAlt: `${ADMIN}@s.whatsapp.net`, fromMe: false, id: 'a' },
    message: { conversation: '!stats' },
  });
  assert.match(t.last('99999999999@lid'), /Statistiques/, "l'admin est reconnu malgré le LID");
});

test('commande inconnue : en privé on répond, en groupe on se tait', async () => {
  const t = setup();
  await t.dm(CLIENT, '!nimportequoi');
  assert.match(t.last(clientJid), /Commande inconnue/);
  const n = t.sent.length;
  await t.grp(CLIENT, '!nimportequoi');
  assert.equal(t.sent.length, n);
});
