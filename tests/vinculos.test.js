import test from 'node:test';
import assert from 'node:assert/strict';
import { preencherVinculosUnicos } from '../frontend/src/vinculos.js';

const veiculo = { id: 1 };
const projeto = { id: 10, veiculoId: veiculo.id };

test('preenche somente vínculos do formulário que têm uma opção disponível', () => {
  const listas = { projetos: [projeto], veiculos: [veiculo] };
  assert.deepEqual(preencherVinculosUnicos({ nome: 'Capô', projetoId: undefined }, listas), { nome: 'Capô', projetoId: 10 });
  assert.deepEqual(preencherVinculosUnicos({ veiculoId: undefined }, listas), { veiculoId: 1 });
  assert.deepEqual(preencherVinculosUnicos({}, listas), {});
});

test('preserva seleções expressas e considera o veículo ao escolher o projeto', () => {
  const listas = { projetos: [projeto, { id: 20, veiculoId: 2 }], veiculos: [veiculo, { id: 2 }] };
  const campos = { veiculoId: undefined, projetoId: undefined };
  assert.deepEqual(preencherVinculosUnicos(campos, listas), campos);
  assert.deepEqual(preencherVinculosUnicos(campos, {}), campos);
  assert.deepEqual(preencherVinculosUnicos({ ...campos, veiculoId: '2' }, listas), { veiculoId: '2', projetoId: 20 });
  assert.deepEqual(preencherVinculosUnicos({ veiculoId: '1', projetoId: 10 }, listas), { veiculoId: '1', projetoId: 10 });
  assert.deepEqual(preencherVinculosUnicos({ veiculoId: '1', projetoId: '' }, listas), { veiculoId: '1', projetoId: '' });
});
