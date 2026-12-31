import { db, sendAlert } from './db.js';

export default async function handler(req, res) {
    if (req.method !== 'POST') {
        return res.status(405).json({ code: 'err', msg: 'Méthode non autorisée' });
    }

    const { pass, action, id, name, contact, ord_id, msg } = req.body;

    // --- ACTION PUBLIQUE : Un utilisateur envoie un message au Support Client ---
    if (action === 'help') {
        if (!name || !contact || !msg) {
            return res.status(400).json({ code: 'err', msg: 'Veuillez remplir votre nom, contact et message.' });
        }

        const { error } = await db
            .from('support')
            .insert([{
                name: name.trim(),
                contact: contact.trim(),
                ord_id: (ord_id || '').trim(),
                msg: msg.trim(),
                stat: 'Nouveau'
            }]);

        if (error) {
            return res.status(500).json({ code: 'err', msg: 'Erreur envoi message : ' + error.message });
        }

        await sendAlert(
            `🆘 Support Client Pro-Agency - ${name.trim()}`,
            `Nouveau message reçu sur le support client :\n\n` +
            `• Nom : ${name.trim()}\n` +
            `• Contact : ${contact.trim()}\n` +
            `• Commande concernée : ${ord_id || 'Aucune'}\n` +
            `• Message :\n${msg.trim()}`
        );

        return res.status(200).json({
            code: 'ok',
            msg: 'Votre message a été envoyé au support Pro-Agency. Nous vous répondrons rapidement !'
        });
    }

    // --- VÉRIFICATION MOT DE PASSE ADMINISTRATEUR ---
    const adminPass = process.env.ADMIN_PASS || 'admin1234';
    if (!pass || pass !== adminPass) {
        return res.status(401).json({ code: 'err', msg: 'Mot de passe administrateur incorrect' });
    }

    // 1. Charger commandes, retraits et messages support
    if (action === 'load') {
        const [
            { data: orders, error: oErr },
            { data: payouts, error: pErr },
            { data: supports }
        ] = await Promise.all([
            db.from('orders')
              .select('id, user, vend, titl, name, mail, num, pric, gain, stat, kind, tx, rate, created_at')
              .order('created_at', { ascending: false }),
            db.from('payouts')
              .select('*')
              .order('created_at', { ascending: false }),
            db.from('support')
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
                payouts: payouts || [],
                supports: supports || []
            }
        });
    }

    // 2. Valider un paiement client reçu sur MonCash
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

    // 5. Marquer un ticket support comme résolu
    if (action === 'val_help') {
        if (!id) return res.status(400).json({ code: 'err', msg: 'ID manquant' });

        const { error } = await db
            .from('support')
            .update({ stat: 'Résolu' })
            .eq('id', id);

        if (error) return res.status(500).json({ code: 'err', msg: 'Erreur mise à jour support' });
        return res.status(200).json({ code: 'ok', msg: 'Demande de support marquée comme résolue !' });
    }

    // 6. ARBITRAGE LITIGE (Option 3) : Forcer la fin de commande (payer le vendeur)
    if (action === 'force_done') {
        if (!id) return res.status(400).json({ code: 'err', msg: 'ID manquant' });

        const { error } = await db
            .from('orders')
            .update({ stat: 'Service terminé' })
            .eq('id', id);

        if (error) return res.status(500).json({ code: 'err', msg: 'Erreur clôture commande' });
        return res.status(200).json({ code: 'ok', msg: 'Commande clôturée ! Les gains ont été libérés pour le vendeur.' });
    }

    // 7. ARBITRAGE LITIGE (Option 2) : Annuler une commande en cours pour rembourser le client
    if (action === 'cancel_ord') {
        if (!id) return res.status(400).json({ code: 'err', msg: 'ID manquant' });

        const { error } = await db
            .from('orders')
            .update({ stat: 'Service rejeté' })
            .eq('id', id);

        if (error) return res.status(500).json({ code: 'err', msg: 'Erreur annulation commande' });
        return res.status(200).json({ code: 'ok', msg: 'Commande annulée ! Vous pouvez maintenant rembourser le client via MonCash.' });
    }

    return res.status(400).json({ code: 'err', msg: 'Action inconnue' });
}