import { origem } from './cadastro.mjs';
export function gestor(cadastro, ficha) {
  return ficha.gestor === null ? 'Sem gestor informado' : cadastro.pessoas[ficha.gestor].nome;
}
export function DadosRH({ p, cadastro }) {
  const r = cadastro?.pessoas.find((v) => v.id === p.rhId);
  if (!r) return null;
  return (
    <div className="rh-ficha">
      <b>Cadastro original do RH</b>
      <dl>
        {[
          ['Pessoa', r.nome],
          ['Cargo', r.cargo],
          ['Empresa', r.empresa || 'Não informada'],
          ['Área', r.area],
          ['Setor', r.setor || 'Não preenchido'],
          ['Subárea', r.subarea],
          ['Gestor direto', gestor(cadastro, r)],
          ['Cartão', origem(p)],
        ]
          .filter((x) => x[1])
          .map(([t, v]) => (
            <div key={t}>
              <dt>{t}</dt>
              <dd>{v}</dd>
            </div>
          ))}
      </dl>
    </div>
  );
}
