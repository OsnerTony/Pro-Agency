import { db } from './db.js';

export default async function handler(req, res) {
    // POST : Créer ou modifier le profil du freelance
    if (req.method === 'POST') {
        const { user, job, bio, info, pic } = req.body;

        if (!user) {
            return res.status(400).json({ code: 'err', msg: 'Utilisateur manquant' });
        }

        const { error } = await db
            .from('profiles')
            .upsert({ user: user.trim(), job, bio, info, pic }, { onConflict: 'user' });

        if (error) {
            return res.status(500).json({ code: 'err', msg: 'Erreur Supabase : ' + error.message });
        }

        return res.status(200).json({ 
            code: 'ok', 
            msg: 'Profil enregistré avec succès dans Supabase !' 
        });
    }

    // GET : Charger le profil d'un freelance
    if (req.method === 'GET') {
        const { user } = req.query;
        const { data } = await db
            .from('profiles')
            .select('*')
            .eq('user', user)
            .maybeSingle();

        return res.status(200).json({ 
            code: 'ok', 
            data: data || { job: '', bio: '', info: '', pic: '' } 
        });
    }

    return res.status(405).json({ code: 'err', msg: 'Méthode non autorisée' });
}