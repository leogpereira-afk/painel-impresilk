import React, { useState } from 'react';
import { FileSpreadsheet, FileText } from 'lucide-react';
import { gerarExcelComando, gerarPDFComando, LIMITE_PDF, MAX_FICHAS } from '../../lib/licitacoes-relatorios-comando.mjs';
import './ExportarComando.css';

const tipos = {pdf:'application/pdf',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'};

export default function ExportarComando({linhas,agora,filtros,titulo,modoReuniao}) {
  const [aviso,setAviso] = useState(null);
  const n = linhas?.length || 0;
  const invalido = !n || n>MAX_FICHAS;
  const erro = aviso && aviso.linhas===linhas && aviso.reuniao===modoReuniao && aviso.erro;
  const ajuda = !n ? 'Nenhuma ficha para exportar.' : n>MAX_FICHAS ? 'Filtre até 5.000 fichas para exportar.' :
    [modoReuniao?'Reunião · sem valores ou dados internos':'Uso interno', n+' ficha'+(n===1?'':'s'),
      n>LIMITE_PDF?'PDF com as primeiras '+LIMITE_PDF+'. Excel completo.':''].filter(Boolean).join(' · ');

  function baixar(tipo) {
    if (invalido) return;
    setAviso(null);
    try {
      // Síncrono no gesto do usuário. Sem pré-geração, rede ou arquivo pendente entre modos.
      const gerar = tipo==='pdf' ? gerarPDFComando : gerarExcelComando;
      const bytes = gerar({linhas, agora, filtros, titulo, modoReuniao});
      const url=URL.createObjectURL(new Blob([bytes],{type:tipos[tipo]}));
      const a=document.createElement('a');
      try {
        a.href=url;
        const dia=/^\d{4}-\d{2}-\d{2}/.exec(agora||'')?.[0] || 'recorte';
        a.download='licitacoes-'+(modoReuniao?'reuniao-':'interno-')+dia+'.'+tipo;
        document.body.appendChild(a);
        a.click();
      } finally {
        a.remove();
        setTimeout(()=>URL.revokeObjectURL(url),30000);
      }
    } catch (e) {
      setAviso({linhas,reuniao:modoReuniao,erro:e instanceof RangeError?'Não foi possível gerar o arquivo. Reduza o recorte ou revise os campos longos.':'Falha ao exportar. Confira os dados e tente novamente.'});
    }
  }

  return <div className="lc-exportar" role="group" aria-label="Exportar licitações filtradas">
    <button className="lc-btn" type="button" disabled={invalido} onClick={()=>baixar('pdf')}>
      <FileText size={16} aria-hidden="true"/> PDF executivo
    </button>
    <button className="lc-btn" type="button" disabled={invalido} onClick={()=>baixar('xlsx')}>
      <FileSpreadsheet size={16} aria-hidden="true"/> Excel (.xlsx)
    </button>
    <span className="lc-muted">{ajuda}</span>
    {erro && <span role="alert" className="lc-error">{erro}</span>}
  </div>;
}
