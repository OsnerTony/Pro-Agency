import { db } from './db.js';

export default async function handler(req, res) {
    if (req.method !== 'POST') {
        return res.status(405).json({ code: 'err', msg: 'Méthode non autorisée' });
    }

    const { type, user, pass, name, mail, phone } = req.body;

    // --- PARTIE 1 : CONNEXION ---
    if (type === 'log') {
        if (!user || !pass) {
            return res.status(400).json({ code: 'err', msg: 'Champs vides' });
        }

        const clean = user.trim();
        // Recherche insensible aux majuscules, compatible avec les espaces et sans guillemets invalides
        const { data: item, error } = await db
            .from('users')
            .select('*')
            .or(`name.ilike.${clean},mail.ilike.${clean},phone.eq.${clean}`)
            .maybeSingle();

        if (error) {
            return res.status(400).json({ code: 'err', msg: 'Erreur Supabase : ' + error.message });
        }
        if (!item) {
            return res.status(400).json({ code: 'err', msg: 'Compte introuvable (inscrivez-vous d\'abord)' });
        }

        if (item.pass !== pass) {
            return res.status(400).json({ code: 'err', msg: 'Mot de passe incorrect' });
        }

        return res.status(200).json({ 
            code: 'ok', 
            msg: 'Connexion réussie', 
            data: { user: item.name } 
        });
    }

    // --- PARTIE 2 : INSCRIPTION ---
    if (type === 'reg') {
        if (!name || !mail || !phone || !pass) {
            return res.status(400).json({ code: 'err', msg: 'Champs manquants' });
        }

        const { data, error } = await db
            .from('users')
            .insert([{ name: name.trim(), mail: mail.trim(), phone: phone.trim(), pass }])
            .select()
            .single();

        if (error) {
            return res.status(400).json({ code: 'err', msg: 'Cet e-mail ou numéro est déjà utilisé' });
        }

        return res.status(201).json({ 
            code: 'ok', 
            msg: 'Freelancer enregistré avec succès', 
            data: { name: data.name, mail: data.mail } 
        });
    }

    return res.status(400).json({ code: 'err', msg: 'Action invalide' });
}