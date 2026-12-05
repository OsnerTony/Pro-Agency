import { db } from './db.js';

export default async function handler(req, res) {
    if (req.method !== 'POST') {
        return res.status(405).json({ code: 'err', msg: 'Méthode non autorisée' });
    }

    const { type, name, mail, num, pric, titl, user } = req.body;

    // Nettoyage et vérification du numéro MonCash (8 chiffres)
    const clean = (num || '').replace(/\D/g, '');
    if (clean.length < 8) {
        return res.status(400).json({ code: 'err', msg: 'Numéro MonCash invalide (8 chiffres requis)' });
    }

    const amount = parseInt(pric);
    if (!amount || amount <= 0) {
        return res.status(400).json({ code: 'err', msg: 'Montant invalide' });
    }

    // =========================================================================
    // CAS A : RETRAIT DES GAINS PAR LE FREELANCER (avec 1.5% de frais Pro-Agency)
    // =========================================================================
    if (type === 'out') {
        if (!user) {
            return res.status(400).json({ code: 'err', msg: 'Freelancer non identifié' });
        }

        // Règle : Retrait minimum de 3 000 HTG
        if (amount < 3000) {
            return res.status(400).json({
                code: 'err',
                msg: 'Le montant minimum pour un retrait est de 3 000 HTG.'
            });
        }

        // 1. Calcul des gains totaux validés dans Supabase
        const { data: doneOrders } = await db
            .from('orders')
            .select('gain, pric')
            .ilike('vend', user.trim())
            .eq('stat', 'Service terminé');

        let totalGain = 0;
        (doneOrders || []).forEach(o => {
            totalGain += parseInt(o.gain || o.pric || 0);
        });

        // 2. Calcul des retraits déjà demandés (montant brut)
        const { data: pastOuts } = await db
            .from('payouts')
            .select('pric')
            .ilike('user', user.trim());

        let totalOut = 0;
        (pastOuts || []).forEach(p => {
            totalOut += parseInt(p.pric || 0);
        });

        const dispo = totalGain - totalOut;
        if (amount > dispo) {
            return res.status(400).json({
                code: 'err',
                msg: `Solde insuffisant (Disponible : ${dispo} HTG)`
            });
        }

        // 3. Calcul des frais plateforme (1.5%) et du montant net envoyé au freelancer
        const fee = Math.round(amount * 0.015);
        const net = amount - fee;

        if (net <= 0) {
            return res.status(400).json({ code: 'err', msg: 'Montant trop faible après frais' });
        }

        const outId = 'OUT-' + Math.floor(100000 + Math.random() * 900000);

        // 4. Transfert du montant NET vers le compte MonCash du freelancer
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

                const trfRes = await fetch('https://digicelgroup.com', {
                    method: 'POST',
                    headers: {
                        'Authorization': `Bearer ${tokData.access_token}`,
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({
                        amount: net,
                        receiver: clean,
                        desc: `Retrait Pro-Agency #${outId}`,
                        reference: outId
                    })
                });
                const trfData = await trfRes.json();

                if (!trfRes.ok) {
                    return res.status(500).json({ code: 'err', msg: trfData.message || 'Échec du transfert MonCash' });
                }
            } catch (err) {
                return res.status(500).json({ code: 'err', msg: 'Erreur de communication avec Digicel MonCash' });
            }
        }

        // 5. Enregistrement du retrait dans Supabase (brut, frais 1.5% et net)
        const { data: outData, error: outErr } = await db
            .from('payouts')
            .insert([{
                id: outId,
                user: user.trim(),
                num: clean,
                pric: amount,
                fee: fee,
                net: net,
                stat: 'Effectué'
            }])
            .select()
            .single();

        if (outErr) {
            return res.status(500).json({ code: 'err', msg: 'Erreur sauvegarde retrait : ' + outErr.message });
        }

        return res.status(200).json({
            code: 'ok',
            msg: `Retrait validé ! ${net} HTG envoyés sur le ${clean} (Frais Pro-Agency 1.5% : ${fee} HTG).`,
            solde: dispo - amount,
            data: outData
        });
    }

    // =========================================================================
    // CAS B : PAIEMENT D'UN SERVICE PAR LE CLIENT (Par défaut)
    // =========================================================================
    if (!name || !mail) {
        return res.status(400).json({ code: 'err', msg: 'Veuillez remplir tous vos identifiants' });
    }

    const ordId = 'ORD-' + Math.floor(100000 + Math.random() * 900000);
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
        // --- MODE SIMULATEUR LOCAL (mc.html) ---
        mcUrl = `mc.html?id=${encodeURIComponent(ordId)}&pric=${encodeURIComponent(amount)}&num=${encodeURIComponent(clean)}`;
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