import { urlOficialSegura } from './licitacoes-pesquisa.mjs'

// Cálculos internos, sem persistência ou chamadas ao portal.
// Custos e preços em reais, taxas em percentuais, prazo em dias corridos.
export const PESOS_SILK = Object.freeze({
  aderencia: 20, margem: 20, mercado: 15, habilitacao: 15, logistica: 10, capacidade: 10, historico: 10,
})
export const CRITERIOS_SILK = Object.freeze({
  aderencia: 'Aderência técnica', margem: 'Margem', mercado: 'Competitividade', habilitacao: 'Documentação',
  logistica: 'Logística', capacidade: 'Capacidade', historico: 'Histórico',
})
export const CUSTOS_SILK = [
  ['Por unidade', 'quantidade', { material: 'Material', maoObra: 'Mão de obra', impressao: 'Impressão' }],
  ['Por peça', 'pecas', { acabamento: 'Acabamento', embalagem: 'Embalagem' }],
  ['Por viagem', 'viagens', { frete: 'Frete', deslocamento: 'Deslocamento', hospedagem: 'Hospedagem', alimentacao: 'Alimentação' }],
  ['Por pedido', null, { instalacao: 'Instalação', administrativo: 'Administrativo', garantia: 'Garantia' }],
]
const exigencias = { atestado: 'Atestado', exclusividade: 'Exclusividade', amostra: 'Amostra', visita: 'Visita', garantiaExigida: 'Garantia exigida' }
const texto = (v) => typeof v === 'string' && v.trim()
const registro = (v) => v && typeof v === 'object' && !Array.isArray(v) ? v : {}
const unico = (lista) => [...new Set(lista.filter(texto).map(s => s.trim()))]

// Sem inferir milhar por casas decimais. Aceita 1.234,5678, 1234.5678 e 1234,5678.
export function lerDecimalSilk(valor) {
  if (typeof valor === 'string') {
    let s = valor.trim().replace(/^R\$\s*/i, '')
    if (/^\d{1,3}(?:\.\d{3})+,\d{1,4}$/.test(s)) s = s.replaceAll('.', '')
    if (!/^\d+(?:[.,]\d{1,4})?$/.test(s)) return null
    valor = Number(s.replace(',', '.'))
  }
  if (!Number.isFinite(valor) || valor < 0 || valor > 1e11) return null
  const escalado = Math.round(valor * 10000)
  return Number.isSafeInteger(escalado) && escalado / 10000 === valor ? valor : null
}
const numeroValido = (n) => typeof n === 'number' && lerDecimalSilk(n) !== null
const positivo = (n) => numeroValido(n) && n > 0
const percentual = (n) => numeroValido(n) && n <= 100
const inteiro = (n) => numeroValido(n) && Number.isInteger(n)

// Todas as contas de limite usam inteiros: 4 casas por entrada, 8 por produto.
// A taxa mensal simples incide sobre o custo direto durante dias / 30.
const quatro = n => BigInt(Math.round(n * 10000))
const TAXA = 1000000n
const PRODUTO = 100000000n
const MES = 30n * TAXA
const BASE = PRODUTO * MES
const teto = (a, b) => (a + b - 1n) / b
const arredonda = (a, b) => (a + b / 2n) / b
const emReais = cents => cents >= -9007199254740991n && cents <= 9007199254740991n ? Number(cents) / 100 : null
const dinheiro = valor => emReais(valor < 0n ? -arredonda(-valor * 100n, BASE) : arredonda(valor * 100n, BASE))

function calcularPedido(p, c, preco, i) {
  const pendencias = []
  const vazio = { ...c, indice: i, valido: false, viavel: null, piso: null, alvo: null, margem: null, lucro: null,
    receita: null, custo: null, capital: null, impostos: null, parcelas: [], pendencias }
  if (!positivo(c.quantidade)) pendencias.push('Informe uma quantidade maior que zero.')
  if (!inteiro(c.pecas)) pendencias.push('Informe as peças em número inteiro.')
  if (!inteiro(c.viagens)) pendencias.push('Informe as viagens em número inteiro.')
  if (c.pecas === 0 && (p.acabamento > 0 || p.embalagem > 0)) pendencias.push('Há custo por peça sem peças.')
  if (c.viagens === 0 && ['frete','deslocamento','hospedagem','alimentacao'].some(k => p[k] > 0)) pendencias.push('Há custo de viagem sem viagens.')
  if (pendencias.length) return vazio

  let direto = 0n
  const parcelas = CUSTOS_SILK.map(([nome, chave, itens]) => {
    const quantidade = chave ? c[chave] : 1
    const subtotal = Object.keys(itens).reduce((s, k) => s + quatro(p[k]), 0n) * quatro(quantidade)
    direto += subtotal
    return { nome, quantidade, valor: dinheiro(subtotal * MES) }
  })
  const capital = direto * quatro(p.capitalMes) * BigInt(p.dias)
  const custo = direto * MES + capital
  const liquido = TAXA - quatro(p.tributos)
  const q = quatro(c.quantidade)
  // Um centavo por unidade de lance corresponde a 100 na escala de quatro casas.
  const limite = margem => teto(custo, q * 100n * 30n * (liquido - quatro(margem)))
  const piso = limite(p.margemMin)
  const alvo = percentual(p.margemAlvo) && p.margemAlvo >= p.margemMin && quatro(p.margemAlvo) < liquido ? limite(p.margemAlvo) : null
  const resultado = { ...vazio, parcelas, piso: emReais(piso), alvo: alvo == null ? null : emReais(alvo),
    capital: dinheiro(capital), custo: dinheiro(custo) }
  if (resultado.custo == null || resultado.piso == null || (alvo != null && resultado.alvo == null)) {
    pendencias.push('Valores acima da precisão de cálculo.')
    return vazio
  }
  if (preco == null) return resultado
  const receita = quatro(preco) * q * MES
  const impostos = quatro(preco) * q * 30n * quatro(p.tributos)
  const lucro = receita - impostos - custo
  const margem = Number(lucro) / Number(receita) * 100
  if (dinheiro(receita) == null || dinheiro(lucro) == null) {
    pendencias.push('Receita acima da precisão de cálculo.')
    return vazio
  }
  return { ...resultado, valido: true, viavel: quatro(preco) >= piso * 100n, margem, lucro: dinheiro(lucro),
    receita: dinheiro(receita), impostos: dinheiro(impostos) }
}

export function simularPreco(preco = {}, natureza = 'disputa') {
  const p = registro(preco)
  const tabela = natureza === 'credenciamento'
  const valor = tabela ? p.referencia : p.lance
  const lance = positivo(valor) ? valor : null
  const pendencias = [], bloqueios = []
  const faltas = CUSTOS_SILK.flatMap(([, , itens]) =>
    Object.entries(itens).filter(([k]) => !numeroValido(p[k])).map(([, titulo]) => titulo.toLowerCase()))
  if (faltas.length) pendencias.push('Custos a informar: ' + faltas.join(', ') + '.')
  if (!texto(p.unidade)) pendencias.push('Informe a unidade do item.')
  if (![p.tributos, p.capitalMes, p.margemMin].every(percentual) || !inteiro(p.dias)) {
    pendencias.push('Confira tributos, capital mensal, dias e margem mínima.')
  } else if (quatro(p.tributos) + quatro(p.margemMin) >= TAXA) {
    bloqueios.push('Tributos e margem mínima atingem ou superam 100%.')
  }
  const sim = Array.isArray(p.cenarios) ? p.cenarios : []
  if (!sim.length || sim.length > 3) pendencias.push('Simule de um a três pedidos, começando pelo menor.')
  const cenarios = pendencias.length || bloqueios.length ? [] :
    sim.map((c, i) => calcularPedido(p, registro(c), lance, i))
  if (lance == null) pendencias.push(tabela ? 'Informe o preço positivo da tabela.' : 'Informe o lance unitário positivo.')
  if (!percentual(p.margemAlvo) || (percentual(p.margemMin) && p.margemAlvo < p.margemMin) ||
      (percentual(p.tributos) && percentual(p.margemAlvo) && quatro(p.margemAlvo) + quatro(p.tributos) >= TAXA)) {
    pendencias.push('Confira a margem alvo. Deve cobrir a mínima e somar menos de 100% com os tributos.')
  }
  for (const c of cenarios) {
    pendencias.push(...c.pendencias.map(m => 'Pedido ' + (c.indice + 1) + ' · ' + m))
    if (c.viavel === false) bloqueios.push('Pedido ' + (c.indice + 1) + (tabela ? ' · Tabela abaixo do piso.' : ' · Lance abaixo do piso.'))
  }
  const agregado = (k, fn) => cenarios.length && cenarios.every(c => Number.isFinite(c[k])) ? fn(...cenarios.map(c => c[k])) : null
  const piso = agregado('piso', Math.max), alvo = agregado('alvo', Math.max)
  const margem = agregado('margem', Math.min), lucro = agregado('lucro', Math.min)
  if (piso === 0) pendencias.push('Custo total zerado. Confira os insumos.')
  const valido = !pendencias.length && piso != null && margem != null
  return { lance, piso, alvo, margem, lucro, valido, viavel: bloqueios.length ? false : valido ? true : null,
    cenarios, bloqueios, pendencias, tabela }
}

export function conferirReferenciaSilk(comando = {}) {
  const c = registro(comando), publicado = positivo(c.totalPublicado) ? c.totalPublicado : null
  const unitario = c.preco?.referencia
  const informado = positivo(unitario) && positivo(c.quantidade)
  if (!informado) return { publicado, calculado: null, diferenca: null, divergente: null }
  const q = quatro(c.quantidade), produto = q * quatro(unitario)
  const calculado = emReais(arredonda(produto * 100n, PRODUTO))
  if (calculado == null || publicado == null) return { publicado, calculado, diferenca: null, divergente: null }
  const delta = produto - quatro(publicado) * 10000n
  const absoluto = delta < 0n ? -delta : delta
  // 0,01 + 0,00005 × quantidade, sem falso positivo no limite.
  return { publicado, calculado, diferenca: Number(absoluto) / Number(PRODUTO), divergente: absoluto * 2n > 2000000n + q }
}

export function pontuarSilk(comando = {}, bloqueios = []) {
  const c = registro(comando), a = registro(c.avaliacao)
  const pesos = c.pesos == null ? PESOS_SILK : registro(c.pesos)
  const preco = simularPreco(c.preco, c.natureza)
  const referencia = conferirReferenciaSilk(c)
  const impedimentos = [...(Array.isArray(bloqueios) ? bloqueios : []), ...preco.bloqueios]
  const pendencias = [...preco.pendencias]
  if (texto(c.impedimento)) impedimentos.push(c.impedimento)
  if (c.etapa === 'suspensa') impedimentos.push('Processo suspenso')
  if (['cancelada','desistencia','perdida'].includes(c.etapa)) impedimentos.push('Participação encerrada')
  if (c.situacaoResultado === 'anulado') impedimentos.push('Resultado anulado')
  if (c.habilitacao === 'impedida') impedimentos.push('Habilitação impedida')
  else if (c.habilitacao !== 'apta' || !texto(c.habilitacaoConfirmadaEm)) pendencias.push('Confirme a habilitação e sua data.')
  for (const [k, rotulo] of Object.entries(exigencias)) {
    if (c[k] === 'impede') impedimentos.push(rotulo + ' impede a participação.')
    else if (!['ok','dispensado'].includes(c[k])) pendencias.push(rotulo + ' a confirmar.')
  }
  if (!['sim','nao'].includes(c.loteCompleto) && (c.lote || preco.tabela || ['lote','global'].includes(c.criterio))) pendencias.push('Confira a exigência do lote completo.')
  if (c.loteCompleto === 'sim' || ['lote','global'].includes(c.criterio)) {
    if (c.coberturaLote !== 'ok') impedimentos.push('Comprovar atendimento ao lote inteiro')
  }
  if (!['credenciamento','disputa'].includes(c.natureza)) pendencias.push('Identifique a natureza do processo.')
  if (preco.tabela) {
    if (!texto(c.distribuicao)) pendencias.push('Confira como serão distribuídos os pedidos.')
  } else {
    if (!texto(c.criterio)) pendencias.push('Confira o critério de julgamento.')
    if (['desconto','outro'].includes(c.criterio)) pendencias.push('Valide a conversão do critério em preço unitário.')
  }
  if (referencia.divergente === true) impedimentos.push('Total publicado diverge da quantidade × preço')
  else if (referencia.divergente == null) pendencias.push('Confira quantidade, referência unitária e total publicado.')
  if (!preco.tabela && positivo(c.preco?.referencia) && preco.lance > c.preco.referencia) {
    pendencias.push('Lance acima da referência. Confira o teto do edital.')
  }
  if (!urlOficialSegura(c.fontePreco) || !texto(c.justificativaPreco)) pendencias.push('Registre a fonte e as premissas de preço.')
  if (!texto(a.justificativa)) pendencias.push('Registre a justificativa das notas.')

  const chaves = Object.keys(PESOS_SILK)
  const completos = chaves.every(k => percentual(pesos[k]))
  const soma = completos ? chaves.reduce((s, k) => s + quatro(pesos[k]), 0n) : null
  if (soma !== TAXA) pendencias.push('Os sete pesos devem somar 100%.')
  const parcelas = chaves.map(k => {
    const peso = percentual(pesos[k]) ? pesos[k] : null
    let nota = percentual(a[k]) ? a[k] : null
    // A margem recebe 100 ao atingir o alvo e zero abaixo do piso.
    // Na faixa entre o mínimo e o alvo a pontuação cresce de 50 até 100.
    if (k === 'margem') {
      nota = null
      if (preco.valido) {
        const { margemMin, margemAlvo } = c.preco
        nota = !preco.viavel ? 0 : preco.margem >= margemAlvo || margemAlvo === margemMin ? 100 :
          Math.min(100, Math.max(50, 50 + 50 * (preco.margem - margemMin) / (margemAlvo - margemMin)))
      }
    }

    return { chave: k, nome: CRITERIOS_SILK[k], peso, nota, pontos: peso === 0 ? 0 : nota != null && peso != null ? nota * peso / 100 : null }
  })
  const semNota = parcelas.filter(p => p.nota == null && p.peso > 0 && p.chave !== 'margem')
  if (semNota.length) pendencias.push('Faltam notas de ' + semNota.map(p => p.nome.toLowerCase()).join(', ') + '.')
  const nota = soma === TAXA && parcelas.every(p => p.pontos != null) ?
    Math.round(parcelas.reduce((s, p) => s + p.pontos, 0) * 100) / 100 : null
  const trava = unico(impedimentos), faltas = unico(pendencias)
  const recomendacao = trava.length ? 'Não avançar' : faltas.length || nota == null ? 'Completar análise' :
    nota >= 85 ? (preco.tabela ? 'Priorizar adesão' : 'Priorizar') : nota >= 70 ? 'Avaliar' : nota >= 50 ? 'Reserva' : 'Baixa prioridade'
  return { nota, recomendacao, bloqueios: trava, pendencias: faltas, parcelas, pesos, somaPesos: soma == null ? null : Number(soma) / 10000, preco, referencia }
}
