import test from 'node:test';
import assert from 'node:assert/strict';
import { dataBr, dataIsoBr, mascararDataBr } from '../frontend/src/api.js';

test('exibe e recebe datas no padrão brasileiro com conversão para a API', () => {
  assert.equal(dataBr('2026-05-30'), '30/05/2026');
  assert.equal(mascararDataBr('30052026'), '30/05/2026');
  assert.equal(mascararDataBr('2026-05-30'), '30/05/2026');
  assert.equal(dataIsoBr('03/05/2026'), '2026-05-03');
  assert.equal(dataIsoBr('29/02/2028'), '2028-02-29');
  for (const invalida of ['31/02/2026', '29/02/2026', '05/13/2026', '30/05/20', '01/01/0000', '']) {
    assert.equal(dataIsoBr(invalida), '');
  }
});
