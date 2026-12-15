import {useState} from 'react';
import {ArrowLeft,Check,PenLine,ListFilter,Files,Trash2,Plus} from 'lucide-react';
import marca from '../../assets/brand/logo-color.png';
import {htmlTexto,htmlEditor,reduzirImagem} from './editorEmail.js';
import {modelosPadrao,PASTAS,normal} from '../../lib/calc/organizarEmail.js';

export function assinaturaInicial(email,nome,comercial=true){
  return {nome:nome?.split(' · ')[0]||'',cargo:comercial?'Comercial':'',telefone:'',whatsapp:'',email,
    site:'https://www.impresilk.com.br',instagram:'',endereco:'',foto:'',logo:true,nova:true,resposta:true,encaminhar:true,curta:true};
}
let marcaPronta;
export function carregarMarca(){
  // Somente a imagem pública da empresa, sem dados de assinatura ou de sessão.
  marcaPronta??=prepararMarca().catch(erro=>{marcaPronta=null;throw erro;});
  return marcaPronta;
}
async function prepararMarca(){
  const imagem=new Image();
  imagem.src=marca;
  await imagem.decode();
  const canvas=document.createElement('canvas');
  canvas.width=236;canvas.height=Math.round(236*imagem.height/imagem.width);
  canvas.getContext('2d').drawImage(imagem,0,0,canvas.width,canvas.height);
  return canvas.toDataURL('image/png');
}
export function assinaturaPara(dados,logo,tipo='novo'){
  if(!dados||!(dados[tipo==='resposta'?'resposta':tipo==='encaminhar'?'encaminhar':'nova']??true))return {html:'',texto:''};
  const s=dados,curta=tipo!=='novo'&&s.curta;
  const foto=s.foto&&/^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(s.foto)?s.foto:'';
  const corpo=[s.nome,s.cargo,'Impresilk'].filter(Boolean).join(' · ');
  const link=(url,label)=>'<a href="'+htmlTexto(url).replaceAll('"','&quot;')+'">'+htmlTexto(label)+'</a>';
  const zap=s.whatsapp?.replace(/\D/g,'')||'';
  const fone=s.telefone?.replace(/\D/g,'')||'';
  const site=/^https?:\/\/[^\s"<>]+$/i.test(s.site)?s.site:'';
  const instagram=s.instagram?.replace(/^@/,'')||'';
  const contatos=[fone&&link('tel:+'+(fone.length<=11?'55':'')+fone,s.telefone),zap&&link('https://wa.me/'+(zap.length<=11?'55':'')+zap,'WhatsApp'),!curta&&s.email&&link('mailto:'+s.email,s.email)].filter(Boolean);
  const links=curta?[]:[site&&link(site,site.replace(/^https?:\/\//,'')),/^[a-z0-9_.]+$/i.test(instagram)&&link('https://www.instagram.com/'+instagram,'@'+instagram)].filter(Boolean);
  const html=[!curta&&foto&&'<img width="58" src="'+foto+'">','<strong>'+htmlTexto(s.nome||'Impresilk')+'</strong>',
    [s.cargo,'Impresilk'].filter(Boolean).map(htmlTexto).join(' · '),contatos.join(' · '),
    !curta&&s.logo&&logo&&'<img width="118" src="'+logo+'">',links.join(' · '),!curta&&htmlTexto(s.endereco)].filter(Boolean).join('<br>');
  return {texto:[corpo,s.telefone,zap&&'WhatsApp '+s.whatsapp,!curta&&s.email,!curta&&site,!curta&&instagram&&'@'+instagram,!curta&&s.endereco].filter(Boolean).join('\n'),html};
}
const campos={nome:'Nome completo',cargo:'Cargo',telefone:'Telefone',whatsapp:'WhatsApp',site:'Site com https://',instagram:'Instagram',endereco:'Endereço'};
export default function PreferenciasEmail({aba,voltar,salvar,valor,pastas,logo,padrao,comercial}){
  const [tab,setTab]=useState(aba||'assinatura'),[erro,setErro]=useState(''),[ocupado,setOcupado]=useState(false);
  const [s,setS]=useState({...padrao,...valor.assinatura,email:padrao.email});
  const [formato,setFormato]=useState('novo');
  const [modelos,setModelos]=useState(valor.modelos||modelosPadrao),[modelo,setModelo]=useState(0);
  const [regras,setRegras]=useState(valor.regras||[]),[automatico,setAuto]=useState(valor.automatico!==false);
  const [regra,setRegra]=useState({tipo:'email',valor:'',destino:'promocoes'});
  const [sujo,setSujo]=useState(false);
  function foto(ev){
    const arquivo=ev.target.files?.[0];
    if(arquivo)reduzirImagem(arquivo).then(f=>setS(x=>({...x,foto:f.src}))).catch(e=>setErro(e.message));
  }
  function incluir(){
    const v=normal(regra.valor);
    if(!v||(regra.tipo==='email'&&!/^\S+@\S+\.\S+$/.test(v))||(regra.tipo==='dominio'&&!/^@?[a-z0-9.-]+\.[a-z]+$/i.test(v))){setErro('Confira o valor da regra.');return;}
    setRegras([{...regra,valor:v},...regras.filter(r=>r.tipo!==regra.tipo||normal(r.valor)!==v)]);
    setRegra({...regra,valor:''});setErro('');setSujo(true);
  }
  async function gravar(){
    if(regra.valor.trim()){setErro('Adicione a regra pendente ou limpe o campo antes de salvar.');setTab('regras');return;}
    if(!s.nome.trim()||s.site&&!/^https?:\/\/[^\s"<>]+$/i.test(s.site)){setErro('Confira seu nome e o endereço do site.');setTab('assinatura');return;}
    if(modelos.some(m=>!m.nome.trim()||!m.texto.trim())){setTab('modelos');setErro('Preencha o nome e o texto dos modelos.');return;}
    setOcupado(true);
    try{await salvar({assinatura:s,modelos,regras,automatico});voltar();}
    catch(e){setErro(e.message);}finally{setOcupado(false);}
  }
  const preview=assinaturaPara(s,logo,formato);
  return <div className="em-config" onChange={()=>setSujo(true)}>
    <div className="em-tools"><button className="em-btn" onClick={()=>{if(!sujo||confirm('Sair sem salvar as alterações?'))voltar();}}><ArrowLeft size={15}/>Voltar</button>
      <h2>Configurações</h2><button className="em-btn prim" onClick={gravar} disabled={ocupado}><Check size={16}/>Salvar alterações</button>
    </div>
    <div className="em-segs">{[['assinatura','Minha assinatura',PenLine],['modelos','Modelos',Files],['regras','Filtros e regras',ListFilter]].map(([id,nome,I])=>
      <button key={id} aria-pressed={id===tab} onClick={()=>{setTab(id);setErro('');}}><I size={16}/>{nome}</button>)}</div>
    {erro&&<div className="em-alerta" role="alert">{erro}</div>}
    {tab==='assinatura'&&<div className="em-cols">
      <div>
        <h3>{comercial?'Dados do vendedor':'Meus dados'}</h3>
        <div className="em-campos">{Object.entries(campos).map(([k,t])=><label key={k}>{t}<input value={s[k]||''} maxLength={150} onChange={e=>setS({...s,[k]:e.target.value})}/></label>)}
          <label>E-mail da conta<input readOnly value={s.email}/></label>
        </div>
        <div className="em-photo"><label className="em-btn">Escolher foto<input aria-label="Foto da assinatura" type="file" accept="image/png,image/jpeg,image/webp" onChange={foto}/></label>
          {s.foto&&<button className="em-btn" onClick={()=>{setS({...s,foto:''});setSujo(true);}}>Remover foto</button>}
          <button className="em-link" onClick={()=>{setS(padrao);setSujo(true);}}>Usar padrão Impresilk</button>
        </div>
      </div>
      <div>
        <h3>Prévia da assinatura</h3>
        <div className="em-segs">{[['novo','Nova'],['resposta','Resposta'],['encaminhar','Encaminhada']].map(([id,t])=><button key={id} aria-pressed={formato===id} onClick={()=>setFormato(id)}>{t}</button>)}</div>
        <div className="em-amostra" dangerouslySetInnerHTML={{__html:htmlEditor(preview.html)||'Assinatura desativada para esta mensagem.'}}/>
        {Object.entries({logo:'Incluir a marca da Impresilk',nova:'Novas mensagens',resposta:'Respostas',encaminhar:'Encaminhamentos',curta:'Assinatura curta ao responder e encaminhar'}).map(([id,t])=>
          <label key={id} className="em-check"><input type="checkbox" checked={!!s[id]} onChange={e=>setS({...s,[id]:e.target.checked})}/>{t}</label>)}
      </div>
    </div>}
    {tab==='modelos'&&<div className="em-cols"><div><h3>Biblioteca de respostas</h3>{modelos.map((m,i)=><button key={i} className="em-modelo" aria-pressed={i===modelo} onClick={()=>setModelo(i)}>{m.nome||'Novo modelo'}</button>)}
      <button className="em-btn" onClick={()=>{setModelo(modelos.length);setModelos([...modelos,{nome:'',texto:'',assunto:''}]);setSujo(true);}}><Plus size={16}/>Novo modelo</button></div>
      <div>{modelos[modelo]&&<>{Object.entries({nome:'Nome do modelo',assunto:'Assunto',texto:'Mensagem'}).map(([k,t])=>{
        const Campo=k==='texto'?'textarea':'input';
        return <label className="em-campo" key={k}>{t}<Campo value={modelos[modelo][k]} maxLength={k==='texto'?5000:160} onChange={e=>setModelos(modelos.map((m,i)=>i===modelo?{...m,[k]:e.target.value}:m))}/></label>;
      })}{comercial&&<p>Use <code>{'{cliente}'}</code> e <code>{'{vendedor}'}</code> para preencher os nomes.</p>}
      <button className="em-link" onClick={()=>{if(confirm('Remover este modelo da sua biblioteca?')){setModelos(modelos.filter((_,i)=>modelo!==i));setModelo(0);setSujo(true);}}}>Remover modelo</button></>}</div>
    </div>}
    {tab==='regras'&&<div className="em-regras">
      <h3>Organização automática</h3>
      <label className="em-check"><input type="checkbox" checked={automatico} onChange={e=>setAuto(e.target.checked)}/>Filtrar propagandas e notificações ao atualizar a Entrada</label>
      <p>{comercial?'Contatos da carteira, respostas e orçamentos ficam na Entrada.':'Respostas, pedidos e pagamentos têm prioridade sobre a classificação de propagandas.'} Uma regra de endereço exato pode mudar esse destino. A pasta Spam recebe a classificação da Locaweb e os bloqueios que você definir.</p>
      <div className="em-novaregra">
        <select aria-label="Condição" value={regra.tipo} onChange={e=>setRegra({...regra,tipo:e.target.value})}><option value="email">Remetente</option><option value="dominio">Domínio</option><option value="assunto">Assunto contém</option></select>
        <input aria-label="Valor da regra" placeholder={regra.tipo==='email'?'nome@empresa.com.br':'Digite o valor'} value={regra.valor} onChange={e=>setRegra({...regra,valor:e.target.value})}/>
        <select aria-label="Destino da regra" value={regra.destino} onChange={e=>setRegra({...regra,destino:e.target.value})}>
          {Object.entries({...PASTAS,...pastas}).filter(([k])=>!['lixeira','rascunhos','enviados'].includes(k)).map(([k,t])=><option key={k} value={k}>{t}</option>)}
        </select>
        <button className="em-btn" onClick={incluir}><Plus size={16}/>Adicionar regra</button>
      </div>
      {regras.map((r,i)=><div className="em-regra" key={i}><span>{{email:'Remetente',dominio:'Domínio',assunto:'Assunto'}[r.tipo]} · {r.valor}</span><b>→ {pastas[r.destino]||PASTAS[r.destino]}</b><button aria-label={'Remover regra '+r.valor} onClick={()=>{setRegras(regras.filter((_,n)=>n!==i));setSujo(true);}}><Trash2 size={16}/></button></div>)}
    </div>}
  </div>;
}
