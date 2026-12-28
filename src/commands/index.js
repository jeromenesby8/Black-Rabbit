// ------------------------------------------------------------
// commands/index.js — registre de toutes les commandes
// Pour AJOUTER une commande : crée-la dans un des fichiers de ce dossier
// avec { names: ['nom', 'alias'], run: (ctx) => ... } et elle apparaît ici.
// ------------------------------------------------------------
import { general } from './general.js';
import { moderation } from './moderation.js';
import { adminCommands } from './admin.js';
import { normalize } from '../utils.js';

const all = [...general, ...moderation, ...adminCommands];

const byName = new Map();
for (const cmd of all) for (const n of cmd.names) byName.set(normalize(n), cmd);

export const findCommand = (name) => byName.get(normalize(name));
