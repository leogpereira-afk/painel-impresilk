import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Building2, Car, Cog, Monitor, Shield, Wrench } from 'lucide-react';
import { podeAbrir } from '../../lib/sessao.js';
import { galeriaFotosManual } from '../../lib/fotos-manuais.js';
import { criarLeitorFotosManutencao } from '../../lib/calc/fotos-manutencao.js';
import { lerBens } from '../../services/patrimonio.js';
import { listarFotos, resumoFotos } from '../../services/fotos.js';

const LeitorFotos = createContext(null);
const icones = { veiculo: Car, maquina: Cog, predial: Building2, informatica: Monitor, seguranca: Shield };

export function ProvedorFotosManutencao({ itens, children }) {
  const inventario = podeAbrir('inventario-valores');
  const seguranca = podeAbrir('seguranca');
  const ler = useMemo(() => {
    if (!inventario || !itens?.length) return null;
    const permitidos = seguranca ? itens : itens.filter(i => i.tipo !== 'seguranca');
    return criarLeitorFotosManutencao(permitidos, { lerBens, listarFotos, resumoFotos });
  }, [inventario, seguranca, itens]);
  return <LeitorFotos.Provider value={ler}>{children}</LeitorFotos.Provider>;
}

export function FotoManutencao({ item, compacta = false }) {
  const ler = useContext(LeitorFotos);
  const ref = useRef(null);
  const [capa, setCapa] = useState(null);
  const id = item?.id;
  useEffect(() => {
    setCapa(null);
    if (!ler || !id) return;
    let ativo = true;
    const carregar = async () => {
      const fotos = await ler(id);
      if (ativo) setCapa({ id, ler, galeria: galeriaFotosManual(null, fotos) });
    };
    let observador;
    if (typeof IntersectionObserver === 'undefined') carregar();
    else {
      observador = new IntersectionObserver(eventos => {
        if (!ativo || !eventos.some(e => e.isIntersecting)) return;
        observador.disconnect();
        carregar();
      }, { rootMargin: '100px' });
      observador.observe(ref.current);
    }
    return () => { ativo = false; observador?.disconnect(); };
  }, [id, ler]);

  // Uma mudança de item ou de acesso retira a imagem já no primeiro render.
  const url = capa && capa.id === id && capa.ler === ler && capa.galeria[0]?.url;
  const Icone = icones[item?.tipo || item?.familia] || Wrench;
  const tamanho = compacta ? 'h-[38px] w-[38px]' : 'h-[46px] w-[54px] sm:h-14 sm:w-16';
  return <span ref={ref} className={`pat-foto-manutencao relative grid shrink-0 place-items-center overflow-hidden rounded-lg bg-slate-100 text-slate-500 dark:bg-slate-700 dark:text-slate-300 ${tamanho}`}>
    {url ? <img key={url} src={url} alt={`Foto de ${item.nome || 'equipamento'} no patrimônio`}
      className="absolute inset-0 h-full w-full object-contain" loading="lazy" decoding="async" referrerPolicy="no-referrer"
      onError={() => setCapa(atual => atual === capa ? { ...capa, galeria: capa.galeria.slice(1) } : atual)} />
      : <Icone size={compacta ? 19 : 27} strokeWidth={1.7} aria-hidden="true"/>}
  </span>;
}
