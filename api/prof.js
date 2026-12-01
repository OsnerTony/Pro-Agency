// Stockage temporaire en mémoire RAM pour les profils
const list = {};

export default async function handler(req, res) {
    // On accepte le POST pour sauvegarder et le GET pour charger
    if (req.method === 'POST') {
        const { user, job, bio, info, pic } = req.body;

        if (!user) {
            return res.status(400).json({ code: 'err', msg: 'Utilisateur manquant' });
        }

        // Sauvegarde ou mise à jour du profil du freelance en mémoire
        list[user] = { job, bio, info, pic };

        return res.status(200).json({ 
            code: 'ok', 
            msg: 'Profil enregistré avec succès dans l\'API !' 
        });
    }

    if (req.method === 'GET') {
        const { user } = req.query;
        const data = list[user] || { job: '', bio: '', info: '', pic: '' };
        
        return res.status(200).json({ code: 'ok', data: data });
    }

    return res.status(405).json({ code: 'err', msg: 'Méthode non autorisée' });
}