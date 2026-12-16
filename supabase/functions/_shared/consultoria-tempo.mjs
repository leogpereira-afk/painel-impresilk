// Relógio das ferramentas. Um dia útil equivale a 8 horas, de segunda a sexta,
// das 9h às 17h em Brasília. Só as pausas explícitas retiram dias de expediente.
import { dataValida } from './reunioes.mjs';

const HORA = 3600000;
const DIA = 24 * HORA;
const JORNADA = 8 * HORA;
const ABERTURA = 9 * HORA;
const SEGUNDA = Date.UTC(1970, 0, 5);
const fuso = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo', hourCycle: 'h23',
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', fractionalSecondDigits: 3,
});

// Não interpretar um horário sem fuso como se fosse o do dispositivo que abriu a ficha.
function instante(valor) {
  if (valor instanceof Date) return valor.getTime();
  if (typeof valor !== 'string' ||
      !/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)$/.test(valor) ||
      !dataValida(valor.slice(0, 10))) return NaN;
  return Date.parse(valor);
}

// Representar a data e hora civis numa única escala, sem influência do fuso local.
function civil(ms) {
  if (!Number.isFinite(ms)) return NaN;
  const p = Object.fromEntries(fuso.formatToParts(ms).map(({ type, value }) => [type, value]));
  return Date.parse(p.year.padStart(4, '0') + '-' + p.month + '-' + p.day + 'T' +
    p.hour + ':' + p.minute + ':' + p.second + '.' + p.fractionalSecond + 'Z');
}

export function diaBrasilia(valor) {
  const local = civil(instante(valor));
  return Number.isFinite(local) ? new Date(local).toISOString().slice(0, 10) : null;
}

function paraISO(local) {
  if (!Number.isFinite(local) || local >= Date.UTC(10000, 0, 1)) return null;
  // O vencimento sempre cai durante o expediente, fora da troca de horário.
  const utc = local + (local - civil(local));
  return civil(utc) === local ? new Date(utc).toISOString() : null;
}

// Data civil -> milissegundos de expediente desde uma segunda-feira de referência.
// A mesma coordenada identifica o fechamento de sexta e a abertura de segunda.
function util(local) {
  const dias = Math.floor((local - SEGUNDA) / DIA);
  const semanas = Math.floor(dias / 7);
  const dia = dias - semanas * 7;
  const completos = (semanas * 5 + Math.min(dia, 5)) * JORNADA;
  if (dia >= 5) return completos;
  const depoisDeAbrir = local - (SEGUNDA + dias * DIA) - ABERTURA;
  return completos + Math.max(0, Math.min(JORNADA, depoisDeAbrir));
}

// Vencimento exato no fechamento pertence ao dia que acabou de ser trabalhado.
function vencimento(alvo) {
  const dias = Math.floor((alvo - 1) / JORNADA);
  const semanas = Math.floor(dias / 5);
  const tempoDoDia = alvo - dias * JORNADA;
  return SEGUNDA + (dias + 2 * semanas) * DIA + ABERTURA + tempoDoDia;
}

// A data final também é excluída do expediente. Unir sobreposições impede que
// uma mesma ausência desconte horas em dobro. Não é necessário ler o motivo.
function intervalos(pausas) {
  const blocos = [];
  for (const p of pausas || []) {
    if (!dataValida(p?.inicio) || !dataValida(p.fim) || p.inicio > p.fim) continue;
    const inicio = util(Date.parse(p.inicio + 'T00:00:00Z'));
    const fim = util(Date.parse(p.fim + 'T00:00:00Z') + DIA);
    if (fim > inicio) blocos.push({ inicio, fim });
  }
  const unidos = [];
  for (const bloco of blocos.sort((a, b) => a.inicio - b.inicio)) {
    const anterior = unidos.at(-1);
    if (anterior && bloco.inicio <= anterior.fim) anterior.fim = Math.max(anterior.fim, bloco.fim);
    else unidos.push(bloco);
  }
  return unidos;
}

export function prazoUtil(inicio, quantidade, unidade, pausas = []) {
  const base = util(civil(instante(inicio)));
  const escala = unidade === 'dias' ? JORNADA : unidade === 'horas' ? HORA : null;
  if (!Number.isFinite(base) || !escala || !Number.isFinite(quantidade) || quantidade <= 0) return null;
  const prazo = Math.round(quantidade * escala);
  if (!Number.isSafeInteger(prazo) || prazo < 1) return null;
  let alvo = base + prazo;
  for (const pausa of intervalos(pausas)) {
    if (pausa.inicio >= alvo) break;
    if (pausa.fim > base) alvo += pausa.fim - Math.max(base, pausa.inicio);
  }
  return paraISO(vencimento(alvo));
}

export function horasUteis(inicio, fim, pausas = []) {
  const a = instante(inicio), b = instante(fim);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return null;
  const de = util(civil(a)), ate = util(civil(b));
  let duracao = ate - de;
  for (const pausa of intervalos(pausas)) {
    if (pausa.inicio >= ate) break;
    duracao -= Math.max(0, Math.min(ate, pausa.fim) - Math.max(de, pausa.inicio));
  }
  return Number.isFinite(duracao) ? duracao / HORA : null;
}
