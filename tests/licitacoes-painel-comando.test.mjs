// Casos sintéticos. Os instantes sem offset representam o relógio de Brasília.
import test from 'node:test'
import assert from 'node:assert/strict'
import { agoraBrasilia, obterComando, montarCarteira, filtrarCarteira, indicadores, diferencaPublicada } from '../src/lib/licitacoes-comando.mjs'

const agora = '2031-07-01T08:00'
const hoje = agora.slice(0,10)
const fonte = 'https://example.org/resultado'
const pncp = 'https://pncp.gov.br/app/editais/00000000000000/2031/00004'
const ficha = (id, c = {}, outros = {}) => ({
  id, nome: 'Material ' + id, identificacao: 'Prefeitura Fictícia', responsavel: 'Equipe Azul', status: 'avaliar',
  comando: { processo: 'Teste 1', item: id, natureza: 'disputa', ...c }, ...outros,
})
const linhas = (itens, opcoes = {}) => montarCarteira(itens,{ agora, ...opcoes })
const linha = (item, opcoes) => linhas([item], opcoes)[0]
const recorte = (lista, f) => filtrarCarteira(lista, f, hoje)
const ids = lista => lista.map(l => l.item.id)
const homologado = { resultadoEm: '2031-06-30', fonteResultado: fonte, situacaoResultado: 'homologado' }
const ganha = (id, c = {}, outros = {}) => ficha(id, { ...homologado, ...c }, { status: 'ganha', ...outros })
const ordem = { id: 'ord-a', osNumero: '00042', numero: 'Ordem fictícia A', solicitado: 350, executado: 300, faturado: 250,
  recebido: 200, custoReal: 120, entregueEm: '2031-06-12', faturadaEm: '2031-06-13', notaFiscal: 'NF fictícia',
  recebidaEm: '2031-06-14', vencimentoEm: '2031-06-27' }

test('Brasília na virada do ano independe do fuso da máquina', () => {
  assert.equal(agoraBrasilia(new Date('2031-01-01T02:59:59Z')),'2030-12-31T23:59')
  assert.equal(agoraBrasilia(new Date('2031-01-01T03:00:00Z')),'2031-01-01T00:00')
})
test('corte oficial vence no minuto exato e não é prorrogado pela sessão ou ação interna', () => {
  const f = ficha('1',{ propostaEm: agora, sessaoEm: '2031-07-01T08:30', esclarecimentoEm: '2031-06-21T16:30' },
    { acompanhamento: { prazoAcao: hoje, proximaAcao: 'Revisar ficha' } })
  const antes = linha(f,{ agora: '2031-07-01T07:59' })
  assert.equal(antes.prioridade,'Hoje')
  assert.equal(antes.tipoPrazo,'Proposta')
  assert.equal(antes.eventos[0].venceu,false)
  const noCorte = linha(f)
  assert.equal(noCorte.prioridade,'Urgente')
  assert.deepEqual(noCorte.eventos.map(e => [e.tipo,e.venceu]),[['Proposta',true],['Sessão',false],['Ação interna',false]])
  assert.match(noCorte.bloqueios.join(' '), /proposta encerrad/i)
})
test('não transforma agendamento pendente nem prazo de ação em limite oficial', () => {
  const f = ficha('2',{}, { validade: hoje, hora: '08:20', origemPesquisa: { pendente: true },
    acompanhamento: { prazoAcao: '2031-06-30' } })
  const r = linha(f)
  assert.equal(r.tipoPrazo,'Ação interna')
  assert.equal(r.eventos[0].preciso,false)
  assert.equal(r.prioridade,'Urgente')
  assert.equal(r.eventos.length,1)
  assert.match(r.pendencias.join(' '), /limite da proposta/i)
})
test('retificação posterior, falta de checklist e suspensão prevalecem sobre data futura', () => {
  const f = ficha('3',{ propostaEm: '2031-07-05T10:00', retificacaoEm: agora, conferidoEm: '2031-06-30T22:30' },
    { acompanhamento: { checklist: [{ feito: false, texto: 'Teste' }] } })
  assert.match(linha(f).bloqueios.join(' '), /retifica/i)
  assert.match(linha(f).pendencias.join(' '), /checklist/i)
  const suspensa = linha(ficha('4',{ etapa: 'suspensa', propostaEm: '2031-07-20T06:00' }))
  assert.equal(suspensa.preparo,false)
  assert.match(suspensa.bloqueios.join(' '), /suspens/i)
})
test('identificadores de pesquisa prevalecem e etapa incompatível com status legado não vence', () => {
  const f = ficha('5',{ processo: 'desatualizado', lote: '10', etapa: 'homologada', ...homologado },
    { origemPesquisa: { processo: 'Processo de origem', item: '20', lote: '11' }, status: 'avaliar' })
  const c = obterComando(f)
  assert.deepEqual([c.processo,c.item,c.lote,c.etapa],['Processo de origem','20','11','analise'])
  assert.equal(f.comando.processo,'desatualizado')
  assert.equal(linha(f).decidida,false)
  assert.equal(linha(f).ganha,false)
  assert.equal(obterComando({ status: 'fora' }).etapa,'desistencia')
})
test('um processo com várias parcelas e outra entidade não duplica as parcelas', () => {
  const lista = linhas([ficha('1'),ficha('2'),ficha('3',{ item: '2', lote: 'A' }),ficha('4',{ item: '1' },{ identificacao: 'Autarquia Fictícia' })])
  const k = indicadores(lista)
  assert.deepEqual([k.processos,k.itens,k.repetidas],[2,4,0])
})
test('mesma URL PNCP e mesmo item com zeros à esquerda permanecem duplicados após filtro', () => {
  const lista = linhas([
    ganha('1',{ fonteEdital: pncp, item: '007', valorVencedor: 850 }),
    ganha('2',{ fonteEdital: pncp.replace('/00004','/4?origem=teste'), item: '7', processo: 'Nova descrição', valorVencedor: 850 },
      { identificacao: 'Outro rótulo', responsavel: 'Equipe Verde' }),
    ganha('3',{ fonteEdital: pncp, item: '8', valorVencedor: 180 },{ responsavel: 'Equipe Verde' }),
  ])
  assert.deepEqual(lista.map(l => l.duplicada),[true,true,false])
  const soAzul = recorte(lista,{ responsavel: 'Equipe Azul' })
  assert.equal(soAzul.length,1)
  assert.equal(indicadores(soAzul).repetidas,1)
  assert.equal(indicadores(soAzul).homologado.valor,null)
  assert.equal(indicadores(soAzul).taxa,null)
  assert.equal(indicadores(lista).homologado.valor,180)
})
test('conflito de operador em salas distintas inclui o limite de 30 minutos', () => {
  const conflito = (hora, responsavel) => linhas([ficha('1',{ sessaoEm: '2031-07-01T09:00' }),
    ficha('2',{ processo: 'Outro processo', sessaoEm: '2031-07-01T' + hora },{ responsavel })])[0].pendencias.some(p => /outra sala/i.test(p))
  assert.equal(conflito('09:30','Equipe Azul'),true)
  assert.equal(conflito('09:31','Equipe Azul'),false)
  assert.equal(conflito('09:05','Equipe Verde'),false)
})
test('itens da mesma sala e processo na mesma hora não geram conflito entre salas', () => {
  const sala = { fonteEdital: pncp, portalUrl: 'https://example.org/sala/a', sessaoEm: '2031-07-01T09:00' }
  const lista = linhas([ficha('1',sala),ficha('2',sala)])
  assert.ok(lista.every(l => !l.pendencias.some(p => /outra sala/i.test(p))))
})
test('acervo indisponível, restrito, kit removido e titular incoerente nunca liberam documentos', () => {
  const f = ficha('inv')
  const kit = { id: 'kit', licitacaoId: f.id, titularId: 'titular-teste', requisitos: [] }
  const acervo = kits => ({ permitido: true, base: { titulares: [{ id: 'titular-teste' }], kits } })
  for (const dados of [{ permitido: false },{ permitido: true },acervo([]),acervo([{ ...kit, estado: 'lixeira' }]),
    acervo([{ ...kit, titularId: 'removido' }]),acervo([kit])]) {
    const r = linha(f,{ acervo: dados })
    assert.ok(r.doc.alerta)
    assert.ok(r.pendencias.includes(r.doc.alerta))
    assert.ok(!r.silk.recomendacao.startsWith('Priorizar'))
  }
})
const registro = { id: 'portal-a', titularId: 'titular-a', situacao: 'ativo', validade: '2031-07-12' }
const vinculo = (patch = {}, dados = {}) => linha(ficha('1',{ cadastroId: registro.id, propostaEm: '2031-07-12T08:00', ...dados }),{
  cadastros: [{ ...registro, ...patch }], acervo: { permitido: true, base: {
    titulares: [{ id: 'titular-a' }], kits: [{ id: 'kit-a', licitacaoId: '1', titularId: 'titular-a', requisitos: [] }],
  } },
})
test('cadastro ativo da empresa correta precisa cobrir a data da proposta', () => {
  assert.ok(vinculo().portalValido)
  assert.ok(vinculo({ validade: '', semVencimento: true }).portalValido)
  for (const patch of [{ titularId: 'outra' },{ validade: '' },{ validade: '2031-07-11' },{ situacao: 'inativo' },{ id: 'outro' }]) {
    const r = vinculo(patch)
    assert.ok(!r.portalValido)
    assert.match(r.pendencias.join(' '),/portal/i)
  }
})
test('cadastro com validade inválida ou que vence antes da sessão exige conferência', () => {
  assert.ok(!vinculo({ validade: 'sem-data' }).portalValido)
  assert.ok(!vinculo({}, { sessaoEm: '2031-07-13T09:00' }).portalValido)
})
test('preço zero sigiloso e quantitativo ausente não criam receita nem divergência', () => {
  const c = { totalPublicado: 0, quantidade: 10, preco: { referencia: 5 } }
  assert.equal(diferencaPublicada(c),null)
  const lista = linhas([ficha('1',{ ...c, preco: { referencia: 0 } },{ valor: 99999 }),ficha('2',{ preco: { referencia: 8 } })])
  assert.equal(indicadores(lista).referencia.valor,null)
  assert.equal(indicadores(lista).homologado.valor,null)
  assert.equal(indicadores(lista).recebido.valor,null)
  assert.ok(lista.every(l => !l.bloqueios.some(x => /diverge/i.test(x))))
})
test('diferença além da tolerância de quatro casas retira referência dos indicadores', () => {
  const c = { quantidade: 200, preco: { referencia: 10 }, totalPublicado: 2000.02 }
  assert.equal(diferencaPublicada(c),0)
  const fora = linha(ficha('1',{ ...c, totalPublicado: 2000.0201 }))
  assert.ok(fora.bloqueios.some(x => /diverge/i.test(x)))
  assert.equal(fora.referencia,null)
  assert.equal(indicadores([fora]).referencia.valor,null)
  assert.equal(indicadores([linha(ficha('2',c))]).referencia.valor,2000.02)
})
test('histórico sem prova, resultado preliminar, futuro, anulado ou sem recorte não formam taxa', () => {
  const invalidos = [{ fonteResultado: '' },{ fonteResultado: 'http://example.org/inseguro' },{ resultadoEm: '' },{ resultadoEm: '2031-07-02' },
    { situacaoResultado: 'preliminar' },{ situacaoResultado: 'anulado' },{ item: '', lote: '' }]
  for (const patch of invalidos) {
    const r = linha(ganha('5',{ valorVencedor: 1300, ...patch }))
    assert.ok(r.ganha)
    assert.ok(!r.decidida)
    assert.equal(r.valorGanho,null)
    assert.equal(indicadores([r]).taxa,null)
    if (patch.situacaoResultado==='anulado') assert.equal(indicadores([r]).ganhas,0)
  }
  const legado = linha({ id: 'antiga', status: 'ganha', nome: 'Legado', valor: 900 })
  assert.ok(legado.ganha && !legado.decidida)
  assert.equal(legado.contratado,null)
  assert.equal(legado.valorGanho,null)
})
test('taxa usa itens decididos. Envio exige momento e evidência válidos', () => {
  const lista = linhas([ganha('1',{ valorVencedor: 200 }),ficha('2',homologado,{ status: 'perdida' }),
    ficha('3',{ envioEm: agora, protocolo: 'teste' },{ status: 'enviada' }),
    ficha('4',{ envioEm: '2031-07-02T00:00', comprovanteUrl: fonte },{ status: 'enviada' }),
    ficha('5',{ envioEm: agora },{ status: 'enviada' }),ficha('6',{ envioEm: agora, comprovanteUrl: fonte },{ status: 'enviada' })])
  const k = indicadores(lista)
  assert.deepEqual([k.decididas,k.vitorias,k.taxa,k.envios],[2,1,50,2])
  assert.deepEqual(ids(recorte(lista,{ escopo: 'decididas' })).sort(),['1','2'])
  assert.deepEqual(ids(recorte(lista,{ escopo: 'envio' })).sort(),['3','6'])
  assert.equal(indicadores(recorte(lista,{ escopo: 'perdidas' })).taxa,0)
})
test('credenciamento e habilitação não comprovam vitória, pedido ou lance', () => {
  const c = { natureza: 'credenciamento', etapa: 'credenciada', envioEm: agora, protocolo: 'teste', ...homologado }
  const r = linha(ficha('1',c,{ status: 'participar' }))
  assert.equal(r.etapa,'credenciada')
  assert.ok(r.cred && !r.decidida && !r.ganha && !r.preparo)
  const k = indicadores([r])
  assert.deepEqual([k.ganhas,k.solicitado.valor,k.recebido.valor,k.taxa,k.envios],[0,null,null,null,0])
  const prazo = linha(ficha('2',{ natureza: 'credenciamento', credenciamentoEm: agora }))
  assert.ok(prazo.bloqueios.some(m => /credenciamento encerrado/i.test(m)))
  assert.ok(!prazo.pendencias.some(m => /confirmar sessão/i.test(m)))
})
test('ata, homologação, instrumento com obrigação e recebimento são montantes distintos', () => {
  const lista = linhas([ganha('1',{ tipoContrato: 'ata', valorAta: 8000, contrato: 'Ata fictícia A', valorVencedor: 7500 }),
    ganha('2',{ tipoContrato: 'contrato', contrato: 'Contrato fictício B', valorVencedor: 600, ordens: [ordem] },{ acompanhamento: { valorContratado: 500 } }),
    ganha('3',{ valorAta: 555 },{ acompanhamento: { valorContratado: 700 } })])
  const k = indicadores(lista)
  assert.deepEqual([k.ata.valor,k.homologado.valor,k.contratado.valor,k.solicitado.valor,k.executado.valor,k.faturado.valor,k.recebido.valor],
    [8000,8100,500,350,300,250,200])
  assert.deepEqual([k.aFaturar.valor,k.aReceber.valor,k.vencido.valor,k.parado.valor],[50,50,50,100])
  assert.deepEqual(ids(recorte(lista,{ escopo: 'parado' })),['2'])
})
test('contrato repetido e O.S. compartilhada ficam fora antes do recorte por responsável', () => {
  const dados = { tipoContrato: 'contrato', contrato: 'Contrato teste' }
  const a = { acompanhamento: { valorContratado: 300 } }
  const lista = linhas([ganha('1',{ ...dados, ordens: [ordem] },a),
    ganha('2',{ ...dados, ordens: [{ ...ordem, id: 'ord-b', numero: 'outra', osNumero: '42' }] },{ ...a, responsavel: 'Equipe Verde' })])
  const azul = recorte(lista,{ responsavel: 'Equipe Azul' })
  assert.equal(azul.length,1)
  assert.equal(azul[0].financeiro.excluidas,1)
  assert.equal(indicadores(azul).recebido.valor,null)
  assert.equal(indicadores(azul).contratado.valor,null)
  assert.equal(indicadores(lista).executado.valor,null)
})
test('filtros respeitam a base de datas, os limites do semestre e a ausência de data', () => {
  const lista = linhas([ficha('1',{ dataBase: '2031-01-01', propostaEm: '2031-06-30T23:00' }),
    ficha('2',{ dataBase: '2031-06-30', propostaEm: '2031-07-01T00:00' }),
    ficha('3',{ dataBase: '2031-07-01', propostaEm: '2031-12-31T08:30' }),
    ficha('4',{ dataBase: '2031-12-31', propostaEm: '2032-01-01T13:15' }),ficha('5')])
  const porData = f => ids(recorte(lista,f)).sort()
  assert.deepEqual(porData({ periodo: 'semestre', base: 'proposta' }),['2','3'])
  assert.deepEqual(porData({ periodo: 'semestre', base: 'captacao' }),['3','4'])
  assert.deepEqual(porData({ periodo: 'mes', base: 'captacao' }),['3'])
  assert.deepEqual(porData({ periodo: 'ano', base: 'captacao' }),['1','2','3','4'])
  assert.deepEqual(porData({ periodo: 'semData', base: 'proposta' }),['5'])
  assert.deepEqual(porData({ periodo: 'datas', base: 'captacao', de: '2031-06-30', ate: '2031-07-01' }),['2','3'])
  assert.deepEqual(porData({ periodo: 'mes', base: 'resultado' }),[])
})
test('busca sem acentos e filtros de risco, prazo, etapa, escopo e preço não alteram a base', () => {
  const lista = linhas([ficha('a',{ propostaEm: agora, totalPublicado: 120, municipio: 'São Rodízio' }),
    ficha('b',{ propostaEm: '2031-08-02T20:00', totalPublicado: 500, produto: 'Impressão', codigoItem: 'XY-45' }),
    ficha('c',{}, { responsavel: '', status: 'fora' })])
  assert.deepEqual(ids(recorte(lista,{ busca: 'RODIZIO ficticia' })),['a'])
  assert.deepEqual(ids(recorte(lista,{ busca: 'xy-45 impressao' })),['b'])
  assert.deepEqual(ids(recorte(lista,{ urgente: true, risco: true })),['a'])
  assert.deepEqual(ids(recorte(lista,{ escopo: 'preparo', etapa: 'analise', ordem: 'preco' })),['b','a'])
  assert.deepEqual(ids(recorte(lista,{ responsavel: 'A definir' })),['c'])
  assert.deepEqual(ids(lista),['a','b','c'])
})

test('uma ata com valor legado não vira contrato. Empenho identificado entra separadamente', () => {
  const lista = linhas([
    ganha('ata',{ tipoContrato: 'ata', contrato: 'Ata simulada', valorAta: 7400 },{ acompanhamento: { valorContratado: 7400 } }),
    ganha('empenho',{ tipoContrato: 'empenho', contrato: 'Empenho simulado' },{ acompanhamento: { valorContratado: 800 } }),
    ganha('avulso',{ tipoContrato: 'contrato', contrato: '' },{ acompanhamento: { valorContratado: 900 } }),
  ])
  assert.equal(lista[0].contratado,null)
  assert.equal(lista[1].contratado,800)
  assert.equal(lista[2].contratado,null)
  const resumo = indicadores(lista)
  assert.deepEqual(resumo.ata,{ valor: 7400, n: 1 })
  assert.deepEqual(resumo.contratado,{ valor: 800, n: 1 })
  assert.equal(resumo.recebido.valor,null)
})
