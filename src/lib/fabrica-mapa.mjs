import {ORIGEM_IMPRESILK} from '../../supabase/functions/_shared/licitacoes-rotas.mjs';

const alvos={
  23:'Mercado Municipal de Montes Claros',21:'Parque de Exposições João Alencar Athayde',
  34:'Catedral Nossa Senhora Aparecida',17:'Unimontes, Avenida Rui Braga',
  24:'Montes Claros Shopping Center',25:'Terminal Rodoviário Hildeberto Alves de Freitas',
  29:'Aeroporto Mário Ribeiro',28:'Parque Municipal Milton Prates',
  38:'Hospital Universitário Clemente de Faria',
};
export const sede=ORIGEM_IMPRESILK;
export const mapaSede='https://www.google.com/maps?'+new URLSearchParams({q:sede,output:'embed'});
export const mapaPino='https://www.google.com/maps/search/?api=1&query=-16.7126121,-43.8594299';
export const fontesOficiais=[
 ['Impresilk','https://www.impresilk.com.br/'],['@impresilk','https://www.instagram.com/impresilk/'],
 ['Escola Impresilk','https://leogpereira-afk.github.io/pops-fabricacao/'],
 ['Organograma','https://leogpereira-afk.github.io/painel-impresilk/organograma'],
 ['Painel do RH','https://leogpereira-afk.github.io/impresilkrh/painel'],
 ['IBGE · Montes Claros','https://www.ibge.gov.br/cidades-e-estados/mg/montes-claros'],
 ['OpenStreetMap · ODbL','https://www.openstreetmap.org/copyright'],
 ['OSRM · Trajetos','https://project-osrm.org/'],
];
export function pedidoDeMapa(d) {
  if (typeof d!=='string') return null;
  if (Object.hasOwn(alvos,d)) return {tipo:'rota',alvo:alvos[d]+', Montes Claros, MG'};
  if (['sede','fontes','livre'].includes(d)) return {tipo:d,alvo:''};
  if (/^pop-[a-z]{2,5}-[0-9]{2}$/.test(d)) return {tipo:'escola',alvo:d};
  return null;
}
export function rotaMaps(modo,local,parada,meio) {
  if (!['ida','volta','chegar'].includes(modo)|| !['driving','walking','bicycling','transit'].includes(meio)) return null;
  const p=new URLSearchParams({api:'1',travelmode:meio});
  if(modo==='chegar') p.set('destination',sede);
  else {
    const lugar=String(local||'').trim().slice(0,200);
    if (!lugar) return null;
    p.set('origin',modo==='ida'?sede:lugar);
    p.set('destination',modo==='ida'?lugar:sede);
    if(parada?.trim() && meio==='driving') p.set('waypoints',parada.trim().slice(0,200));
  }
  return 'https://www.google.com/maps/dir/?'+p;
}
