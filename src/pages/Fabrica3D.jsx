import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Box, ArrowLeft } from 'lucide-react';
import { listarFotos } from '../services/fotos.js';
import { fotoParaConferencia } from '../lib/fabrica-comparar.mjs';
import { API } from '../lib/api.js';
import { comCracha } from '../lib/sessao.js';
import { abrirPacote, destinoPainel, estadoFabrica } from '../lib/fabrica-3d.mjs';
import { referenciasDaFabrica, referenciaPermitida } from '../lib/fabrica-referencias.mjs';
import { canalOperacional } from '../lib/fabrica-operacao.mjs';
import { atenderTrilha, canalDoSimulado, destinoEscola, guiasDaEscola } from '../lib/fabrica-escola.mjs';
import { canalDaEquipe } from '../lib/fabrica-equipe.mjs';
import FabricaVisor from './FabricaVisor.jsx';
import {postosVisor} from '../lib/fabrica-visor.mjs';
import FabricaApoio from './FabricaApoio.jsx';
import { pedidoDeMapa } from '../lib/fabrica-mapa.mjs';
import FabricaReferencia from './FabricaReferencia.jsx';

export default function Fabrica3D({ usuario, treino }) {
  const {key, state} = useLocation();
  const navigate = useNavigate();
  const quadro = useRef(null);
  const guias = useRef(new Map());
  const referencias = useRef(new Map());
  const [visor, mostrarVisor] = useState(null);
  const fecharVisor = useCallback(()=>mostrarVisor(null),[]);
  const verFicha = useCallback(id=>quadro.current?.contentWindow?.postMessage({tipo:'impresilk:fabrica:posto-selecionado',id},'*'),[]);
  const [apoio, abrirApoio] = useState(null);
  const fecharApoio = useCallback(()=>abrirApoio(null),[]);
  const [bem, consultar] = useState(null);
  const cofre = useMemo(() => estadoFabrica(usuario,key), [usuario,key]);
  const [documento, mostrar] = useState('');
  const [erro, avisar] = useState('');
  const [progresso, atualizar] = useState(null);
  const [tentativa, repetir] = useState(0);
  const destino = destinoPainel(state?.origemFabrica);
  function voltar() {
    cofre.encerrar();
    navigate(destino,{replace:true});
  }

  useEffect(() => {
    const controle = new AbortController();
    const {signal} = controle;
    const limite = setTimeout(() => controle.abort('tempo'), 150000);
    const abrir = async () => {
      try {
        const resposta = await comCracha(API + '/painel-fabrica-3d', {signal,cache:'no-store'});
        const html = await abrirPacote(resposta, atualizar);
        if (!signal.aborted) {
          guias.current = guiasDaEscola(html);
          if (treino) {
            if (!html.includes('<meta name="impresilk-modo" content="treino">')) throw Error('Versão incompatível');
            mostrar(html);
          } else {
            referencias.current = referenciasDaFabrica(html);
            mostrar(cofre.preparar(html));
          }
        }
      } catch {
        if (!signal.aborted || signal.reason === 'tempo')
          avisar('Não foi possível abrir a Fábrica 3D. Confira sua conexão e seu acesso ao Painel.');
      } finally { clearTimeout(limite); }
    };
    const inicio = setTimeout(abrir,0);
    return () => { clearTimeout(inicio); clearTimeout(limite); controle.abort(); };
  },[cofre,tentativa,treino]);

  useEffect(() => {
    const simulado=canalDoSimulado(opcoes=>comCracha(API+'/painel-fabrica-3d?simulado=34',opcoes));
    const equipe=treino ? null : canalDaEquipe(opcoes=>comCracha(API + '/painel-organograma',opcoes));
    const operacao=treino ? null : canalOperacional(
      signal=>comCracha(API + '/painel-fabrica-operacao',{cache:'no-store',signal}),
      ()=>{ mostrar(''); avisar('A consulta expirou. Confira sua sessão no Painel.'); }
    );
    let comparacao;
    function receber(evento) {
      const origem = quadro.current?.contentWindow;
      if (!origem || evento.source !== origem || evento.origin !== 'null') return;
      const msg = evento.data;
      if (msg?.tipo === 'impresilk:fabrica:voltar') {
        cofre.encerrar();
        navigate(destino,{replace:true});
      } else if (msg?.tipo === 'impresilk:escola:simulado') {
        void simulado.atender(msg, evento.ports);
      } else if (msg?.tipo === 'impresilk:escola:trilha') {
        const resposta = atenderTrilha(usuario, msg);
        if (resposta) origem.postMessage(resposta, '*');
      } else if (msg?.tipo === 'impresilk:escola:abrir') {
        const pedido = destinoEscola(msg.destino, msg.id, guias.current);
        if (pedido) {
          abrirApoio(pedido);
          origem.postMessage({tipo:'impresilk:escola:aberta'}, '*');
        }
      } else if (treino) {
        return;
      } else if (msg?.tipo === 'impresilk:fabrica:operacao') {
        if (evento.ports?.length===1) void operacao.atender(evento.ports[0]);
      } else if (msg?.tipo === 'impresilk:fabrica:visor') {
        const opcoes=postosVisor(msg);
        if (opcoes.length) mostrarVisor({opcoes,alvo:opcoes.some(o=>o.id===msg.alvo)?msg.alvo:''});
      } else if (msg?.tipo === 'impresilk:fabrica:referencia') {
        operacao.visitar(msg.pagina);
      } else if (msg?.tipo === 'impresilk:fabrica:equipe') {
        if (evento.ports?.length===1) void equipe.atender(evento.ports[0]);
      } else if (msg?.tipo === 'impresilk:fabrica:perfil') {
        const ficha=equipe.perfil(msg.chave);
        if (ficha) abrirApoio(ficha);
      } else if (msg?.tipo === 'impresilk:fabrica:cidade') {
        const pedido=pedidoDeMapa(msg.destino);
        if (pedido) abrirApoio(pedido);
      } else if (msg?.tipo === 'impresilk:fabrica:comparar') {
        comparacao?.abort();
        if (evento.ports?.length === 1) {
          comparacao = new AbortController();
          void fotoParaConferencia(referencias.current,msg,evento.ports[0],{
            api:API,listar:listarFotos,signal:comparacao.signal,
          });
        }
      } else if (msg?.tipo === 'impresilk:fabrica:foto') {
        const ref = referenciaPermitida(referencias.current,msg);
        if(ref?.foto) {
          consultar(ref);
          origem.postMessage({tipo:'impresilk:fabrica:foto-status',ok:true},'*');
        }
        else origem.postMessage({tipo:'impresilk:fabrica:foto-status',ok:false},'*');
      } else if (msg?.tipo === 'impresilk:fabrica:gravar') {
        try { cofre.gravar(msg); }
        catch { origem.postMessage({tipo:'impresilk:fabrica:falha'},'*'); }
      }
    }
    window.addEventListener('message', receber);
    return () => { comparacao?.abort(); simulado.fechar(); equipe?.fechar(); operacao?.fechar(); window.removeEventListener('message', receber); };
  },[cofre,navigate,destino,treino,usuario]);

  if (documento) return <><iframe title="Fábrica 3D" ref={quadro} srcDoc={documento}
    sandbox={treino ? 'allow-scripts' : 'allow-scripts allow-downloads allow-modals'} referrerPolicy="no-referrer"
    style={{display:'block',border:0,width:'100%',height:'100dvh',background:'#f4f7f9'}} />
    {visor && !treino && <FabricaVisor key={key} pedido={visor} verFicha={verFicha} encerrar={fecharVisor}/>}
    {apoio && <FabricaApoio key={apoio.chave||apoio.tipo+apoio.alvo} apoio={apoio} fechar={fecharApoio}/>}
    {bem && <FabricaReferencia key={bem.id} bem={bem} fechar={()=>consultar(null)}/>}</>;
  return <main className="grid min-h-screen place-items-center bg-slate-50 p-6 text-center text-slate-900">
    <section className="max-w-md">
      <Box size={42} className="mx-auto mb-4 text-teal-700" aria-hidden="true" />
      <h1 className="text-2xl font-bold">Fábrica 3D</h1>
      <p role="status" className="my-4 text-sm">{erro || (progresso === 100
        ? 'Preparando a vista 3D…' : 'Carregando a fábrica' + (progresso == null ? '…' : ' · ' + progresso + '%'))}</p>
      {erro ? <button className="rounded-lg bg-teal-700 px-4 py-3 font-semibold text-white"
        onClick={() => {avisar('');atualizar(null);repetir(t => t+1);}}>Tentar novamente</button>
        : <progress value={progresso ?? undefined} max={100} aria-label="Carregamento da fábrica" />}
      <button onClick={voltar} className="mx-auto mt-4 flex items-center gap-2 p-3 text-sm font-semibold text-teal-700">
        <ArrowLeft size={17} /> Voltar ao Painel</button>
    </section>
  </main>;
}
