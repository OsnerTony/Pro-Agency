export default async function handler(req, res) {
    if (req.method !== 'POST') {
        return res.status(405).json({ code: 'err', msg: 'Méthode non autorisée' });
    }

    const { type, user, pass, name, mail, phone, list } = req.body;

    // --- PARTIE 1 : CONNEXION ---
    if (type === 'log') {
        if (!user || !pass) {
            return res.status(400).json({ code: 'err', msg: 'Champs vides' });
        }

        const data = list || [];
        // Recherche du compte par nom, email ou téléphone
        const item = data.find(f => f.name === user || f.mail === user || f.phone === user);

        if (!item) {
            return res.status(400).json({ code: 'err', msg: 'Compte introuvable (inscrivez-vous d\'abord)' });
        }

        if (item.pass !== pass) {
            return res.status(400).json({ code: 'err', msg: 'Mot de passe incorrect' });
        }

        // Renvoie le vrai nom (item.name) même si la connexion s'est faite par email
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

        return res.status(201).json({ 
            code: 'ok', 
            msg: 'Freelancer enregistré avec succès', 
            data: { name: name, mail: mail } 
        });
    }

    return res.status(400).json({ code: 'err', msg: 'Action invalide' });
}