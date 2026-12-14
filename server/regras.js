import Decimal from 'decimal.js';

export class ErroApi extends Error {
  constructor(status, mensagem) {
    super(mensagem);
    this.status = status;
  }
}

export const invalido = (mensagem) => { throw new ErroApi(400, mensagem); };
export const ausente = () => { throw new ErroApi(404, 'Registro não encontrado.'); };
export const conflito = (mensagem) => { throw new ErroApi(409, mensagem); };
export const concluidas = new Set(['RESTAURADA', 'SUBSTITUIDA', 'FINALIZADA']);
export const decimal = (valor) => new Decimal(valor ?? 0);
export const dinheiro = (quantidade, valor) => decimal(quantidade).times(valor).toFixed(2);
export const custoHora = (minutos, valor) => decimal(valor).times(minutos).div(60).toFixed(2);

export function hoje() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Recife' }).format(new Date());
}

export function id(valor, nome = 'Identificador') {
  if (!/^\d+$/.test(String(valor)) || !Number.isSafeInteger(Number(valor)) || Number(valor) < 1) invalido(`${nome} inválido.`);
  return Number(valor);
}

export function dataValida(valor, nome = 'Data') {
  if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valor) || valor.startsWith('0000')) invalido(`${nome} inválida.`);
  const d = new Date(valor + 'T00:00:00Z');
  if (!Number.isFinite(d.valueOf()) || d.toISOString().slice(0, 10) !== valor) invalido(`${nome} inválida.`);
  return valor;
}

export function periodo(inicio, fim) {
  if (inicio && fim && fim < inicio) invalido('A data final deve ser posterior ou igual à inicial.');
}

export function minutos(inicio, termino, intervalo) {
  const segundos = (valor) => {
    if (!/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(valor)) invalido('Horário inválido.');
    const [h, m, s = 0] = valor.split(':').map(Number);
    return h * 3600 + m * 60 + s;
  };
  const diferenca = (segundos(termino) - segundos(inicio) + 86400) % 86400;
  const resultado = Math.floor(diferenca / 60) - intervalo;
  if (resultado <= 0 || intervalo < 0) invalido('O intervalo precisa ser menor que a duração da atividade.');
  return resultado;
}

export function booleano(valor) {
  return valor === true || String(valor).toLowerCase() === 'true';
}
