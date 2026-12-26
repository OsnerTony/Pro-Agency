import { db, makeKey } from './db.js';

export default async function handler(req, res) {
    // GET : Lire la commande produit (?id=ORD-...&k=...)
    if (req.method === 'GET') {
        const { id, k } = req.query;
        if (!id) {
            return res.status(400).json({ code: 'err', msg: 'ID commande manquant' });
        }

        // Vérifie si le visiteur possède la clé secrète du client
        const isClient = Boolean(k && k === makeKey(id));

        const cols = isClient
            ? 'id, user, vend, titl, name, mail, num, pric, gain, stat, need, kind, pin, rate, rev, created_at'
            : 'id, user, vend, titl, name, mail, num, pric, gain, stat, need, kind, created_at';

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

    // POST : Consignes de livraison (Client) ou Validation par Code PIN (Vendeur)
    if (req.method === 'POST') {
        const { type, id, need, pin, k } = req.body;

        if (!id || !type) {
            return res.status(400).json({ code: 'err', msg: 'Données manquantes' });
        }

        // 1. Seul le client avec sa clé secrète peut enregistrer le lieu de livraison
        if (type === 'need') {
            if (!k || k !== makeKey(id)) {
                return res.status(403).json({ code: 'err', msg: 'Accès refusé : lien client invalide' });
            }
            if (!need) return res.status(400).json({ code: 'err', msg: 'Adresse ou point de rencontre vide' });

            const { data, error } = await db
                .from('orders')
                .update({ need: need.trim() })
                .eq('id', id)
                .select('id, need')
                .single();

            if (error) {
                return res.status(500).json({ code: 'err', msg: 'Erreur enregistrement livraison' });
            }
            return res.status(200).json({ code: 'ok', msg: 'Lieu de livraison enregistré', data });
        }

        // 2. Le vendeur saisit le code PIN donné par le client à la réception
        if (type === 'pin') {
            const cleanPin = (pin || '').trim();
            if (!cleanPin) {
                return res.status(400).json({ code: 'err', msg: 'Veuillez entrer le code secret du client' });
            }

            const { data: ord, error: readErr } = await db
                .from('orders')
                .select('pin, stat')
                .eq('id', id)
                .maybeSingle();

            if (readErr || !ord) {
                return res.status(404).json({ code: 'err', msg: 'Commande introuvable' });
            }

            if (ord.stat === 'Service terminé') {
                return res.status(400).json({ code: 'err', msg: 'Cette livraison est déjà validée' });
            }

            if (ord.pin !== cleanPin) {
                return res.status(400).json({ code: 'err', msg: 'Code secret incorrect. Vérifiez avec le client.' });
            }

            // Le code est exact : on libère les gains pour le dashboard
            const { data: upd, error: updErr } = await db
                .from('orders')
                .update({ stat: 'Service terminé' })
                .eq('id', id)
                .select('id, stat')
                .single();

            if (updErr) {
                return res.status(500).json({ code: 'err', msg: 'Erreur validation livraison' });
            }

            return res.status(200).json({
                code: 'ok',
                msg: 'Code validé ! Vos gains sont maintenant disponibles dans votre Dashboard.',
                data: upd
            });
        }

        return res.status(400).json({ code: 'err', msg: 'Action inconnue' });
    }

    return res.status(405).json({ code: 'err', msg: 'Méthode non autorisée' });
}