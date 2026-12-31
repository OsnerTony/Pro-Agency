import dns from 'node:dns';

import crypto from 'node:crypto';

import { createClient } from '@supabase/supabase-js';

dns.setDefaultResultOrder('ipv4first');

export const db = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_KEY
);

// Envoie une notification instantanée sur ton Gmail Admin (Pro-Agency)
export async function sendAlert(subject, text) {
    const key = process.env.MAIL_KEY;
    const to = process.env.ADMIN_MAIL;
    if (!key || !to) return;

    try {
        await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${key}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                from: 'Pro-Agency <onboarding@resend.dev>',
                to: [to],
                subject: subject,
                text: text
            })
        });
    } catch (err) {
        console.error('Erreur notification Gmail:', err.message);
    }
}

// Envoie un reçu par e-mail au client via Brevo
export async function sendClientMail(to, toName, subject, text) {
    return;
    const apiKey = process.env.BREVO_API_KEY;
    const senderMail = process.env.ADMIN_MAIL;

    if (!apiKey || !senderMail || !to || !to.includes('@')) return;

    try {
        const res = await fetch('https://api.brevo.com/v3/smtp/email', {
            method: 'POST',
            headers: {
                'api-key': apiKey,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                sender: {
                    name: 'Pro-Agency',
                    email: senderMail
                },
                to: [{ email: to.trim(), name: toName || 'Client' }],
                subject: subject,
                textContent: text
            }),
            signal: AbortSignal.timeout(25000)
        });

        const data = await res.json();
        console.log('📩 Réponse Brevo :', res.status, data);
    } catch (err) {
        console.error('⚠️ Timeout ou erreur réseau Brevo :', err.message);
    }
}

// Génère une clé secrète unique pour sécuriser le lien client
export function makeKey(ordId) {
    const sec = process.env.SUPABASE_KEY || process.env.ADMIN_PASS || 'proa-sec';
    return crypto.createHmac('sha256', sec).update(String(ordId)).digest('hex').slice(0, 12);
}