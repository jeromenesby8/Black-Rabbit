// ------------------------------------------------------------
// core/ai.js — résolution de problèmes (maths, société, culture générale…)
// Utilise l'API gratuite Google Gemini (Google AI Studio).
// Clé sur https://aistudio.google.com/apikey
// Partagé par les plateformes (WhatsApp, Telegram).
// ------------------------------------------------------------
const SYSTEM_PROMPT = `Tu es Black Rabbit, un assistant qui aide à résoudre des problèmes : mathématiques (calculs, équations, géométrie, statistiques...), questions sociales ou de société, culture générale, logique, etc.
Réponds toujours en français, de façon claire et structurée : montre le raisonnement étape par étape quand c'est utile (surtout en maths), puis donne la réponse finale en gras.
Reste concis (moins de 300 mots), sauf si la question demande clairement un développement plus long.
Si la question est ambiguë, dis-le et propose l'interprétation la plus probable plutôt que de refuser.`;

/**
 * Pose une question à l'IA et renvoie une réponse texte prête à envoyer.
 * Ne lève jamais d'erreur : renvoie un message d'erreur lisible à la place.
 */
export async function solve(question, config) {
  const apiKey = config?.ai?.apiKey;
  if (!question || !question.trim()) {
    return `🤔 Écrivez votre question après la commande. Exemple :\n${config?.prefix ?? '•'}resoudre combien font 15% de 340 ?`;
  }
  if (!apiKey) {
    return "⚠️ Aucune clé IA configurée.\nAjoutez GEMINI_API_KEY dans le fichier .env (clé gratuite sur https://aistudio.google.com/apikey).";
  }
  const model = config?.ai?.model || 'gemini-2.0-flash';
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
          contents: [{ role: 'user', parts: [{ text: question.trim() }] }],
          generationConfig: { temperature: 0.4, maxOutputTokens: 900 },
        }),
      },
    );
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`HTTP ${res.status} ${errText.slice(0, 200)}`);
    }
    const data = await res.json();
    const answer = data.candidates?.[0]?.content?.parts?.map((p) => p.text).join('').trim();
    return answer || "🤔 Je n'ai pas trouvé de réponse claire. Essayez de reformuler votre question.";
  } catch (err) {
    return `⚠️ Le service IA n'a pas répondu (${err.message}). Réessayez dans un instant.`;
  }
}
