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

test('extrai marcas no fim da descrição sem confundir 3 metros com 3M', () => {
  const nota = lerTextoNota(`
CÓDIGO DESCRIÇÃO QTD UN VL.UNIT VL.TOTAL
100123 FITA CREPE 14 DIAS 24X50 2090  3M 1,00 RL 39,90 39,90
200123 REMOVEDOR GEL 1,0KG MAXI RUBBER 1,00 UN 54,90 54,90
300123 CABO FLEXÍVEL 3M 1,00 UN 8,00 8,00
Qtd. Total de Itens 3
Emissão 30/05/2026 - Via Consumidor
`);
  assert.equal(nota.dataCompra, '2026-05-30');
  assert.deepEqual(nota.itens.map(({ nome, marca }) => [nome, marca]), [
    ['FITA CREPE 14 DIAS 24X50 2090', '3M'],
    ['REMOVEDOR GEL 1,0KG', 'Maxi Rubber'],
    ['CABO FLEXÍVEL 3M', ''],
  ]);
});

test('reconstitui uma descrição antes e depois da linha fiscal de um DANFE', () => {
  const nota = lerTextoNota(`
NOME/RAZÃO SOCIAL CNPJ / CPF DATA DA EMISSÃO
CLIENTE DE TESTE 123 20/12/2025
DADOS DO PRODUTO / SERVIÇOS
DESCRIÇÃO DOS PRODUTOS / SERVIÇOS NCM/SH CST CFOP UNID. QTD. VLR UNIT. VALOR TOTAL
PRODUTO ICMS ICMS IPI
(E) ESMERILHADEIRA ANGULAR 4.1/2 780W
23143 84672999 200 6106 UNID 1 139,00 139,00 139,00 5,56 0,00 4,00 0,00
220V - BTA780
23144 84672999 200 6106 UNID 1 29,00 29,00
DADOS ADICIONAIS
Nota fiscal de retorno simbólico emitida em 19/12/2025
`);
  assert.deepEqual(nota.itens, [{
    nome: 'ESMERILHADEIRA ANGULAR 4.1/2 780W 220V - BTA780', marca: '', codigo: '23143',
    unidade: 'UNID', quantidade: '1', valorUnitario: '139', dataCompra: '2025-12-20',
  }]);
});

test('lê o preço atual do pedido sem usar o preço riscado, o frete ou o total', () => {
  const linha = (palavras) => ({
    texto: palavras.map(([texto]) => texto).join(' '),
    palavras: palavras.map(([texto, x0]) => ({ texto, bbox: { x0, y0: 10, y1: 30 } })),
  });
  const pagina = [
    linha([['Loja Modelo', 20]]),
    linha([['ruído', 10], ['Cavalete para carro', 70], ['reforçado', 200]]),
    linha([['o.', 10], ['x1', 70], ['R$79,90', 400], ['R$63,90', 450]]),
    linha([['Subtotal dos Produtos', 260], ['R$63,90', 450]]),
    linha([['Taxa de Frete', 260], ['R$29,94', 450]]),
    linha([['Subtotal de Desconto de Envio', 260], ['-R$20,00', 450]]),
    linha([['Total do Pedido', 260], ['R$73,84', 450]]),
  ];
  const nota = lerTextoNota(pagina.map(({ texto }) => texto).join('\n'), [pagina]);
  assert.deepEqual(nota.itens, [{
    nome: 'Cavalete para carro reforçado', marca: '', codigo: '', unidade: 'UN',
    quantidade: '1', valorUnitario: '63.9', dataCompra: '',
  }]);
});
