// ------------------------------------------------------------
// scheduler.js — envoie les rappels / messages programmés quand l'heure arrive
// Vérifie la base toutes les 30 secondes.
// ------------------------------------------------------------

export function createScheduler({ db, getSock, log }) {
  let timer = null;

  /** Une "passe" : envoie tout ce qui est dû. Exportée pour les tests. */
  async function tick(nowMs = Date.now()) {
    const sock = getSock(); // null si WhatsApp n'est pas connecté : on réessaiera
    if (!sock) return 0;
    let sent = 0;
    for (const r of db.dueReminders(nowMs)) {
      try {
        await sock.sendMessage(r.jid, { text: r.text });
        db.markReminderSent(r.id);
        sent++;
        log.info({ id: r.id, to: r.jid }, 'rappel envoyé');
      } catch (err) {
        const attempts = db.bumpReminderAttempts(r.id);
        log.error({ err, id: r.id, attempts }, 'rappel non envoyé');
        if (attempts >= 5) db.markReminderSent(r.id); // on abandonne après 5 essais
      }
    }
    return sent;
  }

  return {
    tick,
    start(intervalMs = 30_000) {
      if (timer) return;
      timer = setInterval(() => tick().catch((err) => log.error({ err }, 'scheduler')), intervalMs);
    },
    stop() {
      clearInterval(timer);
      timer = null;
    },
  };
}
