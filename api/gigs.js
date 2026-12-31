import { db } from './db.js';

export default async function handler(req, res) {
    // POST : Un freelance ajoute un service depuis son dashboard
    if (req.method === 'POST') {
        const { user, titl, desc, pric, job, tags, pic, kind, modl, loc } = req.body;

        if (!user || !titl || !pric) {
            return res.status(400).json({ code: 'err', msg: 'Champs manquants' });
        }

        const item = {
            user,
            titl,
            desc: desc || "",
            pric: parseInt(pric),
            job: job || "Freelancer",
            tags: tags || "",
            pic: pic || "",
            kind: kind || "service",
            modl: modl || "",
            loc: loc || ""
        };

        const { data, error } = await db
            .from('gigs')
            .insert([item])
            .select()
            .single();

        if (error) {
            return res.status(500).json({ code: 'err', msg: 'Erreur Supabase : ' + error.message });
        }

        return res.status(201).json({ code: 'ok', msg: 'Service ajouté dans Supabase !', data });
    }

    // GET : Moteur de recherche, calcul des notes et tri par note décroissante
    if (req.method === 'GET') {
        const val = req.query.search ? req.query.search.toLowerCase().trim() : '';

        const [{ data: list, error }, { data: ratedOrders }] = await Promise.all([
            db.from('gigs').select('*').order('created_at', { ascending: false }),
            db.from('orders').select('vend, rate').not('rate', 'is', null)
        ]);

        if (error) {
            return res.status(500).json({ code: 'err', msg: 'Erreur lecture services' });
        }

        // Calcul de la moyenne et du nombre d'avis par vendeur
        const stats = {};
        (ratedOrders || []).forEach(o => {
            const key = (o.vend || '').trim().toLowerCase();
            if (!key) return;
            if (!stats[key]) stats[key] = { sum: 0, cnt: 0 };
            stats[key].sum += parseInt(o.rate || 0);
            stats[key].cnt += 1;
        });

        // Ajout de avg et cnt à chaque annonce
        const enriched = (list || []).map(item => {
            const key = (item.user || '').trim().toLowerCase();
            const st = stats[key];
            const cnt = st ? st.cnt : 0;
            const avg = cnt > 0 ? Number((st.sum / cnt).toFixed(1)) : 0;
            return { ...item, avg, cnt };
        });

        // Tri décroissant : meilleure note -> plus d'avis -> plus récent
        enriched.sort((a, b) => {
            if (b.avg !== a.avg) return b.avg - a.avg;
            if (b.cnt !== a.cnt) return b.cnt - a.cnt;
            return new Date(b.created_at) - new Date(a.created_at);
        });

        if (!val) {
            return res.status(200).json({ code: 'ok', data: enriched });
        }

        const filt = enriched.filter(item => {
            const titlMatch = item.titl && item.titl.toLowerCase().includes(val);
            const userMatch = item.user && item.user.toLowerCase().includes(val);
            const jobMatch = item.job && item.job.toLowerCase().includes(val);
            const tagsMatch = item.tags && item.tags.toLowerCase().includes(val);
            const modlMatch = item.modl && item.modl.toLowerCase().includes(val);
            const locMatch = item.loc && item.loc.toLowerCase().includes(val);

            let catMatch = false;
            if ((val === 'logo' || val === 'flyers' || val === 'design') && item.tags && item.tags.includes('graphique')) {
                catMatch = true;
            }
            if ((val === 'site' || val === 'code' || val === 'app') && item.tags && item.tags.includes('web')) {
                catMatch = true;
            }

            return titlMatch || userMatch || jobMatch || tagsMatch || modlMatch || locMatch || catMatch;
        });

        return res.status(200).json({ code: 'ok', data: filt });
    }

    // PUT : Modifier un service existant
    if (req.method === 'PUT') {
        const { id, titl, desc, pric, tags, pic, kind, modl, loc } = req.body;
        if (!id || !titl || !pric) {
            return res.status(400).json({ code: 'err', msg: 'Données manquantes' });
        }

        const { data, error } = await db
            .from('gigs')
            .update({
                titl,
                desc,
                pric: parseInt(pric),
                tags,
                pic,
                kind: kind || "service",
                modl: modl || "",
                loc: loc || ""
            })
            .eq('id', id)
            .select()
            .single();

        if (error) {
            return res.status(500).json({ code: 'err', msg: 'Erreur modification service' });
        }

        return res.status(200).json({
            code: 'ok',
            msg: 'Service mis à jour avec succès !',
            data
        });
    }

    // DELETE : Supprimer un service
    if (req.method === 'DELETE') {
        const { id } = req.query;
        if (!id) {
            return res.status(400).json({ code: 'err', msg: 'ID manquant' });
        }

        // 1. Récupérer le titre et le vendeur de l'offre avant suppression
        const { data: gig } = await db
            .from('gigs')
            .select('user, titl')
            .eq('id', id)
            .maybeSingle();

        if (gig) {
            // 2. Vérifier s'il existe une commande active pour cette offre
            const { data: busyOrders } = await db
                .from('orders')
                .select('id, stat')
                .ilike('vend', gig.user)
                .eq('titl', gig.titl)
                .not('stat', 'in', '("Service terminé","Service rejeté","Paiement rejeté")');

            if (busyOrders && busyOrders.length > 0) {
                return res.status(400).json({
                    code: 'err',
                    msg: 'Impossible de supprimer cette offre car une commande est actuellement en cours.'
                });
            }
        }

        const { error } = await db
            .from('gigs')
            .delete()
            .eq('id', id);

        if (error) {
            return res.status(500).json({ code: 'err', msg: 'Erreur suppression : ' + error.message });
        }

        return res.status(200).json({ code: 'ok', msg: 'Offre supprimée avec succès' });
    }

    return res.status(405).json({ code: 'err', msg: 'Méthode non autorisée' });
}