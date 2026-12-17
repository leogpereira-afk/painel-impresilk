import React, { useState } from 'react'
import { CUSTOS_SILK, PESOS_SILK, lerDecimalSilk, pontuarSilk } from '../../lib/licitacoes-precos.mjs'
import './PrecoSilk.css'

const fmt = (v, min = 0, max = 2) => Number.isFinite(v) ? v.toLocaleString('pt-BR', {
  minimumFractionDigits: min, maximumFractionDigits: max,
}) : '—'
const real = (n, digitos = 2) => Number.isFinite(n) ? 'R$ ' + fmt(n, 2, digitos) : '—'
const porcentagem = n => Number.isFinite(n) ? fmt(n, 2) + '%' : '—'
const exemplo = { quantidade: null, pecas: null, viagens: null }

function Numero({ nome, valor, mudar, inteiro = false, taxa = false, minimo = 0, compacto = false }) {
  // O rascunho conserva a vírgula durante a edição. NaN também marca o formulário
  // principal como inválido ao desmontar a aba. Vazio intencional vira pendência.
  const [local, setLocal] = useState(null)
  const invalido = Number.isNaN(valor)
  const exibido = local && Object.is(local.numero, valor) ? local.texto :
    Number.isFinite(valor) ? String(valor).replace('.', ',') : ''
  const erro = inteiro ? 'Informe um inteiro a partir de ' + minimo + '.' :
    taxa ? 'Use de 0 a 100, até 4 casas.' : 'Use um valor ' + (minimo ? 'positivo' : 'a partir de 0') + ', até 4 casas.'
  function editar(e) {
    const texto = e.target.value
    const n = lerDecimalSilk(texto)
    const ok = n != null && n >= minimo && (!taxa || n <= 100) && (!inteiro || Number.isInteger(n))
    const numero = !texto.trim() ? null : ok ? n : NaN
    setLocal({ numero, texto })
    mudar(numero)
  }
  return <label className="lcp-field">
    {!compacto && <span>{nome}</span>}
    <input type="text" inputMode={inteiro ? 'numeric' : 'decimal'} aria-label={nome} autoComplete="off"
      value={exibido} onChange={editar} placeholder={invalido ? 'Corrigir' : '—'} aria-invalid={invalido}
      ref={el => el?.setCustomValidity(invalido ? erro : '')}
      onBlur={() => { if (!invalido) setLocal(null) }} />
    {invalido && <small role="alert">{erro}</small>}
  </label>
}

function Indicador({ titulo, valor, alerta, detalhe }) {
  return <div className={'lcp-stat' + (alerta ? ' lcp-alerta' : '')}>
    <span>{titulo}</span><strong>{valor}</strong><span>{detalhe}</span>
  </div>
}

function Memoria({ dados }) {
  if (!dados) return <p className="lcp-legenda">Preencha os custos e o pedido para calcular o piso.</p>
  if (dados.pendencias.length) return <p className="lcp-atencao">{dados.pendencias.join(' ')}</p>
  return <>
    <div className="lcp-grid lcp-faixa">
      <Indicador titulo="Piso unitário" valor={real(dados.piso)} detalhe={'Alvo ' + real(dados.alvo)} />
      <Indicador titulo="Custo do pedido" valor={real(dados.custo)} detalhe="Inclui capital, antes de tributos" />
      <Indicador titulo="Margem do pedido" valor={real(dados.lucro)} alerta={dados.viavel === false}
        detalhe={porcentagem(dados.margem) + (dados.viavel === false ? ' · Abaixo do piso' : dados.viavel ? ' · Cobre o piso' : '')} />
    </div>
    <details className="lcp-memoria">
      <summary>Ver parcelas do pedido</summary>
      <dl>
        {dados.parcelas.map(r => <div key={r.nome}><dt>{r.nome} × {fmt(r.quantidade,0,4)}</dt><dd>{real(r.valor)}</dd></div>)}
        <div><dt>Capital de giro</dt><dd>{real(dados.capital)}</dd></div>
        <div><dt>Receita simulada</dt><dd>{real(dados.receita)}</dd></div>
        <div><dt>Tributos sobre a receita</dt><dd>{real(dados.impostos)}</dd></div>
        <div><dt>Receita menos custo e tributos</dt><dd>{real(dados.lucro)}</dd></div>
      </dl>
      <p className="lcp-legenda">O cálculo usa a precisão integral. O arredondamento das parcelas exibidas pode gerar diferença de centavos.</p>
    </details>
  </>
}

function ListaAlertas({ titulo, mensagens }) {
  if (!mensagens.length) return null
  return <details className="lcp-lista">
    <summary>{titulo} ({mensagens.length}) · {mensagens[0]}</summary>
    <ul>{mensagens.map(msg => <li key={msg}>{msg}</li>)}</ul>
  </details>
}

export default function PrecoSilk({ comando = {}, onChange, bloqueios = [] }) {
  const p = comando.preco || {}, a = comando.avaliacao || {}
  const silk = pontuarSilk(comando, bloqueios)
  const { preco: calc, referencia: ref, pesos, parcelas } = silk
  const tabela = calc.tabela
  const cenarios = p.cenarios?.length ? p.cenarios : [exemplo]
  const preco = patch => onChange({ preco: { ...p, ...patch } })
  const avaliar = patch => onChange({ avaliacao: { ...a, ...patch } })
  const alterar = (indice, patch) => preco({ cenarios: cenarios.map((c,i) => i === indice ? { ...c, ...patch } : c) })
  const unidade = p.unidade?.trim() || 'unidade'

  return <div className="lcp">
    <div className={'lcp-resumo' + (silk.bloqueios.length || silk.pendencias.length ? ' lcp-pendente' : '')} aria-live="polite">
      <div><span>Silk · {silk.nota == null ? 'Sem nota' : fmt(silk.nota) + ' / 100'}</span>
        <strong>{silk.recomendacao}</strong></div>
      <div><span>Piso por {unidade}</span><strong>{real(calc.piso)}</strong></div>
      <div><span>Alvo por {unidade}</span><strong>{real(calc.alvo)}</strong></div>
      <div><span>Menor margem</span><strong>{porcentagem(calc.margem)}</strong></div>
    </div>
    <div className="lcp-avisos">
      <ListaAlertas titulo="Impedimentos" mensagens={silk.bloqueios} />
      <ListaAlertas titulo="A confirmar" mensagens={silk.pendencias} />
    </div>
    <section className="lcp-card">
      <h3>{tabela ? 'Credenciamento · valor da tabela' : 'Simulação de lance por unidade'}</h3>
      <p className="lcp-legenda">{tabela ? 'A tabela fixa orienta a adesão. O credenciamento não garante pedidos.' :
        'Use o preço deste item. A simulação é interna e não envia lances.'} Valores em reais, até quatro casas decimais.</p>
      <div className="lcp-grid">
        <label className="lcp-field">Unidade do item<input placeholder="Ex. m², peça" maxLength={200}
          value={p.unidade || ''} onChange={e => preco({ unidade: e.target.value })} /></label>
        <Numero nome={tabela ? 'Tabela por unidade (R$)' : 'Referência unitária (R$)'} valor={p.referencia}
          mudar={referencia => preco({ referencia })} />
        {!tabela && <Numero nome="Lance por unidade (R$)" valor={p.lance} minimo={0.0001} mudar={lance => preco({ lance })} />}
      </div>
      <div className={'lcp-conferencia' + (ref.divergente ? ' lcp-atencao' : '')}>
        <span>{fmt(comando.quantidade,0,4)} {unidade} × {real(p.referencia > 0 ? p.referencia : null,4)} = <b>{real(ref.calculado)}</b></span>
        <span>Total publicado <b>{real(ref.publicado,4)}</b></span>
        {ref.divergente && <b>Diferença de {real(ref.diferenca,4)}. Confira o edital e a retificação antes de avançar.</b>}
        {ref.divergente == null && <span>Confirme a quantidade e o total na ficha. Referência zero fica pendente.</span>}
      </div>
    </section>
    <section className="lcp-card">
      <h3>Composição de custos</h3>
      <p className="lcp-legenda">Informe 0 quando o custo não se aplicar. Em branco fica pendente. Separe frete contratado de deslocamento próprio para evitar dupla contagem.</p>
      {CUSTOS_SILK.map(([titulo, chave, partes]) =>
        <div className="lcp-grupo" key={titulo}>
          <h4>{chave === 'quantidade' ? 'Por ' + unidade : titulo} · R$</h4>
          <div className="lcp-grid">
            {Object.entries(partes).map(([k,nome]) => <Numero key={k} nome={nome} valor={p[k]} mudar={v => preco({ [k]: v })} />)}
          </div>
        </div>)}
      <div className="lcp-grupo">
        <h4>Tributos, prazo e margem sobre a venda</h4>
        <div className="lcp-grid">
          <Numero nome="Tributos (%)" taxa valor={p.tributos} mudar={tributos => preco({ tributos })} />
          <Numero nome="Capital ao mês (%)" taxa valor={p.capitalMes} mudar={capitalMes => preco({ capitalMes })} />
          <Numero nome="Dias até receber" inteiro valor={p.dias} mudar={dias => preco({ dias })} />
          <Numero nome="Margem mínima (%)" taxa valor={p.margemMin} mudar={margemMin => preco({ margemMin })} />
          <Numero nome="Margem alvo (%)" taxa valor={p.margemAlvo} mudar={margemAlvo => preco({ margemAlvo })} />
        </div>
      </div>
      <details className="lcp-memoria"><summary>Como o piso é calculado</summary>
        <p>Cada pedido soma os custos por unidade, peça, viagem e ordem. O capital de giro soma juros simples sobre esse custo, pela taxa mensal × dias ÷ 30.</p>
        <p>Piso = custo com capital ÷ quantidade ÷ (1 − tributos − margem mínima). O alvo usa a margem desejada. Ambos sobem até o próximo centavo quando necessário.</p>
        <p>Margem = (receita − tributos − custo com capital) ÷ receita. O maior piso e a menor margem protegem os pedidos simulados, inclusive o menor.</p>
      </details>
    </section>
    <section className="lcp-card">
      <h3>Pedidos possíveis</h3>
      <p className="lcp-legenda">Comece pela menor remessa. A mesma área pode exigir mais peças e viagens. Inclua as visitas de medição e instalação.</p>
      {cenarios.map((c,i) => <div className="lcp-pedido" key={i}>
        <div className="lcp-linha"><h4>Pedido {i+1}</h4>
          <div className="lcp-opcoes">
            {cenarios.length < 3 && <button type="button" className="lc-btn" onClick={() => preco({ cenarios: [...cenarios, { ...c }] })}>Duplicar pedido {i+1}</button>}
            {cenarios.length > 1 && <button type="button" className="lc-btn" onClick={() => preco({ cenarios: cenarios.filter((_,j) => i !== j) })}>Remover pedido {i+1}</button>}
          </div>
        </div>
        <div className="lcp-grid">
          <Numero nome={'Quantidade (' + unidade + ') · pedido ' + (i+1)} minimo={0.0001} valor={c?.quantidade} mudar={quantidade => alterar(i,{ quantidade })} />
          <Numero nome={'Peças · pedido ' + (i+1)} inteiro valor={c?.pecas} mudar={pecas => alterar(i,{ pecas })} />
          <Numero nome={'Viagens · pedido ' + (i+1)} inteiro valor={c?.viagens} mudar={viagens => alterar(i,{ viagens })} />
        </div>
        <Memoria dados={calc.cenarios[i]} />
      </div>)}
      {cenarios.length < 3 && <button type="button" className="lc-btn" onClick={() => preco({ cenarios: [...cenarios, { ...exemplo }] })}>+ Simular outro pedido</button>}
      <label className="lcp-field">Fonte de preços (HTTPS)<input type="url" placeholder="https://" maxLength={4096}
        value={comando.fontePreco || ''} onChange={e => onChange({ fontePreco: e.target.value })} /></label>
      <label className="lcp-field">Premissas de preço e riscos<textarea rows={2} maxLength={2000} placeholder="Data da cotação, menor remessa, prazo de recebimento e incertezas"
        value={comando.justificativaPreco || ''} onChange={e => onChange({ justificativaPreco: e.target.value })} /></label>
    </section>
    <section className="lcp-card">
      <div className="lcp-linha"><h3>Pontuação Silk</h3>
        <strong>{silk.nota == null ? 'Sem nota' : fmt(silk.nota) + ' / 100'} · {silk.recomendacao}</strong></div>
      <p className="lcp-legenda">Avalie de 0 a 100 com evidências. Use 0 para desempenho insuficiente e 100 para pleno atendimento. Deixe em branco o que desconhece. A nota mede prioridade interna e não prevê vitória.</p>
      <div className="lcp-notas">
        <div className="lcp-nota lcp-head"><span>Critério</span><span>Nota</span><span>Peso %</span><span>Pontos</span></div>
        {parcelas.map(({ chave, nome, nota, pontos }) => <div className="lcp-nota" key={chave}>
          <div><b>{nome}</b><div className="lcp-barra" aria-hidden="true"><i style={{ width: (nota || 0) + '%' }} /></div></div>
          {chave === 'margem' ? <span>{fmt(nota)}<small>Automática</small></span> :
            <Numero nome={'Nota · ' + nome} compacto taxa valor={a[chave]} mudar={v => avaliar({ [chave]: v })} />}
          <Numero nome={'Peso · ' + nome} compacto taxa valor={pesos[chave]} mudar={v => onChange({ pesos: { ...pesos, [chave]: v } })} />
          <b>{fmt(pontos)}</b>
        </div>)}
      </div>
      <div className="lcp-linha">
        <strong className={silk.somaPesos === 100 ? '' : 'lcp-atencao'}>Pesos · {fmt(silk.somaPesos,0,4)} / 100%</strong>
        <button type="button" className="lc-btn" onClick={() => onChange({ pesos: { ...PESOS_SILK } })}>Restaurar pesos sugeridos</button>
      </div>
      <details className="lcp-memoria"><summary>Entender a nota e os bloqueios</summary>
        <p>Cada nota vale seu peso × nota ÷ 100. A margem vale 0 abaixo do piso, 50 no mínimo e sobe proporcionalmente até 100 no alvo. Se mínimo e alvo coincidirem, o alvo prevalece.</p>
        <p>A partir de 85 pontos, priorizar. De 70 a menos de 85, avaliar. De 50 a menos de 70, reserva. Abaixo de 50, baixa prioridade. Pendências e impedimentos prevalecem mesmo com peso zero.</p>
        <p>Para comparar preços, confira unidade, material, volume, local, frete e instalação. Um único preço vencedor é insuficiente para avaliar o mercado.</p>
      </details>
      <label className="lcp-field">Justificativa das notas<textarea rows={3} maxLength={2000}
        placeholder="Registre as fontes, itens comparáveis e limitações da análise" value={a.justificativa || ''}
        onChange={e => avaliar({ justificativa: e.target.value })} /></label>
    </section>
  </div>
}
