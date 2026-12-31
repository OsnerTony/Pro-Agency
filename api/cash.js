import { db, sendAlert } from './db.js';

// --- POURCENTAGE DE COMMISSION AFFILIATION (0.05 = 5 %, modifiable à tout moment) ---
const AFF_RATE = 0.05;

export default async function handler(req, res) {
    // GET : Charger les statistiques d'affiliation d'un partenaire (?ref=CodePartenaire)
    if (req.method === 'GET') {
        const ref = (req.query.ref || '').trim();
        if (!ref) {
            return res.status(400).json({ code: 'err', msg: 'Identifiant affilié manquant' });
        }

        const { data: orders, error } = await db
            .from('orders')
            .select('id, titl, name, pric, stat, created_at')
            .ilike('ref', ref)
            .order('created_at', { ascending: false });

        if (error) {
            return res.status(500).json({ code: 'err', msg: 'Erreur lecture commandes affiliées' });
        }

        // Ne compter QUE les commandes dont le paiement a été validé par l'Admin
        const valid = (orders || []).filter(o =>
            o.stat !== 'Paiement à vérifier' && !(o.stat || '').includes('rejeté')
        );

        let totalGain = 0;
        const list = valid.map(o => {
            const com = Math.round(parseInt(o.pric || 0) * AFF_RATE);
            totalGain += com;
            return {
                id: o.id,
                titl: o.titl,
                client: o.name,
                pric: o.pric,
                com,
                stat: o.stat,
                created_at: o.created_at
            };
        });

        // Déduire les retraits déjà demandés par ce compte
        const { data: pastOuts } = await db
            .from('payouts')
            .select('pric')
            .ilike('user', ref);

        let totalOut = 0;
        (pastOuts || []).forEach(p => {
            totalOut += parseInt(p.pric || 0);
        });

        return res.status(200).json({
            code: 'ok',
            ratePct: Math.round(AFF_RATE * 100),
            cnt: valid.length,
            outCnt: (pastOuts || []).length,
            totalGain,
            dispo: Math.max(0, totalGain - totalOut),
            list
        });
    }

    if (req.method !== 'POST') {
        return res.status(405).json({ code: 'err', msg: 'Méthode non autorisée' });
    }

    const { user, num, pric } = req.body;

    if (!user) {
        return res.status(400).json({ code: 'err', msg: 'Utilisateur non identifié' });
    }

    const clean = (num || '').replace(/\D/g, '');
    if (clean.length < 8) {
        return res.status(400).json({ code: 'err', msg: 'Numéro MonCash invalide (8 chiffres requis)' });
    }

    const amount = parseInt(pric);
    if (!amount || amount <= 0) {
        return res.status(400).json({ code: 'err', msg: 'Montant invalide.' });
    }

    // Vérifier s'il s'agit d'un compte affilié et récupérer l'historique de ses retraits
    const [{ data: isAff }, { data: pastOuts }] = await Promise.all([
        db.from('affiliates').select('code').ilike('code', user.trim()).maybeSingle(),
        db.from('payouts').select('pric').ilike('user', user.trim())
    ]);

    const outCount = (pastOuts || []).length;

    if (isAff) {
        // Règle Affilié : 1er retrait libre (sans minimum), à partir du 2e retrait minimum 500 HTG
        if (outCount >= 1 && amount < 500) {
            return res.status(400).json({
                code: 'err',
                msg: 'Votre premier retrait était libre. À partir du 2e retrait, le montant minimum est de 500 HTG.'
            });
        }
    } else {
        // Règle Vendeur / Freelancer : minimum 3 000 HTG
        if (amount < 3000) {
            return res.status(400).json({
                code: 'err',
                msg: 'Le montant minimum pour un retrait est de 3 000 HTG.'
            });
        }
    }

    // 1. Gains totaux validés (Ventes terminées + Commissions d'affiliation validées par l'Admin)
    const [{ data: doneOrders }, { data: refOrders }] = await Promise.all([
        db.from('orders').select('gain, pric').ilike('vend', user.trim()).eq('stat', 'Service terminé'),
        db.from('orders').select('pric, stat').ilike('ref', user.trim())
    ]);

    let totalGain = 0;
    (doneOrders || []).forEach(o => {
        totalGain += parseInt(o.gain || o.pric || 0);
    });
    (refOrders || []).forEach(o => {
        if (o.stat !== 'Paiement à vérifier' && !(o.stat || '').includes('rejeté')) {
            totalGain += Math.round(parseInt(o.pric || 0) * AFF_RATE);
        }
    });

    // 2. Calcul des retraits déjà demandés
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

    // 3. Calcul des frais plateforme (1.5%) et du montant net à envoyer
    const fee = Math.round(amount * 0.015);
    const net = amount - fee;

    if (net <= 0) {
        return res.status(400).json({ code: 'err', msg: 'Montant trop faible après frais' });
    }

    const outId = 'OUT-' + Math.floor(100000 + Math.random() * 900000);

    // 4. Enregistrement de la demande en statut "En attente d'envoi"
    const { data: outData, error: outErr } = await db
        .from('payouts')
        .insert([{
            id: outId,
            user: user.trim(),
            num: clean,
            pric: amount,
            fee: fee,
            net: net,
            stat: 'En attente d\'envoi'
        }])
        .select()
        .single();

    if (outErr) {
        return res.status(500).json({ code: 'err', msg: 'Erreur sauvegarde retrait : ' + outErr.message });
    }

    // 5. Notification Gmail instantanée vers l'Admin
    const proto = req.headers['x-forwarded-proto'] || 'http';
    const baseUrl = req.headers.origin || `${proto}://${req.headers.host}`;

    await sendAlert(
        `💸 Demande de retrait MonCash (${net} HTG) - #${outId}`,
        `Un utilisateur demande un retrait sur Pro-Agency :\n\n` +
        `• Référence : #${outId}\n` +
        `• Utilisateur : ${user.trim()}\n` +
        `• Numéro MonCash bénéficiaire : ${clean}\n` +
        `• Montant brut déduit : ${amount} HTG\n` +
        `• Commission Pro-Agency (1.5%) : ${fee} HTG\n` +
        `• Montant NET à transférer : ${net} HTG\n\n` +
        `👉 Ouvrir l'espace Admin pour confirmer l'envoi :\n${baseUrl}/admin.html`
    );

    return res.status(200).json({
        code: 'ok',
        msg: `Demande de retrait enregistrée ! Vous recevrez ${net} HTG sur le ${clean} sous peu (Frais 1.5% : ${fee} HTG).`,
        solde: dispo - amount,
        data: outData
    });
}