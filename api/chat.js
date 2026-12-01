// Stockage temporaire en RAM (sera remplacé par la table "chats" de Supabase)
const chats = {};

export default async function handler(req, res) {
    // GET : Charger la discussion d'une commande (?id=ORD-...)
    if (req.method === 'GET') {
        const { id } = req.query;
        if (!id) {
            return res.status(400).json({ code: 'err', msg: 'ID commande manquant' });
        }

        return res.status(200).json({
            code: 'ok',
            msgs: chats[id] || []
        });
    }

    // POST : Envoyer un nouveau message
    if (req.method === 'POST') {
        const { id, sender, text, role } = req.body;

        if (!id || !text) {
            return res.status(400).json({ code: 'err', msg: 'Message ou commande manquant' });
        }

        if (!chats[id]) chats[id] = [];

        const msg = {
            sender: sender || 'Utilisateur',
            text: text.trim(),
            role: role || 'client',
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        };

        chats[id].push(msg);

        return res.status(201).json({
            code: 'ok',
            msg: msg
        });
    }

    return res.status(405).json({ code: 'err', msg: 'Méthode non autorisée' });
}