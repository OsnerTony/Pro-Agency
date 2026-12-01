// Stockage temporaire en mémoire RAM pour tous les Gigs du site
const list = [
    { id: "g1", user: "Alice", titl: "Création de logo moderne", desc: "Identité visuelle complète avec fichiers sources.", pric: 4500, job: "Graphiste" },
    { id: "g2", user: "Bob", titl: "Développement de site web vitrine", desc: "Site web responsive et optimisé pour les moteurs de recherche.", pric: 15000, job: "Développeur" }
];

export default async function handler(req, res) {
    // POST : Un freelance ajoute un service depuis son dashboard
    if (req.method === 'POST') {
        const { user, titl, desc, pric, job, tags, pic } = req.body;

        if (!user || !titl || !pric) {
            return res.status(400).json({ code: 'err', msg: 'Champs manquants' });
        }

        const item = {
            id: "g" + Math.floor(Math.random() * 1000),
            user,
            titl,
            desc,
            pric: parseInt(pric),
            job: job || "Freelancer",
            tags: tags || "",
            pic: pic || ""
        };

      list.push(item);
        return res.status(201).json({ code: 'ok', msg: 'Service ajouté au catalogue backend !', data: item });
    }

     // --- METHOD GET : MOTEUR DE RECHERCHE BACKEND ---
    if (req.method === 'GET') {
        // On récupère le mot tapé par le client depuis l'URL (ex: /api/gigs?search=logo)
        const val = req.query.search ? req.query.search.toLowerCase().trim() : '';

        // Si la barre de recherche est vide, le backend renvoie tout
        if (!val) {
            return res.status(200).json({ code: 'ok', data: list });
        }

        // L'ALGORITHME DE FILTRAGE EST MAINTENANT ICI SUR LE SERVEUR :
        const filt = list.filter(item => {
            const titlMatch = item.titl.toLowerCase().includes(val);
            const userMatch = item.user.toLowerCase().includes(val);
            const jobMatch = item.job && item.job.toLowerCase().includes(val);
            const tagsMatch = item.tags && item.tags.toLowerCase().includes(val);

            // Gestion automatique des synonymes/catégories
            let catMatch = false;
            if ((val === 'logo' || val === 'flyers' || val === 'design') && item.tags && item.tags.includes('graphique')) {
                catMatch = true;
            }
            if ((val === 'site' || val === 'code' || val === 'app') && item.tags && item.tags.includes('web')) {
                catMatch = true;
            }

            return titlMatch || userMatch || jobMatch || tagsMatch || catMatch;
        });

        return res.status(200).json({ code: 'ok', data: filt });
    }

    return res.status(405).json({ code: 'err', msg: 'Méthode non autorisée' });

    // PUT : Modifier un service existant
    if (req.method === 'PUT') {
        const { id, titl, desc, pric, tags, pic } = req.body;
        if (!id || !titl || !pric) {
            return res.status(400).json({ code: 'err', msg: 'Données manquantes' });
        }
        return res.status(200).json({
            code: 'ok',
            msg: 'Service mis à jour avec succès !',
            data: { id, titl, desc, pric: parseInt(pric), tags, pic }
        });
    }

    // DELETE : Supprimer un service
    if (req.method === 'DELETE') {
        const { id } = req.query;
        if (!id) {
            return res.status(400).json({ code: 'err', msg: 'ID du service manquant' });
        }
        return res.status(200).json({
            code: 'ok',
            msg: 'Service supprimé avec succès !'
        });
    }

}



    