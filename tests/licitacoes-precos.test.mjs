import test from 'node:test'
import assert from 'node:assert/strict'
import { simularPreco, pontuarSilk, lerDecimalSilk, conferirReferenciaSilk, PESOS_SILK } from '../src/lib/licitacoes-precos.mjs'

const base = {
  unidade: 'm²', lance: 70, referencia: 100, material: 31, maoObra: 0, impressao: 0, embalagem: 0, acabamento: 4,
  instalacao: 0, frete: 90, deslocamento: 0, hospedagem: 0, alimentacao: 0, administrativo: 0, garantia: 0,
  tributos: 10, capitalMes: 0, dias: 0, margemMin: 20, margemAlvo: 30, cenarios: [{ quantidade: 6, pecas: 2, viagens: 1 }],
}
const segundo = { quantidade: 6, pecas: 6, viagens: 1 }
const ficha = {
  preco: base, quantidade: 10, totalPublicado: 1000, natureza: 'disputa', criterio: 'unitario', loteCompleto: 'nao',
  habilitacao: 'apta', habilitacaoConfirmadaEm: '2026-01-01', atestado: 'dispensado', exclusividade: 'ok',
  amostra: 'ok', visita: 'dispensado', garantiaExigida: 'ok', fontePreco: 'https://example.org/itens', justificativaPreco: 'Amostra fictícia',
  avaliacao: { aderencia: 100, habilitacao: 100, logistica: 100, capacidade: 100, historico: 100, mercado: 100, justificativa: 'Teste' },
}
const pontuar = patch => pontuarSilk({ ...ficha, ...patch })

test('preserva quatro decimais e aceita zero sem inventar custo', () => {
  for (const [v, esperado] of [['800,0000',800],['R$ 9,9900',9.99],['1.234,5678',1234.5678],['0,0001',0.0001],['0.020',0.02],['0',0]]) {
    assert.equal(lerDecimalSilk(v), esperado)
  }
  for (const v of ['',null,undefined,NaN,'1e8',Infinity,'10,','0,00001',-1,'1.2.3','4,0.1','R$ ',1.00001]) {
    assert.equal(lerDecimalSilk(v), null)
  }
})
test('mesma área, acabamento por peça distinto, piso máximo e pior margem por pedido', () => {
  const p = simularPreco({ ...base, cenarios: [...base.cenarios, segundo] })
  assert.deepEqual(p.cenarios.map(c => c.piso), [67.62,71.43])
  assert.deepEqual(p.cenarios.map(c => c.custo), [284,300])
  assert.deepEqual(p.cenarios.map(c => c.lucro), [94,78])
  assert.equal(p.piso,71.43)
  assert.equal(p.alvo,83.34)
  assert.equal(p.valido,true)
  assert.equal(p.viavel,false)
  assert.equal(p.lucro,78)
  assert.equal(p.margem.toFixed(2),'18.57')
  assert.equal(p.cenarios[0].margem.toFixed(2),'22.38')
})
test('viagens múltiplas e custo de capital simples sobre custo direto', () => {
  const p = simularPreco({ ...base, dias: 45, capitalMes: 2, cenarios: [{ ...segundo, viagens: 2 }] })
  assert.equal(p.cenarios[0].capital,11.7)
  assert.equal(p.cenarios[0].custo,401.7)
  assert.equal(p.cenarios[0].impostos,42)
  assert.equal(p.lucro,-23.7)
  assert.equal(p.viavel,false)
})
test('piso em centavos sempre pra cima sem ruído em limite exato', () => {
  const precificar = (material,lance) => simularPreco({ ...base, frete: 0, acabamento: 0, material, lance })
  assert.equal(precificar(0.7,1).piso,1)
  assert.equal(precificar(0.7001,1).piso,1.01)
  assert.equal(precificar(0.7001,1.0099).viavel,false)
  assert.equal(precificar(0.7001,1.01).viavel,true)
  assert.equal(precificar(0.0001,0.01).piso,0.01)
})
test('ausência e edição inválida deixam o pedido pendente, sem reter preço anterior', () => {
  for (const patch of [{ frete: null }, { maoObra: '' }, { capitalMes: NaN }, { unidade: '' }, { dias: 1.25 }, { garantia: -1 },
    { cenarios: [] }, { cenarios: [null] }, { cenarios: [segundo,segundo,segundo,segundo] },
    { cenarios: [segundo, { ...segundo, pecas: 1.1 }] }, { cenarios: [{ ...segundo, viagens: 0 }] }]) {
    const p = simularPreco({ ...base, ...patch })
    assert.equal(p.piso,null)
    assert.equal(p.valido,false)
    assert.ok(p.pendencias.length)
  }
  assert.equal(simularPreco({ ...base, lance: null }).piso,67.62)
  assert.equal(simularPreco({ ...base, lance: null }).viavel,null)
  assert.equal(simularPreco({ ...base, margemAlvo: 19 }).valido,false)
  assert.equal(simularPreco({ ...base, margemMin: 90 }).viavel,false)
  assert.equal(simularPreco(null).lucro,null)
})
test('referência por item respeita tolerância exata para 4 casas, zero sigiloso e ausência', () => {
  const comparar = totalPublicado => conferirReferenciaSilk({ ...ficha, quantidade: 200, totalPublicado })
  assert.equal(comparar(20000.02).divergente,false)
  assert.equal(comparar(20000.0201).divergente,true)
  assert.equal(comparar(19999.98).divergente,false)
  assert.equal(comparar(0).divergente,null)
  assert.equal(comparar(null).divergente,null)
  assert.equal(pontuar({ totalPublicado: 999 }).recomendacao,'Não avançar')
  assert.equal(pontuar({ totalPublicado: null }).recomendacao,'Completar análise')
})
test('credenciamento usa apenas a tabela e exige distribuição conhecida', () => {
  const cred = { natureza: 'credenciamento', distribuicao: 'Por rodízio', preco: { ...base, lance: 1 } }
  const nota = pontuar(cred)
  assert.equal(nota.preco.lance,100)
  assert.equal(nota.recomendacao,'Priorizar adesão')
  assert.equal(pontuar({ ...cred, distribuicao: '' }).recomendacao,'Completar análise')
  const baixo = pontuar({ ...cred, totalPublicado: 600, preco: { ...base, referencia: 60, lance: 100 } })
  assert.equal(baixo.preco.viavel,false)
  assert.match(baixo.bloqueios[0],/Tabela/)
})
test('preço vencedor e valor global não substituem notas, pesos ou custos', () => {
  assert.equal(pontuarSilk({ precoVencedor: 700, valor: 900000 }).nota,null)
  assert.equal(pontuar({ avaliacao: { ...ficha.avaliacao, mercado: null }, precoVencedor: 1 }).nota,null)
  assert.equal(pontuar({ pesos: { ...PESOS_SILK, mercado: 14.99 } }).nota,null)
  assert.equal(pontuar({ pesos: { ...PESOS_SILK, margem: -5 } }).nota,null)
  assert.equal(pontuar({ pesos: { ...PESOS_SILK, margem: NaN } }).nota,null)
  assert.equal(pontuar({}).nota,92.38)
  assert.equal(pontuar({}).recomendacao,'Priorizar')
})
test('nota alta e pesos nulos não passam por cima de impedimentos', () => {
  const pesos = { ...PESOS_SILK, margem: 0, aderencia: 40 }
  for (const patch of [{ habilitacao: 'impedida' }, { atestado: 'impede' }, { exclusividade: 'impede' }, { amostra: 'impede' },
    { visita: 'impede' }, { garantiaExigida: 'impede' }, { impedimento: 'Suspensão' },
    { loteCompleto: 'sim', coberturaLote: 'impede' }, { loteCompleto: 'sim', coberturaLote: 'pendente' }, { criterio: 'lote' }, { preco: { ...base, cenarios: [segundo] } }]) {
    const r = pontuar({ ...patch, pesos })
    assert.equal(r.nota,100)
    assert.equal(r.recomendacao,'Não avançar')
  }
  for (const patch of [{ habilitacao: '' }, { atestado: 'pendente' }, { fontePreco: 'javascript:ignorar()' }, { preco: { ...base, embalagem: null } }]) {
    assert.equal(pontuar({ ...patch, pesos }).recomendacao,'Completar análise')
  }
  assert.deepEqual(pontuarSilk(ficha, ['Prazo expirado','Prazo expirado']).bloqueios,['Prazo expirado'])
  assert.equal(pontuarSilk(ficha, ['Documento a confirmar']).recomendacao,'Não avançar')
})

test('nenhuma prioridade para processo suspenso, desistência ou anulação', () => {
  for (const patch of [{ etapa: 'cancelada' }, { etapa: 'suspensa' }, { etapa: 'desistencia' }, { situacaoResultado: 'anulado' }]) {
    assert.equal(pontuar(patch).recomendacao,'Não avançar')
  }
})
test('o lance no piso respeita a margem mínima e um centavo a menos é bloqueado', () => {
  for (const q of [0.01,1,1.7777,6,20,103.4512,480]) {
    const p = { ...base, tributos: 8.1359, dias: 27, capitalMes: 2.3144, cenarios: [{ ...segundo, quantidade: q }] }
    const { piso } = simularPreco(p)
    const ok = simularPreco({ ...p, lance: piso })
    assert.equal(ok.viavel,true)
    assert.ok(ok.margem >= p.margemMin - 1e-10)
    assert.equal(simularPreco({ ...p, lance: Number((piso - 0.01).toFixed(2)) }).viavel,false)
  }
})
