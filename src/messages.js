export const menuText = (c) =>
  `🐇 *${c.botName}* — Menu principal

1️⃣ Questions fréquentes
2️⃣ Catalogue & commande
3️⃣ Prendre rendez-vous
4️⃣ Créer un rappel
5️⃣ Météo
6️⃣ Parler à un humain
7️⃣ Résoudre un problème (maths, société…)

_Répondez avec un numéro (1 à 7) ou tapez ${c.prefix}aide._`;

export const welcomePrivate = (c, name) =>
  `👋 Bonjour${name ? ' ' + name : ''} et bienvenue chez *${c.business.name}* !
Je suis *${c.botName}*, l'assistant automatique. Voici ce que je peux faire pour vous :`;

export const goodbyePrivate = (c) =>
  `🐇 Merci pour votre message et à bientôt chez *${c.business.name}* ! N'hésitez pas à revenir quand vous voulez (tapez *menu*).`;

export const groupWelcome = (c, { mention, group }) =>
  `👋 Bienvenue ${mention} dans *${group}* !
Merci de lire les règles du groupe et de rester respectueux. Tapez ${c.prefix}aide pour voir mes commandes.`;

export const groupGoodbye = (c, { mention }) => `👋 ${mention} a quitté le groupe. Bonne continuation !`;

export const helpText = (c, isAdmin) => {
  const p = c.prefix;
  let t = `🐇 *${c.botName} — Aide*

*Pour tout le monde*
${p}menu — afficher le menu
${p}faq — questions fréquentes
${p}infos — horaires et adresse
${p}contact — nous joindre
${p}catalogue — voir les produits
${p}commander — passer une commande
${p}rdv — prendre rendez-vous
${p}rappel 30m Appeler Paul — créer un rappel
${p}rappels — voir mes rappels
${p}meteo Douala — météo d'une ville
${p}resoudre <question> — résoudre un problème (maths, société, culture générale…)
${p}sticker — répondez à un sticker avec cette commande pour en récupérer l'image
${p}humain — parler à une personne
${p}annuler — annuler l'action en cours`;

  if (isAdmin) {
    t += `

*Admins — modération (en groupe, le bot doit être admin du groupe)*
${p}kick @pers — retirer du groupe
${p}ban @pers [raison] — retirer + liste noire + blocage WhatsApp
${p}unban 237XXXXXXXXX — sortir de la liste noire
${p}blacklist — voir la liste noire
${p}warn @pers — avertir (${c.maxWarns} = ban auto)
${p}unwarn @pers — remettre à zéro
${p}promote @pers / ${p}demote @pers — admin du groupe
${p}addadmin @pers — nouvel admin du bot
${p}deladmin @pers — retirer un admin du bot
${p}admins — liste des admins du bot

*Admins — gestion*
${p}commandes / ${p}rdvs — dernières commandes / rendez-vous
${p}repondre 237XXXXXXXXX texte — répondre à un client
${p}fin 237XXXXXXXXX — rendre la main au bot
${p}programmer ici 18:00 texte — message programmé
${p}stats — statistiques`;
  }
  return t;
};

export const infosText = (c) =>
  `ℹ️ *${c.business.name}*

🕒 Horaires : ${c.business.hours}
📍 Adresse : ${c.business.address}
📞 Téléphone : ${c.business.phone}
✉️ Email : ${c.business.email}`;

export const contactText = (c) =>
  `📞 *Nous contacter*

Téléphone / WhatsApp : ${c.business.phone}
Email : ${c.business.email}
Horaires : ${c.business.hours}

Pour parler à une personne maintenant, tapez *${c.prefix}humain*.`;

export const fallbackFirst = (c) =>
  `🤔 Désolé, je n'ai pas compris.
Tapez *menu* pour voir les options, ou reformulez votre question.
Si je ne comprends toujours pas, je vous passerai un humain.`;

export const handoffToUser = (c) =>
  `👤 Je vous mets en relation avec un membre de l'équipe. Il vous répondra dès que possible (${c.business.hours}).
Pendant ce temps je reste silencieux. Tapez *bot* pour me rappeler.`;

export const botBack = () => `🐇 Me revoilà ! Tapez *menu* pour voir ce que je sais faire.`;

export const genericMenuText = (c, platformLabel) =>
  `🐇 *${c.botName}* — ${platformLabel}

Commandes utiles (préfixe *${c.prefix}*) :
${c.prefix}aide — liste complète des commandes
${c.prefix}resoudre <question> — résoudre un problème (maths, société…)
${c.prefix}sticker — répondez à un sticker pour en récupérer l'image
${c.prefix}ping — tester que je suis en ligne

Modération (admins uniquement) :
${c.prefix}kick / ${c.prefix}ban / ${c.prefix}unban / ${c.prefix}blacklist / ${c.prefix}warn`;
