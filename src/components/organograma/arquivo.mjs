import { cadastroDoQuadro } from './cadastro.mjs';
import { validar, estrutura } from './estrutura.mjs';
import { avaliar } from './organograma-motor.mjs';
const formato = 'impresilk.organograma.v1';
const padrao = () => ({ fontes: [], metricas: [], historico: [] });
const imagem = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

function retratosDoQuadro(estado, fotos) {
  const retratos = {};
  for (const p of estado.pessoas) {
    if (!p.ativo || !p.rhId) continue;
    const fotoDataUrl = fotos?.[p.rhId]?.fotoDataUrl;
    if (typeof fotoDataUrl === 'string' && fotoDataUrl.length <= 300000 && imagem.test(fotoDataUrl)) {
      retratos[p.rhId] = { nome: p.nome, fotoDataUrl };
    }
  }
  return retratos;
}

// A cópia não inclui sugestões de fichas, fotos avulsas ou registros de outras sessões.
export function arquivoPrivado({ estado, dados, retratos, cadastro }) {
  validar(estado);
  const rh = cadastroDoQuadro(cadastro, estado);
  return {
    formato,
    estado,
    ...(rh ? { cadastro: rh } : {}),
    retratos: retratosDoQuadro(estado, retratos),
    dados: dados || padrao(),
  };
}
export function lerArquivo(entrada = estrutura()) {
  const bruto = entrada?.formato === formato ? entrada : { estado: entrada };
  const base = arquivoPrivado(bruto);
  const { dados, estado } = base;
  if (!Array.isArray(dados.metricas) || !Array.isArray(dados.fontes) || !Array.isArray(dados.historico))
    throw Error('Indicadores inválidos.');
  const camposTexto = (registro, campos) =>
    campos.every((k) => registro[k] == null || typeof registro[k] === 'string');
  if (
    estado.historico.some((h) => !camposTexto(h, ['em', 'acao'])) ||
    [...estado.pessoas, ...estado.setores].some(
      (s) =>
        !s.skills.every((v) => typeof v === 'string') ||
        !camposTexto(s, ['area', 'vinculo', 'origemRH', 'setorBase'])
    ) ||
    dados.fontes.some((f) => !camposTexto(f, ['id', 'nome', 'em', 'detalhe'])) ||
    dados.metricas.some(
      (m) =>
        !camposTexto(m, ['nome', 'id', 'nota', 'fonte', 'unidade', 'acao']) ||
        (m.itens || []).some(
          (i) => !camposTexto(i, ['titulo', 'url', 'detalhe']) || !['number', 'string'].includes(typeof i.id)
        )
    )
  )
    throw Error('Confira o formato do arquivo.');
  avaliar(estado, dados, new Date().toISOString());
  return { ...base, alertas: [] };
}
