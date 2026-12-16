/* A resposta da porta vendasEmAberto no modo de revisão (dados fictícios).
   Os títulos abertos da demonstração viram as parcelas das O.S. que eles citam;
   das O.S. sem título, uma em três aparece quitada e uma em três paga em parte,
   para a aba ter todos os estados. */
import { getRecebiveis, getOrdensServico, INSTANTE_CARTEIRA } from "./dados.js";

export function respostaDemo() {
  const ordens = getOrdensServico();
  const numeros = new Set(ordens.map((o) => String(o.numero)));
  const abertos = getRecebiveis()
    .filter((r) => numeros.has(String(r.os)))
    .map((r) => ({ id: r.id, os: String(r.os), valor: r.valor, pago: r.pago || 0, vencimento: r.vencimento, compartilhado: false, incerto: false }));
  const comTitulo = new Set(abertos.map((a) => a.os));
  const pagosPorOS = {};
  ordens.forEach((o, i) => {
    if (comTitulo.has(String(o.numero))) return;
    if (i % 3 === 0) pagosPorOS[o.numero] = [o.valor, 0, 0];
    else if (i % 3 === 1) pagosPorOS[o.numero] = [Math.round(o.valor * 0.6 * 100) / 100, 0, 0];
  });
  const em = INSTANTE_CARTEIRA;
  const hoje = new Intl.DateTimeFormat("sv-SE", {timeZone:"America/Sao_Paulo"}).format(new Date(em));
  const diasAntes = (n) => new Date(Date.parse(hoje+'T12:00:00Z')-n*86400000).toISOString().slice(0,10);
  const entregasPorId = {}, recuperacoes = [];
  ordens.forEach((o,i)=>{
    const paga=pagosPorOS[o.numero]?.[0] === o.valor;
    const tem=!!pagosPorOS[o.numero]||comTitulo.has(o.numero);
    const entregue=o.data<=hoje && i%5!==4;
    entregasPorId[o.id] = {numero:o.numero,entregueEm:entregue?o.data:'',statusOS:entregue?'Entregue':'Em produção',
      statusFinanceiro:paga?'Pago':tem?'Faturada':'Não faturada',conferidaEm:em};
    const dia=i%70;
    if(paga && entregue && o.data<=diasAntes(dia+12)){
      recuperacoes.push({id:'demo-'+o.id,os:o.numero,em:diasAntes(dia),vencimento:diasAntes(dia+12),valor:o.valor});
    }
  });
  const cobranca = {entregasPorId,completaEm:em,atualizadaEm:em,recuperacoes,recuperacoesDesde:"2025-01-01",
    recuperacoesAte:hoje,recuperacoesEm:em,recuperacoesParciais:false};
  return { atualizadoEm:em,ordensEm:em,pagosEm:em,cobranca, abertos, pagosPorOS, permutaDaOS: {}, consultadas: [...numeros], temPagos: true, desdeDados: "2025-01-01", incertos: 0 };
}
