import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env';
import { query } from './config/db';
import authRoutes from './routes/auth';
import snapshotRoutes from './routes/snapshot';
import workerRoutes from './routes/worker';
import supervisorRoutes from './routes/supervisor';
import qcRoutes from './routes/qc';
import inventoryRoutes from './routes/inventory';
import operationsRoutes from './routes/operations';
import adminRoutes from './routes/admin';

const app = express();

app.use(helmet());
app.use(
  cors({
    origin: env.corsOrigin.split(',').map((s) => s.trim()),
    credentials: true,
  })
);
app.use(express.json({ limit: '1mb' }));

// Health check endpoint (required for Render / Railway / uptime probes)
app.get('/health', async (_req, res) => {
  try {
    await query('SELECT 1');
    res.json({ status: 'ok', service: 'factoryos-backend', database: 'connected' });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown database error';
    console.error('[health] Database ping failed:', message);
    res.status(503).json({
      status: 'degraded',
      service: 'factoryos-backend',
      database: 'disconnected',
      reason: message,
    });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/dashboard', snapshotRoutes);
app.use('/api/worker', workerRoutes);
app.use('/api/supervisor', supervisorRoutes);
app.use('/api/qc', qcRoutes);
app.use('/api/inventory', inventoryRoutes);
app.use('/api/operations', operationsRoutes);
app.use('/api/admin', adminRoutes);

app.use((_req, res) => {
  res.status(404).json({ error: 'Route not found.' });
});

// Global error handler (prevents malformed JSON or unexpected errors from crashing/leaking HTML)
app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('[FactoryOS] Unhandled API error:', err.message);
  if ('status' in err && typeof (err as { status?: unknown }).status === 'number') {
    const status = (err as { status: number }).status;
    res.status(status).json({ error: err.message || 'Bad request.' });
    return;
  }
  res.status(500).json({ error: 'Internal server error.' });
});

app.listen(env.port, () => {
  console.log(`[FactoryOS] Backend API listening on port ${env.port}`);
});
