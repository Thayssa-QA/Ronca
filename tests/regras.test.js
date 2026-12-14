import test from 'node:test';
import assert from 'node:assert/strict';
import { decimal, dinheiro, minutos, custoHora, dataValida } from '../server/regras.js';
import { progresso, montarPainel } from '../server/painel.js';
import { lerCampos } from '../server/registros.js';

test('calcula intervalos e turnos que atravessam meia-noite', () => {
  assert.equal(minutos('08:00', '12:30', 30), 240);
  assert.equal(minutos('23:10', '01:05', 15), 100);
  assert.throws(() => minutos('08:00', '08:30', 30), { status: 400 });
  assert.throws(() => dataValida('2026-02-30'), { status: 400 });
});

test('calcula centavos sem aritmética binária e progresso ponderado', () => {
  assert.equal(dinheiro('0.3333', '10.00'), '3.33');
  assert.equal(custoHora(15, '51.10'), '12.78');
  assert.equal(decimal('0.10').plus('0.20').toString(), '0.3');
  assert.equal(progresso([{ peso: 1, complexidade: 2, status: 'CONCLUIDO' }, { peso: 2, complexidade: 2 }]), 33.3);
});

test('rejeita escrita em saldo, propriedade e campos fora do contrato', () => {
  assert.throws(() => lerCampos('produtos', { quantidadeDisponivel: 20 }), { status: 400 });
  assert.throws(() => lerCampos('produtos', { ownerId: 20 }), { status: 400 });
  assert.throws(() => lerCampos('etapas', { dependenciaIds: [false] }), { status: 400 });
});

test('apresenta dashboard vazio e séries do período sem acesso ao banco', () => {
  const listas = Object.fromEntries(['projetos','pecas','etapas','pendencias','atividades','despesas','materiais','historico'].map((k) => [k, []]));
  const mapas = Object.fromEntries(['projetosMapa','veiculos','pecasMapa','categoriasPeca','categoriasDespesa','tipos','produtos',
    'capas','dependencias','atividadePecas'].map((k) => [k, new Map()]));
  const painel = montarPainel({ ...listas, ...mapas }, { de: '2026-01-01', ate: '2026-02-14' });
  assert.equal(painel.resumo.custoProjeto, 0);
  assert.deepEqual(painel.gastos.map((g) => g.mes), ['2026-01', '2026-02']);
});
