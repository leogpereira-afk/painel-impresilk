import { normalizar } from './organograma-motor.mjs';
import { estrutura, validar, revalidarAtribuicoes } from './estrutura.mjs';

export function local(inicial, chave) {
  let temporario,
    aviso = '';
  let persistir = !!chave;
  const ler = () => {
    let salvo = temporario;
    if (persistir) {
      try {
        const r = localStorage.getItem(chave);
        salvo = r ? JSON.parse(r) : null;
        if (salvo) {
          validar(salvo.estado);
          if (!Number.isSafeInteger(salvo.versao)) throw Error('Versão inválida.');
        }
        temporario = salvo;
      } catch {
        // Um visualizador de arquivo pode restringir o armazenamento local.
        // Preserve a cópia anterior e não sobrescreva dados que não pudemos ler.
        persistir = false;
        salvo = temporario;
        aviso =
          'O navegador não conseguiu ler o armazenamento. Edições temporárias nesta aba. Exporte a estrutura antes de fechar.';
      }
    }
    const estado = validar(salvo?.estado || inicial.estado);
    // Uma fotografia local não pode acompanhar mudanças de vínculo do vendedor.
    const dados = revalidarAtribuicoes(inicial.dados, inicial.estado, estado);
    return { ...inicial, dados, estado, aviso, podeEditar: true, versao: salvo?.versao || 0 };
  };
  return {
    local: true,
    buscarRH: async (busca) => ({
      opcoes: Object.entries(inicial.retratos || {})
        .filter(([, v]) => normalizar(v.nome).includes(normalizar(busca)))
        .slice(0, 20)
        .map(([id, { nome }]) => ({ id, nome })),
    }),
    consultar: async () => ler(),
    salvar: async (estado, versao) => {
      if (ler().versao !== versao)
        throw Error('Esta estrutura mudou em outra aba. Atualize antes de salvar.');
      const obj = { estado: validar(estado), versao: versao + 1 };
      if (persistir) {
        try {
          localStorage.setItem(chave, JSON.stringify(obj));
        } catch {
          persistir = false;
          aviso =
            'O navegador não conseguiu gravar as edições. Exporte a estrutura antes de fechar esta aba.';
        }
      }
      temporario = structuredClone(obj);
      return { ...obj, aviso };
    },
  };
}
export function ambiente() {
  if (import.meta.env.MODE === 'review') {
    const estado = estrutura({
      diretoria: [['d1', 'Direção de exemplo', 'CEO', true]],
      comercial: [
        ['c1', 'Pessoa A', 'Vendas'],
        ['c2', 'Pessoa B', 'Vendas'],
      ],
      producao: [['p1', 'Pessoa C', 'Coordenação']],
    });
    const dados = {
      fontes: [{ id: 'teste', nome: 'Simulação', em: new Date().toISOString(), ok: true }],
      historico: [],
      metricas: [
        {
          setorId: 'producao',
          id: 'atrasadas',
          nome: 'O.S. com previsão vencida',
          valor: 8,
          unidade: 'itens',
          fonte: 'teste',
          itens: [],
        },
      ],
    };
    return local({ estado, dados, alertas: [] }, null);
  }
  return null;
}
