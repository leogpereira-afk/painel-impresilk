import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aplicarFicha, dataBR, editarCampoLocal, filtrarUnidades, importarUnidades, matrizExpansao, resumirUnidade, validarUnidade, vincularEmpresa,
} from '../src/lib/licitacoes-industrias.mjs';
import { exemplosIndustrias } from '../src/review/industrias.mjs';
import { criarCarteira } from '../src/lib/carteira-local-licitacoes.mjs';

const hoje = '2026-12-01';
const itens = exemplosIndustrias(hoje), [matriz, filial] = itens;
const incluir = (tipo, valor) => aplicarFicha(itens, { tipo, unidade: matriz }, valor, hoje, () => 'novo');
const linhas = itens.map(u => resumirUnidade(u, hoje));

test('uma indústria comporta duas unidades, vários setores e pessoas sem perder o vínculo com Empresas', () => {
  assert.equal(matriz.empresaId, filial.empresaId);
  assert.notEqual(matriz.id, filial.id);
  assert.notEqual(matriz.cnpj, filial.cnpj);
  assert.equal(validarUnidade(matriz, [filial]), '');
  assert.equal(validarUnidade(filial, [matriz]), '');
  assert.equal(matriz.contatos.filter(c => c.area === 'Compras').length, 2);
  const adicao = incluir('contato', { nome: 'Teste', area: 'manutencao' });
  assert.equal(adicao.ficha.contatos.at(-1).area, 'Manutenção');
  assert.equal(adicao.novos[1], filial);
  assert.equal(adicao.ficha.historico.length, matriz.historico.length + 1);
  assert.equal(matriz.contatos.length, 3);
  assert.throws(() => incluir('setor', { nome: ' MANUTENCAO ' }), /já foi incluído/);
  assert.equal(incluir('setor', { nome: 'Produção' }).ficha.setores.at(-1), 'Produção');
});

test('filtros combinam cidade, segmento, situação, vendedor, setor e produto do mesmo setor', () => {
  const filtros = { cidade: matriz.cidade, segmento: matriz.segmento, status: 'homologado', responsavel: matriz.responsavel,
    produto: 'Placas', setor: 'Manutenção', busca: 'industria' };
  assert.deepEqual(filtrarUnidades(linhas, filtros), [linhas[0]]);
  assert.deepEqual(filtrarUnidades(linhas, { ...filtros, setor: 'Compras' }), []);
  assert.deepEqual(filtrarUnidades(linhas, { busca: '00exempl0002' }), [linhas[1]]);
  assert.deepEqual(filtrarUnidades(linhas, { foco: 'retorno' }), [linhas[0]]);
  assert.deepEqual(filtrarUnidades(linhas, { foco: 'renovar' }), [linhas[0],linhas[2]]);
  assert.deepEqual(filtrarUnidades([], {}), []);
});

test('validade inclui o último dia, sinaliza até 30 dias e preserva inativas', () => {
  const simular = campos => resumirUnidade({ ...matriz, ...campos }, hoje);
  assert.equal(simular({ validade: hoje }).status, 'homologado');
  assert.equal(simular({ validade: '2026-11-30' }).status, 'vencido');
  assert.equal(simular({ validade: '2026-12-31' }).renovar, true);
  assert.equal(simular({ validade: '2027-01-01' }).renovar, false);
  assert.equal(simular({ validade: '2026-11-30', status: 'inativo' }).renovar, false);
  assert.equal(simular({ status: 'andamento' }).status, 'andamento');
  assert.equal(simular({ validade: '' }).renovar, false);
  assert.equal(dataBR(hoje), '01/12/2026');
  assert.equal(dataBR(''), 'A conferir');
});

test('contatos calculam retorno vencido, último contato e setores a prospectar', () => {
  assert.deepEqual(linhas[0].semContato, ['Marketing','Operações']);
  assert.equal(linhas[0].ultima, '2026-11-26');
  assert.equal(linhas[0].atrasados.length, 1);
  const { ficha } = incluir('contato', { ...matriz.contatos[0], ultimaConversa: hoje });
  assert.equal(resumirUnidade(ficha, hoje).atrasados.length, 0);
});

test('matriz mantém os quatro estados e venda anterior não comprova homologação', () => {
  const { linhas } = matrizExpansao(matriz);
  const estados = linhas.flatMap(l => l.celulas.map(c => c.estado));
  assert.deepEqual(new Set(estados), new Set(['oportunidade','negociacao','desconhecido','fornecido']));
  const { ficha } = incluir('produto', { nome: 'Fachada', setor: 'Operações', estado: 'oportunidade', os: 'falsa', quantidade: 1, ultimaVenda: hoje });
  assert.equal(ficha.produtos.at(-1).os, undefined);
  assert.equal(ficha.produtos.at(-1).ultimaVenda, undefined);
  assert.deepEqual(ficha.produtos.filter(p => p.os), matriz.produtos.filter(p => p.os));
  assert.equal(resumirUnidade({ ...ficha, status: 'andamento' }, hoje).status, 'andamento');
  assert.deepEqual(matrizExpansao({}), { linhas: [], colunas: [] });
});

test('oportunidade é vinculada localmente à unidade sem criar venda', () => {
  const oportunidade = { nome: 'Adesivos', setor: 'Marketing', responsavel: 'Equipe', proximaAcao: 'Preparar amostra' };
  const { ficha } = incluir('oportunidade', oportunidade);
  assert.equal(ficha.oportunidades[0].unidadeId, matriz.id);
  assert.equal(ficha.oportunidades[0].estado, 'aberta');
  assert.deepEqual(ficha.produtos, matriz.produtos);
  assert.throws(() => incluir('oportunidade', { ...oportunidade, responsavel: '' }), /responsável/);
});

test('duplicidade por CNPJ, cliente ou ID é bloqueada e nome idêntico não une fichas', () => {
  const importar = linhas => importarUnidades(itens, linhas, () => 'item', hoje);
  assert.throws(() => importar([{ nome: 'Outro nome', cnpj: '00exempl000106' }]), /CNPJ/);
  assert.throws(() => importar([{ nome: 'Inválida', cnpj: '00EXEMPL000199' }]), /CNPJ/);
  assert.throws(() => importar([{ nome: 'Uma', clienteId: 'c1' }, { id: 'id2', nome: 'Outra', clienteId: 'c1' }]), /Mubisys/);
  assert.throws(() => importar([{ id: matriz.id, nome: 'Cadastro' }]), /já existe/);
  const dados = importar([{ nome: matriz.nome, clienteId: 'c3', produtos: [{ nome: 'Placas' }] }]);
  assert.equal(dados.length, itens.length + 1);
  assert.deepEqual(dados.slice(0,-1), itens);
  assert.equal(dados.at(-1).produtos[0].estado, 'desconhecido');
});

test('bloqueia portal inseguro e comprovante de outra fornecedora e preserva a versão anterior', () => {
  assert.throws(() => incluir('unidade', { ...matriz, portal: 'javascript:alert(1)' }), /portal/);
  assert.throws(() => aplicarFicha(itens, { tipo: 'unidade', unidade: matriz },
    { ...matriz, titularId: 'a', documentoIds: ['doc'] }, hoje, () => 'id', [{ id: 'doc', titularId: 'b' }]), /outra empresa/);
  assert.throws(() => aplicarFicha(itens, { tipo: 'unidade', unidade: { ...matriz, nome: 'antigo' } },
    matriz, hoje, () => 'id'), /alterada/);
});

test('encerrar sessão invalida rascunhos e importações antigas', () => {
  const carteira = criarCarteira(itens);
  const base = carteira.ler();
  carteira.encerrar();
  assert.deepEqual(carteira.ler(), []);
  assert.throws(() => carteira.substituir(base, itens), /Sessão encerrada/);
});

test('O.S. do Mubisys admite complementar setor sem reescrever a venda de origem', () => {
  const produto = { ...matriz.produtos[0], ordemId: 'id-erp' };
  const unidade = { ...matriz, produtos: [produto] };
  const editar = dados => aplicarFicha([unidade], { tipo: 'produto', unidade }, { ...produto, ...dados }, hoje, () => 'id');
  assert.throws(() => editar({ estado: 'oportunidade' }), /somente leitura/);
  assert.throws(() => editar({ quantidade: 200 }), /somente leitura/);
  assert.equal(editar({ setor: 'Compras' }).ficha.produtos[0].setor, 'Compras');
});

test('uma oportunidade aberta aparece em expansão e filtros sem alterar o histórico de produtos', () => {
  const { ficha } = incluir('oportunidade', { nome: 'Letras', setor: 'Logística', responsavel: 'Equipe', proximaAcao: 'Preparar amostra' });
  const { linhas } = matrizExpansao(ficha);
  const oferta = linhas.find(l => l.setor === 'Logística').celulas.find(c => c.nome === 'Letras');
  assert.equal(oferta.estado, 'oportunidade');
  assert.equal(filtrarUnidades([resumirUnidade(ficha, hoje)], { produto: 'Letras', setor: 'Logística' }).length, 1);
  assert.deepEqual(ficha.produtos, matriz.produtos);
});

test('trocar de empresa ou cadastro substitui apenas dados automáticos e mantém as edições locais', () => {
  const a = { id: 'a', nome: 'A', municipios: ['Cidade A'], contato: 'Compras A', site: 'https://a.example.org' };
  const b = { id: 'b', nome: 'B', municipios: ['Cidade B'], contato: 'Compras B', site: 'https://b.example.org' };
  const cadastro = { id: 'c', protocolo: 'Protocolo A', url: 'https://a.example.org/compras', titularId: 'f1' };
  const vinculada = vincularEmpresa({ unidade: 'Sul', responsavel: 'Equipe' }, a, cadastro);
  assert.equal(vinculada.portal, cadastro.url);
  const trocada = vincularEmpresa(vinculada, b);
  assert.deepEqual([trocada.nome, trocada.cidade, trocada.contatoCadastro, trocada.portal], [b.nome, 'Cidade B', b.contato, b.site]);
  assert.deepEqual([trocada.cadastroId, trocada.protocolo, trocada.titularId], ['', undefined, undefined]);
  assert.deepEqual([trocada.unidade, trocada.responsavel], ['Sul', 'Equipe']);
  const local = editarCampoLocal(vinculada, 'cidade', 'Cidade corrigida');
  assert.equal(vincularEmpresa(local, b).cidade, 'Cidade corrigida');
  const desvinculada = vincularEmpresa(trocada);
  assert.deepEqual([desvinculada.empresaId, desvinculada.nome, desvinculada.portal], ['', undefined, undefined]);
});

test('comprovantes precisam de uma fornecedora e não podem misturar titulares', () => {
  const documentos = [{ id: 'd1', titularId: 'f1' }, { id: 'd2', titularId: 'f2' }];
  const salvar = campos => aplicarFicha(itens, { tipo: 'unidade', unidade: matriz }, { ...matriz, ...campos }, hoje, () => 'id', documentos);
  assert.throws(() => salvar({ documentoIds: ['d1','d2'] }), /Escolha a empresa/);
  assert.throws(() => salvar({ titularId: 'f1', documentoIds: ['d1','d2'] }), /outra empresa/);
  assert.throws(() => salvar({ titularId: 'f1', documentoIds: ['ausente'] }), /indisponível/);
  assert.deepEqual(salvar({ titularId: 'f1', documentoIds: ['d1'] }).ficha.documentoIds, ['d1']);
});

test('trocar o produto ou setor durante a confirmação remove somente o vínculo incompatível', () => {
  const p = matriz.produtos[2];
  const abrir = alteracoes => incluir('oportunidade', {
    nome: p.nome, setor: p.setor, produtoId: p.id, responsavel: 'Equipe', proximaAcao: 'Enviar exemplo', ...alteracoes,
  }).ficha.oportunidades[0];
  assert.equal(abrir({}).produtoId, p.id);
  assert.equal(abrir({ nome: 'Outro produto' }).produtoId, undefined);
  assert.equal(abrir({ setor: 'Outro setor' }).produtoId, undefined);
  assert.equal(abrir({ produtoId: 'removido' }).produtoId, undefined);
});

test('a próxima ação prioriza o prazo mais próximo e o retorno da oportunidade pode ser concluído sem apagar a ação da unidade', () => {
  const u = { id: 'u', nome: 'Exemplo', prazoAcao: '2026-12-07', proximaAcao: 'Agendar visita' };
  const editar = (unidade, item) => aplicarFicha([unidade], { tipo: 'oportunidade', unidade }, item, hoje, () => 'o1').ficha;
  const aberta = editar(u, { nome: 'Placa', setor: 'Compras', proximaAcao: 'Enviar amostra', responsavel: 'Equipe', prazoAcao: '2026-11-30' });
  const linha = resumirUnidade(aberta, hoje);
  assert.equal(linha.proxima.proximaAcao, 'Enviar amostra');
  assert.equal(filtrarUnidades([linha], { foco: 'retorno', busca: 'Amostra' }).length, 1);
  const alterada = editar(aberta, { ...aberta.oportunidades[0], prazoAcao: hoje });
  assert.equal(resumirUnidade(alterada, hoje).atrasados.length, 0);
  const fechada = editar(aberta, { ...aberta.oportunidades[0], retornoConcluido: true });
  assert.equal(fechada.oportunidades.length, 1);
  assert.equal(resumirUnidade(fechada, hoje).proxima.proximaAcao, 'Agendar visita');
  assert.equal(resumirUnidade(fechada, hoje).atrasados.length, 0);
});
