# FAKEO — Instrucciones de deploy

Juego diario de noticias reales vs inventadas. Stack 100% gratis.

---

## Paso 1 — Conseguir la Gemini API Key (gratis)

1. Ve a https://aistudio.google.com
2. Inicia sesión con tu cuenta de Google
3. Haz clic en **"Get API Key"** → **"Create API key"**
4. Copia la key (empieza por `AIza...`)
5. Guárdala, la necesitarás en el Paso 3

---

## Paso 2 — Subir el código a GitHub

1. Ve a https://github.com y crea una cuenta (si no tienes)
2. Haz clic en **"New repository"**
   - Nombre: `fakeo`
   - Visibilidad: **Private** (para que tu API key no quede expuesta)
   - Haz clic en **"Create repository"**
3. Sube los archivos. Si tienes Git instalado:
   ```bash
   cd fakeo/
   git init
   git add .
   git commit -m "FAKEO inicial"
   git remote add origin https://github.com/TU_USUARIO/fakeo.git
   git push -u origin main
   ```
   Si no tienes Git: usa el botón **"uploading an existing file"** en GitHub y arrastra todos los archivos.

---

## Paso 3 — Deploy en Render.com (gratis)

1. Ve a https://render.com y crea una cuenta
2. Haz clic en **"New +"** → **"Web Service"**
3. Conecta tu cuenta de GitHub y selecciona el repositorio `fakeo`
4. Configura el servicio:
   - **Name:** fakeo
   - **Runtime:** Node
   - **Build Command:** `npm install`
   - **Start Command:** `node server.js`
   - **Instance Type:** Free
5. Añade las variables de entorno (sección **"Environment"**):
   ```
   GEMINI_API_KEY = AIza... (tu key del Paso 1)
   ADMIN_TOKEN    = cualquier_texto_secreto_largo_123
   ```
6. Haz clic en **"Create Web Service"**
7. Render tardará ~2 minutos en arrancar. Tu app estará en:
   `https://fakeo.onrender.com` (o similar)

---

## Paso 4 — Verificar que funciona

Abre en el navegador:
```
https://fakeo.onrender.com/api/status
```
Deberías ver algo como:
```json
{"ok": true, "today": "2026-06-02", "gameReady": true, "edition": 518}
```

Si `gameReady` es `false`, espera 1 minuto — el servidor está generando el juego.

---

## Cómo funciona automáticamente

- **Cada día a las 00:05 UTC** el servidor llama a Gemini, genera las noticias y las guarda
- **Todos los jugadores** ese día ven las mismas noticias
- **Si el servidor se reinicia** y no hay juego del día, genera uno automáticamente al arrancar
- **Forzar regeneración manual** (por si algo falla):
  ```
  https://fakeo.onrender.com/api/admin/generate?token=TU_ADMIN_TOKEN
  ```

---

## Opcional — Google Custom Search (para noticias más actuales)

Sin esta API, Gemini usa su conocimiento propio para las noticias reales.
Con ella, el servidor primero busca noticias reales del día en Google y se las pasa a Gemini.

1. Ve a https://developers.google.com/custom-search/v1/overview
2. Crea un proyecto y activa la Custom Search API
3. Crea un Custom Search Engine en https://cse.google.com
   - En "Sites to search" pon: `*.com` (busca en toda la web)
   - Activa "Search the entire web"
4. Copia el **Search Engine ID** (CX)
5. Añade en Render:
   ```
   GOOGLE_SEARCH_API_KEY = tu_key
   GOOGLE_SEARCH_CX      = tu_search_engine_id
   ```

---

## Nota sobre el plan gratuito de Render

El plan gratuito de Render "duerme" el servidor si no hay visitas en 15 minutos.
Esto puede causar que el cron job no se ejecute a medianoche si no hay nadie.

**Solución fácil:** Usa https://cron-job.org (gratis) para hacer una petición a
`https://fakeo.onrender.com/api/status` cada hora. Así el servidor nunca duerme.

---

## Estructura del proyecto

```
fakeo/
├── server.js        ← Servidor Express + cron job
├── generate.js      ← Genera el juego con Gemini
├── package.json
├── .env.example     ← Copia como .env para desarrollo local
├── .gitignore
├── data/            ← Juegos guardados (se crea automáticamente)
│   ├── today.json
│   └── 2026-06-02.json
└── public/
    └── index.html   ← El juego (HTML estático)
```
