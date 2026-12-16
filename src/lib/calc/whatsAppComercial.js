// Examine cada campo isoladamente. Juntar dígitos de um ramal ou de dois
// contatos pode levar o rascunho a outro destinatário.
export function numeroWhatsApp(...candidatos){
  for(const campo of candidatos){
    const texto=String(campo??'').trim();
    if(!/^\+?[\d ().-]+$/.test(texto))continue;
    const digitos=texto.replace(/\D/g,'');
    const internacional=texto.startsWith('+');
    if(internacional&&!digitos.startsWith('55')){
      if(/^[1-9]\d{7,14}$/.test(digitos))return digitos;
      continue;
    }
    const nacional=internacional||/^55\d{10,11}$/.test(digitos)?digitos.slice(2):digitos.replace(/^0/,'');
    if(/^[1-9]{2}(?:[2-5]\d{7}|9\d{8})$/.test(nacional))return '55'+nacional;
  }
  return '';
}

export function mensagemWhatsAppComercial({nome,orcamento}={}){
  const cliente=String(nome??'').trim();
  const numero=String(orcamento??'').trim();
  const referencia=/^(?=.*\d)[a-z\d./-]{1,32}$/i.test(numero)?` Sobre o orçamento #${numero}.`:'';
  return `Olá${cliente?`, ${cliente}`:''}! Aqui é da Impresilk.${referencia} Podemos combinar o próximo passo?`;
}
