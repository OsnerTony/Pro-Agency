import { db } from './db.js';

export default async function handler(req, res) {
    // POST : Créer ou modifier le profil du freelance ou de la boutique
    if (req.method === 'POST') {
        const { user, kind, shop, loc, deliv, map_url, job, bio, info, pic } = req.body;

        if (!user) {
            return res.status(400).json({ code: 'err', msg: 'Utilisateur manquant' });
        }

        const { error } = await db
            .from('profiles')
            .upsert(
                {
                    user: user.trim(),
                    kind: kind || 'freelancer',
                    shop: shop || '',
                    loc: loc || '',
                    deliv: Boolean(deliv),
                    map_url: (map_url || '').trim(),
                    job,
                    bio,
                    info,
                    pic
                },
                { onConflict: 'user' }
            );

        if (error) {
            return res.status(500).json({ code: 'err', msg: 'Erreur Supabase : ' + error.message });
        }

        return res.status(200).json({ 
            code: 'ok', 
            msg: 'Profil enregistré avec succès dans Supabase !' 
        });
    }

    // GET : Charger le profil ou la boutique
    if (req.method === 'GET') {
        const { user } = req.query;
        const { data } = await db
            .from('profiles')
            .select('*')
            .ilike('user', (user || '').trim())
            .maybeSingle();

        return res.status(200).json({ 
            code: 'ok', 
            data: data || { kind: 'freelancer', shop: '', loc: '', deliv: false, map_url: '', job: '', bio: '', info: '', pic: '' } 
        });
    }

    return res.status(405).json({ code: 'err', msg: 'Méthode non autorisée' });
}