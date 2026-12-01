// Journal temporaire des transactions côté serveur
const logs = [];

export default async function handler(req, res) {
    if (req.method !== 'POST') {
        return res.status(405).json({ code: 'err', msg: 'Méthode non autorisée' });
    }

    const { name, mail, num, pric, titl, user } = req.body;

    // 1. Vérification des identifiants obligatoires du client
    if (!name || !mail || !num || !pric) {
        return res.status(400).json({ code: 'err', msg: 'Veuillez remplir tous vos identifiants' });
    }

    // Nettoyage et vérification du numéro MonCash (8 chiffres)
    const clean = num.replace(/\D/g, '');
    if (clean.length < 8) {
        return res.status(400).json({ code: 'err', msg: 'Numéro MonCash invalide (8 chiffres requis)' });
    }

    // 2. Génération du numéro de commande unique
    const ordId = 'ORD-' + Math.floor(100000 + Math.random() * 900000);
    const amount = parseInt(pric);

    // 3. Appel à l'API Digicel MonCash (Mode Production si clés présentes, sinon Simulateur)
    let mcUrl = '';

    if (process.env.MC_ID && process.env.MC_SEC) {
        // --- CODE RÉEL DIGICEL MONCASH (S'activera quand tu mettras tes clés sur Vercel) ---
        try {
            const auth = Buffer.from(`${process.env.MC_ID}:${process.env.MC_SEC}`).toString('base64');
            
            // A. Demande du jeton d'accès (Token) à Digicel
            const tokRes = await fetch('https://digicelgroup.com', {
                method: 'POST',
                headers: {
                    'Authorization': `Basic ${auth}`,
                    'Content-Type': 'application/x-www-form-urlencoded'
                },
                body: 'grant_type=client_credentials&scope=read,write'
            });
            const tokData = await tokRes.json();

            // B. Création du paiement chez Digicel avec le montant du Gig
            const payRes = await fetch('https://digicelgroup.com', {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${tokData.access_token}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ amount: amount, orderId: ordId })
            });
            const payData = await payRes.json();

            // Lien officiel de redirection MonCash
            mcUrl = `https://digicelgroup.com{payData.payment_token.token}`;
        } catch (err) {
            return res.status(500).json({ code: 'err', msg: 'Erreur de communication avec Digicel MonCash' });
        }
    } else {
        // --- MODE SIMULATEUR LOCAL (mc.html) ---
        mcUrl = `mc.html?id=${encodeURIComponent(ordId)}&pric=${encodeURIComponent(amount)}&num=${encodeURIComponent(clean)}`;
    }

     // 4. Enregistrement de la transaction et des identifiants client côté serveur
    const item = {
        id: ordId,
        user: user,
        vend: user,
        name: name,
        mail: mail,
        num: clean,
        titl: titl,
        pric: amount,
        stat: 'En attente'
    };
    logs.push(item);

    return res.status(200).json({
        code: 'ok',
        msg: 'Redirection vers MonCash...',
        url: mcUrl,
        data: item
    });
}