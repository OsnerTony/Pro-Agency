import { db, makeKey } from './db.js';

export default async function handler(req, res) {
    // GET : Lire l'état d'une commande (?id=ORD-...&k=...)
    if (req.method === 'GET') {
        const { id, k } = req.query;
        if (!id) {
            return res.status(400).json({ code: 'err', msg: 'ID commande manquant' });
        }

        const isClient = Boolean(k && k === makeKey(id));

        // On exclut toujours "pin" ici, et on n'envoie "work" qu'au client autorisé
        const cols = isClient
            ? 'id, user, vend, titl, name, mail, num, pric, gain, stat, need, kind, fname, work, rate, rev, created_at'
            : 'id, user, vend, titl, name, mail, num, pric, gain, stat, need, kind, fname, created_at';

        const { data, error } = await db
            .from('orders')
            .select(cols)
            .eq('id', id)
            .maybeSingle();

        if (error) {
            return res.status(500).json({ code: 'err', msg: 'Erreur Supabase : ' + error.message });
        }

        return res.status(200).json({
            code: 'ok',
            isClient,
            data: data || null
        });
    }

    // POST : Gérer toutes les actions liées aux commandes
    if (req.method === 'POST') {
        const { type, id, need, work, name, stat, vend, k } = req.body;

        if (!type) {
            return res.status(400).json({ code: 'err', msg: 'Type d\'action manquant' });
        }

        // --- ACTION A : STATISTIQUES ET HISTORIQUE DU DASHBOARD ---
        if (type === 'dash') {
            if (!vend) return res.status(400).json({ code: 'err', msg: 'Vendeur manquant' });

            const { data: mine, error } = await db
                .from('orders')
                .select('id, user, vend, titl, name, mail, num, pric, gain, stat, need, kind, created_at')
                .ilike('vend', vend.trim())
                .order('created_at', { ascending: false });

            if (error) {
                return res.status(500).json({ code: 'err', msg: 'Erreur chargement dashboard' });
            }

            const list = (mine || []).filter(o => o.stat !== 'Paiement à vérifier' && o.stat !== 'Paiement rejeté');
            const actv = list.filter(o => o.stat !== 'Service terminé' && o.stat !== 'Service rejeté');
            const done = list.filter(o => o.stat === 'Service terminé');

            let gain = 0;
            done.forEach(o => {
                gain += parseInt(o.gain || o.pric || 0);
            });

            const { data: outs } = await db
                .from('payouts')
                .select('pric')
                .ilike('user', vend.trim());

            let outSum = 0;
            (outs || []).forEach(p => {
                outSum += parseInt(p.pric || 0);
            });

            gain = Math.max(0, gain - outSum);

            return res.status(200).json({
                code: 'ok',
                data: {
                    cnt: actv.length,
                    gain: gain,
                    actv: actv,
                    logs: list
                }
            });
        }

        // --- ACTIONS B : GESTION D'UNE COMMANDE PRÉCISE ---
        if (!id) {
            return res.status(400).json({ code: 'err', msg: 'ID commande manquant' });
        }

        const isClient = Boolean(k && k === makeKey(id));

        // 1. Consignes du client (Réservé au client avec clé valide)
        if (type === 'need') {
            if (!isClient) {
                return res.status(403).json({ code: 'err', msg: 'Action réservée au client' });
            }
            if (!need) return res.status(400).json({ code: 'err', msg: 'Consignes vides' });
            const { data, error } = await db
                .from('orders')
                .update({ need: need.trim() })
                .eq('id', id)
                .select('id, need')
                .single();

            if (error) return res.status(500).json({ code: 'err', msg: 'Erreur enregistrement consignes' });
            return res.status(200).json({ code: 'ok', msg: 'Consignes enregistrées', data });
        }

        // 2. Dépôt du livrable par le freelancer
        if (type === 'work') {
            if (!work) return res.status(400).json({ code: 'err', msg: 'Livrable vide' });
            const { data, error } = await db
                .from('orders')
                .update({ work: work.trim(), fname: name || 'Livrable_ProAgency' })
                .eq('id', id)
                .select('id, fname')
                .single();

            if (error) return res.status(500).json({ code: 'err', msg: 'Erreur envoi livrable' });
            return res.status(200).json({ code: 'ok', msg: 'Livrable envoyé au client', data });
        }

        // 3. Validation ou rejet du séquestre (STRICTEMENT réservé au client avec clé valide)
        if (type === 'stat') {
            if (!isClient) {
                return res.status(403).json({ code: 'err', msg: 'Accès refusé : seul le client peut libérer ou rejeter le paiement.' });
            }
            if (stat !== 'Service terminé' && stat !== 'Service rejeté') {
                return res.status(400).json({ code: 'err', msg: 'Statut non valide' });
            }
            const { data, error } = await db
                .from('orders')
                .update({ stat })
                .eq('id', id)
                .select('id, stat')
                .single();

            if (error) return res.status(500).json({ code: 'err', msg: 'Erreur mise à jour statut' });
            return res.status(200).json({ code: 'ok', msg: 'Statut mis à jour', data });
        }

        return res.status(400).json({ code: 'err', msg: 'Action inconnue' });
    }

    return res.status(405).json({ code: 'err', msg: 'Méthode non autorisée' });
}