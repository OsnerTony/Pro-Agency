import { createClient } from '@supabase/supabase-js';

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