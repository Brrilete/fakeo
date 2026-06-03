// generate.js — Busca noticias reales y genera el juego del día con OpenRouter
// Se ejecuta solo (cron) o manualmente con: node generate.js
require('dotenv').config({ path: require('path').join(__dirname, '.env') });

const fetch = require('node-fetch');
const fs    = require('fs');
const path  = require('path');

const OPENROUTER_KEY = process.env.OPENROUTER_API_KEY;
const GOOGLE_KEY     = process.env.GOOGLE_SEARCH_API_KEY;
const GOOGLE_CX      = process.env.GOOGLE_SEARCH_CX;

// ── FECHA ─────────────────────────────────────────────────────────────────────
function getTodayKey() {
  const d = new Date();
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,'0')}-${String(d.getUTCDate()).padStart(2,'0')}`;
}

function getEdition(key) {
  return Math.floor((new Date(key+'T12:00:00Z') - new Date('2025-01-01T00:00:00Z')) / 86400000) + 1;
}

// ── BUSCAR NOTICIAS CON GOOGLE ────────────────────────────────────────────────
async function searchNews() {
  if (!GOOGLE_KEY || !GOOGLE_CX) {
    console.log('⚠️  Sin Google Search API — OpenRouter usará su propio conocimiento');
    return null;
  }
  const queries = [
    'weird funny strange news today',
    'record guinness bizarre 2026',
    'animal escape unusual news today',
    'noticias curiosas insólitas hoy'
  ];
  const query = queries[Math.floor(Math.random() * queries.length)];
  const url = `https://www.googleapis.com/customsearch/v1?key=${GOOGLE_KEY}&cx=${GOOGLE_CX}&q=${encodeURIComponent(query)}&dateRestrict=d2&num=5`;
  try {
    const res  = await fetch(url);
    const data = await res.json();
    if (!data.items) return null;
    return data.items.map(item => ({ title: item.title, snippet: item.snippet, source: item.displayLink }));
  } catch (err) {
    console.error('Error buscando noticias:', err.message);
    return null;
  }
}

// ── GENERAR JUEGO CON OPENROUTER ──────────────────────────────────────────────
async function generateGame(newsContext) {
  if (!OPENROUTER_KEY) throw new Error('OPENROUTER_API_KEY no configurada');

  const today = new Date().toLocaleDateString('es-ES', {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC'
  });

  let contextBlock = '';
  if (newsContext && newsContext.length > 0) {
    contextBlock = '\n\nNoticias reales encontradas hoy en Google (úsalas como inspiración):\n' +
      newsContext.map((n, i) => `${i+1}. "${n.title}" — ${n.source}\n   ${n.snippet}`).join('\n');
  }

  const prompt = `Eres el motor de "FAKEO", un juego diario de noticias estilo Wordle.
Hoy es ${today}.${contextBlock}

Tu tarea:
1. Crea exactamente 3 noticias para el juego: mezcla de reales e inventadas.
2. Las noticias REALES deben ser curiosas, sorprendentes o insólitas (récords, animales, ciencia rara, sucesos extraños). Nada de política seria.
3. Las noticias FALSAS deben ser muy creíbles, mismo tono y estilo que las reales. Difíciles de detectar.
4. Varía el número de fakes: elige aleatoriamente entre 0 fakes (todas reales), 1 fake, o 2 fakes.
5. Elige una keyword en inglés para buscar una imagen en Unsplash que represente la noticia más llamativa.
6. IMPORTANTE: Para cada noticia REAL incluye una URL real y verificable del artículo original. Para las FALSAS pon url: null.

Responde ÚNICAMENTE con JSON puro, sin markdown, sin bloques de código, solo el objeto JSON:

{
  "mode": "2 reales · 1 inventada",
  "instructions": "Una de estas noticias de hoy es completamente inventada. ¿Cuál?",
  "fakeCount": 1,
  "imageKeyword": "chainsaw balance guinness record",
  "imageCaption": "Récord mundial · Idaho, EEUU",
  "news": [
    {"id": "A", "headline": "Titular en español", "source": "Reuters", "url": "https://www.reuters.com/article/...", "isFake": false},
    {"id": "B", "headline": "Titular en español", "source": "BBC News", "url": null, "isFake": true},
    {"id": "C", "headline": "Titular en español", "source": "El País", "url": "https://elpais.com/...", "isFake": false}
  ],
  "explanation": "Explicación de 2-3 frases: contexto de las reales y por qué la(s) falsa(s) lo son."
}`;

  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${OPENROUTER_KEY}`,
      'HTTP-Referer': 'https://fakeo.onrender.com',
      'X-Title': 'FAKEO'
    },
    body: JSON.stringify({
      model: 'openrouter/free',
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.9,
      max_tokens: 1024
    })
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`OpenRouter API error ${res.status}: ${err}`);
  }

  const data = await res.json();
  const text = data.choices?.[0]?.message?.content;
  if (!text) throw new Error('Respuesta vacía de OpenRouter');

  const match = text.match(/\{[\s\S]*\}/);
  if (!match) throw new Error(`JSON no encontrado. Respuesta: ${text.slice(0, 200)}`);

  return JSON.parse(match[0]);
}

// ── GUARDAR ───────────────────────────────────────────────────────────────────
function saveGame(game, todayKey) {
  const dataDir = path.join(__dirname, 'data');
  if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir);

  const payload = {
    date: todayKey,
    edition: getEdition(todayKey),
    generatedAt: new Date().toISOString(),
    game
  };

  fs.writeFileSync(path.join(dataDir, `${todayKey}.json`), JSON.stringify(payload, null, 2));
  fs.writeFileSync(path.join(dataDir, 'today.json'),       JSON.stringify(payload, null, 2));

  console.log(`✅ Juego guardado: ${todayKey} (Edición #${payload.edition})`);
  console.log(`   Modo: ${game.mode}`);
  console.log(`   Fakes: ${game.fakeCount}`);
  return payload;
}

// ── MAIN ──────────────────────────────────────────────────────────────────────
async function generate() {
  const todayKey = getTodayKey();
  console.log(`\n🗞️  FAKEO — Generando edición para ${todayKey}...`);

  const todayFile = path.join(__dirname, 'data', `${todayKey}.json`);
  if (fs.existsSync(todayFile) && !process.argv.includes('--force')) {
    console.log('⏭️  Ya existe la edición de hoy. Usa --force para regenerar.');
    return;
  }

  console.log('🔍 Buscando noticias reales...');
  const newsContext = await searchNews();
  if (newsContext) console.log(`   Encontradas ${newsContext.length} noticias de contexto`);

  console.log('🤖 Generando juego con OpenRouter (Llama 3.3 70B)...');
  const game = await generateGame(newsContext);

  saveGame(game, todayKey);

  console.log('\n📰 Noticias generadas:');
  game.news.forEach(n => {
    console.log(`   ${n.id}. [${n.isFake ? '❌ FAKE' : '✅ REAL'}] ${n.headline}`);
  });
}

generate().catch(err => {
  console.error('❌ Error generando juego:', err.message);
  process.exit(1);
});
