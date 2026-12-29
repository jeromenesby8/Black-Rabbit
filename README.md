# 🐇 Black Rabbit

Bot multi-plateforme (**WhatsApp**, **Telegram**, **Discord**) en Node.js :
menu, FAQ, catalogue, commandes, rendez-vous, rappels, météo, **modération
de groupe**, **résolution de problèmes par IA** (maths, société, culture
générale…) et **récupération d'image depuis un sticker**.

Toutes les commandes utilisent le préfixe **`•`** (modifiable dans `.env`),
par exemple : `•menu`, `•aide`, `•resoudre 15% de 340 ?`

## Installation (sur ton téléphone, via Termux)

```bash
pkg update && pkg install nodejs git -y
git clone https://github.com/<ton-compte>/black-rabbit.git
cd black-rabbit
npm install
cp .env.example .env
nano .env      # renseigne tes tokens / clés (voir ci-dessous)
npm start
```

`npm start` lance uniquement les plateformes activées dans `.env`
(`ENABLE_WHATSAPP` / `ENABLE_TELEGRAM` / `ENABLE_DISCORD`).
Tu peux aussi lancer une seule plateforme :

```bash
npm run start:whatsapp
npm run start:telegram
npm run start:discord
```

## 1. WhatsApp

Au premier lancement, un **QR code** s'affiche dans le terminal : scanne-le
depuis WhatsApp > Appareils liés. La session est ensuite sauvegardée dans
`auth/` (ne jamais partager ce dossier, il donne accès à ton compte).

Alternative sans QR code : mets `USE_PAIRING_CODE=true` et `BOT_NUMBER=` ton
numéro dans `.env` ; un code à 8 caractères s'affichera à entrer dans
WhatsApp > Appareils liés > Associer avec un numéro de téléphone.

⚠️ WhatsApp n'a pas d'API officielle pour les bots : ce module utilise la
librairie **Baileys**, qui simule un client WhatsApp Web. C'est une zone
grise des conditions d'utilisation de WhatsApp — le numéro utilisé peut être
limité ou bloqué par WhatsApp s'il est trop actif ou signalé. Utilise de
préférence un numéro dédié, pas ton numéro personnel principal.

## 2. Telegram

1. Ouvre une conversation avec **@BotFather** sur Telegram
2. Tape `/newbot`, choisis un nom et un nom d'utilisateur → il te donne un
   **token** → colle-le dans `TELEGRAM_BOT_TOKEN`
3. Écris à **@userinfobot** pour connaître ton identifiant numérique → colle-le
   dans `TELEGRAM_ADMIN_ID`
4. Ajoute le bot à ton groupe et **nomme-le administrateur** (pour `•kick` /
   `•ban`)
5. Mets `ENABLE_TELEGRAM=true`

**Limite technique** : un bot Telegram ne peut pas deviner qui tu désignes par
un simple `@pseudo` s'il ne l'a jamais vu écrire. Pour `•kick`, `•ban`,
`•warn`… **réponds (reply)** au message de la personne visée, ou donne
directement son identifiant numérique.

## 3. Discord

1. https://discord.com/developers/applications → **New Application**
2. Onglet **Bot** → *Reset Token* → copie le token dans `DISCORD_BOT_TOKEN`
3. Toujours onglet **Bot** → active **MESSAGE CONTENT INTENT** (obligatoire,
   sinon le bot ne lit aucun message)
4. Onglet **OAuth2 → URL Generator** : coche `bot`, puis les permissions
   *Kick Members, Ban Members, Manage Roles, Send Messages, Read Message
   History* → ouvre le lien généré pour inviter le bot sur ton serveur
5. Copie l'identifiant de l'application dans `DISCORD_CLIENT_ID`
6. Ton identifiant Discord (active le Mode développeur dans Paramètres →
   Avancés, puis clic droit sur ton profil → Copier l'identifiant) va dans
   `DISCORD_ADMIN_ID`
7. (Optionnel) Pour `•promote` / `•demote`, crée un rôle "Admin" et mets
   son id dans `DISCORD_ADMIN_ROLE_ID`
8. Mets `ENABLE_DISCORD=true`

## Résolution de problèmes par IA (`•resoudre`)

Utilise l'API **gratuite** de Google Gemini (Google AI Studio). Connecte-toi
avec un compte Google sur https://aistudio.google.com/apikey, clique sur
"Create API key" et colle la clé dans `GEMINI_API_KEY`.

_Remarque : le bot utilisait Groq au départ, mais son inscription connaît
des bugs fréquents (erreurs OAuth, blocages selon la région) — Gemini est
plus fiable à l'inscription et a aussi un quota gratuit généreux._

```
•resoudre combien font 15% de 340 ?
•resoudre comment réduire les inégalités sociales dans une petite ville ?
```

## Récupération d'image depuis un sticker (`•sticker`)

- **WhatsApp / Telegram (en groupe) / Discord** : réponds (quote/reply) au
  sticker avec `•sticker`.
- **Telegram en message privé** et **stickers envoyés directement sur
  Discord** : l'image est renvoyée automatiquement, sans commande.
- Seuls les **stickers statiques** (image fixe) peuvent être convertis. Les
  stickers **animés** (WebP animé, `.tgs` Telegram, Lottie/APNG Discord) ne
  peuvent pas être transformés en image fixe fiable ; le bot l'indique
  clairement plutôt que d'envoyer un fichier cassé.

## Modération

| Commande | WhatsApp | Telegram | Discord |
|---|---|---|---|
| `•kick` | retire du groupe | expulse (peut revenir) | expulse (peut revenir) |
| `•ban [raison]` | retire + liste noire + **bloque le contact** | liste noire + banni (ne peut plus revenir) | liste noire + banni (ne peut plus revenir) |
| `•unban <id>` | retire de la liste noire | débanni | débanni |
| `•blacklist` | liste noire du bot | idem | idem |
| `•warn` / `•unwarn` | avertissements, ban auto à `MAX_WARNS` | idem | idem |
| `•promote` / `•demote` | admin du groupe WhatsApp | — (Telegram : promote natif prévu plus tard) | rôle admin du serveur |
| `•addadmin` / `•deladmin` / `•admins` | admins du bot | idem | idem |

**Important sur le "ban"** : il s'agit d'expulser/bannir la personne du
*groupe ou serveur*, et pour WhatsApp de la *bloquer comme contact* (comme un
blocage normal depuis l'app). Il n'existe **aucun moyen légitime** de faire
bannir un compte WhatsApp *par WhatsApp lui-même* depuis un bot — la seule
méthode consisterait à abuser du système de signalement, ce que ce bot ne
fait pas.

## Ce que ce bot NE fait PAS (volontairement)

- Récupérer les photos envoyées en **Vue Unique** sur WhatsApp : c'est une
  fonctionnalité de confidentialité, pas un bug, et la contourner violerait
  la vie privée de la personne qui envoie la photo.
- Faire bannir un numéro WhatsApp par la plateforme elle-même (voir
  ci-dessus).

## Structure du projet

```
src/
  config.js        réglages (.env)
  db.js            base SQLite (commune WhatsApp + générique multi-plateformes)
  core/
    ai.js          résolution de problèmes (Groq)
    stickers.js    conversion sticker -> image
  index.js         bot WhatsApp (Baileys)
  handler.js       logique des messages WhatsApp
  commands/        commandes WhatsApp (general.js, admin.js, moderation.js)
  telegram/
    bot.js         bot Telegram (Telegraf)
    moderation.js  modération Telegram
    run.js         lancement seul
  discord/
    bot.js         bot Discord (discord.js)
    moderation.js  modération Discord
    run.js         lancement seul
  start.js         lance les plateformes activées dans .env
```

## Tests

```bash
npm test
```
