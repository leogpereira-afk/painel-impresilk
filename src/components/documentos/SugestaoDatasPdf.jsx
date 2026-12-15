import { useEffect, useState } from 'react';
import { dataLonga } from '../../lib/format.js';
import { lerDatasPdf } from '../../lib/licitacoes-datas-pdf.mjs';

export default function SugestaoDatasPdf({ arquivo, item, setItem, disabled }) {
  const pdf = arquivo?.type === 'application/pdf' || /\.pdf$/i.test(arquivo?.name || '') ? arquivo : null;
  const [leitura, setLeitura] = useState(null);

  useEffect(() => {
    setLeitura(null);
    if (!pdf || pdf.size > 3 * 1024 * 1024) return;
    const controle = new AbortController();
    const falha = () => setLeitura({ pdf, mensagem: 'Não foi possível ler o PDF. Preencha as datas manualmente.' });
    const prazo = setTimeout(() => { controle.abort(); falha(); }, 15000);
    lerDatasPdf(pdf, controle.signal)
      .then(datas => {
        if (controle.signal.aborted) return;
        const mensagem = datas.emissao || datas.validade
          ? 'Confira as datas encontradas no PDF e aplique as que desejar.'
          : 'Não foi possível identificar datas com segurança. Confira o PDF e preencha os campos.';
        setLeitura({ pdf, mensagem, datas });
      })
      .catch(() => { if (!controle.signal.aborted) falha(); })
      .finally(() => clearTimeout(prazo));
    return () => { clearTimeout(prazo); controle.abort(); };
  }, [pdf]);

  if (!pdf) return null;
  if (pdf.size > 3 * 1024 * 1024) return <p className="doc-note doc-wide" role="alert">Selecione um PDF de até 3 MB.</p>;
  if (leitura?.pdf !== pdf) return <p className="doc-note doc-wide" role="status">Lendo datas neste dispositivo…</p>;
  const { mensagem, datas } = leitura;
  return <div className="doc-wide doc-notice" role="status">
    <p>{mensagem}</p>
    {datas && (datas.emissao || datas.validade) && <div className="doc-actions mt-2">
      {Object.entries(datas).map(([campo, valor]) => {
        const aplicada = item[campo] === valor && !(campo === 'validade' && item.semVencimento);
        const nome = campo === 'emissao' ? 'emissão' : 'vencimento';
        const aplicar = () => setItem(atual => campo === 'emissao'
          ? { ...atual, emissao: valor }
          : { ...atual, validade: valor, semVencimento: false });
        return <button key={campo} type="button" className="btn-outline max-w-full whitespace-normal" disabled={disabled || aplicada} onClick={aplicar}>
          {aplicada ? 'Preenchido' : 'Aplicar'} · {nome} {dataLonga(valor)}
        </button>;
      })}
    </div>}
  </div>;
}
