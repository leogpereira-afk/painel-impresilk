import {useApp} from '../config/store.jsx';

export default function EstadoMarcacoes({children}) {
  const {aguardandoMarcacoes, problemaDaRota, tentarNovamente} = useApp();
  if (!aguardandoMarcacoes) return children;
  if (!problemaDaRota) return <p role="status" className="p-4 text-sm">Conferindo as marcações…</p>;
  return <div role="alert" className="rounded-xl border p-4 text-sm">
    {problemaDaRota} <button type="button" className="underline" onClick={tentarNovamente}>Tentar novamente</button>
  </div>;
}
