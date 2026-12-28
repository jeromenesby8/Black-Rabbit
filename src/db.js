import { DatabaseSync } from 'node:sqlite';

const now = () => Date.now();

export function createDb(file = ':memory:') {
  const db = new DatabaseSync(file);

  db.exec(`
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS users (
      jid TEXT PRIMARY KEY, name TEXT, first_seen INTEGER NOT NULL, last_seen INTEGER NOT NULL,
      handoff_until INTEGER NOT NULL DEFAULT 0, fails INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS admins (number TEXT PRIMARY KEY, added_by TEXT, added_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS blacklist (number TEXT PRIMARY KEY, reason TEXT, by TEXT, at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS warns (
      group_jid TEXT NOT NULL, number TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (group_jid, number)
    );
    CREATE TABLE IF NOT EXISTS sessions (
      jid TEXT PRIMARY KEY, flow TEXT NOT NULL, step TEXT NOT NULL,
      data TEXT NOT NULL DEFAULT '{}', updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT, jid TEXT NOT NULL, name TEXT, product TEXT NOT NULL,
      qty INTEGER NOT NULL, total INTEGER, address TEXT, status TEXT NOT NULL DEFAULT 'nouvelle', created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS appointments (
      id INTEGER PRIMARY KEY AUTOINCREMENT, jid TEXT NOT NULL, name TEXT, when_text TEXT NOT NULL,
      reason TEXT, status TEXT NOT NULL DEFAULT 'nouveau', created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS reminders (
      id INTEGER PRIMARY KEY AUTOINCREMENT, jid TEXT NOT NULL, text TEXT NOT NULL, due_at INTEGER NOT NULL,
      created_by TEXT, sent INTEGER NOT NULL DEFAULT 0, attempts INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS mod_admins (
      platform TEXT NOT NULL, id TEXT NOT NULL, added_by TEXT, added_at INTEGER NOT NULL, PRIMARY KEY (platform, id)
    );
    CREATE TABLE IF NOT EXISTS mod_blacklist (
      platform TEXT NOT NULL, id TEXT NOT NULL, reason TEXT, by TEXT, at INTEGER NOT NULL, PRIMARY KEY (platform, id)
    );
    CREATE TABLE IF NOT EXISTS mod_warns (
      platform TEXT NOT NULL, chat_id TEXT NOT NULL, id TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (platform, chat_id, id)
    );
  `);

  const q = (sql) => db.prepare(sql);

  return {
    raw: db,
    close: () => db.close(),

    touchUser(jid, name) {
      const existing = q('SELECT * FROM users WHERE jid = ?').get(jid);
      if (existing) q('UPDATE users SET last_seen = ?, name = COALESCE(?, name) WHERE jid = ?').run(now(), name || null, jid);
      else q('INSERT INTO users (jid, name, first_seen, last_seen) VALUES (?, ?, ?, ?)').run(jid, name || null, now(), now());
      return { isNew: !existing, user: q('SELECT * FROM users WHERE jid = ?').get(jid) };
    },
    getUser: (jid) => q('SELECT * FROM users WHERE jid = ?').get(jid),
    setHandoff: (jid, untilMs) => q('UPDATE users SET handoff_until = ?, fails = 0 WHERE jid = ?').run(untilMs, jid),
    addFail(jid) {
      q('UPDATE users SET fails = fails + 1 WHERE jid = ?').run(jid);
      return q('SELECT fails FROM users WHERE jid = ?').get(jid)?.fails ?? 0;
    },
    resetFails: (jid) => q('UPDATE users SET fails = 0 WHERE jid = ?').run(jid),
    countUsers: () => q('SELECT COUNT(*) AS n FROM users').get().n,

    listAdmins: () => q('SELECT number FROM admins ORDER BY added_at').all().map((r) => r.number),
    isDbAdmin: (number) => !!q('SELECT 1 FROM admins WHERE number = ?').get(number),
    addAdmin: (number, by) => q('INSERT OR IGNORE INTO admins (number, added_by, added_at) VALUES (?, ?, ?)').run(number, by, now()).changes > 0,
    removeAdmin: (number) => q('DELETE FROM admins WHERE number = ?').run(number).changes > 0,

    isBlacklisted: (number) => !!q('SELECT 1 FROM blacklist WHERE number = ?').get(number),
    addBlacklist: (number, reason, by) => q('INSERT OR REPLACE INTO blacklist (number, reason, by, at) VALUES (?, ?, ?, ?)').run(number, reason || null, by, now()),
    removeBlacklist: (number) => q('DELETE FROM blacklist WHERE number = ?').run(number).changes > 0,
    listBlacklist: () => q('SELECT * FROM blacklist ORDER BY at DESC').all(),

    addWarn(group, number) {
      q(`INSERT INTO warns (group_jid, number, count) VALUES (?, ?, 1)
         ON CONFLICT(group_jid, number) DO UPDATE SET count = count + 1`).run(group, number);
      return q('SELECT count FROM warns WHERE group_jid = ? AND number = ?').get(group, number).count;
    },
    resetWarns: (group, number) => q('DELETE FROM warns WHERE group_jid = ? AND number = ?').run(group, number),

    getSession(jid) {
      const row = q('SELECT * FROM sessions WHERE jid = ?').get(jid);
      if (!row) return null;
      if (now() - row.updated_at > 30 * 60e3) { q('DELETE FROM sessions WHERE jid = ?').run(jid); return null; }
      return { flow: row.flow, step: row.step, data: JSON.parse(row.data) };
    },
    setSession: (jid, flow, step, data = {}) =>
      q('INSERT OR REPLACE INTO sessions (jid, flow, step, data, updated_at) VALUES (?, ?, ?, ?, ?)').run(jid, flow, step, JSON.stringify(data), now()),
    clearSession: (jid) => q('DELETE FROM sessions WHERE jid = ?').run(jid),

    addOrder: (o) => Number(q('INSERT INTO orders (jid, name, product, qty, total, address, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(o.jid, o.name || null, o.product, o.qty, o.total ?? null, o.address || null, now()).lastInsertRowid),
    listOrders: (limit = 10) => q('SELECT * FROM orders ORDER BY id DESC LIMIT ?').all(limit),
    addAppointment: (a) => Number(q('INSERT INTO appointments (jid, name, when_text, reason, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(a.jid, a.name || null, a.when, a.reason || null, now()).lastInsertRowid),
    listAppointments: (limit = 10) => q('SELECT * FROM appointments ORDER BY id DESC LIMIT ?').all(limit),

    addReminder: (jid, text, dueAt, by) => Number(q('INSERT INTO reminders (jid, text, due_at, created_by) VALUES (?, ?, ?, ?)').run(jid, text, dueAt, by).lastInsertRowid),
    dueReminders: (t = now()) => q('SELECT * FROM reminders WHERE sent = 0 AND due_at <= ? ORDER BY due_at LIMIT 20').all(t),
    pendingReminders: (jid) => q('SELECT * FROM reminders WHERE sent = 0 AND jid = ? ORDER BY due_at').all(jid),
    markReminderSent: (id) => q('UPDATE reminders SET sent = 1 WHERE id = ?').run(id),
    bumpReminderAttempts(id) { q('UPDATE reminders SET attempts = attempts + 1 WHERE id = ?').run(id); return q('SELECT attempts FROM reminders WHERE id = ?').get(id).attempts; },
    deleteReminder: (id, jid) => q('DELETE FROM reminders WHERE id = ? AND jid = ? AND sent = 0').run(id, jid).changes > 0,

    isModAdmin: (platform, id) => !!q('SELECT 1 FROM mod_admins WHERE platform = ? AND id = ?').get(platform, String(id)),
    listModAdmins: (platform) => q('SELECT id FROM mod_admins WHERE platform = ? ORDER BY added_at').all(platform).map((r) => r.id),
    addModAdmin: (platform, id, by) => q('INSERT OR IGNORE INTO mod_admins (platform, id, added_by, added_at) VALUES (?, ?, ?, ?)').run(platform, String(id), by, now()).changes > 0,
    removeModAdmin: (platform, id) => q('DELETE FROM mod_admins WHERE platform = ? AND id = ?').run(platform, String(id)).changes > 0,

    isModBlacklisted: (platform, id) => !!q('SELECT 1 FROM mod_blacklist WHERE platform = ? AND id = ?').get(platform, String(id)),
    addModBlacklist: (platform, id, reason, by) => q('INSERT OR REPLACE INTO mod_blacklist (platform, id, reason, by, at) VALUES (?, ?, ?, ?, ?)').run(platform, String(id), reason || null, by, now()),
    removeModBlacklist: (platform, id) => q('DELETE FROM mod_blacklist WHERE platform = ? AND id = ?').run(platform, String(id)).changes > 0,
    listModBlacklist: (platform) => q('SELECT * FROM mod_blacklist WHERE platform = ? ORDER BY at DESC').all(platform),

    addModWarn(platform, chatId, id) {
      q(`INSERT INTO mod_warns (platform, chat_id, id, count) VALUES (?, ?, ?, 1)
         ON CONFLICT(platform, chat_id, id) DO UPDATE SET count = count + 1`).run(platform, String(chatId), String(id));
      return q('SELECT count FROM mod_warns WHERE platform = ? AND chat_id = ? AND id = ?').get(platform, String(chatId), String(id)).count;
    },
    resetModWarns: (platform, chatId, id) => q('DELETE FROM mod_warns WHERE platform = ? AND chat_id = ? AND id = ?').run(platform, String(chatId), String(id)),

    stats: () => ({
      users: q('SELECT COUNT(*) AS n FROM users').get().n,
      orders: q('SELECT COUNT(*) AS n FROM orders').get().n,
      appointments: q('SELECT COUNT(*) AS n FROM appointments').get().n,
      reminders: q('SELECT COUNT(*) AS n FROM reminders WHERE sent = 0').get().n,
      blacklist: q('SELECT COUNT(*) AS n FROM blacklist').get().n,
      admins: q('SELECT COUNT(*) AS n FROM admins').get().n,
    }),
  };
}
