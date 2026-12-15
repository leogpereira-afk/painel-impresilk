import { estrutura } from './estrutura.mjs';
import { normalizar } from './organograma-motor.mjs';
import { camposLideranca } from './organograma-lideranca.mjs';
import { arquivoPrivado } from './arquivo.mjs';

// As regras só sugerem uma lotação quando a ficha não traz setor nem subárea.
// Os IDs de pessoas, os gestores e as fotos sempre vêm do RH.
const porCargo = new Map([
  ['gerente-administrativo', 'comercial'],
  ['gerente-operacoes', 'producao'],
  ['assistente-financeiro', 'financeiro'],
  ['assistente-suprimentos', 'suprimentos'],
  ['atendente-comercial', 'recepcao'],
  ['designer-grafico', 'arte'],
  ['projetista', 'arte'],
  ['impressor', 'impressao'],
  ['analista-pcp', 'producao'],
  ['operador-cnc', 'router'],
  ['lider-montagem-portas', 'portas'],
]);
const porArea = new Map([
  ['direcao', 'diretoria'],
  ['serralheria', 'serralheria'],
  ['instalacao-externa', 'instalacao'],
  ['producao', 'interna'],
  ['montagem-interna', 'interna'],
]);
const chave = (s) => normalizar(s).replace(/[ _-]+/g, '-');
const chaveCargo = (s) => chave(s).replace(/-de-/g, '-');
const texto = (s) => {
  if (s != null && typeof s !== 'string') throw Error('Confira os campos da ficha do RH.');
  return s?.trim() || null;
};

function setoresDoRH(estado) {
  const porNome = new Map();
  const porId = new Map();
  function adicionar(id, nome, area, pai = '') {
    const s = { id, nome, area, pai, ativo: true, dono: '', alvo: 0, skills: [] };
    estado.setores.push(s);
    porId.set(id, s);
    porNome.set(chave(nome), s);
    return s;
  }
  for (const s of estado.setores) {
    porNome.set(chave(s.nome), s);
    porId.set(s.id, s);
  }
  adicionar('portas', 'Montagem de Portas', 'Montagem', 'producao');
  adicionar('suprimentos', 'Suprimentos', 'Gestão', 'producao');
  adicionar('interna', 'Montagem Interna', 'Digital', 'producao');
  porNome.set('montagem', porId.get('montagem'));

  const pendentes = () => porId.get('a-classificar') || adicionar('a-classificar', 'A classificar', 'Gestão');

  return (p) => {
    const nome = p.setor || p.subarea;
    if (nome) {
      const k = chave(nome);
      if (k === 'a-classificar') return [pendentes(), p.setor ? 'Setor' : 'Subárea'];
      let setor = porNome.get(k);
      if (!setor) {
        // Conservar o nome de um setor novo sem inventar uma subordinação.
        const base = 'rh-' + (k.replace(/[^a-z0-9-]/g, '').slice(0, 84) || 'setor');
        let id = base;
        for (let n = 2; porId.has(id); n++) id = base + '-' + n;
        setor = adicionar(id, nome, p.area);
      }
      return [setor, p.setor ? 'Setor' : 'Subárea'];
    }
    const cargo = porCargo.get(chaveCargo(p.cargo_id)) || porCargo.get(chaveCargo(p.cargo));
    if (cargo) return [porId.get(cargo), 'Cargo'];
    const area = porArea.get(chave(p.area_id)) || porArea.get(chave(p.area));
    if (area) return [porId.get(area), 'Área'];
    return [pendentes(), 'Área'];
  };
}

export function montarRH(resposta) {
  const { pessoas, areas, data } = resposta ?? {};
  if (!Array.isArray(pessoas) || !pessoas.length || !Array.isArray(areas) || !texto(data))
    throw Error('O RH não retornou um quadro de pessoas válido.');
  const estado = estrutura();
  const lotacao = setoresDoRH(estado);
  const indice = new Map(pessoas.map((p, i) => [p?.id, i]));
  const nomesAreas = new Set(areas.map(texto));
  const retratos = Object.create(null);
  const fichas = pessoas.map((ficha, uid) => {
    const { id, fotoDataUrl } = ficha ?? {};
    const nome = texto(ficha?.nome);
    if (!texto(id) || !nome) throw Error('Confira o nome e o ID da ficha do RH.');
    const cargo = texto(ficha.cargo) || 'Cargo não informado';
    const area = texto(ficha.area) || 'Área não informada';
    nomesAreas.add(area);
    const empresa = texto(ficha.empresa);
    const setor = texto(ficha.setor);
    const subarea = texto(ficha.subarea);
    const [cartao, origemRH] = lotacao({
      setor,
      subarea,
      cargo,
      area,
      cargo_id: texto(ficha.cargo_id),
      area_id: texto(ficha.area_id),
    });
    cartao.alvo++;
    estado.pessoas.push({
      id,
      rhId: id,
      nome,
      cargo,
      setorId: cartao.id,
      setorBase: cartao.id,
      origemRH,
      semEmpresa: !empresa,
      ativo: true,
      ausente: false,
      skills: [],
      vinculo: '',
    });
    retratos[id] = { fotoDataUrl };
    return {
      id,
      uid,
      nome,
      cargo,
      area,
      empresa,
      setor,
      subarea,
      gestor: indice.get(texto(ficha.gestor)) ?? null,
      tecnicas: ficha.tecnicas,
      comportamentais: ficha.comportamentais,
    };
  });
  for (const s of estado.setores) {
    const chefes = estado.pessoas.filter(
      (p) =>
        s.id !== 'a-classificar' &&
        p.setorId === s.id &&
        /^(diretor$|ceo$|gerente(?: |$)|lider(?: |$))/.test(normalizar(p.cargo))
    );
    Object.assign(s, camposLideranca(chefes.map((p) => p.id)));
    s.gerentes = chefes.filter((p) => /^gerente(?: |$)/.test(normalizar(p.cargo))).map((p) => p.id);
  }
  // Reaproveita a validação de IDs, do cadastro e das imagens também na leitura automática.
  const cadastro = { pessoas: fichas, areas: [...nomesAreas], data };
  const base = arquivoPrivado({ estado, cadastro, retratos });
  return {
    estado,
    cadastro: base.cadastro,
    retratos: base.retratos,
    dados: base.dados,
    alertas: [],
    sugestoes: {},
  };
}
