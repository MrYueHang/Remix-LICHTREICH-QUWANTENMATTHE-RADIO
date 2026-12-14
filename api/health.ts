// Vercel-Funktion für /api/health (Herzschlag des Senders).
import express from 'express';
import { registerApiRoutes } from './_radio.js';

const app = express();
app.use(express.json({ limit: '4mb' }));
registerApiRoutes(app);

export default app;
