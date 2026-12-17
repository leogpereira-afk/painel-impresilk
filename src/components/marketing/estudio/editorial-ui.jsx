import {useId} from 'react';
import { Check, Clock3, AlertTriangle, Pause, Circle } from 'lucide-react';
import './editorial-estilo.css';

export const quando = s => {
  if (!s) return 'A definir';
  const d = s.length>16 ? new Date(s) : new Date(s.length === 10 ? s + 'T12:00:00-03:00' : s + ':00-03:00');
  return Number.isFinite(+d) ? d.toLocaleString('pt-BR', { timeZone:'America/Sao_Paulo', day:'2-digit',month:'2-digit',year:'numeric',...(s.length === 10 ? {} : {hour:'2-digit',minute:'2-digit'}) }) : 'A definir';
};
export const agoraLocal = () => new Date(Date.now() - 10800000).toISOString().slice(0,16);
export const busca = valor => String(valor ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
export const unicos = lista => [...new Set(lista.filter(Boolean))].sort((a,b) => a.localeCompare(b,'pt-BR'));
export function Campo({nome, valor, alterar, opcoes, vazio, linhas, tipo='text', ...props}) {
  const comuns = {value:valor ?? '', onChange:e=>alterar(e.target.value), ...props};
  return <label className="ed-campo"><span>{nome}</span>
    {opcoes ? <select {...comuns}>
      {vazio !== undefined && <option value="">{vazio}</option>}
      {opcoes.map(o=><option key={o.value ?? o} value={o.value ?? o}>{o.label ?? o}</option>)}
    </select> : linhas ? <textarea rows={linhas} {...comuns}/> : <input type={tipo} {...comuns}/>}
  </label>;
}
export function Marca({valor}) {
  const ok = ['Publicada','Confirmada','Resolvido','Aceito pelo Comercial','Aprovada'].includes(valor);
  const risco = ['A conferir','Falhou','Suspensa','Atrasado'].includes(valor);
  const neutro = ['Cancelada','Encerrada','Ideia','A preparar'].includes(valor);
  const Icone = ok ? Check : risco ? AlertTriangle : neutro ? (valor === 'Cancelada' ? Pause : Circle) : Clock3;
  return <span className={'ed-marca ' + (ok ? 'ed-ok' : risco ? 'ed-risco' : neutro ? 'ed-cinza' : '')}><Icone size={13} aria-hidden="true"/>{valor}</span>;
}

export function Trilha({item}) {
  return <details className="ed-detalhe">
    <summary>Histórico · {item?.historico?.length || 0}</summary>
    <ol className="ed-trilha">
      {[...(item.historico || [])].reverse().map((h,i) => <li key={i}>
        <b>{h.acao}</b><small>{item.versao ? 'V' + h.versao + ' · ' : ''}{h.quem} · {quando(h.em)}</small>
      </li>)}
    </ol>
  </details>;
}

// Ilustrações próprias para o roteiro, sempre distintas de uma foto comprobatória.
export function Ilustracao({p}) {
  const uid = useId().replaceAll(':','');
  const n = [...p.titulo].reduce((s,x) => s+x.charCodeAt(0),0);
  const texto = busca(p.produto);
  const assunto = busca(p.titulo);
  const noite = /iluminad|letra/.test(texto);
  const porta = /porta|vazado|entrada/.test(texto);
  const vitrine = /vitrine|sinalizacao/.test(texto);
  const cor = ['#ce642d','#17596a','#235d9d','#35604a','#855853','#3541a1'][n%6];
  const fundo = noite ? '#233954' : ['#d2e6ef','#f6e0be','#d7ebeb'][n%3];
  const nome = /fenics|expo/.test(texto) ? 'EXPO' : porta ? 'ATELIÊ' : ['NORTE','PONTO','CASA','CENTRO'][n%4];
  const x = 50 + n%24;
  const placa = /placa|bancada|da para ler/.test(assunto);
  const corte = /antes e depois|ou os dois|a noite|manter na reforma/.test(assunto);
  return <svg aria-hidden="true" className="ed-ilustracao" viewBox="0 0 320 174" preserveAspectRatio="xMidYMid slice">
    <defs>
      <linearGradient id={uid+'v'} x1="0" x2="1" y1="0" y2="1"><stop stopColor={noite?'#ffd88b':'#375573'}/><stop offset="1" stopColor={noite?'#b76432':'#93bac4'}/></linearGradient>
      <linearGradient id={uid+'s'} x1="0" x2="1" y1="0" y2=".4"><stop stopColor="#ffffff" stopOpacity=".16"/><stop offset="1" stopColor="#070e24" stopOpacity=".14"/></linearGradient>
      <pattern id={uid+'r'} width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill={cor}/><path d="M1 0V6" stroke="#111827" strokeOpacity=".4" strokeWidth="2"/></pattern>
      <pattern id={uid+'f'} width="15" height="17" patternUnits="userSpaceOnUse"><rect width="15" height="17" fill={cor}/><circle cx="7.5" cy="8.5" r="5" fill="#f5dfbb"/></pattern>
    </defs>
    {porta ? <g>
      <rect width="320" height="174" fill="#e7dbc5"/>
      <path d="M0 0H90V151H0ZM235 0H320V151H235Z" fill="#f8efe1"/>
      <path d="M0 151H320V174H0Z" fill="#958b80"/>
      <path d="M229 154L30 173H0L90 151Z" fill="#343b49" opacity=".24"/>
      <rect x="89" y="9" width="145" height="145" fill="#18293a"/>
      <rect x="99" y="19" width="125" height="131" fill={'url(#'+uid+'v)'}/>
      <path d="M100 106L142 19H163L100 145Z" fill="#fff" opacity=".15"/>
      <path d="M125 19V150M196 19V150" stroke="#101b24" strokeWidth="4"/>
      <rect x="129" y="20" width="65" height="129" fill={cor}/>
      <rect x="133" y="20" width="61" height="129" fill={'url(#'+uid+(/vazado/.test(texto)?'f':'r')+')'}/>
      <rect x="178" y="61" width="5" height="54" rx="2" fill="#142531"/>
      <rect x="177" y="59" width="3" height="54" rx="1.5" fill="#d2c9b2"/>
      <path d="M248 127h29l-4 24h-21Z" fill="#bb7043"/>
      <path d="M263 128Q228 99 245 88Q257 93 263 128Q249 73 265 64Q280 83 263 128Q276 94 288 96Q290 112 263 128" fill="#5d7768"/>
      {/vao/.test(assunto)&&<path d="M84 17H72V151H84M79 17L72 23L65 17M79 151L72 145L65 151M127 158V167H195V158" fill="none" stroke="#29538a" strokeWidth="2"/>}
      {/desenho/.test(assunto)&&<g stroke="#c0d8ef" fill="none"><rect width="157" height="174" fill="#215283" opacity=".95"/><path d="M156 9H89V154H157M157 19H99V150H157M127 19V150M7 154H157M81 0V174M50 9H156M155 19L127 150" strokeWidth="1"/></g>}
      {/junto/.test(assunto)&&<g stroke="#ba4e24" fill="none" strokeWidth="2"><circle cx="180" cy="83" r="17"/><path d="M198 83H237L269 50H312"/><circle cx="112" cy="111" r="14"/><path d="M97 111H68L32 75H7"/></g>}
    </g> : placa ? <g>
      <rect width="320" height="174" fill={noite?'#102d47':'#f6e7cd'}/>
      <path d="M15 174V20H312V161Z" fill={cor}/>
      <path d="M312 20L320 15V162L312 161Z" fill="#141b2c"/>
      <path d="M15 20L20 15H320L312 20Z" fill="#46627d"/>
      <g transform="rotate(-3 160 87)" textAnchor="middle" fontFamily="Arial" letterSpacing="4" fontSize="51" fontWeight="900">
        {Array.from({length:8},(_,i)=><text key={i} x={162-i} y={121-i} fill={i===7?'#fff2c9':i>4?'#ac9e8b':'#182a43'}>{nome}</text>)}
      </g>
      {/luz/.test(assunto)&&[60,160,260].map(x=><g key={x}><path d={'M'+(x-6)+' 31h12l33 102h-78Z'} fill="#ffefb0" opacity=".25"/><rect x={x-11} y="27" width="22" height="7" rx="2" fill="#1a2736"/></g>)}
      {/bancada/.test(assunto)&&<path d="M0 157L320 141V174H0Z" fill="#b7966d"/>}
    </g> : <g>
    <rect width="320" height="174" fill={fundo}/>
    <circle cx={n%2?40:274} cy={29+n%28} r="19" fill={noite?'#fff2d0':'#fff8da'}/>
    {[0,1,2,3,4,5].map(j=><rect key={j} x={j*60-12} y={44+(n*(j+1))%38} width="60" height="110" fill={noite?'#16253b':'#b3c3ce'} opacity={(j%4+1)*.23}/>)}
    <path d="M0 143H320V174H0Z" fill={noite?'#3a4150':'#abb3b7'}/>
    <path d="M0 154H320M0 135L320 147" stroke="#e9e4dd" strokeWidth="3"/>
    <g transform={'translate(' + (x-58) + ' 0)'}>
      <path d="M49 28L251 28L278 44V139L251 148H49Z" fill="#394b5b"/>
      <path d="M47 26H252V148H47Z" fill={noite?'#77839a':'#f2ebde'}/>
      <path d="M48 93H252V146H48Z" fill="#212c38"/>
      <path d="M60 81H240V144H60Z" fill={'url(#'+uid+'v)'}/>
      <path d="M112 82H143L86 143H62ZM200 82H218L162 143H144Z" fill="#fff" opacity=".18"/>
      <path d="M102 81V146M148 81V146M194 81V146" stroke="#263849" strokeWidth="4"/>
      <rect x={n%2?149:104} y="85" width="42" height="59" fill={porta?'url(#'+uid+'r)':'#101927'} fillOpacity={porta?1:.45}/>
      <path d={n%2?'M185 99V125':'M139 99V125'} stroke="#f0dfba" strokeWidth="2"/>
      {vitrine && <g fill="#e8e0ce"><rect x="61" y="97" width="39" height="17"/><rect x="196" y="97" width="43" height="17"/></g>}
      {/vitrine/.test(texto)&&<g fill="#f3be4e"><path d="M60 99L103 82H145V98L60 133Z"/><circle cx="219" cy="114" r="17"/></g>}
      <rect x="42" y="32" width="214" height="49" fill={cor}/>
      <path d="M42 81H256L246 92H51Z" fill="#1a222f" fillOpacity=".42"/>
      <path d="M42 31H256V81H42Z" fill={'url(#'+uid+'s)'}/>
      <text x="151" y="67" fill="#081632" opacity=".46" fontFamily="Arial" fontWeight="bold" fontSize="25" letterSpacing="4" textAnchor="middle">{nome}</text>
      <text x="149" y="65" fill={noite?'#ffdda6':'#fff'} fontFamily="Arial" fontWeight="bold" fontSize="25" letterSpacing="4" textAnchor="middle">{nome}</text>
      <path d="M47 147H251L268 153H31Z" fill="#202e47" opacity=".17"/>
      {/lona/.test(texto)&&<g stroke="#e8e9ef" fill="none" strokeWidth="2" strokeDasharray="5 4"><rect x="47" y="36" width="205" height="41"/></g>}
      {/sinalizacao/.test(texto)&&<g><rect x="61" y="113" width="5" height="51" fill="#202e47"/><path d="M25 102H87L99 114L87 126H25Z" fill="#e5af26"/><path d="M46 114H77M69 107L77 114L69 121" stroke="#12233c" strokeWidth="3" fill="none"/></g>}
    </g>
    {[19,290].map((px,i)=><g key={px} transform={'translate('+px+' '+(i?0:6)+')'}><rect x="-2" y="91" width="4" height="53" fill="#7e6548"/><ellipse cy="84" rx="17" ry="31" fill={noite?'#112c2c':'#547c68'}/><ellipse cx="-6" cy="79" rx="10" ry="24" fill="#fff" opacity=".1"/></g>)}
    {corte&&<g><path d="M0 0H182L139 174H0Z" fill={noite?'#fff6e0':'#1e2d33'} opacity=".38"/><path d="M182 0L139 174" stroke="#fff" strokeWidth="4"/><circle cx="161" cy="87" r="10" fill="#fff"/><path d="M158 84L154 87L158 90M164 84L168 87L164 90" stroke="#1e3448" fill="none" strokeWidth="2"/></g>}
    {/fotos/.test(assunto)&&<g><rect x="32" y="20" width="257" height="136" rx="14" stroke="#18233a" strokeWidth="10" fill="none"/><path d="M118 25V151M202 25V151M37 67H284M37 109H284" stroke="#fff" opacity=".6"/><circle cx="263" cy="85" r="15" stroke="#fff" strokeWidth="3" fill="#fff" fillOpacity=".5"/></g>}
    {/metro/.test(assunto)&&<g transform="translate(53 153)"><rect width="212" height="13" fill="#ffce50"/>{Array.from({length:42},(_,i)=><path key={i} d={'M'+(i*5+3)+' 0v'+(i%5?4:8)} stroke="#3a3934"/>)}</g>}
    </g>}
  </svg>;
}
