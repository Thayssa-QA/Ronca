export function projetosDoVeiculo(projetos = [], veiculoId) {
  return veiculoId ? projetos.filter((projeto) => String(projeto.veiculoId) === String(veiculoId)) : projetos;
}

function escolherUnico(valor, itens) {
  return valor === undefined && itens?.length === 1 ? itens[0].id : valor;
}

export function preencherVinculosUnicos(valores, listas) {
  const preenchidos = { ...valores };
  if (Object.hasOwn(preenchidos, 'veiculoId')) {
    preenchidos.veiculoId = escolherUnico(preenchidos.veiculoId, listas.veiculos);
  }
  if (Object.hasOwn(preenchidos, 'projetoId')) {
    preenchidos.projetoId = escolherUnico(preenchidos.projetoId, projetosDoVeiculo(listas.projetos, preenchidos.veiculoId));
  }
  return preenchidos;
}
