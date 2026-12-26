import { db, makeKey } from './db.js';

export default async function handler(req, res) {
    // GET : Lire la moyenne des notes et les commentaires d'un vendeur/freelancer (?vend=...)
    if (req.method === 'GET') {
        const { vend } = req.query;
        if (!vend) {
            return res.status(400).json({ code: 'err', msg: 'Vendeur manquant' });
        }

        const { data, error } = await db
            .from('orders')
            .select('id, name, titl, rate, rev, created_at')
            .ilike('vend', vend.trim())
            .not('rate', 'is', null)
            .order('created_at', { ascending: false });

        if (error) {
            return res.status(500).json({ code: 'err', msg: 'Erreur lecture avis' });
        }

        const list = data || [];
        let sum = 0;
        list.forEach(item => { sum += parseInt(item.rate || 0); });
        const avg = list.length > 0 ? (sum / list.length).toFixed(1) : null;

        return res.status(200).json({
            code: 'ok',
            avg,
            cnt: list.length,
            list
        });
    }

    // POST : Enregistrer la note (1 à 5) et le commentaire d'un client après livraison
    if (req.method === 'POST') {
        const { id, k, rate, rev } = req.body;

        if (!id || !k || k !== makeKey(id)) {
            return res.status(403).json({ code: 'err', msg: 'Accès refusé : lien client invalide.' });
        }

        const note = parseInt(rate);
        if (!note || note < 1 || note > 5) {
            return res.status(400).json({ code: 'err', msg: 'Veuillez choisir une note entre 1 et 5 étoiles.' });
        }

        const { data: ord, error: readErr } = await db
            .from('orders')
            .select('stat, rate')
            .eq('id', id)
            .maybeSingle();

        if (readErr || !ord) {
            return res.status(404).json({ code: 'err', msg: 'Commande introuvable.' });
        }

        if (ord.stat !== 'Service terminé') {
            return res.status(400).json({ code: 'err', msg: 'Vous pourrez noter uniquement une fois la commande livrée et validée.' });
        }

        if (ord.rate) {
            return res.status(400).json({ code: 'err', msg: 'Vous avez déjà évalué cette commande.' });
        }

        const { data: upd, error: updErr } = await db
            .from('orders')
            .update({ rate: note, rev: (rev || '').trim() })
            .eq('id', id)
            .select('id, rate, rev')
            .single();

        if (updErr) {
            return res.status(500).json({ code: 'err', msg: 'Erreur enregistrement de l\'avis.' });
        }

        return res.status(200).json({
            code: 'ok',
            msg: 'Merci ! Votre note et votre commentaire ont été publiés.',
            data: upd
        });
    }

    return res.status(405).json({ code: 'err', msg: 'Méthode non autorisée' });
}