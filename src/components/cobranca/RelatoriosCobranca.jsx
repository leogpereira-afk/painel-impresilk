import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft, BriefcaseBusiness, CalendarDays, ChartColumn, ClipboardList,
  Download, FileChartColumn, FileClock, ReceiptText, UsersRound,
} from 'lucide-react';
import marca from '../../assets/brand/logo-color.png';
import { loadPDFLogo } from '../../lib/pdf-logo.mjs';
import { RELATORIOS, bloqueioRelatorio, clientesRelatorio, vendedoresRelatorio, gerarPdfCobranca } from './pdfCobranca.js';
import './relatorios.css';

const opcoes = {
  executivo: [FileChartColumn, 'Dinheiro parado, promessas vencidas, próximos contatos e entregas a faturar.'],
  vencidos: [FileClock, 'Títulos por cliente, vencimento, atraso e saldo após as baixas parciais.'],
  faturar: [ReceiptText, 'Entregas confirmadas com venda líquida, valor já coberto e saldo a faturar.'],
  vendedor: [BriefcaseBusiness, 'Saldos e prazos por carteira. Vendas compartilhadas têm um grupo próprio.'],
  cliente: [UsersRound, 'Resumo da carteira ou ficha detalhada de um cliente com títulos e O.S.'],
  plano: [ClipboardList, 'Pontuação Silk por cliente, situação da promessa e próxima ação da equipe.'],
  analise: [ChartColumn, 'Comparação de períodos e distribuição dos saldos por mês de origem.'],
};

async function baixar(opcoes, signal) {
  const logo = await loadPDFLogo(marca).catch(() => null);
  if (signal.aborted) return;
  const { visao, tipo, periodo, hoje } = opcoes;
  const dados = gerarPdfCobranca({
    ...opcoes, logo, visao: { ...visao, simulacao: visao.simulacao || import.meta.env.MODE === 'review' },
  });
  const url = URL.createObjectURL(new Blob([dados], { type: 'application/pdf' }));
  const link = document.createElement('a');
  try {
    link.href = url;
    link.download = ['Impresilk-cobranca', tipo, tipo === 'analise' && periodo, hoje].filter(Boolean).join('-') + '.pdf';
    document.body.append(link);
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
}

export default function RelatoriosCobranca({ visao, analise, hoje, periodo, aoPeriodo, aoFechar }) {
  const [cliente, escolherCliente] = useState('');
  const [vendedor, escolherVendedor] = useState('');
  const [ocupado, preparando] = useState('');
  const [erro, avisar] = useState('');
  const atual = useRef(null);
  const clientes = useMemo(() => clientesRelatorio(visao), [visao]);
  const vendedores = vendedoresRelatorio(visao, analise);

  // Cancelar a leitura da marca se o recorte ou a sessão mudar antes de
  // iniciar o download. Uma seleção removida nunca vira "todos" sozinha.
  useEffect(() => () => atual.current?.abort(), [visao, analise, periodo]);
  async function exportar(tipo) {
    if (atual.current) return;
    avisar('');
    preparando(tipo);
    const controle = new AbortController();
    atual.current = controle;
    try {
      await baixar({
        visao, analise, hoje, periodo, tipo,
        cliente: tipo === 'cliente' ? cliente : '',
        vendedor: tipo === 'vendedor' ? vendedor : '',
      }, controle.signal);
      if (controle.signal.aborted) avisar('Os dados mudaram. Confira o recorte antes de baixar novamente.');
    } catch {
      avisar('Não foi possível gerar o PDF. Confira os filtros e tente novamente.');
    } finally {
      preparando('');
      atual.current = null;
    }
  }

  return (
    <section className="car-relatorios" aria-label="Relatórios de cobrança">
      <header className="car-topo">
        <div>
          <h2>Relatórios em PDF</h2>
          <p className="ca2-sutil">Uso interno. Os totais seguem os filtros ativos e incluem todas as páginas da carteira.</p>
        </div>
        {aoFechar && <button type="button" className="ca2-btn" onClick={aoFechar}>
          <ArrowLeft size={16} aria-hidden="true" /> Voltar
        </button>}
      </header>
      {erro && <p className="car-aviso" role="alert">{erro}</p>}
      <div className="car-grade" aria-busy={!!ocupado}>
        {Object.entries(RELATORIOS).map(([tipo, titulo]) => {
          const [Icone, descricao] = opcoes[tipo];
          const principal = tipo === 'executivo';
          const lista = tipo === 'cliente' ? clientes : tipo === 'vendedor' ? vendedores : null;
          const escolhido = tipo === 'cliente' ? cliente : vendedor;
          const escolher = tipo === 'cliente' ? escolherCliente : escolherVendedor;
          // Uma chave interna pode conter documento. Usar índices nas opções
          // e conservar a chave em memória para mudanças na ordem da lista.
          const indice = lista && escolhido ? lista.findIndex(l => l.chave === escolhido) : '';
          const fora = indice === -1;
          const bloqueio = bloqueioRelatorio(tipo, visao, analise)
            || (fora ? 'Escolha novamente. A seleção saiu do recorte.' : '');
          const rotulo = tipo === 'cliente' ? 'Cliente' : 'Vendedor';
          return (
            <article key={tipo} className={'ca2-card car-opcao' + (principal ? ' car-destaque' : '')}>
              <div>
                <h3><Icone size={19} aria-hidden="true" />{titulo}</h3>
                <p className="ca2-sutil">{descricao}</p>
              </div>
              {lista && (
                <label className="ca2-label">
                  {rotulo}
                  <select
                    aria-label={rotulo}
                    value={indice}
                    disabled={!!ocupado || !lista.length && !fora}
                    onChange={e => escolher(e.target.value === '' ? '' : lista[e.target.value].chave)}
                  >
                    <option value="">{tipo === 'cliente' ? 'Todos os clientes' : 'Todas as carteiras'}</option>
                    {fora && <option value={-1} disabled>Fora do recorte</option>}
                    {lista.map((l, i) => <option key={l.chave} value={i}>{l.rotulo || l.nome}</option>)}
                  </select>
                </label>
              )}
              {tipo === 'analise' && (
                <label className="ca2-label">
                  <span><CalendarDays size={15} aria-hidden="true" /> Período da análise</span>
                  <select value={periodo} disabled={!!ocupado} onChange={e => aoPeriodo(e.target.value)}>
                    <option value="mes">Mês</option>
                    <option value="semestre">Semestre</option>
                    <option value="ano">Ano</option>
                  </select>
                </label>
              )}
              {bloqueio && <p className="car-aviso" role="status">{bloqueio}</p>}
              <button
                type="button" disabled={!!bloqueio || !!ocupado}
                className={'ca2-btn' + (principal ? ' ca2-principal' : '')}
                aria-label={'Baixar PDF de ' + titulo}
                onClick={() => exportar(tipo)}
              >
                <Download size={16} aria-hidden="true" />
                {ocupado === tipo ? 'Preparando…' : 'Baixar PDF'}
              </button>
            </article>
          );
        })}
      </div>
    </section>
  );
}
