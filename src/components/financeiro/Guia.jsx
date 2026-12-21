import React from 'react';
import { createPortal } from 'react-dom';
import { REVISAO_REFERENCIA } from '../../lib/financeiro/classificacao.js';

// O guia não recebe dados da conta nem renderiza o restante da página na impressão.
const estilo = `
.fin-guia-a4 { display:none }
@media print {
  @page guia-financeiro { size:A4 portrait; margin:13mm 14mm }
  html:has(.fin-guia-a4), body:has(> .fin-guia-a4) {
    page:guia-financeiro; margin:0!important; padding:0!important;
    overflow:visible!important; height:auto!important; background:#fff!important;
  }
  body > :not(.fin-guia-a4) { display:none!important }
  .fin-guia-a4 { display:block!important; page:guia-financeiro; color:black; font:10pt/1.33 Arial,sans-serif; }
  .fin-guia-a4 * { margin:0; padding:0; color:black!important; font-family:Arial,sans-serif; }
  .fin-guia-a4 .fg-top { display:flex; align-items:center; justify-content:space-between; padding-bottom:3mm; border-bottom:2pt solid; font-size:9pt; }
  .fin-guia-a4 .fg-top b { font-size:12pt; letter-spacing:.5pt }
  .fin-guia-a4 h1 { margin:4mm 0 2mm; font-size:21pt; line-height:1.04; font-weight:700 }
  .fin-guia-a4 h2 { margin:4mm 0 2.5mm; border-top:1pt solid; padding-top:2mm; font-size:13pt; line-height:1.1; font-weight:700 }
  .fin-guia-a4 .fg-cols { display:grid; grid-template-columns:1fr 1fr; gap:8mm }
  .fin-guia-a4 p { margin-bottom:2.2mm }
  .fin-guia-a4 .fg-line { display:grid; grid-template-columns:23mm 1fr; gap:2mm; padding:1.45mm 0; border-bottom:.4pt solid #aaa }
  .fin-guia-a4 .fg-line b { font-variant-numeric:tabular-nums }
  .fin-guia-a4 .fg-stop { border:1pt solid; padding:3mm; margin-top:3mm }
  .fin-guia-a4 .fg-stop h2 { margin:0 0 2mm; border:0; padding:0; }
  .fin-guia-a4 .fg-stop p:last-child { margin-bottom:0 }
  .fin-guia-a4 .fg-rodape { margin-top:3mm; text-align:right; font-size:8.5pt; }
}`;

const contas = [
  ['2.10.5','Juros cartão. MDR e antecipação comprovadas da maquininha.'],
  ['2.8.9.3','Gráfica rápida. Plotagem de terceiro, com setor comprovado.'],
  ['2.8.9.2','Munk ou guindaste. Confira o equipamento contratado.'],
  ['2.12.13','Doações. Registre o recibo e a autorização.'],
  ['2.9.4.3.2','MDF de 6 mm para produção. Confira a NF de entrada.'],
  ['1.1.1.7.2','Venda de MDF de 6 mm. Confira item e O.S.'],
  ['2.8.9.4','Frete. Confira o CT-e, a origem e o destino.'],
  ['2.10.1','Tarifa de boletos. Vincule ao extrato.'],
  ['2.10.2','Tarifa de serviços. Confira a descrição.'],
  ['2.10.3','Manutenção de contas. Valide a conta de origem.'],
];

export default function Guia() {
  return createPortal(<div className="fin-guia-a4">
    <style>{estilo}</style>
    <div className="fg-top"><b>IMPRESILK &nbsp; / &nbsp; Financeiro</b><span>Plano Mubisys · Versão de referência {REVISAO_REFERENCIA}</span></div>
    <h1>Guia rápido de lançamentos</h1>
    <p><b>Regra de ouro.</b> Antes de lançar, confirme empresa, natureza da operação, documento, centro de custos e última subconta ativa e lançável do plano vigente na data do fato.</p>
    <div className="fg-cols">
      <div>
        <h2>01 &nbsp; Onde aplicar</h2>
        <p>Use os códigos para pesquisa. Confira cada lançamento no cadastro vigente.</p>
        {contas.map(([codigo,texto]) => <div key={codigo} className="fg-line"><b>{codigo}</b><span>{texto}</span></div>)}
        <h2>02 &nbsp; Qual é a unidade?</h2>
        <p><b>Cemig e Copasa.</b> Confira a UC ou matrícula, o endereço e o titular. Abra o grupo 2.4.3 para energia ou 2.4.1 para água e selecione a subconta do imóvel.</p>
        <p><b>Frota.</b> Confira a placa, a nota e a finalidade. Procure combustível em 2.6.2 ou manutenção em 2.6.4 e escolha o veículo correto.</p>
      </div>
      <div>
        <h2>03 &nbsp; Venda no cartão</h2>
        <p><b>1. Confira o bruto.</b> Localize a O.S., o título e a parcela. Antes da baixa, verifique se a receita já consta da conta de venda.</p>
        <p><b>2. Separe as taxas.</b> Vincule a MDR e a antecipação da maquininha à mesma O.S. em 2.10.5. Confira se já foram registradas.</p>
        <p><b>3. Calcule o líquido.</b> Subtraia taxas e demais débitos e some os créditos comprovados. Compare com o extrato OFX.</p>
        <p><b>4. Concilie.</b> Confirme empresa, conta, NSU, autorização, parcela e lote. Cada movimento bancário entra uma única vez.</p>
        <p><b>Exemplo.</b> R$ 1.000,00 menos R$ 25,00 de MDR e R$ 10,00 de antecipação resultam em <b>R$ 965,00</b>. Entraram R$ 962,00? Solicite o demonstrativo para explicar os R$ 3,00.</p>
        <h2>04 &nbsp; Antes de emitir a nota</h2>
        <p><b>Produto ou material.</b> Confira o documento aplicável, emitente, destinatário, descrição, unidade, quantidade, valor, CFOP e CST ou CSOSN.</p>
        <p><b>NCM.</b> Valide os oito dígitos, vigência e características do item com XML, Classif, TIPI e contabilidade. O produto acabado pode ter outro código.</p>
        <p><b>Serviço ou instalação.</b> Verifique contrato, local de incidência, código do serviço, ISS, retenções e emissor da NFS-e.</p>
        <p><b>Operação mista.</b> Confira o objeto, o material, o destino e as obrigações com a contabilidade.</p>
      </div>
    </div>
    <div className="fg-stop">
      <h2>Quando parar e pedir ajuda</h2>
      <p><b>Financeiro</b> reúne os comprovantes e apura divergências. <b>Diretoria</b> valida empresa, conta, centro de custos e exceções. <b>Contabilidade</b> confirma a natureza fiscal, o NCM e o documento aplicável.</p>
      <p>Sem comprovação, mantenha a pendência. Não use conta genérica nem ajuste a taxa para fechar o saldo.</p>
    </div>
    <div className="fg-rodape">Guia de consulta · Revisão 01 · Confirmar a versão do plano antes do uso</div>
  </div>, document.body);
}
