import { db } from './db.js';

export default async function handler(req, res) {
    if (req.method !== 'POST') {
        return res.status(405).json({ code: 'err', msg: 'Méthode non autorisée' });
    }

    const { pass, action, id } = req.body;
    const adminPass = process.env.ADMIN_PASS || 'admin1234';

    if (!pass || pass !== adminPass) {
        return res.status(401).json({ code: 'err', msg: 'Mot de passe administrateur incorrect' });
    }

    // 1. Charger toutes les commandes et tous les retraits
    if (action === 'load') {
        const [{ data: orders, error: oErr }, { data: payouts, error: pErr }] = await Promise.all([
            db.from('orders')
              .select('id, user, vend, titl, name, mail, num, pric, gain, stat, kind, tx, created_at')
              .order('created_at', { ascending: false }),
            db.from('payouts')
              .select('*')
              .order('created_at', { ascending: false })
        ]);

        if (oErr || pErr) {
            return res.status(500).json({ code: 'err', msg: 'Erreur lecture Supabase' });
        }

        return res.status(200).json({
            code: 'ok',
            data: {
                orders: orders || [],
                payouts: payouts || []
            }
        });
    }

    // 2. Valider un paiement client reçu sur MonCash -> passe à "En attente" (actif chez le vendeur)
    if (action === 'val_pay') {
        if (!id) return res.status(400).json({ code: 'err', msg: 'ID manquant' });

        const { error } = await db
            .from('orders')
            .update({ stat: 'En attente' })
            .eq('id', id);

        if (error) return res.status(500).json({ code: 'err', msg: 'Erreur validation paiement' });
        return res.status(200).json({ code: 'ok', msg: 'Paiement validé ! La commande est maintenant active.' });
    }

    // 3. Rejeter un paiement client non reçu
    if (action === 'rej_pay') {
        if (!id) return res.status(400).json({ code: 'err', msg: 'ID manquant' });

        const { error } = await db
            .from('orders')
            .update({ stat: 'Paiement rejeté' })
            .eq('id', id);

        if (error) return res.status(500).json({ code: 'err', msg: 'Erreur rejet paiement' });
        return res.status(200).json({ code: 'ok', msg: 'Paiement rejeté.' });
    }

    // 4. Confirmer qu'un retrait freelancer a été transféré sur son MonCash
    if (action === 'val_out') {
        if (!id) return res.status(400).json({ code: 'err', msg: 'ID manquant' });

        const { error } = await db
            .from('payouts')
            .update({ stat: 'Effectué' })
            .eq('id', id);

        if (error) return res.status(500).json({ code: 'err', msg: 'Erreur validation retrait' });
        return res.status(200).json({ code: 'ok', msg: 'Retrait marqué comme envoyé !' });
    }

    return res.status(400).json({ code: 'err', msg: 'Action inconnue' });
}