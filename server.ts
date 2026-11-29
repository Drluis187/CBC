import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const SOLUTION_ID = 'gmp_mcp_codeassist_v1_aistudio';

function getMapsApiKey(): string {
  return (
    process.env.VITE_GOOGLE_MAPS_API_KEY ||
    process.env.GOOGLE_MAPS_API_KEY ||
    ''
  ).trim();
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/maps-config', (_req, res) => {
    const apiKey = getMapsApiKey();
    res.json({ apiKey });
  });

  // Server-side proxy for Google Maps Weather API (avoids browser CORS issues)
  app.get('/api/weather', async (req, res) => {
    const apiKey = getMapsApiKey();
    if (!apiKey) {
      res.status(503).json({ error: 'GOOGLE_MAPS_API_KEY_MISSING' });
      return;
    }

    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      res.status(400).json({ error: 'Coordenadas inválidas' });
      return;
    }

    try {
      const url = new URL('https://weather.googleapis.com/v1/currentConditions:lookup');
      url.searchParams.set('key', apiKey);
      url.searchParams.set('location.latitude', String(lat));
      url.searchParams.set('location.longitude', String(lng));
      url.searchParams.set('unitsSystem', 'METRIC');

      const response = await fetch(url.toString(), {
        method: 'GET',
        headers: {
          'X-Goog-Maps-Solution-ID': SOLUTION_ID,
        },
      });

      const text = await response.text();
      let payload: Record<string, unknown> = {};
      try {
        payload = text ? (JSON.parse(text) as Record<string, unknown>) : {};
      } catch {
        payload = { raw: text };
      }

      if (!response.ok) {
        res.status(response.status).json(payload);
        return;
      }

      res.json(payload);
    } catch (err) {
      res.status(502).json({
        error: 'WEATHER_FETCH_FAILED',
        message: err instanceof Error ? err.message : 'Error al consultar Weather API',
      });
    }
  });

  // Server-side fallback proxy for Google Maps Elevation API along path
  app.post('/api/elevation', async (req, res) => {
    const apiKey = getMapsApiKey();
    if (!apiKey) {
      res.status(503).json({ error: 'GOOGLE_MAPS_API_KEY_MISSING' });
      return;
    }

    const body = req.body as { path?: Array<{ lat: number; lng: number }>; samples?: number };
    const points = Array.isArray(body?.path) ? body.path : [];
    const samples = Math.min(Math.max(Number(body?.samples) || 64, 2), 256);

    if (points.length < 2) {
      res.status(400).json({ error: 'Se requieren al menos 2 coordenadas para calcular elevación' });
      return;
    }

    // Downsample vertices if > 300 to stay well within URL length & 512 limit
    const step = Math.max(1, Math.ceil(points.length / 200));
    const sampledVertices = points.filter((_, idx) => idx % step === 0 || idx === points.length - 1);
    const pathParam = sampledVertices
      .map((p) => `${Number(p.lat).toFixed(6)},${Number(p.lng).toFixed(6)}`)
      .join('|');

    try {
      const params = new URLSearchParams({
        path: pathParam,
        samples: String(samples),
        key: apiKey,
        solution_id: SOLUTION_ID,
      });

      const url = `https://maps.googleapis.com/maps/api/elevation/json?${params.toString()}`;
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          'X-Goog-Maps-Solution-ID': SOLUTION_ID,
        },
      });

      const payload = (await response.json()) as { status?: string; error_message?: string };
      if (!response.ok) {
        res.status(response.status).json(payload);
        return;
      }
      if (payload.status === 'OVER_DAILY_LIMIT' || payload.status === 'OVER_QUERY_LIMIT') {
        res.status(429).json({ error: { status: 'RESOURCE_EXHAUSTED', message: payload.error_message || payload.status } });
        return;
      }
      res.json(payload);
    } catch (err) {
      res.status(502).json({
        error: 'ELEVATION_FETCH_FAILED',
        message: err instanceof Error ? err.message : 'Error al consultar Elevation API',
      });
    }
  });

  // Server-side Geocoding REST proxy for reverse geocoding clicked coordinates
  app.get('/api/geocode', async (req, res) => {
    const apiKey = getMapsApiKey();
    if (!apiKey) {
      res.status(503).json({ error: 'GOOGLE_MAPS_API_KEY_MISSING' });
      return;
    }

    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      res.status(400).json({ error: 'Coordenadas inválidas' });
      return;
    }

    try {
      const params = new URLSearchParams({
        latlng: `${lat},${lng}`,
        language: 'es',
        key: apiKey,
        solution_id: SOLUTION_ID,
      });
      const response = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?${params.toString()}`);
      const payload = (await response.json()) as { status?: string; results?: Array<{ formatted_address?: string }> };
      if (payload.status === 'OVER_DAILY_LIMIT' || payload.status === 'OVER_QUERY_LIMIT') {
        res.status(429).json({ error: { status: 'RESOURCE_EXHAUSTED' } });
        return;
      }
      res.json({
        address: payload.results?.[0]?.formatted_address || `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
        status: payload.status,
      });
    } catch {
      res.json({ address: `${lat.toFixed(5)}, ${lng.toFixed(5)}`, status: 'FALLBACK' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CALORIES BURNED COUNTER server listening on http://localhost:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
