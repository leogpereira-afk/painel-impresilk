import { AtalhosNfContext } from '../../hooks/atalhosNfContext.js';
import { useContext, useEffect, useState } from 'react';
import { FileSpreadsheet, FolderOpen } from 'lucide-react';
import { chamarComercial } from '../../services/comercial.js';

const ATALHOS = [
  { chave: 'planilha', nome: 'Planilha de emissão de NF', Icone: FileSpreadsheet },
  { chave: 'pasta', nome: 'Pasta de NF', Icone: FolderOpen },
  { chave: 'pagamento', nome: 'Solicitação de pagamento', Icone: FileSpreadsheet },
];

export default function AtalhosNf() {
  const memoria = useContext(AtalhosNfContext);
  const [links, setLinks] = useState(null);
  const [erro, setErro] = useState(false);
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    if (memoria?.current?.expira > Date.now()) {
      setLinks(memoria.current.links);
      return;
    }
    const controle = new AbortController();
    chamarComercial('atalhosNf', {}, controle.signal)
      .then(destinos => {
        if (controle.signal.aborted) return;
        const completos = ATALHOS.every(({chave}) => destinos[chave]);
        if (completos && memoria) memoria.current = {links: destinos, expira: Date.now() + 60000};
        setLinks(destinos);
        setErro(!completos);
      })
      .catch(() => { if (!controle.signal.aborted) setErro(true); });
    return () => controle.abort();
  }, [tentativa, memoria]);

  return (
    <nav className="com-atalhos-nf sem-impressao" aria-label="Notas fiscais e pagamentos" aria-busy={!links && !erro}>
      {ATALHOS.map(({ chave, nome, Icone }) => {
        const conteudo = <><Icone size={17} aria-hidden="true"/><span>{nome}</span></>;
        return links?.[chave]
          ? <a key={chave} className="btn-outline" href={links[chave]} target="_blank" rel="noopener noreferrer">{conteudo}</a>
          : <button key={chave} className="btn-outline" disabled title={links || erro ? 'Atalho indisponível' : 'Carregando atalho'}>{conteudo}</button>;
      })}
      {erro && <div role="status" className="com-nf-aviso">Não foi possível carregar os atalhos.{' '}
        <button type="button" className="com-link" onClick={() => { setErro(false); setTentativa(n => n + 1); }}>Tentar novamente</button>
      </div>}
    </nav>
  );
}
