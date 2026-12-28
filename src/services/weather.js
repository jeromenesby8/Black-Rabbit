// ------------------------------------------------------------
// weather.js — météo gratuite via Open-Meteo (aucune clé API nécessaire)
// ------------------------------------------------------------

const WMO = {
  0: '☀️ Ciel dégagé', 1: '🌤️ Plutôt dégagé', 2: '⛅ Partiellement nuageux', 3: '☁️ Couvert',
  45: '🌫️ Brouillard', 48: '🌫️ Brouillard givrant',
  51: '🌦️ Bruine légère', 53: '🌦️ Bruine', 55: '🌦️ Bruine forte',
  61: '🌧️ Pluie légère', 63: '🌧️ Pluie', 65: '🌧️ Forte pluie',
  80: '🌦️ Averses légères', 81: '🌧️ Averses', 82: '⛈️ Fortes averses',
  95: '⛈️ Orage', 96: '⛈️ Orage avec grêle', 99: '⛈️ Orage violent avec grêle',
};

async function getJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/** Retourne un texte prêt à envoyer, ou null si la ville est introuvable. */
export async function getWeather(city, fetchJson = getJson) {
  const geo = await fetchJson(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=fr`,
  );
  const place = geo?.results?.[0];
  if (!place) return null;

  const w = await fetchJson(
    `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}` +
      `&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code&timezone=auto`,
  );
  const c = w.current;
  const label = WMO[c.weather_code] ?? '🌡️ Conditions variables';
  return (
    `🌍 *Météo — ${place.name}${place.country ? ', ' + place.country : ''}*\n\n` +
    `${label}\n🌡️ ${c.temperature_2m} °C\n💧 Humidité : ${c.relative_humidity_2m} %\n💨 Vent : ${c.wind_speed_10m} km/h`
  );
}
