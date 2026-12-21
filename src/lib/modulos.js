// As partes do painel que dá para liberar por pessoa.
//
// ESPELHA a constante MODULOS de supabase/functions/painel-auth. O servidor
// filtra a lista recebida por ELA, em silêncio: um id que exista só aqui é
// descartado sem erro nenhum, e a tela mostra "salvo" sem ter concedido nada.
// Foi o que aconteceu com "gestao" por semanas. Módulo novo entra nos DOIS
// lugares ou não entra em nenhum.
//
// A ordem aqui é a ordem em que aparecem na tela: primeiro o que a direção usa
// todo dia, por último o que é de configuração.

// Gestão permanece no registro histórico para compatibilidade com as portas de login.
// Módulos aposentados não são oferecidos na interface.
export const MODULOS = [
  { id: "virada", nome: "A Virada", sub: "desenvolvimento das lideranças em 90 dias: planos, evidências e acompanhamento" },
  { id: "gestao", aposentado: true, nome: "Gestão", sub: "identidade, plano do ano, táticas e atas: a tela de direção" },
  { id: "compromissos", nome: "Compromissos", sub: "a agenda de cada um: cada pessoa vê só a dela" },
  { id: "agenda", nome: "Agenda da produção", sub: "as O.S de cada dia, os plantões e a grade de saída, só para ver, sem o valor" },
  { id: "demandas", nome: "Demandas e consultorias", sub: "processos, etapas, pessoas do RH e colaboração restrita aos envolvidos" },
  { id: "reunioes", nome: "Reuniões e treinamentos", sub: "agenda, participantes, atas e arquivos compartilhados da empresa" },
  { id: "calendario-empresa", nome: "Calendário da empresa", sub: "agenda da empresa; dados do RH restritos à equipe autorizada" },
  { id: "financeiro", nome: "Financeiro", sub: "consulta financeira exclusiva da equipe ativa, com validação do vínculo no servidor" },
  { id: "financeiro-conferencia", adicional:true, nome: "Financeiro · conferência", sub: "cartões e classificação conferida" },
  { id: "financeiro-pessoas", adicional:true, nome: "Financeiro · pagamentos individuais", sub: "consulta dos pagamentos por funcionário com vínculo confirmado no RH" },
  { id: "financeiro-fiscal", adicional:true, nome: "Financeiro · consulta fiscal", sub: "recorte fiscal permitido por empresa" },
  { id: "financeiro-documentos", adicional:true, nome: "Financeiro · documentos empresariais", sub: "consulta de documentos e veículos dentro do Financeiro, sem editar o acervo" },
  { id: "financeiro-exportar", adicional:true, nome: "Financeiro · exportação", sub: "baixar cópias autorizadas e exportar o recorte permitido" },
  { id: "contas-atrasadas", nome: "Contas Atrasadas", sub: "quem deve e a cobrança" },
  { id: "orcamentos", nome: "Comercial", sub: "resultados, carteira e próximos atendimentos" },
  { id: "bancos", nome: "Bancos e Pix", sub: "contas, CNPJs e chaves de todas as empresas" },
  { id: "ferramenta-ia", nome: "Ferramenta I.A", sub: "criação, preparação CNC e orçamento de produção" },
  { id: "marketing", nome: "Marketing", sub: "logomarcas, materiais e atalhos do Drive" },
  { id: "licitacoes", nome: "Licitações & Indústrias", sub: "oportunidades, empresas e cadastros" },
  { id: "glossario", nome: "Glossário", sub: "os termos de comunicação visual explicados" },
  { id: "manutencoes", nome: "Patrimônio · Manutenções", sub: "serviços, prazos e custos dos bens; permissão de manutenção" },
  { id: "patrimonio", nome: "Patrimônio", sub: "bens, equipamentos, estrutura e acesso às manutenções autorizadas" },
  { id: "inventario-valores", nome: "Inventário e valores", sub: "inventário, pendências, notas fiscais e valores de aquisição" },
  { id: "seguranca", nome: "Segurança", sub: "equipamentos de segurança e controle de acessos físicos" },
  { id: "documentos", nome: "Documento & Seguros", sub: "documentos das empresas, veículos vinculados, garantias, seguros e vencimentos" },
  { id: "documentos-pessoais", nome: "Documentos pessoais", sub: "acesso adicional a titulares e documentos de pessoas físicas; exige Documento & Seguros" },
  { id: "permutas", nome: "Permutas", sub: "o que o parceiro nos deu, as O.S. que ele já gastou e o saldo" },
  { id: "campanhas", nome: "Campanhas", sub: "cada evento e quem comprou, e o padrão de venda da casa inteira, mês a mês desde 2020" },
  { id: "planilhas", nome: "Planilhas", sub: "as planilhas do Google que a casa mexe, abertas aqui dentro. Cada uma pertence a um setor, e o setor se libera separado, logo abaixo" },
  { id: "configuracoes", nome: "Configurações", sub: "motivos, régua de cobrança e parâmetros: vale para todo mundo" },
].filter((modulo) => !modulo.aposentado);

// Módulos que mostram DINHEIRO. Não muda nada no servidor; serve para a tela
// avisar a direção do peso do que está marcando.
export const COM_DINHEIRO = new Set([
  "financeiro", "financeiro-pessoas", "financeiro-conferencia", "financeiro-fiscal", "financeiro-documentos", "financeiro-exportar",
  "contas-atrasadas", "orcamentos", "bancos", "inventario-valores", "manutencoes",
  // Permuta mostra o crédito do parceiro, o valor de cada O.S. que ele gastou
  // e o saldo. Sem o aviso de R$, quem concede o módulo não vê que está
  // abrindo dinheiro — e o aviso existe justamente para isso.
  "permutas",
  // A tela de Documentos soma a importância segurada de todas as apólices e o
  // prêmio que a casa paga no ano. Quem concede precisa ver que está abrindo
  // dinheiro — o aviso de R$ existe para isso.
  "documentos",
  // Campanha mostra o faturamento do evento e quanto CADA comprador gastou --
  // e a aba Anos abre o faturamento da CASA INTEIRA desde 2020, mês a mês,
  // com os maiores compradores e o mix de produtos de cada mês, sem nada
  // marcado. E o que um concorrente pagaria para ver. Quem concede o módulo
  // precisa saber que está abrindo isso.
  "campanhas",
  // A Caixinha da casa e uma planilha: saldo do dia, quem retirou, quanto
  // pagou, quanto voltou de troco. E os "Servicos" de terceiro sao pagamentos
  // e dividas. Quem concede o modulo precisa ver que esta abrindo dinheiro --
  // e no caso das planilhas o aviso vale em dobro, porque a regua fina e o
  // SETOR: o modulo sozinho nao mostra planilha nenhuma.
  "planilhas",
]);

// Ids que já foram módulos e não são mais (as telas saíram do menu e das rotas
// em "Painel: tirar Capa dos sistemas, Fluxo de Caixa e Produtos do menu").
// Contas antigas ainda carregam esses ids guardados; a tela precisa DESCARTAR na
// leitura, senão reenvia um id que o servidor não conhece e recebe um aviso de
// erro por algo que ela mesma mandou.
const APOSENTADOS = new Set(["fluxo-caixa", "produtos", "gestao"]);

const CONHECIDOS = new Set(MODULOS.map((m) => m.id));

/** Só o que ainda existe. Curinga passa. */
export const somenteValidos = (perms) =>
  (Array.isArray(perms) ? perms : []).filter((p) => p === "*" || (CONHECIDOS.has(p) && !APOSENTADOS.has(p)));

export const nomeDoModulo = (id) =>
  MODULOS.find((m) => m.id === id)?.nome || id;
