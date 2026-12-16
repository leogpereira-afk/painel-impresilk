import { useState } from 'react';
import {
  ChartNoAxesCombined, ChartSpline, ClipboardCheck, Clock3, Download, FileCheck2, Target, UserRound,
} from 'lucide-react';
import logoImpresilk from '../../../assets/brand/logo-color.png';
import { loadPDFLogo } from '../../../lib/pdf-logo.mjs';
import { escopoRelatorios, gerarPdfConsultoria, TITULOS } from './pdfConsultoria.js';
import './relatorios.css';

const relatorios = {
  executivo: [ChartNoAxesCombined, 'Etapas, notas da equipe, entregas, alertas e investimento.'],
  individual: [UserRound, 'Perfil, pontuação, evidências e próximos passos.'],
  evolucao: [ChartSpline, 'Competências, evolução mensal e comparações por pessoa.'],
  comprometimento: [Target, 'Comprometimento, cumprimento dos prazos e tempo médio de resposta.'],
  ferramentas: [Clock3, 'Prazos, respostas e devolutivas do consultor em horas úteis.'],
  servico: [ClipboardCheck, 'Qualidade do serviço e histórico de avaliações dos consultores.'],
  final: [FileCheck2, 'Primeira e última avaliação, etapas, pendências e retorno financeiro.'],
};

// A foto vem exclusivamente do perfil que o servidor liberou. O canvas recorta e
// reencoda a imagem, sem metadados nem requisição a endereços de terceiros.
async function miniatura(src) {
  if (!/^data:image\/(?:jpeg|png|webp);base64,/i.test(src || '')) return null;
  const img = new Image();
  img.src = src;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = c.height = 180;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, 180, 180);
  g.arc(90, 90, 90, 0, Math.PI * 2);
  g.clip();
  const lado = Math.min(img.naturalWidth, img.naturalHeight);
  g.drawImage(img, (img.naturalWidth - lado) / 2, (img.naturalHeight - lado) / 2, lado, lado, 0, 0, 180, 180);
  const base64 = c.toDataURL('image/jpeg', 0.9).split(',')[1];
  return Uint8Array.from(atob(base64), b => b.charCodeAt(0));
}

export async function baixarRelatorio({ item, indicadores, tipo, rhId, signal }) {
  signal?.throwIfAborted();
  const escopo = escopoRelatorios(item, indicadores);
  const pessoa = tipo === 'individual' && escopo.gerir ? item.envolvidos?.find(p => p.rhId === rhId) : null;
  const [logo, foto] = await Promise.all([
    loadPDFLogo(logoImpresilk).catch(() => null),
    miniatura(pessoa?.fotoDataUrl).catch(() => null),
  ]);
  signal?.throwIfAborted();
  const agora = new Date();
  const bytes = gerarPdfConsultoria({
    item, tipo, rhId, logo, foto, agora, simulacao: import.meta.env.MODE === 'review',
  });
  const dia = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(agora);
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
  const link = document.createElement('a');
  try {
    link.href = url;
    link.download = 'Impresilk-consultoria-' + tipo + '-' + dia + '.pdf';
    document.body.append(link);
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
}

export default function Relatorios({ item, indicadores, ocupado, relatorio, selecionado }) {
  const { tipos, pessoas, gerir } = escopoRelatorios(item, indicadores);
  const [manual, escolher] = useState(null);
  const escolha = manual && manual.ficha === item.id && manual.destino === selecionado ? manual.id : selecionado;
  const rhId = pessoas.length === 1 ? pessoas[0].rhId : pessoas.find(p => p.rhId === escolha)?.rhId || '';
  if (!tipos.length) return null;
  return (
    <section className="csr-relatorios" aria-label="Relatórios em PDF">
      <div>
        <div className="cs-kicker">Consultorias</div>
        <h2>Relatórios em PDF</h2>
        <p className="cs-muted">
          {gerir
            ? 'Os relatórios da gestão contêm informações internas. Confira o destinatário antes de compartilhar.'
            : 'Cada arquivo inclui somente as informações disponíveis neste acesso.'}
        </p>
      </div>
      <div className="csr-grade">
        {tipos.map(tipo => {
          const [Icone, descricao] = relatorios[tipo];
          const individual = tipo === 'individual';
          return (
            <article key={tipo} className={'cs-card csr-opcao' + (tipo === 'executivo' ? ' csr-principal' : '')}>
              <div>
                <h3><Icone size={18} aria-hidden="true" />{TITULOS[tipo]}</h3>
                <p className="cs-muted">{descricao}</p>
              </div>
              {individual && (
                <label className="cs-form">
                  Participante
                  <select value={rhId} onChange={e => escolher({ ficha: item.id, destino: selecionado, id: e.target.value })} disabled={ocupado || !pessoas.length}>
                    <option value="">{pessoas.length ? 'Escolha uma pessoa' : 'Sem participantes'}</option>
                    {pessoas.map(p => (
                      <option key={p.rhId} value={p.rhId}>{[p.nome, p.cargo, p.area].filter(Boolean).join(' · ')}</option>
                    ))}
                  </select>
                </label>
              )}
              <button
                type="button"
                className={'cs-btn' + (tipo === 'executivo' ? ' cs-primary' : '')}
                disabled={ocupado || (individual && !rhId)}
                onClick={() => relatorio(tipo, individual ? rhId : '')}
                aria-label={'Baixar PDF de ' + TITULOS[tipo]}
              >
                <Download size={16} aria-hidden="true" /> Baixar PDF
              </button>
            </article>
          );
        })}
      </div>
    </section>
  );
}
