import { db } from './db.js';

export default async function handler(req, res) {
    if (req.method !== 'POST') {
        return res.status(405).json({ code: 'err', msg: 'Méthode non autorisée' });
    }

    const { name, mail, num, pric, titl, user, kind } = req.body;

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
    // Code secret à 6 chiffres généré uniquement pour les produits physiques
    const pin = isProd ? Math.floor(100000 + Math.random() * 900000).toString() : '';
    let mcUrl = '';

    if (process.env.MC_ID && process.env.MC_SEC) {
        try {
            const auth = Buffer.from(`${process.env.MC_ID}:${process.env.MC_SEC}`).toString('base64');

            const tokRes = await fetch('https://digicelgroup.com', {
                method: 'POST',
                headers: {
                    'Authorization': `Basic ${auth}`,
                    'Content-Type': 'application/x-www-form-urlencoded'
                },
                body: 'grant_type=client_credentials&scope=read,write'
            });
            const tokData = await tokRes.json();

            const payRes = await fetch('https://digicelgroup.com', {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${tokData.access_token}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ amount: amount, orderId: ordId })
            });
            const payData = await payRes.json();

            mcUrl = `https://digicelgroup.com{payData.payment_token.token}`;
        } catch (err) {
            return res.status(500).json({ code: 'err', msg: 'Erreur de communication avec Digicel MonCash' });
        }
    } else {
        // Simulateur local : on passe aussi kind pour rediriger vers ship.html ou work.html
        mcUrl = `mc.html?id=${encodeURIComponent(ordId)}&pric=${encodeURIComponent(amount)}&num=${encodeURIComponent(clean)}&kind=${isProd ? 'produit' : 'service'}`;
    }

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
        stat: 'En attente'
    };

    const { data, error } = await db
        .from('orders')
        .insert([item])
        .select()
        .single();

    if (error) {
        return res.status(500).json({ code: 'err', msg: 'Erreur enregistrement commande : ' + error.message });
    }

    return res.status(200).json({
        code: 'ok',
        msg: 'Redirection vers MonCash...',
        url: mcUrl,
        data: data
    });
}