import RemoverPessoa from './RemoverPessoa.jsx';
import EquipesSetor from './EquipesSetor.jsx';
import { Iniciais } from './Detalhe.jsx';
import { Crown } from 'lucide-react';
import { idsLideres, camposLideranca } from './organograma-lideranca.mjs';
import { emComum } from './competencias.mjs';
import { useState } from 'react';
import { Check, Save } from 'lucide-react';
import { realocar } from './mapa.mjs';
import { registrar, areas, separar, necessidade } from './estrutura.mjs';
import { motivoVinculo } from './vinculos.mjs';
import { limitesBase } from './organograma-motor.mjs';

const nomeTipo = {
  pessoas: 'pessoa',
  setores: 'setor',
  vagas: 'vaga',
  cobertura: 'cobertura',
  parametros: 'parâmetros',
};
export const tituloEditor = (tipo, obj) =>
  tipo === 'equipes'
    ? 'Equipes · ' + obj.nome
    : tipo === 'parametros'
      ? 'Parâmetros do farol'
      : tipo === 'cobertura'
        ? 'Definir substitutos'
        : obj?.id
          ? 'Editar ' + nomeTipo[tipo]
          : { setores: 'Novo setor', pessoas: 'Nova pessoa', vagas: 'Necessidade de pessoas' }[tipo];
const opt = (lista) =>
  lista.map((o) => (
    <option key={o.id} value={o.id}>
      {o.nome}
    </option>
  ));
function Campo({ nome, ajuda, children }) {
  return (
    <label className="ov-field">
      <span>{nome}</span>
      {children}
      {ajuda && <small>{ajuda}</small>}
    </label>
  );
}
function Limites({ estado, dados }) {
  const nomes = new Map(dados.metricas.map((m) => [m.id, m.nome]));
  for (const m of dados.metricas) {
    if (!['fila', 'atrasadas'].includes(m.id) || m.setorId === 'producao') continue;
    nomes.set(
      m.setorId + '.' + m.id,
      (estado.setores.find((s) => s.id === m.setorId)?.nome || m.setorId) + ' · ' + m.nome
    );
  }
  nomes.set('fila', 'Fila geral de produção');
  nomes.set('atrasadas', 'O.S. com previsão vencida');
  for (const [id, nome] of Object.entries({
    espera: 'Espera no atendimento (h)',
    atrasadas: 'O.S. com previsão vencida',
    receberValor: 'Recebíveis vencidos (R$)',
    riscoHoje: 'Entregas em risco hoje',
    diasParada: 'Maior pausa (dias)',
    retrabalho: 'Retrabalho (%)',
  }))
    if (!nomes.has(id)) nomes.set(id, nome);
  return (
    <>
      <p>
        O farol muda quando o valor supera o limite. Deixe o campo vazio para desativar aquela faixa. A
        ausência da única pessoa do setor é sempre crítica.
      </p>
      <div className="ov-limit">
        <b>Indicador</b>
        <b className="ov-amarelo">Atenção</b>
        <b className="ov-vermelho">Crítico</b>
      </div>
      {[...nomes]
        .filter(([id]) => !['vendas', 'meta', 'transferencias'].includes(id))
        .map(([id, nome]) => {
          const atual =
            estado.parametros.limites[id] || limitesBase[id] || limitesBase[id.split('.')[1]] || {};
          return (
            <div className="ov-limit" key={id}>
              <span>{nome}</span>
              {['amarelo', 'vermelho'].map((c) => (
                <input
                  key={c}
                  aria-label={nome + ' ' + c}
                  name={c + '-' + id}
                  type="number"
                  min="0"
                  step="any"
                  placeholder="Sem"
                  defaultValue={atual[c] ?? ''}
                />
              ))}
            </div>
          );
        })}
      <Campo
        nome="Feriados e dias sem expediente"
        ajuda="Separe as datas por vírgula. Os finais de semana já estão excluídos."
      >
        <textarea
          name="feriados"
          placeholder="AAAA-MM-DD"
          defaultValue={estado.parametros.feriados.join(', ')}
        />
      </Campo>
      <p>
        Brasília · resumo às 07h30. Alerta imediato apenas no vermelho, das 08h às 18h30. Amarelo após dois
        dias úteis seguidos.
      </p>
    </>
  );
}
export default function Editores(props) {
  if (props.tipo === 'equipes') return <EquipesSetor {...props} />;
  if (props.aoAutomatico && props.tipo === 'setores' && props.obj?.id) {
    const setor = props.estado.setores.find((s) => s.id === props.obj.id);
    if (!setor?.ativo) return <p role="alert">Escolha um setor ativo.</p>;
    return <Formulario {...props} obj={setor} />;
  }
  if (props.somenteRH && props.tipo === 'pessoas') {
    const ficha = props.estado.pessoas.find((p) => p.ativo && p.rhId && p.id === props.obj?.id);
    if (!ficha) return <p role="alert">Escolha uma pessoa ativa do RH.</p>;
    return <Formulario {...props} obj={ficha} />;
  }
  return <Formulario {...props} />;
}
function Formulario({
  tipo,
  obj = {},
  estado,
  dados,
  aoSalvar,
  aoAutomatico,
  envio,
  salvando,
  retratos,
  somenteRH,
  alterarVisibilidade,
}) {
  const pessoaRH = somenteRH && tipo === 'pessoas';
  const [lideres, definirLideres] = useState(() => idsLideres(obj));
  const [gerentes, definirGerentes] = useState(() => obj.gerentes || []);
  const [alvo, prever] = useState(String(obj.alvo ?? 1));
  const [setor, setSetor] = useState(obj.setorId || estado.setores.find((s) => s.ativo)?.id);
  const [desativar, setDesativar] = useState(false);
  const [erro, setErro] = useState('');
  const setores = estado.setores.filter((s) => s.ativo && s.id !== obj.id);
  const superiores =
    tipo === 'setores' && obj.id
      ? setores.filter((s) => s.id === obj.pai || !motivoVinculo(estado.setores, obj.id, s.id))
      : setores;
  const pessoas = estado.pessoas.filter((p) => p.ativo);
  const equipe = pessoas.filter((p) => p.setorId === obj.id);
  const pedido = necessidade(estado, setor, obj.id);
  const trocaPessoa = pessoaRH && !!aoAutomatico;
  const trocaPai = tipo === 'setores' && !!obj.id && !!aoAutomatico;
  function mudarSetor(e) {
    const destino = e.target.value;
    if (!trocaPessoa) return setSetor(destino);
    if (destino === obj.setorId || salvando) return;
    const nome = setores.find((s) => s.id === destino)?.nome;
    if (
      !window.confirm(
        'Mover ' +
          obj.nome +
          ' para ' +
          nome +
          ' no organograma? A mudança será salva automaticamente e removerá liderança, equipe, cobertura e vínculo comercial anteriores. O RH permanecerá intacto.'
      )
    )
      return;
    try {
      aoAutomatico(realocar(estado, obj.id, destino, '', new Date().toISOString()));
      setSetor(destino);
      setErro('');
    } catch (e) {
      setErro(e.message);
    }
  }
  function mudarPai(e) {
    const pai = e.target.value;
    if (pai === (obj.pai || '') || salvando) return;
    const motivo = motivoVinculo(estado.setores, obj.id, pai);
    if (motivo) return setErro(motivo);
    const nome = superiores.find((s) => s.id === pai)?.nome;
    const pergunta = pai
      ? 'Vincular ' + obj.nome + ' a ' + nome + '?'
      : 'Colocar ' + obj.nome + ' no topo do organograma?';
    if (!window.confirm(pergunta + ' A ligação será salva automaticamente.')) return;
    try {
      aoAutomatico(registrar(estado, 'setores', { ...obj, pai }, new Date().toISOString()));
      setErro('');
    } catch (e) {
      setErro(e.message);
    }
  }
  const selectSetor = (
    <Campo
      nome="Setor"
      ajuda={
        trocaPessoa &&
        'Ao confirmar, o setor é salvo automaticamente. Os outros campos usam Salvar alterações.'
      }
    >
      <select name="setorId" required disabled={salvando} value={setor} onChange={mudarSetor}>
        {opt(setores)}
      </select>
    </Campo>
  );
  const cargo = (
    <Campo nome="Cargo ou posto">
      <input name="cargo" required maxLength={150} defaultValue={obj.cargo} />
    </Campo>
  );
  const nome = (
    <Campo nome={tipo === 'setores' ? 'Nome do setor' : 'Nome da pessoa'}>
      <input autoFocus required name="nome" maxLength={120} defaultValue={obj.nome} />
    </Campo>
  );
  const skills = (
    <Campo
      nome={tipo === 'setores' ? 'Competências necessárias' : 'Competências da pessoa'}
      ajuda="Separe por vírgula. Use o mesmo nome no setor e na pessoa."
    >
      <textarea
        name="skills"
        placeholder="Ex. aplicação de adesivo, acabamento"
        defaultValue={obj.skills?.join(', ')}
      />
    </Campo>
  );
  async function enviar(ev) {
    ev.preventDefault();
    setErro('');
    const f = new FormData(ev.currentTarget);
    const dadosForm = Object.fromEntries([...f].map(([k, v]) => [k, v.trim()]));
    const id = obj.id || '';
    const ativo = pessoaRH || !desativar;
    let x;
    if (tipo === 'setores') {
      if (id && dadosForm.pai !== (obj.pai || '')) {
        const motivo = motivoVinculo(estado.setores, id, dadosForm.pai);
        if (motivo) return setErro(motivo);
      }
      x = {
        id,
        nome: dadosForm.nome,
        area: dadosForm.area,
        pai: dadosForm.pai,
        ...camposLideranca(ativo ? lideres : []),
        gerentes: ativo ? gerentes : [],
        alvo: Number(dadosForm.alvo),
        skills: separar(dadosForm.skills),
        ativo,
      };
    }
    if (tipo === 'pessoas')
      x = {
        id,
        nome: pessoaRH ? obj.nome : dadosForm.nome,
        setorId: setor,
        cargo: pessoaRH ? obj.cargo : dadosForm.cargo,
        skills: separar(dadosForm.skills),
        ativo,
        ausente: ativo && f.has('ausente'),
        vinculo: pessoaRH
          ? obj.vinculo
          : (dadosForm.vinculo ?? (setor === obj.setorId ? obj.vinculo || '' : '')),
      };
    if (tipo === 'vagas')
      x = {
        id,
        setorId: setor,
        cargo: dadosForm.cargo,
        urgencia: dadosForm.urgencia,
        quantidade: Number(dadosForm.quantidade),
        motivo: dadosForm.motivo,
        aberta: !desativar,
      };
    if (tipo === 'cobertura') x = { titularId: obj.id, ids: f.getAll('substituto') };
    if (tipo === 'parametros') {
      x = { limites: { ...estado.parametros.limites }, feriados: separar(dadosForm.feriados) };
      const lim = (k) => (dadosForm[k] === '' ? null : Number(dadosForm[k]));
      for (const k in dadosForm)
        if (k.startsWith('amarelo-')) {
          const nome = k.slice(8);
          x.limites[nome] = { amarelo: lim(k), vermelho: lim('vermelho-' + nome) };
        }
    }
    try {
      await aoSalvar(tipo, x);
    } catch (e) {
      setErro(e.message);
    }
  }
  return (
    <form className="ov-form" onSubmit={enviar}>
      {tipo === 'setores' && (
        <>
          {nome}
          <Campo
            nome="Responde a"
            ajuda={
              trocaPai
                ? 'Ao confirmar, a ligação é salva automaticamente. Os outros campos usam Salvar alterações.'
                : obj.id && 'Só aparecem setores ativos. O próprio setor e seus subordinados ficam de fora.'
            }
          >
            <select
              name="pai"
              disabled={salvando}
              {...(trocaPai
                ? { value: obj.pai || '', onChange: mudarPai }
                : { defaultValue: obj.id ? obj.pai || '' : 'diretoria' })}
            >
              <option value="">Topo do organograma</option>
              {opt(superiores)}
            </select>
          </Campo>
          <div className="ov-columns">
            <Campo nome="Área">
              <select name="area" defaultValue={obj.area || 'Produção'}>
                {areas.map((a) => (
                  <option key={a}>{a}</option>
                ))}
              </select>
            </Campo>
            <Campo nome="Pessoas previstas" ajuda="Inclua as lideranças no total.">
              <input
                type="number"
                min="0"
                max="10000"
                name="alvo"
                required
                value={alvo}
                onChange={(ev) => prever(ev.target.value)}
              />
            </Campo>
          </div>
          {alvo !== '' && Number.isInteger(+alvo) && +alvo >= 0 && (
            <div className="ov-editor-totais" role="status">
              <span>
                Previstas <b>{alvo}</b>
              </span>
              <span>
                Preenchidas <b>{equipe.length}</b>
              </span>
              <span>
                {+alvo >= equipe.length ? 'A preencher' : 'Acima do previsto'}{' '}
                <b>{Math.abs(+alvo - equipe.length)}</b>
              </span>
            </div>
          )}
          <fieldset className="ov-editor-lideres">
            <legend>
              <Crown /> Liderança do setor <small>Opcional</small>
            </legend>
            {!equipe.length ? (
              <p>
                {somenteRH
                  ? 'Mova alguém do quadro do RH para este setor antes de escolher a liderança.'
                  : 'Adicione pessoas ao setor para escolher a liderança.'}
              </p>
            ) : (
              <>
                <p>Escolha a função de cada pessoa neste setor. O cargo no RH permanece igual.</p>
                {equipe.map((p) => {
                  const diretoria = obj.id === 'diretoria' && p.cargo?.trim().toUpperCase() === 'CEO';
                  const valor = gerentes.includes(p.id) ? 'gerente' : lideres.includes(p.id) ? 'lider' : '';
                  return (
                    <label key={p.id} className={valor ? 'escolhido' : ''} data-papel={valor}>
                      <Iniciais nome={p.nome} foto={retratos?.[p.rhId]?.fotoDataUrl} />
                      <span>
                        {p.nome}
                        <small>
                          {p.cargo}
                          {p.ausente ? ' · Ausente' : ''}
                        </small>
                      </span>
                      <select
                        aria-label={'Função no setor · ' + p.nome}
                        value={valor}
                        onChange={(ev) => {
                          const funcao = ev.target.value;
                          definirLideres((atuais) =>
                            !funcao
                              ? atuais.filter((id) => id !== p.id)
                              : atuais.includes(p.id)
                                ? atuais
                                : [...atuais, p.id]
                          );
                          definirGerentes((atuais) =>
                            funcao === 'gerente' ? [...atuais, p.id] : atuais.filter((id) => id !== p.id)
                          );
                        }}
                      >
                        <option value="">Integrante</option>
                        <option value="lider">{diretoria ? 'CEO' : 'Líder'}</option>
                        <option value="gerente">Gerente</option>
                      </select>
                    </label>
                  );
                })}
                <div className="ov-spread">
                  <small role="status">
                    {lideres.length
                      ? [
                          gerentes.length
                            ? gerentes.length + (gerentes.length === 1 ? ' gerente' : ' gerentes')
                            : '',
                          lideres.length > gerentes.length
                            ? lideres.length - gerentes.length + ' na liderança'
                            : '',
                        ]
                          .filter(Boolean)
                          .join(' · ')
                      : 'Sem liderança definida'}
                  </small>
                  {!!lideres.length && (
                    <button
                      type="button"
                      className="ov-btn"
                      onClick={() => {
                        definirLideres([]);
                        definirGerentes([]);
                      }}
                    >
                      Limpar seleção
                    </button>
                  )}
                </div>
              </>
            )}
          </fieldset>
          {skills}
        </>
      )}
      {tipo === 'pessoas' && (
        <>
          {pessoaRH ? (
            <div className="ov-box">
              <b>
                {obj.nome} · {obj.cargo}
              </b>
              <p>Nome, cargo e foto vêm do cadastro do RH.</p>
            </div>
          ) : (
            nome
          )}
          {selectSetor}
          {!pessoaRH && cargo}
          {skills}
          {!pessoaRH && setor === 'comercial' && (
            <Campo
              nome="ID de vendedor no catálogo"
              ajuda="Informe apenas o identificador confirmado para vincular os indicadores individuais."
            >
              <input name="vinculo" maxLength={150} defaultValue={obj.vinculo} />
            </Campo>
          )}
          <label className="ov-check">
            <input type="checkbox" name="ausente" defaultChecked={obj.ausente} /> Ausente até atualizar a
            presença
          </label>
          {obj.id && obj.setorId !== setor && (
            <p>
              Ao transferir, os vínculos de cobertura, liderança e equipe anteriores serão desfeitos. Revise
              as substituições.
            </p>
          )}
        </>
      )}
      {tipo === 'vagas' && (
        <>
          {selectSetor}
          <div className="ov-box" role="status">
            <b>
              {pedido.quadro} de {pedido.alvo} pessoas no setor
            </b>
            <p>
              {pedido.vagas} {obj.id ? 'em outras vagas abertas' : 'em vagas abertas'} · {pedido.pendente} sem
              vaga registrada
            </p>
            {pedido.vagas > 0 && !obj.id && (
              <small>Confira se o cargo já foi solicitado. Inclua somente vagas adicionais.</small>
            )}
          </div>
          {cargo}
          <div className="ov-columns">
            <Campo nome="Quantas pessoas faltam?">
              <input
                type="number"
                name="quantidade"
                required
                min="1"
                max="10000"
                key={setor}
                placeholder={pedido.vagas ? 'Informe a quantidade adicional' : ''}
                defaultValue={obj.quantidade ?? (pedido.pendente || (pedido.vagas ? '' : 1))}
              />
            </Campo>
            <Campo nome="Urgência">
              <select name="urgencia" defaultValue={obj.urgencia || 'Normal'}>
                {['Normal', 'Alta', 'Imediata'].map((u) => (
                  <option key={u}>{u}</option>
                ))}
              </select>
            </Campo>
          </div>
          <Campo nome="Motivo">
            <textarea name="motivo" maxLength={1500} required defaultValue={obj.motivo} />
          </Campo>
          <p>Esta vaga registra a necessidade de pessoas. O quadro previsto é ajustado na edição do setor.</p>
        </>
      )}
      {tipo === 'cobertura' && (
        <>
          <div className="ov-box">
            <b>
              {obj.nome} · {obj.cargo}
            </b>
            <p>Marque quem pode assumir o posto. Confirme a habilitação com o responsável do setor.</p>
          </div>
          {pessoas
            .filter((p) => p.id !== obj.id)
            .map((p) => (
              <label className="ov-check" key={p.id}>
                <input
                  name="substituto"
                  type="checkbox"
                  value={p.id}
                  defaultChecked={estado.cobertura.some(
                    (c) => c.titularId === obj.id && c.substitutoId === p.id
                  )}
                />
                <span>
                  {p.nome} · {p.cargo}
                  {p.ausente ? ' (ausente)' : ''}
                  <small>{p.skills.join(', ') || 'Competências não informadas'}</small>
                  {emComum(obj, p) && <small>{emComum(obj, p)}</small>}
                </span>
              </label>
            ))}
        </>
      )}
      {tipo === 'parametros' && <Limites estado={estado} dados={dados} />}
      {obj.id && !pessoaRH && ['pessoas', 'setores', 'vagas'].includes(tipo) && (
        <label className="ov-check ov-danger">
          <input type="checkbox" checked={desativar} onChange={(e) => setDesativar(e.target.checked)} />
          {tipo === 'vagas'
            ? 'Encerrar vaga'
            : tipo === 'setores'
              ? 'Desativar setor'
              : 'Desligar somente do organograma'}
        </label>
      )}
      {pessoaRH && <RemoverPessoa pessoa={obj} alterar={alterarVisibilidade} />}
      {desativar && <p>O histórico será preservado. O ERP e o RH não serão alterados.</p>}
      {(trocaPessoa || trocaPai) && envio && (
        <p role="status" className={envio.erro ? 'ov-warn' : ''}>
          {envio.erro
            ? 'Alterações não salvas. Feche a ficha para ver as opções de recuperação.'
            : 'Salvando automaticamente…'}
        </p>
      )}
      <footer className="ov-save">
        {erro && (
          <p role="alert" className="ov-warn">
            {erro}
          </p>
        )}
        <button disabled={salvando} className="ov-primary">
          {salvando ? <Check /> : <Save />}
          {salvando ? 'Salvando…' : desativar ? 'Confirmar encerramento' : 'Salvar alterações'}
        </button>
      </footer>
    </form>
  );
}
