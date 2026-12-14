import test from 'node:test';
import assert from 'node:assert/strict';
import { lerTextoNota } from '../frontend/src/dados-nota.js';

test('lê data e mercadorias de um DANFE sem usar o total da nota como preço', () => {
  const nota = lerTextoNota(`
DATA DA EMISSÃO
14/12/2026
DADOS DOS PRODUTOS / SERVIÇOS
CÓDIGO DESCRIÇÃO DO PRODUTO NCM CST CFOP UN QTD V. UNITÁRIO V. TOTAL
P10 FURADEIRA 500 W Marca: Oficina Pro 84672100 000 5102 UN 2,0000 1.290,50 2.581,00 0,00 0,00
L31 LIXA D'ÁGUA 68052000 000 5102 CX 4,0000 10,0050 40,02 0,00 0,00
VALOR TOTAL DA NOTA 2.621,02
`);
  assert.deepEqual(nota.itens, [
    { nome: 'FURADEIRA 500 W', marca: 'Oficina Pro', codigo: 'P10', unidade: 'UN', quantidade: '2', valorUnitario: '1290.5', dataCompra: '2026-12-14' },
    { nome: "LIXA D'ÁGUA", marca: '', codigo: 'L31', unidade: 'CX', quantidade: '4', valorUnitario: '10.01', dataCompra: '2026-12-14' },
  ]);
});

test('lê campos de um cupom sem preencher marca ausente ou data inválida', () => {
  const nota = lerTextoNota(`
Loja Modelo
Emissão: 31/02/2026
FLUIDO DE FREIO (Código: 78900)
Qtde.: 1,500 UN: L Vl. Unit.: 50,00 Vl. Total: 75,00
Quantidade total de itens: 1
Total R$ 75,00
`);
  assert.equal(nota.dataCompra, '');
  assert.deepEqual(nota.itens, [
    { nome: 'FLUIDO DE FREIO', marca: '', codigo: '78900', unidade: 'L', quantidade: '1.5', valorUnitario: '50', dataCompra: '' },
  ]);
});
