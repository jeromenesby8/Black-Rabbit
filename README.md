# 🐇 Black Rabbit

Bot multi-plateforme (**WhatsApp**, **Telegram**) en Node.js :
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
(`ENABLE_WHATSAPP` / `ENABLE_TELEGRAM`).
Tu peux aussi lancer une seule plateforme :

```bash
npm run start:whatsapp
npm run start:telegram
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

## Résolution de problèmes par IA (`•resoudre`)

Utilise l'API **gratuite** de Google Gemini (Google AI Studio). Connecte-toi
avec un compte Google sur https://aistudio.google.com/apikey, clique sur
"Create API key" et colle la clé dans `GEMINI_API_KEY`.

```
•resoudre combien font 15% de 340 ?
•resoudre comment réduire les inégalités sociales dans une petite ville ?
```

## Récupération d'image depuis un sticker (`•sticker`)

- **WhatsApp / Telegram (en groupe)** : réponds (quote/reply) au
  sticker avec `•sticker`.
- **Telegram en message privé** : l'image est renvoyée automatiquement,
  sans commande.
- Seuls les **stickers statiques** (image fixe) peuvent être convertis. Les
  stickers **animés** (WebP animé, `.tgs` Telegram) ne peuvent pas être
  transformés en image fixe fiable ; le bot l'indique clairement plutôt que
  d'envoyer un fichier cassé.

## Modération

| Commande | WhatsApp | Telegram |
|---|---|---|
| `•kick` | retire du groupe | expulse (peut revenir) |
| `•ban [raison]` | retire + liste noire + **bloque le contact** | liste noire + banni (ne peut plus revenir) |
| `•unban <id>` | retire de la liste noire | débanni |
| `•blacklist` | liste noire du bot | idem |
| `•warn` / `•unwarn` | avertissements, ban auto à `MAX_WARNS` | idem |
| `•promote` / `•demote` | admin du groupe WhatsApp | — (Telegram : promote natif prévu plus tard) |
| `•addadmin` / `•deladmin` / `•admins` | admins du bot | idem |

**Important sur le "ban"** : il s'agit d'expulser/bannir la personne du
*groupe*, et pour WhatsApp de la *bloquer comme contact* (comme un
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
    ai.js          résolution de problèmes (Google Gemini)
    stickers.js    conversion sticker -> image
  index.js         bot WhatsApp (Baileys)
  handler.js       logique des messages WhatsApp
  commands/        commandes WhatsApp (general.js, admin.js, moderation.js)
  telegram/
    bot.js         bot Telegram (Telegraf)
    moderation.js  modération Telegram
    run.js         lancement seul
  start.js         lance les plateformes activées dans .env
```

## Tests

```bash
npm test
```
