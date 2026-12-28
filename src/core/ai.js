// ------------------------------------------------------------
// core/ai.js — résolution de problèmes (maths, société, culture générale…)
// Utilise l'API gratuite Groq (compatible OpenAI). Clé sur console.groq.com
// ------------------------------------------------------------
const SYSTEM_PROMPT = `Tu es Black Rabbit, un assistant qui aide à résoudre des problèmes : mathématiques (calculs, équations, géométrie, statistiques...), questions sociales ou de société, culture générale, logique, etc.
Réponds toujours en français, de façon claire et structurée : montre le raisonnement étape par étape quand c'est utile (surtout en maths), puis donne la réponse finale en gras.
Reste concis (moins de 300 mots), sauf si la question demande clairement un développement plus long.
Si la question est ambiguë, dis-le et propose l'interprétation la plus probable plutôt que de refuser.`;

export async function solve(question, config) {
  const apiKey = config?.ai?.apiKey;
  if (!question || !question.trim()) {
    return `🤔 Écrivez votre question après la commande. Exemple :\n${config?.prefix ?? '•'}resoudre combien font 15% de 340 ?`;
  }
  if (!apiKey) {
    return "⚠️ Aucune clé IA configurée.\nAjoutez GROQ_API_KEY dans le fichier .env (clé gratuite sur https://console.groq.com/keys).";
  }
  try {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: config?.ai?.model || 'llama-3.3-70b-versatile',
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: question.trim() },
        ],
        temperature: 0.4,
        max_tokens: 900,
      }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`HTTP ${res.status} ${errText.slice(0, 200)}`);
    }
    const data = await res.json();
    const answer = data.choices?.[0]?.message?.content?.trim();
    return answer || "🤔 Je n'ai pas trouvé de réponse claire. Essayez de reformuler votre question.";
  } catch (err) {
    return `⚠️ Le service IA n'a pas répondu (${err.message}). Réessayez dans un instant.`;
  }
}
