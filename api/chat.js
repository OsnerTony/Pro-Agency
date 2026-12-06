import { db } from './db.js';

export default async function handler(req, res) {
    // GET : Charger la discussion d'une commande (?id=ORD-...)
    if (req.method === 'GET') {
        const { id } = req.query;
        if (!id) {
            return res.status(400).json({ code: 'err', msg: 'ID commande manquant' });
        }

        const { data, error } = await db
            .from('chats')
            .select('*')
            .eq('ord_id', id)
            .order('created_at', { ascending: true });

        if (error) {
            return res.status(500).json({ code: 'err', msg: 'Erreur lecture messages' });
        }

        return res.status(200).json({
            code: 'ok',
            msgs: data || []
        });
    }

    // POST : Envoyer un nouveau message
    if (req.method === 'POST') {
        const { id, sender, text, role } = req.body;

        if (!id || !text) {
            return res.status(400).json({ code: 'err', msg: 'Message ou commande manquant' });
        }

        const item = {
            ord_id: id,
            sender: sender || 'Utilisateur',
            text: text.trim(),
            role: role || 'client',
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        };

        const { data, error } = await db
            .from('chats')
            .insert([item])
            .select()
            .single();

        if (error) {
            return res.status(500).json({ code: 'err', msg: 'Erreur Supabase : ' + error.message });
        }

        return res.status(201).json({
            code: 'ok',
            msg: data
        });
    }

    return res.status(405).json({ code: 'err', msg: 'Méthode non autorisée' });
}