const { default: makeWASocket, useMultiFileAuthState, DisconnectReason } = require('@whiskeysockets/baileys');
const pino = require('pino');
const readline = require('readline');
const fs = require('fs');

// --- BASE DE DONNÉES db.json ---
let db = { clients: {}, commandes: [] };
if (fs.existsSync('./db.json')) {
  try { db = JSON.parse(fs.readFileSync('./db.json')); } catch(e) { console.log('db.json vide, on recrée'); }
}
function saveDB() {
  fs.writeFileSync('./db.json', JSON.stringify(db, null, 2));
}

const question = (text) => {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => rl.question(text, (ans) => { rl.close(); resolve(ans); }));
};

async function startBot() {
  const { state, saveCreds } = await useMultiFileAuthState('session');
  const sock = makeWASocket({
    logger: pino({ level: 'silent' }),
    auth: state,
    printQRInTerminal: false,
    browser: ['Bot Business', 'Chrome', '1.0']
  });

  sock.ev.on('creds.update', saveCreds);

  if (!sock.authState.creds.registered) {
    const num = await question('Entre ton numéro WhatsApp avec indicatif (ex: 237683648362) : ');
    const code = await sock.requestPairingCode(num.trim());
    console.log('=================================');
    console.log('TON CODE EST : ' + code);
    console.log('WhatsApp > 3 points > Appareils liés > Lier avec un numéro');
    console.log('=================================');
  }

  sock.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect } = update;
    if (connection === 'close') {
      const shouldReconnect = lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut;
      if (shouldReconnect) startBot();
    } else if (connection === 'open') {
      console.log('✅ BOT CONNECTÉ - EN LIGNE !');
    }
  });

  sock.ev.on('messages.upsert', async (m) => {
    const msg = m.messages[0];
    if (!msg.message || msg.key.fromMe) return;
    const text = (msg.message.conversation || msg.message.extendedTextMessage?.text || '').trim();
    const from = msg.key.remoteJid;
    const numero = from.split('@')[0];
    const lower = text.toLowerCase();
    const name = msg.pushName || 'Client';

    // --- ENREGISTRER LE CLIENT DANS db.json ---
    if (!db.clients[numero]) {
      db.clients[numero] = { nom: name, numero: numero, commandes: 0, premier_message: new Date().toLocaleString() };
      saveDB();
      console.log('Nouveau client enregistré : ' + name);
    } else {
      db.clients[numero].nom = name;
      saveDB();
    }
    const client = db.clients[numero];
    const isNouveau = client.commandes === 0;

    if (['bonjour','salut','hello','hi','coucou','bjr','bonsoir'].includes(lower)) {
      const bienvenue = isNouveau ? `Bienvenue chez nous 😊` : `Bon retour ${name} ! Content de te revoir 😊 Tu as déjà fait ${client.commandes} commande(s) chez nous.`;
      await sock.sendMessage(from, { text: `Bonjour ${name} ! 👋\n${bienvenue}\n\nTapez *!menu* pour voir nos produits.` });
      return;
    }
    if (lower === '!menu') {
      await sock.sendMessage(from, { text: `📋 *MENU*\n\n🛍️ *!catalogue* - Nos produits\n💰 *!prix* - Nos prix\n📦 *!commande* - Commander\n📊 *!mescommandes* - Voir mes commandes\n🕐 *!horaires* - Horaires` });
      return;
    }
    if (lower === '!catalogue' || lower === '!prix') {
      await sock.sendMessage(from, { text: `🛍️ *CATALOGUE*\n\n1. Produit 1 - 5000 FCFA\n2. Produit 2 - 10000 FCFA\n3. Produit 3 - 15000 FCFA\n\nPour commander tapez : *!commande Produit 1*\nExemple : *!commande Produit 1*` });
      return;
    }
    // --- COMMANDE ENREGISTRÉE DANS db.json ---
    if (lower.startsWith('!commande')) {
      const produit = text.slice(10).trim() || 'Produit non précisé';
      const nouvelleCommande = { client: name, numero: numero, produit: produit, date: new Date().toLocaleString(), statut: 'En cours' };
      db.commandes.push(nouvelleCommande);
      db.clients[numero].commandes += 1;
      saveDB();
      await sock.sendMessage(from, { text: `✅ *COMMANDE ENREGISTRÉE !*\n\n📦 Produit : ${produit}\n👤 Client : ${name}\n📊 C'est ta ${db.clients[numero].commandes}ème commande !\n\nOn te contacte très vite pour la livraison. 🙏\nTape *!mescommandes* pour voir tes commandes.` });
      return;
    }
    if (lower === '!mescommandes') {
      const mesCommandes = db.commandes.filter(c => c.numero === numero);
      if (mesCommandes.length === 0) {
        await sock.sendMessage(from, { text: `Tu n'as pas encore de commande.\nTape *!catalogue* pour voir nos produits.` });
      } else {
        let txt = `📦 *TES COMMANDES (${mesCommandes.length}) :*\n\n`;
        mesCommandes.forEach((c, i) => { txt += `${i+1}. ${c.produit} - ${c.statut} - ${c.date}\n`; });
        await sock.sendMessage(from, { text: txt });
      }
      return;
    }
    if (lower === '!horaires') {
      await sock.sendMessage(from, { text: `🕐 Lun - Sam : 08h à 20h\n📍 Bafoussam, Cameroun` });
      return;
    }
    if (text && !text.startsWith('!')) {
      await sock.sendMessage(from, { text: `Merci ${name} ! 🙏 J'ai bien reçu : "${text}"\nTapez *!menu* pour voir nos produits.` });
    }
  });
}
startBot();