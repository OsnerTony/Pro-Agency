// Stockage temporaire en RAM (sera remplacé par la table "orders" de Supabase)
const orders = {};

export default async function handler(req, res) {
    // GET : Lire l'état d'une commande (?id=ORD-...)
    if (req.method === 'GET') {
        const { id } = req.query;
        if (!id) {
            return res.status(400).json({ code: 'err', msg: 'ID commande manquant' });
        }

        return res.status(200).json({
            code: 'ok',
            data: orders[id] || null
        });
    }

    // POST : Gérer toutes les actions liées aux commandes
    if (req.method === 'POST') {
        const { type, id, need, work, stat, vend, list } = req.body;

        if (!type) {
            return res.status(400).json({ code: 'err', msg: 'Type d\'action manquant' });
        }

        // --- ACTION A : STATISTIQUES ET HISTORIQUE DU DASHBOARD ---
        if (type === 'dash') {
            if (!vend) return res.status(400).json({ code: 'err', msg: 'Vendeur manquant' });

            const clean = vend.trim().toLowerCase();
            const all = Array.isArray(list) ? list : [];

            const mine = all.filter(h => {
                const owner = h.vend || h.user;
                return !owner || owner.trim().toLowerCase() === clean;
            });

            const actv = mine.filter(o => o.stat !== 'Service terminé' && o.stat !== 'Service rejeté');
            const done = mine.filter(o => o.stat === 'Service terminé');

            let gain = 0;
            done.forEach(o => {
                gain += parseInt(o.gain || o.pric || 0);
            });

            return res.status(200).json({
                code: 'ok',
                data: {
                    cnt: actv.length,
                    gain: gain,
                    actv: actv,
                    logs: mine
                }
            });
        }

        // --- ACTIONS B : GESTION D'UNE COMMANDE PRÉCISE ---
        if (!id) {
            return res.status(400).json({ code: 'err', msg: 'ID commande manquant' });
        }

        if (!orders[id]) orders[id] = { id: id };

        // 1. Consignes du client
        if (type === 'need') {
            if (!need) return res.status(400).json({ code: 'err', msg: 'Consignes vides' });
            orders[id].need = need.trim();
            return res.status(200).json({ code: 'ok', msg: 'Consignes enregistrées', data: orders[id] });
        }

        // 2. Dépôt du livrable par le freelancer
        if (type === 'work') {
            if (!work) return res.status(400).json({ code: 'err', msg: 'Livrable vide' });
            orders[id].work = work.trim();
            return res.status(200).json({ code: 'ok', msg: 'Livrable envoyé au client', data: orders[id] });
        }

        // 3. Validation du séquestre par le client
        if (type === 'stat') {
            if (stat !== 'Service terminé' && stat !== 'Service rejeté') {
                return res.status(400).json({ code: 'err', msg: 'Statut non valide' });
            }
            orders[id].stat = stat;
            return res.status(200).json({ code: 'ok', msg: 'Statut mis à jour', data: orders[id] });
        }

        return res.status(400).json({ code: 'err', msg: 'Action inconnue' });
    }

    return res.status(405).json({ code: 'err', msg: 'Méthode non autorisée' });
}

