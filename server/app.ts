import express from 'express';
import { createAuthRouter } from './auth.js';
import { bancoDaSessao } from './session.js';
import { conferirModulo } from './moduloLiberado.js';
import { createPesquisasRouter } from './pesquisas.js';
import { createContratosRouter } from './contratos.js';
import { createFaturamentosRouter } from './faturamentos.js';
import { createReajustesRouter } from './reajustes.js';

/**
 * App Express só com a API (/api/*). Usado pelo servidor local (server.ts), que põe o front-end por cima,
 * e pela função da Vercel (api/index.ts).
 */
export function createApp() {
  const app = express();
  app.use(express.json({ limit: '1mb' })); // reajuste em lote: uma linha por contrato

  app.use('/api', bancoDaSessao);
  app.use('/api', conferirModulo); // módulo liberado para a empresa e o usuário (BM-Master)
  app.use('/api', createAuthRouter());
  app.use('/api', createPesquisasRouter());
  app.use('/api', createContratosRouter());
  app.use('/api', createFaturamentosRouter());
  app.use('/api', createReajustesRouter());

  // API desconhecida: 404 em JSON em vez de cair no index.html
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Rota não encontrada' }));
  return app;
}
