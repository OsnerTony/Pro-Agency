import { db, sendAlert, sendClientMail, makeKey } from './db.js';

export default async function handler(req, res) {
    if (req.method !== 'POST') {
        return res.status(405).json({ code: 'err', msg: 'Méthode non autorisée' });
    }

    const { name, mail, num, pric, titl, user, kind, tx, ref } = req.body;

    const clean = (num || '').replace(/\D/g, '');
    if (clean.length < 8) {
        return res.status(400).json({ code: 'err', msg: 'Numéro MonCash invalide (8 chiffres requis)' });
    }

    const amount = parseInt(pric);
    if (!amount || amount <= 0) {
        return res.status(400).json({ code: 'err', msg: 'Montant invalide' });
    }

    if (!name || !mail) {
        return res.status(400).json({ code: 'err', msg: 'Veuillez remplir tous vos identifiants' });
    }

    const ordId = 'ORD-' + Math.floor(100000 + Math.random() * 900000);
    const isProd = kind === 'produit';
    const pin = isProd ? Math.floor(100000 + Math.random() * 900000).toString() : '';

    const item = {
        id: ordId,
        user: user,
        vend: user,
        name: name,
        mail: mail,
        num: clean,
        titl: titl,
        pric: amount,
        gain: amount,
        kind: isProd ? 'produit' : 'service',
        pin: pin,
        tx: (tx || '').trim(),
        ref: (ref || '').trim(),
        stat: 'Paiement à vérifier'
    };

    const { data, error } = await db
        .from('orders')
        .insert([item])
        .select()
        .single();

    if (error) {
        return res.status(500).json({ code: 'err', msg: 'Erreur enregistrement commande : ' + error.message });
    }

    // Notification Gmail instantanée vers l'Admin (Double notification avec le SMS Digicel)
    const proto = req.headers['x-forwarded-proto'] || 'http';
    const baseUrl = req.headers.origin || `${proto}://${req.headers.host}`;
    const nowHt = new Date().toLocaleString('fr-FR', {
        timeZone: 'America/Port-au-Prince',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    }).replace(',', ' à');

    await sendAlert(
        `🔔 Nouvelle commande MonCash (${amount} HTG) - #${ordId}`,
        `Nouvelle commande enregistrée sur Pro-Agency !\n\n` +
        `• Commande : #${ordId} (${isProd ? 'Produit physique' : 'Service numérique'})\n` +
        `• Offre : ${titl}\n` +
        `• Montant attendu : ${amount} HTG\n` +
        `• Numéro MonCash client : ${clean}\n` +
        `• ID Transaction SMS : ${tx || 'Non renseigné'}\n` +
        `• Client : ${name} (${mail})\n` +
        `• Vendeur : ${user}\n` +
        `${ref ? `• Affilié (Parrain) : ${ref.trim()}\n` : ''}` +
        `• Heure de soumission : ${nowHt}\n\n` +
        `👉 Ouvrir l'espace Admin pour valider :\n${baseUrl}/admin.html`
    );

    // Redirection directe vers l'espace de suivi client (work.html ou ship.html)
    const key = makeKey(ordId);
    const nextUrl = `${isProd ? 'ship.html' : 'work.html'}?id=${encodeURIComponent(ordId)}&k=${key}`;

    // Notification e-mail automatique au client via Brevo (si le contact est un e-mail)
    if (mail && mail.includes('@')) {
        await sendClientMail(
            mail.trim(),
            name,
            `✅ Commande reçue #${ordId} - Pro-Agency`,
            `Bonjour ${name},\n\n` +
            `Nous avons bien reçu votre déclaration de paiement MonCash (${amount} HTG) pour "${titl}".\n` +
            `Notre équipe vérifie actuellement le transfert.\n\n` +
            `${isProd ? `🔐 Votre code secret de livraison (6 chiffres) : ${pin}\n(Gardez ce code confidentiel et donnez-le uniquement au vendeur lors de la remise de votre produit.)\n\n` : ''}` +
            `👉 Suivre l'avancement de votre commande :\n${baseUrl}/${nextUrl}\n\n` +
            `Merci de votre confiance,\nL'équipe Pro-Agency`
        );
    }

    return res.status(200).json({
        code: 'ok',
        msg: 'Commande enregistrée ! Vérification du transfert MonCash en cours...',
        url: nextUrl,
        data: data
    });
}