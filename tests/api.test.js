import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createHash, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import postgres from 'postgres';

const db = process.env.RONCA_TEST_DATABASE_URL;
const jpg = Buffer.from([255, 216, 255, 224, 5, 2, 1, 255, 217]);

async function iniciar(handler) {
  const server = createServer(handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { server, url: `http://127.0.0.1:${server.address().port}` };
}

async function storageSimulado() {
  const arquivos = new Map();
  const lotesAssinados = [];
  const app = await iniciar(async (req, res) => {
    const caminho = new URL(req.url, 'http://localhost').pathname;
    const chave = caminho.split('/').slice(-2).join('/');
    const bytes = arquivos.get(chave);
    res.setHeader('Content-Type', 'application/json');
    if (caminho.includes('/object/upload/sign/')) {
      if (req.method === 'POST') return res.end(JSON.stringify({ url: `/object/upload/sign/ronca-anexos/${chave}?token=teste` }));
      if (req.method === 'PUT') {
        const partes = [];
        for await (const parte of req) partes.push(parte);
        arquivos.set(chave, { dados: Buffer.concat(partes), tipo: req.headers['content-type'] });
        return res.end(JSON.stringify({ Key: `ronca-anexos/${chave}` }));
      }
    }
    if (caminho.includes('/object/info/') && bytes) return res.end(JSON.stringify({ size: bytes.dados.length, content_type: bytes.tipo }));
    if (req.method === 'POST' && caminho.endsWith('/object/sign/ronca-anexos')) {
      const partes = [];
      for await (const parte of req) partes.push(parte);
      const { paths } = JSON.parse(Buffer.concat(partes).toString());
      lotesAssinados.push(paths);
      return res.end(JSON.stringify(paths.map((path) => arquivos.has(path)
        ? { path, error: null, signedURL: `/object/sign/ronca-anexos/${path}?token=leitura` }
        : { path, error: 'Arquivo ausente', signedURL: null })));
    }
    if (caminho.includes('/object/sign/') && bytes) {
      if (req.method === 'POST') return res.end(JSON.stringify({ signedURL: `/object/sign/ronca-anexos/${chave}?token=leitura` }));
      res.setHeader('Content-Type', bytes.tipo);
      return res.end(bytes.dados);
    }
    res.statusCode = 404;
    res.end(JSON.stringify({ message: 'Arquivo ausente' }));
  });
  return { ...app, lotesAssinados };
}

test('API Node com PostgreSQL, rewrite Vercel, armazenamento assinado e isolamento', { skip: !db }, async (t) => {
  const origemDb = new URL(db);
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(origemDb.hostname), 'Use um PostgreSQL local dedicado para os testes.');
  process.env.RONCA_DATABASE_URL = db;
  process.env.RONCA_DB_SCHEMA = 'ronca_it_' + randomUUID().replaceAll('-', '').slice(0, 12);
  process.env.RONCA_JWT_SECRET = 'chave-temporaria-exclusiva-para-testes-01234567890123';
  process.env.RONCA_REGISTRATION = 'true';
  const storage = await storageSimulado();
  t.after(() => storage.server.close());
  process.env.SUPABASE_URL = storage.url;
  process.env.SUPABASE_SECRET_KEY = 'segredo-do-storage-simulado';
  process.env.SUPABASE_STORAGE_BUCKET = 'ronca-anexos';
  const env = { ...process.env, RONCA_MIGRATION_URL: db };
  const admin = postgres(db, { max: 1, onnotice: () => {} });
  t.after(async () => {
    try { await admin`DROP SCHEMA ${admin(process.env.RONCA_DB_SCHEMA)} CASCADE`; }
    finally { await admin.end(); }
  });
  execFileSync(process.execPath, ['scripts/migrate.mjs'], { env });
  execFileSync(process.execPath, ['scripts/migrate.mjs'], { env });

  const { default: handler } = await import('../api/index.js');
  const { banco, tabela } = await import('../server/banco.js');
  const app = await iniciar(handler);
  t.after(async () => { await banco().end(); app.server.close(); });
  const requisicao = (path, { method = 'GET', body, token, chave, redirect, rewrite = false } = {}) => {
    const [rota, parametros = ''] = path.split('?');
    const destino = rewrite ? '/api/index?' + new URLSearchParams({ ...Object.fromEntries(new URLSearchParams(parametros)),
      roncaRoute: rota }) : '/api/' + path;
    const headers = token ? { Authorization: 'Bearer ' + token } : {};
    if (body != null) headers['Content-Type'] = 'application/json';
    if (chave) headers['Idempotency-Key'] = chave;
    return fetch(app.url + destino, { method, body: body == null ? undefined : JSON.stringify(body), headers, redirect });
  };
  async function json(path, opcoes, esperado = 200) {
    const res = await requisicao(path, opcoes);
    const data = await res.json();
    assert.equal(res.status, esperado, JSON.stringify(data));
    return data;
  }
  const email = `${randomUUID()}@teste.local`;
  const senha = 'Minha senha de teste!';
  const { token } = await json('auth/cadastro', { method: 'POST', body: { nome: 'Oficina', email, senha }, rewrite: true }, 201);
  const cadastro = (rota, body) => json(rota, { method: 'POST', body, token }, 201);
  const editar = (rota, item, body, esperado = 200) => json(`${rota}/${item}`, { method: 'PATCH', body, token }, esperado);
  const excluir = (rota, item, credencial = token) => requisicao(`${rota}/${item}/definitivo`,
    { method: 'DELETE', token: credencial, rewrite: true });
  const tipoServicoId = (await json('tipos-servicos', { token, rewrite: true })).itens[0].id;
  const categoriaPeca = (await json('categorias-pecas', { token })).itens[0].id;
  const categoriaProduto = (await json('categorias-produtos', { token })).itens[0].id;
  const categoriaDespesa = (await json('categorias-despesas', { token })).itens[0].id;
  assert.equal((await json('auth/login', { method: 'POST', body: { email, senha } })).usuario.nome, 'Oficina');
  const veiculo = await cadastro('veiculos', { marca: 'Chevrolet', modelo: 'Opala', ano: 1974 });
  assert.equal(veiculo.ano, 1974);
  await t.test('grava o ano como texto de quatro dígitos e mantém o contrato numérico da API', async () => {
    const alterado = await editar('veiculos', veiculo.id, { ano: '1893' });
    assert.equal(alterado.ano, 1893);
    const [colunaAno] = await admin`SELECT data_type, character_maximum_length FROM information_schema.columns
      WHERE table_schema = ${process.env.RONCA_DB_SCHEMA} AND table_name = 'veiculos' AND column_name = 'ano'`;
    assert.equal(colunaAno.data_type, 'character varying');
    assert.equal(colunaAno.character_maximum_length, 4);
    const [armazenado] = await admin`SELECT ano FROM ${tabela(admin, 'veiculos')} WHERE id = ${veiculo.id}`;
    assert.equal(armazenado.ano, '1893');
    for (const ano of ['1.893', '189x', 1885, '2201', 1974.5]) await editar('veiculos', veiculo.id, { ano }, 400);
    await assert.rejects(admin`UPDATE ${tabela(admin, 'veiculos')} SET ano = '0001' WHERE id = ${veiculo.id}`, { code: '23514' });
    await editar('veiculos', veiculo.id, { ano: veiculo.ano });
  });
  const projeto = await cadastro('projetos', { nome: 'Projeto da oficina', veiculoId: veiculo.id, orcamento: 9000, valorHora: 60 });
  const peca = await cadastro('pecas', { nome: 'Capô', projetoId: projeto.id, categoriaId: categoriaPeca });
  assert.equal(peca.codigo, null);
  await t.test('permite várias peças sem código e preserva a unicidade dos códigos preenchidos', async () => {
    const outraPeca = await cadastro('pecas', { nome: 'Dobradiça', codigo: '  ', projetoId: projeto.id, categoriaId: categoriaPeca });
    assert.equal(outraPeca.codigo, null);
    assert.equal((await editar('pecas', outraPeca.id, { codigo: 'F01' })).codigo, 'F01');
    await editar('pecas', peca.id, { codigo: 'f01' }, 409);
    assert.equal((await editar('pecas', outraPeca.id, { codigo: null })).codigo, null);
  });
  const etapa = await cadastro('etapas', { nome: 'Lixar', projetoId: projeto.id, tipoServicoId, pecaId: peca.id });
  const checklist = await cadastro('checklists', { descricao: 'Conferir acabamento', etapaId: etapa.id });
  await editar('etapas', etapa.id, { status: 'CONCLUIDO' }, 400);
  await editar('checklists', checklist.id, { concluido: true });
  await editar('etapas', etapa.id, { status: 'CONCLUIDO', versao: etapa.versao });
  await editar('etapas', etapa.id, { prioridade: 'ALTA', versao: etapa.versao }, 409);

  const produto = await cadastro('produtos', { nome: 'Primer', categoriaId: categoriaProduto, unidade: 'L' });
  const data = '2026-12-14';
  const despesa = await cadastro('despesas', { descricao: 'Compra', projetoId: projeto.id, categoriaId: categoriaDespesa,
    data, dataPagamento: data, status: 'PAGA', quantidade: 10, valorUnitario: 12 });
  assert.equal(despesa.valorTotal, 120);
  const atividade = await cadastro('atividades', { descricao: '=Lixamento', projetoId: projeto.id, tipoServicoId, data,
    inicio: '08:00', termino: '10:30', intervaloMinutos: 30, responsavel: 'Técnica', pecaIds: [peca.id] });
  assert.equal(atividade.minutosEfetivos, 120);
  await t.test('preserva vínculos omitidos no PATCH e permite removê-los explicitamente', async () => {
    const lerVinculo = () => admin`SELECT xmin::text AS versao FROM ${tabela(admin, 'atividades_pecas')}
      WHERE atividade_id = ${atividade.id} AND peca_id = ${peca.id}`;
    const [original] = await lerVinculo();
    assert.deepEqual((await editar('atividades', atividade.id, { responsavel: 'Técnica' })).pecaIds, [peca.id]);
    assert.deepEqual((await lerVinculo())[0], original);
    assert.deepEqual((await editar('atividades', atividade.id, { pecaIds: [] })).pecaIds, []);
    assert.equal((await lerVinculo()).length, 0);
    assert.deepEqual((await editar('atividades', atividade.id, { pecaIds: [peca.id] })).pecaIds, [peca.id]);
  });
  await cadastro('movimentacoes', { produtoId: produto.id, tipo: 'ENTRADA', quantidade: 10, valorUnitario: 12, despesaId: despesa.id });
  const pedido = { produtoId: produto.id, tipo: 'CONSUMO', quantidade: 3, atividadeId: atividade.id };
  const chave = randomUUID();
  const movimento = await json('movimentacoes', { method: 'POST', body: pedido, token, chave }, 201);
  assert.equal((await json('movimentacoes', { method: 'POST', body: pedido, token, chave }, 201)).id, movimento.id);
  const { resumo, horasPeca } = await json(`dashboard?projetoId=${projeto.id}&de=${data}&ate=${data}`, { token, rewrite: true });
  assert.equal(horasPeca[0].nome, 'CAPÔ');
  assert.equal(resumo.desembolso, 120);
  assert.equal(resumo.materiais, 36);
  assert.equal(resumo.custoProjeto, 156);
  assert.equal((await json(`atividades?pecaId=${peca.id}`, { token })).total, 1);
  await Promise.all([1, 2].map(() => json(`movimentacoes/${movimento.id}/estorno`, { method: 'POST', token })));
  assert.equal((await json(`produtos/${produto.id}`, { token })).quantidadeDisponivel, 10);

  const outro = await json('auth/cadastro', { method: 'POST', body: { nome: 'Outra Oficina', email: 'outro-' + email, senha } }, 201);
  await json(`projetos/${projeto.id}`, { token: outro.token }, 404);
  await json('anexos/envios', { method: 'POST', body: { projetoId: projeto.id, nome: 'Foto.jpg', tamanho: jpg.length, tipo: 'image/jpeg' },
    token: outro.token }, 404);
  const envio = await cadastro('anexos/envios', { projetoId: projeto.id, nome: 'Foto.jpg', tamanho: jpg.length, tipo: 'image/jpeg' });
  assert.equal((await fetch(envio.url, { method: 'PUT', headers: { 'Content-Type': 'image/jpeg' }, body: jpg })).status, 200);
  const foto = await cadastro('anexos', { ticket: envio.ticket });
  assert.equal((await cadastro('anexos', { ticket: envio.ticket })).id, foto.id);
  const arquivo = await requisicao(`anexos/${foto.id}/arquivo`, { token });
  assert.deepEqual(Buffer.from(await arquivo.arrayBuffer()), jpg);
  await json(`anexos/${foto.id}/arquivo`, { token: outro.token, redirect: 'manual' }, 404);

  const pdf = await requisicao('relatorios/financeiro/exportar?formato=pdf', { token });
  assert.equal(pdf.status, 200);
  assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0, 4).toString(), '%PDF');
  const csv = await requisicao('relatorios/horas/exportar?formato=csv', { token });
  assert.equal(csv.status, 200);
  assert.match(await csv.text(), /'=Lixamento/);

  await t.test('importa uma nota mista com estoque, rollback e repetição segura', async () => {
    const categoriaFerramenta = (await json('categorias-ferramentas', { token })).itens[0].id;
    const itens = [
      { tipo: 'ferramentas', nome: 'Chave combinada', marca: 'Marca de teste', dataCompra: data,
        categoriaId: categoriaFerramenta, quantidade: '2', valorUnitario: '20.00' },
      { tipo: 'produtos', nome: 'Líquido de polimento', dataCompra: data, categoriaId: categoriaProduto,
        quantidade: '2.5', valorUnitario: '10.05', unidade: 'L' },
      { tipo: 'pecas', nome: 'Paralama', marca: 'Marca de teste', dataCompra: data, categoriaId: categoriaPeca,
        projetoId: projeto.id, quantidade: '1', valorUnitario: '240' },
    ];
    const chave = randomUUID();
    const enviar = (itens, esperado, credencial = token) => json('importacoes/notas',
      { method: 'POST', body: { itens }, token: credencial, chave, rewrite: true }, esperado);

    await enviar(itens, 401, '');
    await enviar([itens[0], itens[1], { ...itens[2], projetoId: 999999 }], 404);
    assert.equal((await json('ferramentas?q=Chave+combinada', { token })).total, 0);
    assert.equal((await json('produtos?q=polimento', { token })).total, 0);
    await enviar([{ ...itens[0], quantidade: '2.5' }], 400);

    const [resultado, repeticao] = await Promise.all([enviar(itens, 201), enviar(itens, 201)]);
    assert.deepEqual(repeticao, resultado);
    await enviar([{ ...itens[0], nome: 'Outro item' }], 409);
    await enviar([{ ...itens[0], valorUnitario: '10.00' }, ...itens.slice(1)], 409);
    const [ferramenta, produtoNovo, pecaNova] = await Promise.all(resultado.registros.map(({ tipo, id }) => json(`${tipo}/${id}`, { token })));
    assert.equal(ferramenta.valorAquisicao, 20);
    assert.equal(ferramenta.dataAquisicao, data);
    assert.equal(ferramenta.quantidade, 2);
    assert.equal(produtoNovo.quantidadeDisponivel, 2.5);
    assert.equal(produtoNovo.valorUnitario, 10.05);
    const movimentos = await json(`movimentacoes?produtoId=${produtoNovo.id}`, { token });
    assert.equal(movimentos.total, 1);
    assert.equal(movimentos.itens[0].tipo, 'ENTRADA');
    assert.equal(pecaNova.marca, 'MARCA DE TESTE');
    assert.equal(pecaNova.nome, 'PARALAMA');
    assert.equal(ferramenta.nome, 'CHAVE COMBINADA');
    assert.equal(ferramenta.marca, 'MARCA DE TESTE');
    assert.equal(produtoNovo.nome, 'LÍQUIDO DE POLIMENTO');
    assert.equal(pecaNova.codigo, null);
    assert.equal(pecaNova.dataCompra, data);
    assert.equal(pecaNova.valorCompra, 240);
    assert.equal(pecaNova.quantidadeCompra, 1);
    assert.equal(pecaNova.custoRealizado, 0);

    assert.equal((await excluir('produtos', produtoNovo.id, outro.token)).status, 404);
    assert.equal((await excluir('produtos', produtoNovo.id)).status, 204);
    await json(`produtos/${produtoNovo.id}`, { token }, 404);
    assert.equal((await json(`movimentacoes?produtoId=${produtoNovo.id}`, { token })).total, 0);
    const [removido] = await admin`SELECT id FROM ${tabela(admin, 'produtos')} WHERE id = ${produtoNovo.id}`;
    assert.equal(removido, undefined);
    const auditoria = (await json('auditoria?q=EXCLUIR', { token })).itens;
    assert.ok(auditoria.some(({ acao, recurso, registroId }) => acao === 'EXCLUIR' && recurso === 'produtos' && registroId === produtoNovo.id));
    assert.ok(auditoria.some(({ acao, recurso, registroId }) => acao === 'EXCLUIR' && recurso === 'movimentacoes' && registroId === movimentos.itens[0].id));
  });

  await t.test('reconhece a repetição de uma importação antiga de ferramentas', async () => {
    const categoriaId = (await json('categorias-ferramentas', { token })).itens[0].id;
    const nome = 'Chave da importação anterior';
    const marca = 'Marca de teste';
    const ferramenta = await cadastro('ferramentas', { nome, marca, categoriaId, dataAquisicao: data, quantidade: 2, valorAquisicao: 40 });
    const dadosAnteriores = [{ tipo: 'ferramentas', campos: {
      nome, marca, categoriaId, dataAquisicao: data, quantidade: 2, valorAquisicao: '40.00',
    } }];
    const hash = createHash('sha256').update(JSON.stringify(dadosAnteriores)).digest('hex');
    const chave = randomUUID();
    const registros = [{ tipo: 'ferramentas', id: ferramenta.id }];
    await admin`INSERT INTO ${tabela(admin, 'importacoes_notas')} (owner_id, chave_operacao, hash_operacao, registros)
      SELECT owner_id, ${chave}, ${hash}, ${admin.json(registros)} FROM ${tabela(admin, 'ferramentas')} WHERE id = ${ferramenta.id}`;
    const retorno = await json('importacoes/notas', { method: 'POST', token, chave, body: { itens: [{
      tipo: 'ferramentas', nome, marca, categoriaId, quantidade: '2', dataCompra: data, valorUnitario: '20.00',
    }] } }, 201);
    assert.deepEqual(retorno.registros, registros);
  });

  await t.test('grava nomes e marcas em caixa alta e atualiza cadastros antigos sem perder acentos', async () => {
    const itens = [
      ['pecas', await cadastro('pecas', { nome: '  maçaneta  ', marca: 'ação original', projetoId: projeto.id })],
      ['ferramentas', await cadastro('ferramentas', { nome: '  maçaneta  ', marca: 'ação original' })],
      ['produtos', await cadastro('produtos', { nome: '  maçaneta  ', marca: 'ação original', unidade: 'L', estoqueInicial: 2 })],
    ];
    for (const [rota, registro] of itens) {
      assert.equal(registro.nome, 'MAÇANETA');
      assert.equal(registro.marca, 'AÇÃO ORIGINAL');
      const alterado = await editar(rota, registro.id, { nome: 'módulo', marca: 'peça padrão' });
      assert.equal(alterado.nome, 'MÓDULO');
      assert.equal(alterado.marca, 'PEÇA PADRÃO');
      assert.ok((await json(`${rota}?q=${encodeURIComponent('peça padrão')}`, { token })).itens.some((item) => item.id === registro.id));
      const [salvo] = await admin`SELECT nome, marca FROM ${tabela(admin, rota)} WHERE id = ${registro.id}`;
      assert.deepEqual(salvo, { nome: 'MÓDULO', marca: 'PEÇA PADRÃO' });
      await admin`UPDATE ${tabela(admin, rota)} SET nome = 'válvula', marca = null WHERE id = ${registro.id}`;
    }
    const nomeLegado = 'a'.repeat(254) + 'ß';
    const produtoLegado = itens[2][1];
    await admin`UPDATE ${tabela(admin, 'produtos')} SET nome = ${nomeLegado} WHERE id = ${produtoLegado.id}`;
    const migracao = readFileSync(new URL('../backend/src/main/resources/db/migration/V14__nomes_e_marcas_em_caixa_alta.sql', import.meta.url), 'utf8');
    await admin.begin(async (tx) => {
      await tx`SET LOCAL search_path TO ${tx(process.env.RONCA_DB_SCHEMA)}, pg_catalog`;
      await tx.unsafe(migracao).simple();
    });
    for (const [rota, registro] of itens) {
      const salvo = await json(`${rota}/${registro.id}`, { token });
      assert.equal(salvo.nome, rota === 'produtos' ? nomeLegado.toUpperCase() : 'VÁLVULA');
      assert.equal(salvo.marca, null);
    }
  });

  await t.test('exclui cadastros sem uso e preserva os que participam do histórico', async () => {
    const categoriaId = (await json('categorias-ferramentas', { token })).itens[0].id;
    const ferramenta = await cadastro('ferramentas', { nome: 'Ferramenta duplicada', categoriaId });
    const fornecedor = await cadastro('fornecedores', { nome: 'Fornecedor duplicado' });
    const produtoVazio = await cadastro('produtos', { nome: 'Produto duplicado', categoriaId: categoriaProduto, unidade: 'UN' });
    const produtoVinculado = await cadastro('produtos', { nome: 'Produto correto', categoriaId: categoriaProduto, unidade: 'UN', fornecedorId: fornecedor.id });
    const ferramentaEmUso = await cadastro('ferramentas', { nome: 'Ferramenta em uso', categoriaId });
    await editar('atividades', atividade.id, { ferramentaIds: [ferramentaEmUso.id] });

    assert.equal((await excluir('fornecedores', fornecedor.id)).status, 409);
    assert.equal((await excluir('ferramentas', ferramentaEmUso.id)).status, 409);
    assert.equal((await excluir('produtos', produto.id)).status, 409);
    assert.equal((await excluir('pecas', peca.id)).status, 409);
    assert.equal((await json(`produtos/${produto.id}`, { token })).quantidadeDisponivel, 10);

    await editar('produtos', produtoVinculado.id, { fornecedorId: null });
    for (const [rota, registro] of [['produtos', produtoVazio], ['ferramentas', ferramenta], ['fornecedores', fornecedor]]) {
      assert.equal((await excluir(rota, registro.id)).status, 204);
      await json(`${rota}/${registro.id}`, { token }, 404);
      assert.equal((await excluir(rota, registro.id)).status, 404);
    }
  });

  await t.test('exclui despesas e seus pagamentos sem desfazer entradas de estoque vinculadas', async () => {
    const pagamentos = (await json(`pagamentos?despesaId=${despesa.id}`, { token })).itens;
    assert.equal(pagamentos.length, 1);
    assert.equal((await excluir('pagamentos', pagamentos[0].id)).status, 404);
    assert.equal((await excluir('despesas', despesa.id)).status, 409);
    assert.deepEqual((await json(`pagamentos?despesaId=${despesa.id}`, { token })).itens, pagamentos);

    const avulsa = await cadastro('despesas', { descricao: 'Despesa avulsa', projetoId: projeto.id,
      categoriaId: categoriaDespesa, data, dataPagamento: data, status: 'PAGA', valorUnitario: 20 });
    await editar('despesas', avulsa.id, { status: 'PENDENTE' });
    await editar('despesas', avulsa.id, { status: 'PAGA', dataPagamento: data });
    const contarPagamentos = () => admin`SELECT id FROM ${tabela(admin, 'pagamentos')} WHERE despesa_id = ${avulsa.id}`;
    assert.equal((await contarPagamentos()).length, 2);
    assert.equal((await excluir('despesas', avulsa.id, outro.token)).status, 404);
    assert.equal((await excluir('despesas', avulsa.id)).status, 204);
    assert.equal((await contarPagamentos()).length, 0);
    await json(`despesas/${avulsa.id}`, { token }, 404);
  });

  await t.test('exclui cadastros de restauração e mantém o histórico de status', async () => {
    const carro = await cadastro('veiculos', { marca: 'Ford', modelo: 'Corcel', ano: 1977 });
    const restauracao = await cadastro('projetos', { nome: 'Projeto temporário', veiculoId: carro.id });
    const item = await cadastro('pecas', { nome: 'Para-lama', projetoId: restauracao.id, categoriaId: categoriaPeca });
    const historico = (await json(`historico-status?projetoId=${restauracao.id}`, { token })).itens;
    assert.equal(historico.length, 2);
    assert.equal((await excluir('veiculos', carro.id)).status, 409);
    assert.equal((await excluir('projetos', restauracao.id)).status, 409);
    assert.deepEqual((await json(`historico-status?projetoId=${restauracao.id}`, { token })).itens, historico);

    const registro = await cadastro('atividades', { descricao: 'Atividade temporária', projetoId: restauracao.id, tipoServicoId,
      data, inicio: '08:00', termino: '09:00', responsavel: 'Técnica', pecaIds: [item.id] });
    assert.equal((await excluir('pecas', item.id)).status, 409);
    for (const [rota, reg] of [['atividades', registro], ['pecas', item], ['projetos', restauracao], ['veiculos', carro]]) {
      assert.equal((await excluir(rota, reg.id)).status, 204);
      await json(`${rota}/${reg.id}`, { token }, 404);
    }
    for (const evento of historico) {
      assert.deepEqual(await json(`historico-status/${evento.id}`, { token }), { ...evento, projetoId: null });
    }
  });

  await t.test('soma compras no Dashboard e conta as entradas vinculadas pelo pagamento da despesa', async () => {
    const dataAquisicao = '2026-10-09';
    const filtro = `de=${dataAquisicao}&ate=${dataAquisicao}`;
    const categoriaId = (await json('categorias-ferramentas', { token })).itens[0].id;
    await cadastro('ferramentas', { nome: 'Soquetes', categoriaId, dataAquisicao, quantidade: 2, valorAquisicao: 23.45 });
    await cadastro('ferramentas', { nome: 'Compressor alugado', categoriaId, dataAquisicao, propriedade: 'ALUGADA', valorAquisicao: 90 });
    await cadastro('ferramentas', { nome: 'Torquímetro antigo', categoriaId, valorAquisicao: 80 });

    const material = await cadastro('produtos', { nome: 'Selador', categoriaId: categoriaProduto, unidade: '1 L' });
    const dadosDespesa = { projetoId: projeto.id, categoriaId: categoriaDespesa, data: dataAquisicao,
      status: 'PAGA', dataPagamento: dataAquisicao };
    const compra = await cadastro('despesas', { ...dadosDespesa, descricao: 'Compra de selador', quantidade: 2.5, valorUnitario: 10.05 });
    await cadastro('despesas', { ...dadosDespesa, descricao: 'Despesa direta', valorUnitario: 7 });
    const entrada = { produtoId: material.id, tipo: 'ENTRADA', data: dataAquisicao };
    await cadastro('movimentacoes', { ...entrada, despesaId: compra.id, quantidade: 2.5, valorUnitario: 10.05 });
    await cadastro('movimentacoes', { ...entrada, quantidade: 0.3333, valorUnitario: 10 });
    await cadastro('movimentacoes', { ...entrada, tipo: 'SAIDA', quantidade: 1 });

    const { resumo } = await json(`dashboard?${filtro}`, { token });
    assert.equal(resumo.desembolso, 32.13);
    assert.equal(resumo.custoProjeto, 7);
    assert.equal(resumo.comprasFerramentas, 46.9);
    assert.equal(resumo.comprasProdutos, 28.46);
    assert.equal(resumo.gastosTotais, 82.36);

    const porProjeto = (await json(`dashboard?${filtro}&projetoId=${projeto.id}`, { token })).resumo;
    assert.equal(porProjeto.comprasFerramentas, 0);
    assert.equal(porProjeto.comprasProdutos, 25.13);
    assert.equal(porProjeto.gastosTotais, 32.13);
    assert.equal((await json(`dashboard?${filtro}`, { token: outro.token })).resumo.gastosTotais, 0);
  });

  await t.test('registra uso fracionado no diário e baixa estoque apenas sob demanda', async () => {
    assert.deepEqual((await json(`atividades/${atividade.id}`, { token })).produtosUtilizados, []);
    const material = await cadastro('produtos', { nome: 'Diluente', categoriaId: categoriaProduto, unidade: '500 ML' });
    const semEstoque = await cadastro('produtos', { nome: 'Primer', categoriaId: categoriaProduto, unidade: '1 L' });
    await cadastro('movimentacoes', { tipo: 'ENTRADA', produtoId: material.id, quantidade: 2, valorUnitario: 12 });
    const usos = [
      { produtoId: material.id, quantidade: 0.375 },
      { produtoId: semEstoque.id, quantidade: 0.25 },
    ];
    const registro = await cadastro('atividades', { descricao: 'Aplicação de produtos', projetoId: projeto.id, tipoServicoId,
      data, inicio: '13:00', termino: '14:00', responsavel: 'Técnica', produtosUtilizados: usos });
    const obterAtividade = () => json(`atividades/${registro.id}`, { token });
    const saldo = async () => (await json(`produtos/${material.id}`, { token })).quantidadeDisponivel;
    const baixa = (body, chave, status = 201, credencial = token) =>
      json(`atividades/${registro.id}/baixa-estoque`, { method: 'POST', body, chave, token: credencial, rewrite: true }, status);

    assert.deepEqual(registro.produtosUtilizados.map(({ produtoId, quantidade }) => ({ produtoId, quantidade })), usos);
    assert.equal(Number(registro.produtosUtilizados[0].quantidadePendente), 0.375);
    assert.equal(await saldo(), 2);
    assert.equal((await json(`movimentacoes?atividadeId=${registro.id}`, { token })).total, 0);
    assert.equal((await excluir('produtos', semEstoque.id)).status, 409);
    await json(`produtos/${semEstoque.id}`, { method: 'DELETE', token }, 409);
    await editar('atividades', registro.id, { produtosUtilizados: [usos[0], usos[0]] }, 400);
    await editar('atividades', registro.id, { produtosUtilizados: [{ ...usos[0], quantidade: 0.00001 }] }, 400);
    await baixa(usos[0], randomUUID(), 404, outro.token);
    await baixa(usos[1], randomUUID(), 409);
    await baixa({ ...usos[0], quantidade: 0.25 }, randomUUID(), 409);
    assert.deepEqual((await editar('atividades', registro.id, { observacoes: 'Material em uso' })).produtosUtilizados,
      registro.produtosUtilizados);

    const chave = randomUUID();
    const [movimento, repetido] = await Promise.all([baixa(usos[0], chave), baixa(usos[0], chave)]);
    assert.equal(repetido.id, movimento.id);
    assert.equal(movimento.data, data);
    assert.equal(movimento.quantidade, 0.375);
    assert.equal(await saldo(), 1.625);
    await baixa(usos[0], randomUUID(), 409);
    assert.equal((await obterAtividade()).produtosUtilizados[0].quantidadeBaixada, 0.375);

    const atualizado = await editar('atividades', registro.id, { produtosUtilizados: [{ ...usos[0], quantidade: 0.5 }] });
    assert.equal(Number(atualizado.produtosUtilizados[0].quantidadePendente), 0.125);
    assert.equal(await saldo(), 1.625);
    await baixa({ ...usos[0], quantidade: 0.125 }, randomUUID());
    assert.equal(await saldo(), 1.5);

    await json(`movimentacoes/${movimento.id}/estorno`, { method: 'POST', token });
    assert.equal(Number((await obterAtividade()).produtosUtilizados[0].quantidadePendente), 0.375);
    assert.equal((await baixa(usos[0], chave)).id, movimento.id);
    assert.equal(await saldo(), 1.875);
  });

  await t.test('cadastra carro e inventário com poucos campos e registra o antes e depois', async () => {
    const carro = await cadastro('projetos/novo-carro', { marca: 'Volkswagen', modelo: 'Fusca', ano: '1974' });
    assert.equal(carro.nome, 'Volkswagen Fusca');
    assert.equal((await json(`veiculos/${carro.veiculoId}`, { token })).ano, 1974);
    const item = await cadastro('pecas', { projetoId: carro.id, nome: 'Para-lama', status: 'EM_RESTAURACAO' });
    const ferramenta = await cadastro('ferramentas', { nome: 'Chave fixa', quantidade: 2 });
    const produto = await cadastro('produtos', { nome: 'Lixa fina', unidade: 'Folha', estoqueInicial: 8 });
    assert.ok(item.categoriaId && ferramenta.categoriaId && produto.categoriaId);
    assert.equal(produto.quantidadeDisponivel, 8);
    assert.equal((await json(`movimentacoes?produtoId=${produto.id}`, { token })).total, 1);

    async function carregarFoto(fase) {
      const envio = await cadastro('anexos/envios', { projetoId: carro.id, pecaId: item.id, fase,
        nome: `${fase}.jpg`, tamanho: jpg.length, tipo: 'image/jpeg' });
      const upload = await fetch(envio.url, { method: 'PUT', headers: { 'Content-Type': 'image/jpeg' }, body: jpg });
      assert.equal(upload.status, 200);
      return cadastro('anexos', { ticket: envio.ticket });
    }
    const antes = await carregarFoto('ANTES');
    const depois = await carregarFoto('DEPOIS');
    const inicio = { pecaId: item.id, antesId: antes.id, descricao: 'Lixar', chave: randomUUID() };
    await json('trabalhos', { method: 'POST', body: { ...inicio, antesId: depois.id }, token }, 400);
    await json('trabalhos', { method: 'POST', body: inicio, token: outro.token }, 404);
    const [registro, repetido] = await Promise.all([cadastro('trabalhos', inicio), cadastro('trabalhos', inicio)]);
    assert.equal(repetido.id, registro.id);
    assert.equal(registro.finalizadoEm, null);
    await json('trabalhos', { method: 'POST', body: { ...inicio, chave: randomUUID() }, token }, 409);
    const abertos = await json(`trabalhos?emAndamento=true&pecaId=${item.id}`, { token });
    assert.deepEqual(abertos.itens.map((x) => x.id), [registro.id]);
    assert.equal((await json('trabalhos', { token: outro.token })).total, 0);
    const fechar = (depoisId, credencial = token, status = 200) => json(`trabalhos/${registro.id}/finalizar`,
      { method: 'POST', body: { depoisId }, token: credencial, rewrite: true }, status);
    await fechar(depois.id, outro.token, 404);
    await fechar(antes.id, token, 400);
    const finalizado = await fechar(depois.id);
    assert.equal(finalizado.antesId, antes.id);
    assert.equal(finalizado.depoisId, depois.id);
    assert.ok(Date.parse(finalizado.finalizadoEm) >= Date.parse(registro.iniciadoEm));
    assert.deepEqual(await fechar(depois.id), finalizado);
    assert.equal((await json('trabalhos?emAndamento=true', { token })).total, 0);
    assert.deepEqual((await json('trabalhos?emAndamento=false', { token })).itens, [finalizado]);

    const rota = 'anexos/links-fotos';
    const arquivada = await carregarFoto('ANTES');
    assert.equal((await requisicao(`anexos/${arquivada.id}`, { method: 'DELETE', token })).status, 204);
    const body = { ids: [antes.id, depois.id, antes.id, arquivada.id, Number.MAX_SAFE_INTEGER] };
    const lotesAntes = storage.lotesAssinados.length;
    const { fotos } = await json(rota, { method: 'POST', body, token, rewrite: true });
    assert.deepEqual(fotos.map(({ id }) => id).sort((a, b) => a - b), [antes.id, depois.id]);
    assert.equal(storage.lotesAssinados.length, lotesAntes + 1);
    assert.equal(storage.lotesAssinados.at(-1).length, 2);
    assert.deepEqual(Buffer.from(await (await fetch(fotos[0].url)).arrayBuffer()), jpg);
    assert.deepEqual(await json(rota, { method: 'POST', body, token: outro.token }), { fotos: [] });
    assert.equal(storage.lotesAssinados.length, lotesAntes + 1);
    await json(rota, { method: 'POST', body: { ids: [antes.id, 'inválido'] }, token }, 400);
    await json(rota, { method: 'POST', body: { ids: Array(25).fill(antes.id) }, token }, 400);
  });

  await t.test('agrupa trabalhos e diário por data local em anos anteriores', async () => {
    const rota = 'trabalhos/calendario';
    await json(rota, { rewrite: true }, 401);
    await json(rota + '?ano=0000', { token }, 400);
    const trabalho = await cadastro('trabalhos', { pecaId: peca.id, chave: randomUUID() });
    const diasAtuais = (await json(rota, { token })).dias;
    const dataLocal = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Recife' }).format(new Date(trabalho.iniciadoEm));
    assert.ok(diasAtuais.some((dia) => dia.data === dataLocal && dia.trabalhos > 0));

    await admin`UPDATE ${tabela(admin, 'trabalhos')}
      SET iniciado_em = '2020-01-01T02:55:00Z', finalizado_em = '2020-01-01T03:05:00Z' WHERE id = ${trabalho.id}`;
    const diario = { descricao: 'Preparação', projetoId: projeto.id, tipoServicoId, inicio: '08:00', termino: '09:00', responsavel: 'Oficina' };
    await cadastro('atividades', { ...diario, data: '2019-12-31' });
    const arquivado = await cadastro('atividades', { ...diario, data: '2019-12-30' });
    assert.equal((await requisicao(`atividades/${arquivado.id}`, { method: 'DELETE', token })).status, 204);

    const historico = await json(rota + '?ano=2019', { token, rewrite: true });
    assert.equal(historico.primeiroAno, 2019);
    assert.equal(historico.inicio, '2019-01-01');
    assert.equal(historico.fim, '2019-12-31');
    assert.deepEqual(historico.dias, [{ data: '2019-12-31', trabalhos: 1, diario: 1 }]);
    assert.deepEqual((await json(rota + '?ano=2020', { token })).dias, []);
    assert.deepEqual((await json(rota + '?ano=2019', { token: outro.token })).dias, []);
    const atual = await json(rota, { token });
    assert.equal((Date.parse(atual.fim) - Date.parse(atual.inicio)) / 86400000, 364);
    assert.ok(atual.dias.every((dia) => dia.data >= atual.inicio && dia.data <= atual.fim));
  });

  await t.test('filtra grupos de produtos existentes antes de paginar o estoque', async () => {
    const categorias = (await json('categorias-produtos', { token })).itens;
    const categoria = (nome) => categorias.find((item) => item.nome === nome).id;
    const cadastrar = (nome, campos = {}) => cadastro('produtos', { nome, unidade: 'Unidade', ...campos });
    const tinta = await cadastrar('Tinta PU azul');
    const primer = await cadastrar('Primer epóxi');
    const pigmento = await cadastrar('Composto vermelho', { categoriaId: categoria('Tintas e primários') });
    const lixa = await cadastrar('Lixa 400 folha');
    const disco = await cadastrar('Disco 400', { categoriaId: categoria('Abrasivos') });
    const thinner = await cadastrar('Thinner para primer', { categoriaId: categoria('Tintas e primários') });
    const tinner = await cadastrar('Tinners 5 L');
    const wd40 = await cadastrar('WD40');
    const multiuso = await cadastrar('Multiuso', { marca: 'WD-40' });
    const limpeza = await cadastrar('Sabão neutro', { categoriaId: categoria('Limpeza') });
    const outros = await cadastrar('Arame');
    const ids = new Set([tinta, primer, pigmento, lixa, disco, thinner, tinner, wd40, multiuso, limpeza, outros].map(({ id }) => id));
    const ordenar = (ids) => ids.sort((a, b) => a - b);
    const grupos = { pintura: [tinta, primer, pigmento], lixas: [lixa, disco], limpeza: [thinner, tinner, wd40, multiuso, limpeza] };
    const todos = await json('produtos?tamanho=100', { token });
    assert.deepEqual(ordenar(todos.itens.map(({ id }) => id).filter((id) => ids.has(id))), ordenar([...ids]));
    for (const [grupo, esperados] of Object.entries(grupos)) {
      const { itens } = await json(`produtos?grupo=${grupo}&tamanho=100`, { token, rewrite: true });
      assert.deepEqual(ordenar(itens.map(({ id }) => id).filter((id) => ids.has(id))), ordenar(esperados.map(({ id }) => id)));
    }
    const primeira = await json('produtos?grupo=lixas&q=400&tamanho=1', { token });
    const segunda = await json('produtos?grupo=lixas&q=400&tamanho=1&pagina=1', { token });
    assert.equal(primeira.total, 2);
    assert.deepEqual([primeira.itens[0].id, segunda.itens[0].id], [disco.id, lixa.id]);
    assert.equal((await json('produtos?grupo=lixas&baixo=true&categoriaId=' + disco.categoriaId, { token })).total, 1);
    assert.equal((await json('produtos?grupo=lixas', { token: outro.token })).total, 0);
    await json('produtos?grupo=invalido', { token }, 400);
  });

  await t.test('sincroniza trabalho com horários offline e recupera o envio da foto', async () => {
    const chaveEnvio = randomUUID();
    const metadados = { chaveEnvio, projetoId: projeto.id, pecaId: peca.id, fase: 'ANTES', data: '2024-01-05',
      nome: 'antes.jpg', tamanho: jpg.length, tipo: 'image/jpeg' };
    const autorizar = () => cadastro('anexos/envios', metadados);
    const upload = await autorizar();
    assert.equal((await fetch(upload.url, { method: 'PUT', headers: { 'Content-Type': 'image/jpeg' }, body: jpg })).status, 200);
    const retomado = await autorizar();
    assert.equal(retomado.enviado, true);
    const foto = await cadastro('anexos', { ticket: retomado.ticket });
    assert.deepEqual((await autorizar()).anexo, foto);
    await json('anexos/envios', { method: 'POST', body: { ...metadados, nome: 'outra.jpg' }, token }, 409);

    const iniciadoEm = '2024-01-05T13:50:00.000Z';
    const finalizadoEm = '2024-01-05T15:00:00.000Z';
    const corpo = { pecaId: peca.id, chave: randomUUID(), antesId: foto.id, iniciadoEm };
    await json('trabalhos', { method: 'POST', body: { ...corpo, iniciadoEm: 'sem horário' }, token }, 400);
    const trabalho = await cadastro('trabalhos', corpo);
    assert.equal(trabalho.iniciadoEm, iniciadoEm);
    assert.equal((await cadastro('trabalhos', corpo)).id, trabalho.id);
    const finalizar = (body, status = 200) => json(`trabalhos/${trabalho.id}/finalizar`, { method: 'POST', body, token }, status);
    await finalizar({ finalizadoEm: '2024-01-05T13:49:00.000Z' }, 400);
    const finalizado = await finalizar({ finalizadoEm });
    assert.equal(finalizado.finalizadoEm, finalizadoEm);
    assert.deepEqual(await finalizar({ finalizadoEm }), finalizado);
  });
});
