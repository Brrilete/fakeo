// server.js — Servidor principal de FAKEO
// Sirve el juego, la API del día y ejecuta el cron job automático
require('dotenv').config();

const express = require('express');
const cron    = require('node-cron');
const fs      = require('fs');
const path    = require('path');
const { execSync } = require('child_process');

const app  = express();
const PORT = process.env.PORT || 3000;

// ── MIDDLEWARE ────────────────────────────────────────────────────────────────
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.json());

// ── HELPERS ───────────────────────────────────────────────────────────────────
function getTodayKey() {
  const d = new Date();
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,'0')}-${String(d.getUTCDate()).padStart(2,'0')}`;
}

function getTodayGame() {
  const todayKey  = getTodayKey();
  const todayFile = path.join(__dirname, 'data', `${todayKey}.json`);

  if (fs.existsSync(todayFile)) {
    return JSON.parse(fs.readFileSync(todayFile, 'utf8'));
  }

  // Fallback: today.json
  const fallback = path.join(__dirname, 'data', 'today.json');
  if (fs.existsSync(fallback)) {
    const data = JSON.parse(fs.readFileSync(fallback, 'utf8'));
    if (data.date === todayKey) return data;
  }

  return null;
}

// ── API ───────────────────────────────────────────────────────────────────────

// GET /api/today — devuelve el juego del día (SIN revelar isFake)
app.get('/api/today', (req, res) => {
  const data = getTodayGame();

  if (!data) {
    return res.status(404).json({ error: 'Juego no disponible aún. Vuelve pronto.' });
  }

  // Ocultar isFake para que el cliente no pueda hacer trampa
  const safe = {
    date:    data.date,
    edition: data.edition,
    mode:    data.game.mode,
    instructions: data.game.instructions,
    fakeCount:    data.game.fakeCount,
    imageKeyword: data.game.imageKeyword,
    imageCaption: data.game.imageCaption,
    news: data.game.news.map(n => ({
      id:       n.id,
      headline: n.headline,
      source:   n.source
      // isFake NO se envía al cliente
    }))
  };

  res.json(safe);
});

// POST /api/submit — el jugador envía su respuesta, el servidor comprueba
app.post('/api/submit', (req, res) => {
  const { selectedIds } = req.body;
  if (!Array.isArray(selectedIds)) {
    return res.status(400).json({ error: 'selectedIds debe ser un array' });
  }

  const data = getTodayGame();
  if (!data) return res.status(404).json({ error: 'Juego no encontrado' });

  const fakeIds = data.game.news.filter(n => n.isFake).map(n => n.id);
  const selected = new Set(selectedIds);
  const fakeSet  = new Set(fakeIds);

  let correct = 0, wrong = 0;
  data.game.news.forEach(n => {
    if (n.isFake === selected.has(n.id)) correct++;
    else wrong++;
  });

  const perfect = correct === 3;

  res.json({
    perfect,
    correct,
    wrong,
    fakeIds,
    explanation: data.game.explanation,
    // Ahora sí revelamos cuáles son fake
    news: data.game.news.map(n => ({
      id:      n.id,
      isFake:  n.isFake,
      url:     n.isFake ? null : (n.url || null)
    }))
  });
});

// GET /api/admin/generate — forzar generación manual (protegido por token)
app.get('/api/admin/generate', async (req, res) => {
  const token = req.query.token;
  if (token !== process.env.ADMIN_TOKEN) {
    return res.status(401).json({ error: 'No autorizado' });
  }

  try {
    console.log('🔧 Generación manual solicitada...');
    execSync('node generate.js --force', {
      cwd: __dirname,
      timeout: 60000,
      stdio: 'inherit'
    });
    res.json({ ok: true, message: 'Juego generado correctamente' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/status — estado del servidor
app.get('/api/status', (req, res) => {
  const data = getTodayGame();
  res.json({
    ok: true,
    today: getTodayKey(),
    gameReady: !!data,
    edition: data?.edition || null
  });
});

// ── CRON JOB — cada día a las 00:05 UTC ─────────────────────────────────────
cron.schedule('5 0 * * *', () => {
  console.log('\n⏰ Cron: Generando nueva edición...');
  try {
    execSync('node generate.js', {
      cwd: __dirname,
      timeout: 60000,
      stdio: 'inherit'
    });
    console.log('✅ Nueva edición generada por cron');
  } catch (err) {
    console.error('❌ Error en cron:', err.message);
  }
}, { timezone: 'UTC' });

// ── ARRANQUE ──────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`\n🗞️  FAKEO server corriendo en puerto ${PORT}`);
  console.log(`   http://localhost:${PORT}`);

  // Generar juego si no existe el de hoy
  const todayGame = getTodayGame();
  if (!todayGame) {
    console.log('\n⚡ No hay juego para hoy — generando automáticamente...');
    try {
      execSync('node generate.js', {
        cwd: __dirname,
        timeout: 60000,
        stdio: 'inherit'
      });
    } catch (err) {
      console.error('❌ Error generando juego inicial:', err.message);
    }
  } else {
    console.log(`✅ Juego de hoy listo: Edición #${todayGame.edition}`);
  }
});
