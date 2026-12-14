import test from 'node:test';
import assert from 'node:assert/strict';
import { quadrosPerfilEmpresa } from './marketing-dados-google.js';
import { quadrosInstagram } from './marketing-dados-meta.js';
import { quadrosPinterest } from './marketing-dados-social.js';

const contexto = { hoje: '2026-04-16' };
const quadro = (montar, dados, id) => montar({ estado: 'ok', dados }, contexto).find((q) => q.id === id);
const perfil = (p) => quadro(quadrosPerfilEmpresa, { dias: [{ data: '2026-04-08' }], ...p }, 'perfil-desempenho');
const seguidores = (q) => q.topo.flatMap((b) => b.itens || []).find((n) => n.id === 'seguidores');
const secao = (q, id) => q.secoes.find((s) => s.id === id);

test('Google separa o histórico do contador legado e não trata o cache anterior como leitura atual', () => {
  const q = perfil({ seguidores: 13, seguidores_estado: 'legado', seguidores_historico: { total: 13, em: '2026-04-02' } });
  assert.equal(seguidores(q), undefined);
  assert.match(JSON.stringify(q.topo), /descontinuou.*Seguir/);
  assert.match(JSON.stringify(q.topo), /histórico.*13/i);
  assert.equal(seguidores(perfil({ seguidores: 13, seguidores_estado: 'indisponivel' })), undefined);
  assert.ok(seguidores(perfil({ seguidores: 0, seguidores_estado: 'disponivel' })));
  assert.ok(seguidores(perfil({ seguidores: 12 })));
});

test('Instagram explica a restrição na janela correta e mantém os recortes permitidos', () => {
  const dados = { periodo: 'this_month', engajados_restritos: ['cidade', 'genero'], engajados: { idade: { '25-34': 27 }, cidade: { 'Cidade antiga': 19 } }, seguidores: { cidade: { 'Cidade atual': 18 } } };
  const q = quadro(quadrosInstagram, { demografia: dados }, 'ig-publico');
  const grupo = JSON.stringify(secao(q, 'engajados'));
  assert.match(grupo, /100 interações/);
  assert.match(grupo, /30 dias/);
  assert.match(grupo, /25-34/);
  assert.match(grupo, /Cidade e gênero/i);
  assert.doesNotMatch(grupo, /Cidade antiga/);
  assert.match(JSON.stringify(secao(q, 'seguidores')), /Cidade atual/);
  assert.doesNotMatch(JSON.stringify(q.topo), /mês corrente/);
  assert.doesNotMatch(JSON.stringify(quadro(quadrosInstagram, { demografia: { seguidores: {} } }, 'ig-publico')), /100 interações/);
});

test('Pinterest diferencia ausência verificada de vídeo, tentativa inconclusiva e ranking anterior', () => {
  const v = { inicio: '2026-04-02', fim: '2026-04-08', estado: 'sem_videos_elegiveis', impressoes_video: 0, engajamento_video: 0 };
  const videos = (top) => secao(quadro(quadrosPinterest, { top }, 'pin-top'), 'top-video');
  const antigo = { inicio: '2026-03-01', fim: '2026-03-02', pins: [{ id: '19411' }] };
  const sem = videos({ verificacao_video: v, video: antigo });
  assert.match(sem.resumo, /sem vídeo/i);
  assert.match(JSON.stringify(sem.blocos), /orgânicos e patrocinados/i);
  assert.doesNotMatch(JSON.stringify(sem), /19411/);
  const pendente = videos({ verificacao_video: { ...v, estado: 'inconclusiva' }, video: antigo });
  assert.match(pendente.resumo, /indisponível/i);
  assert.match(JSON.stringify(pendente), /anterior/i);
  assert.match(JSON.stringify(pendente), /19411/);
  assert.doesNotMatch(JSON.stringify(pendente), /nenhum vídeo/i);
  assert.match(JSON.stringify(videos({ video: antigo })), /19411/);
});

test('Pinterest mostra a cobertura conciliada apenas até o último dia fechado, sem criar um ranking', () => {
  const verificacao_video = { inicio: '2026-04-02', fim: '2026-04-08', estado: 'sem_atividade_video', impressoes_imagens: 125, interacoes_imagens: 18, imagens_com_atividade: 7 };
  const q = quadro(quadrosPinterest, { top: { verificacao_video } }, 'pin-top');
  const v = secao(q, 'top-video');
  assert.equal(v.resumo, 'Sem atividade de vídeo');
  const textos = v.blocos.map(b => b.texto).join(' ');
  assert.match(textos, /125 impressões.*18 interações.*7 Pins/);
  assert.match(textos, /[Rr]anking de vídeos.*indisponível/);
  assert.match(textos, /08\/04|8 de abr|8 abr|02 a 08/);
});
