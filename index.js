const { default: makeWASocket, useMultiFileAuthState, DisconnectReason } = require('@whiskeysockets/baileys');
const pino = require('pino');
const readline = require('readline');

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

  // Si pas encore connecté, on demande le code d'appairage
  if (!sock.authState.creds.registered) {
    const num = await question('Entre ton numéro WhatsApp avec indicatif (ex: 237690000000) : ');
    const code = await sock.requestPairingCode(num.trim());
    console.log('=================================');
    console.log('TON CODE EST : ' + code);
    console.log('Va dans WhatsApp > 3 points > Appareils liés > Lier avec un numéro de téléphone');
    console.log('Tape ce code : ' + code);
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
    const lower = text.toLowerCase();
    const name = msg.pushName || 'Client';

    if (['bonjour','salut','hello','hi','coucou','bjr','bonsoir'].includes(lower)) {
      await sock.sendMessage(from, { text: `Bonjour ${name} ! 👋\nBienvenue chez mon Business 😊\nTapez *!menu* pour voir nos produits et prix.` });
      return;
    }
    if (lower === '!menu') {
      await sock.sendMessage(from, { text: `📋 *MENU*\n\n🛍️ *!catalogue* - Nos produits\n💰 *!prix* - Nos prix\n📦 *!commande* - Commander\n🕐 *!horaires* - Horaires\n📞 *!contact* - Contact` });
      return;
    }
    if (lower === '!catalogue' || lower === '!prix') {
      await sock.sendMessage(from, { text: `🛍️ *CATALOGUE*\n\n1. Produit 1 - 5000 FCFA\n2. Produit 2 - 10000 FCFA\n3. Produit 3 - 15000 FCFA\n\nPour commander tapez *!commande*` });
      return;
    }
    if (lower === '!commande') {
      await sock.sendMessage(from, { text: `📦 Pour commander, envoyez :\n1. Votre nom\n2. Le produit\n3. Votre quartier\n\nOn vous répond très vite ! ✅` });
      return;
    }
    if (lower === '!horaires') {
      await sock.sendMessage(from, { text: `🕐 Lun - Sam : 08h à 20h\n📍 Bafoussam, Cameroun` });
      return;
    }
    if (lower === '!contact') {
      await sock.sendMessage(from, { text: `📞 Contactez-nous ici même, on vous répond !` });
      return;
    }
    if (text && !text.startsWith('!')) {
      await sock.sendMessage(from, { text: `Merci ${name} ! 🙏 J'ai bien reçu : "${text}"\nTapez *!menu* pour voir nos produits.` });
    }
  });
}
startBot();