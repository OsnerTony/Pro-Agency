import { db, sendClientMail } from './db.js';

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

    // --- PARTIE 3 : CRÉATION OU CONNEXION ESPACE AFFILIÉ ---
    if (type === 'aff') {
        const cleanMail = (mail || '').trim().toLowerCase();
        const cleanName = (name || '').trim();

        if (!cleanMail || !cleanMail.includes('@')) {
            return res.status(400).json({ code: 'err', msg: 'Veuillez entrer une adresse e-mail valide.' });
        }

        // Vérifier si l'affilié existe déjà
        const { data: existing } = await db
            .from('affiliates')
            .select('*')
            .eq('mail', cleanMail)
            .maybeSingle();

        if (existing) {
            return res.status(200).json({
                code: 'ok',
                msg: 'Bon retour sur votre espace affilié !',
                data: existing
            });
        }

        if (!cleanName) {
            return res.status(400).json({ code: 'err', msg: 'Aucun espace trouvé avec cet e-mail. Entrez votre nom complet pour le créer.' });
        }

        const slug = cleanName.replace(/[^a-zA-Z0-9]/g, '').slice(0, 12) || 'ProA';
        const refCode = `${slug}-${Math.floor(100 + Math.random() * 900)}`;

        const { data: created, error: insErr } = await db
            .from('affiliates')
            .insert([{ name: cleanName, mail: cleanMail, code: refCode }])
            .select()
            .single();

        if (insErr) {
            return res.status(500).json({ code: 'err', msg: 'Erreur création espace : ' + insErr.message });
        }

        const proto = req.headers['x-forwarded-proto'] || 'http';
        const baseUrl = req.headers.origin || `${proto}://${req.headers.host}`;
        const dashUrl = `${baseUrl}/aff.html?mail=${encodeURIComponent(cleanMail)}`;
        const shareUrl = `${baseUrl}/home.html?ref=${encodeURIComponent(refCode)}`;

        await sendClientMail(
            cleanMail,
            cleanName,
            `🤝 Votre Espace Affilié Pro-Agency est prêt !`,
            `Bonjour ${cleanName},\n\n` +
            `Votre espace partenaire Pro-Agency a bien été créé.\n\n` +
            `🔗 Votre lien d'affiliation à partager aux clients :\n${shareUrl}\n\n` +
            `📊 Lien direct vers votre tableau de bord (gardez-le précieusement) :\n${dashUrl}\n\n` +
            `Merci de votre partenariat,\nL'équipe Pro-Agency`
        );

        return res.status(201).json({
            code: 'ok',
            msg: 'Espace affilié créé avec succès !',
            data: created
        });
    }

    // --- PARTIE 4 : SUPPRESSION COMPLÈTE DU COMPTE ---
    if (type === 'del') {
        const cleanUser = (user || '').trim();
        if (!cleanUser || !pass) {
            return res.status(400).json({ code: 'err', msg: 'Mot de passe requis pour supprimer le compte.' });
        }

        // 1. Vérifier que le compte existe et que le mot de passe est exact
        const { data: item } = await db
            .from('users')
            .select('*')
            .ilike('name', cleanUser)
            .maybeSingle();

        if (!item) {
            return res.status(404).json({ code: 'err', msg: 'Compte introuvable.' });
        }

        if (item.pass !== pass) {
            return res.status(400).json({ code: 'err', msg: 'Mot de passe incorrect.' });
        }

        // 2. Sécurité : empêcher la suppression s'il reste des commandes en cours
        const { data: activeOrders } = await db
            .from('orders')
            .select('id, stat')
            .ilike('vend', cleanUser)
            .not('stat', 'in', '("Service terminé","Service rejeté","Paiement rejeté")');

        if (activeOrders && activeOrders.length > 0) {
            return res.status(400).json({
                code: 'err',
                msg: 'Impossible de supprimer votre compte tant que vous avez des commandes en cours.'
            });
        }

        // 3. Supprimer toutes les données associées dans Supabase (gigs, profil, avis, utilisateur)
        await Promise.all([
            db.from('gigs').delete().ilike('user', cleanUser),
            db.from('profiles').delete().ilike('user', cleanUser),
            db.from('rates').delete().ilike('vend', cleanUser)
        ]);

        const { error: delErr } = await db
            .from('users')
            .delete()
            .eq('id', item.id);

        if (delErr) {
            return res.status(500).json({ code: 'err', msg: 'Erreur suppression compte : ' + delErr.message });
        }

        return res.status(200).json({
            code: 'ok',
            msg: 'Votre compte, votre profil et toutes vos offres ont été supprimés définitivement.'
        });
    }

    return res.status(400).json({ code: 'err', msg: 'Action invalide' });
}