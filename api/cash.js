import { db, sendAlert } from './db.js';

export default async function handler(req, res) {
    if (req.method !== 'POST') {
        return res.status(405).json({ code: 'err', msg: 'Méthode non autorisée' });
    }

    const { user, num, pric } = req.body;

    if (!user) {
        return res.status(400).json({ code: 'err', msg: 'Freelancer non identifié' });
    }

    const clean = (num || '').replace(/\D/g, '');
    if (clean.length < 8) {
        return res.status(400).json({ code: 'err', msg: 'Numéro MonCash invalide (8 chiffres requis)' });
    }

    const amount = parseInt(pric);
    if (!amount || amount < 3000) {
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

    // 2. Calcul des retraits déjà demandés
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
        `Un professionnel demande un retrait sur Pro-Agency :\n\n` +
        `• Référence : #${outId}\n` +
        `• Professionnel : ${user.trim()}\n` +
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