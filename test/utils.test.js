import test from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from '../src/db.js';
import { matchFaq, loadFaq } from '../src/services/faq.js';
import { config } from '../src/config.js';
import { formatDateTime, normalize, numberOf, parseDuration, parseWhen, toJid } from '../src/utils.js';

test('numéros et jid', () => {
  assert.equal(numberOf('237655085721:12@s.whatsapp.net'), '237655085721');
  assert.equal(toJid('+237 655 08 57 21'), '237655085721@s.whatsapp.net');
  assert.equal(config.superAdmin, '237655085721');
});

test('normalize', () => {
  assert.equal(normalize('Où êtes-vous ?'), 'ou etes vous');
});

test('durées', () => {
  assert.equal(parseDuration('30m'), 1_800_000);
  assert.equal(parseDuration('2h'), 7_200_000);
  assert.equal(parseDuration('1j'), 86_400_000);
  assert.equal(parseDuration('abc'), null);
});

test('parseWhen : durée, heure, date', () => {
  const now = Date.UTC(2026, 9, 22, 8, 0); // 22/10/2026 08:00 UTC = 09:00 à Douala
  assert.deepEqual(parseWhen(['10m', 'x'], now, 60), { dueAt: now + 600_000, consumed: 1 });
  // 18:00 locale = 17:00 UTC le même jour
  assert.equal(parseWhen(['18:00'], now, 60).dueAt, Date.UTC(2026, 9, 22, 17, 0));
  // 08:00 locale est passée -> demain
  assert.equal(parseWhen(['08h00'], now, 60).dueAt, Date.UTC(2026, 9, 23, 7, 0));
  assert.deepEqual(parseWhen(['2026-10-25', '14:30', 'x'], now, 60), { dueAt: Date.UTC(2026, 9, 25, 13, 30), consumed: 2 });
  assert.deepEqual(parseWhen(['25/10/2026', '14:30'], now, 60), { dueAt: Date.UTC(2026, 9, 25, 13, 30), consumed: 2 });
  assert.equal(parseWhen(['31/02/2026', '10:00'], now, 60), null);
  assert.equal(parseWhen(['bonjour'], now, 60), null);
  assert.equal(formatDateTime(Date.UTC(2026, 9, 25, 13, 30), 60), '25/10/2026 à 14h30');
});

test('FAQ', () => {
  const faq = loadFaq(config.dataDir);
  assert.match(matchFaq('Quels sont vos horaires ?', faq).title, /Horaires/);
  assert.match(matchFaq('vous livrez à domicile?', faq)?.title ?? '', /Livraison/);
  assert.match(matchFaq('Je peux payer par Orange Money ?', faq).title, /paiement/i);
  assert.equal(matchFaq('blablabla xyz', faq), null);
});

test('base de données', () => {
  const db = createDb(':memory:');
  assert.equal(db.addAdmin('237600000001', 'x'), true);
  assert.equal(db.addAdmin('237600000001', 'x'), false);
  assert.equal(db.isDbAdmin('237600000001'), true);
  assert.equal(db.removeAdmin('237600000001'), true);

  db.addBlacklist('237611111111', 'spam', 'admin');
  assert.equal(db.isBlacklisted('237611111111'), true);
  assert.equal(db.removeBlacklist('237611111111'), true);

  assert.equal(db.addWarn('g', 'n'), 1);
  assert.equal(db.addWarn('g', 'n'), 2);
  db.resetWarns('g', 'n');
  assert.equal(db.addWarn('g', 'n'), 1);

  const id = db.addReminder('j', 'txt', 1000, 'me');
  assert.equal(db.dueReminders(999).length, 0);
  assert.equal(db.dueReminders(1000).length, 1);
  db.markReminderSent(id);
  assert.equal(db.dueReminders(5000).length, 0);

  db.setSession('j', 'commande', 'qty', { a: 1 });
  assert.deepEqual(db.getSession('j'), { flow: 'commande', step: 'qty', data: { a: 1 } });
  db.clearSession('j');
  assert.equal(db.getSession('j'), null);
});
