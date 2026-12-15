export const unidadesMedida = ['UN', 'M', 'CM', 'MM', 'M2', 'M3', 'KG', 'G', 'L', 'ML'];

const equivalentes = new Map([
  ['UND', 'UN'], ['UNID', 'UN'], ['UNIDADE', 'UN'], ['PC', 'UN'], ['PÇ', 'UN'],
  ['M²', 'M2'], ['M³', 'M3'],
]);

export function normalizarUnidade(valor) {
  if (typeof valor !== 'string') return '';
  const codigo = valor.trim().toUpperCase();
  return unidadesMedida.includes(codigo) ? codigo : equivalentes.get(codigo) || '';
}
