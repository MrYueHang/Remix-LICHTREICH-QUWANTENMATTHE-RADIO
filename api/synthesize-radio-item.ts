// Vercel-Funktion für /api/synthesize-radio-item (vorher nur im lokalen Express-Server vorhanden,
// darum lieferte der Sender online eine 404-Seite statt JSON).
import express from 'express';
import { registerApiRoutes } from './_radio.js';

const app = express();
app.use(express.json({ limit: '4mb' }));
registerApiRoutes(app);

export default app;
