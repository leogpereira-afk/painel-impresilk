import { mubiConfigurado } from './lib/mubi.js';
import { carregarCarteiraPcp } from './lib/carteira-pcp-comercial.mjs';

if (!mubiConfigurado() || !process.env.PAINEL_TOKEN) throw Error('Integração do PCP Comercial não configurada.');
try {
  await carregarCarteiraPcp({ token: process.env.PAINEL_TOKEN, url: process.env.PAINEL_CACHE_URL || undefined });
  console.log('Carteira do PCP Comercial atualizada.');
} catch {
  // Os erros de transporte podem incluir a URL privada do ERP.
  console.error('Não foi possível confirmar a atualização da carteira do PCP Comercial.');
  process.exitCode = 1;
}
