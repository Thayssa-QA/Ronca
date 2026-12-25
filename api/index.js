import { banco, tabela } from '../server/banco.js';
import { autenticar, cadastro, configuracao, editarConta, login, perfil } from '../server/contas.js';
import { assinarFotos, baixarAnexo, autorizarEnvio, concluirEnvio } from '../server/arquivos.js';
import { cadastrarProdutoComEstoque, movimentar, estornar } from '../server/estoque.js';
import { importarNota } from '../server/notas.js';
import { calendarioTrabalhos, finalizarTrabalho, iniciarTrabalho, listarTrabalhos } from '../server/trabalhos.js';
import { painel } from '../server/painel.js';
import { relatorio } from '../server/relatorios.js';
import { apresentar, arquivar, cadastrarCarro, excluirDefinitivamente, listar, obter, salvar } from '../server/registros.js';
import { recursos } from '../server/recursos.js';
import { ErroApi, ausente, id, invalido } from '../server/regras.js';
import { openapi } from '../server/openapi.js';

async function lerCorpo(req) {
  if (!String(req.headers['content-type'] || '').startsWith('application/json')) {
    throw new ErroApi(415, 'Envie um objeto JSON.');
  }
  let dados = req.body;
  if (dados == null) {
    const partes = [];
    let tamanho = 0;
    for await (const parte of req) {
      const buffer = Buffer.from(parte);
      tamanho += buffer.length;
      if (tamanho > 256 * 1024) throw new ErroApi(413, 'Os dados excedem o limite do formulário.');
      partes.push(buffer);
    }
    dados = Buffer.concat(partes);
  }
  if (Buffer.isBuffer(dados) || typeof dados === 'string') {
    if (dados.length > 256 * 1024) throw new ErroApi(413, 'Os dados excedem o limite do formulário.');
    try { dados = JSON.parse(dados.toString()); } catch { invalido('Dados JSON inválidos.'); }
  }
  if (!dados || typeof dados !== 'object' || Array.isArray(dados)) invalido('Envie um objeto JSON.');
  return dados;
}

function json(res, valor, status = 200) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(valor));
}

function erroBanco(e) {
  if (e.code === '23505') return new ErroApi(409, 'Já existe um registro com esses dados.');
  if (e.code === '23503') return new ErroApi(409, 'O registro está vinculado ou foi alterado.');
  if (['23502', '23514', '22001', '22003', '22P02'].includes(e.code)) return new ErroApi(400, 'Verifique os dados informados.');
  if (e.code === '42P01' || e.code === '3F000' || e.code === '28P01' || e.code === 'CONNECT_TIMEOUT') {
    return new ErroApi(503, 'Banco de dados indisponível. Verifique a conexão e as migrations.');
  }
  return null;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  try {
    const url = new URL(req.url, 'http://ronca.local');
    const parametros = Object.fromEntries(url.searchParams);
    // O rewrite da Vercel aponta para esta função única. Em desenvolvimento, a
    // mesma função recebe a URL pública diretamente pelo proxy do Vite.
    const caminho = url.pathname === '/api/index' ? (req.query?.roncaRoute ?? parametros.roncaRoute ?? '') : url.pathname.replace(/^\/api\/?/, '');
    delete parametros.roncaRoute;
    const partes = (Array.isArray(caminho) ? caminho.join('/') : caminho).replace(/^\/|\/$/g, '').split('/');
    const [rota, segundo, terceiro] = partes;
    const metodo = req.method;
    if (partes.length > 3) ausente();

    if (metodo === 'GET' && rota === 'auth' && segundo === 'configuracao' && !terceiro) {
      return json(res, { ...configuracao(), armazenamento: 'supabase' });
    }
    if (metodo === 'GET' && rota === 'openapi.json' && !segundo) return json(res, openapi());
    if (metodo === 'GET' && rota === 'saude' && !segundo) {
      const tx = banco();
      await tx`SELECT 1 FROM ${tabela(tx, 'usuarios')} LIMIT 1`;
      return json(res, { status: 'ok' });
    }
    if (metodo === 'POST' && rota === 'auth' && !terceiro) {
      if (segundo === 'login') return json(res, await login(await lerCorpo(req)));
      if (segundo === 'cadastro') return json(res, await cadastro(await lerCorpo(req)), 201);
    }

    const owner = await autenticar(req.headers.authorization);
    if (rota === 'auth' && segundo === 'me' && !terceiro) {
      if (metodo === 'GET') return json(res, await perfil(owner));
      if (metodo === 'PATCH') return json(res, await editarConta(owner, await lerCorpo(req)));
    }
    if (rota === 'dashboard' && !segundo && metodo === 'GET') return json(res, await painel(owner, parametros));
    if (rota === 'trabalhos') {
      if (metodo === 'GET' && !segundo) return json(res, await listarTrabalhos(owner, parametros));
      if (metodo === 'GET' && segundo === 'calendario' && !terceiro) return json(res, await calendarioTrabalhos(owner, parametros.ano));
      if (metodo === 'POST' && !segundo) return json(res, await iniciarTrabalho(owner, await lerCorpo(req)), 201);
      if (metodo === 'POST' && terceiro === 'finalizar') return json(res, await finalizarTrabalho(owner, id(segundo), await lerCorpo(req)));
    }
    if (rota === 'projetos' && segundo === 'novo-carro' && !terceiro && metodo === 'POST') {
      return json(res, await cadastrarCarro(owner, await lerCorpo(req)), 201);
    }
    if (rota === 'recursos' && !segundo && metodo === 'GET') return json(res, Object.entries(recursos).map(([nome, cfg]) => ({
      rota: nome, editavel: !cfg.somenteLeitura, filtrosVinculo: Object.keys(cfg.refs || {}), campoData: cfg.data || '',
    })));
    if (rota === 'relatorios' && terceiro === 'exportar' && metodo === 'GET') {
      const arquivo = await relatorio(owner, segundo, parametros);
      res.statusCode = 200;
      res.setHeader('Content-Type', arquivo.tipo);
      res.setHeader('Content-Disposition', `attachment; filename="${arquivo.nome}"`);
      return res.end(arquivo.buffer);
    }
    if (rota === 'anexos') {
      if (metodo === 'GET' && terceiro === 'arquivo') {
        res.statusCode = 302;
        res.setHeader('Location', await baixarAnexo(owner, segundo));
        res.setHeader('Referrer-Policy', 'no-referrer');
        return res.end();
      }
      if (metodo === 'POST' && !terceiro && segundo === 'links-fotos') {
        return json(res, await assinarFotos(owner, (await lerCorpo(req)).ids));
      }
      if (metodo === 'POST' && !terceiro && segundo === 'envios') return json(res, await autorizarEnvio(owner, await lerCorpo(req)), 201);
      if (metodo === 'POST' && !segundo) return json(res, await concluirEnvio(owner, await lerCorpo(req)), 201);
    }
    if (rota === 'movimentacoes' && metodo === 'POST') {
      if (terceiro === 'estorno') return json(res, await estornar(owner, id(segundo)));
      if (!segundo) return json(res, await movimentar(owner, await lerCorpo(req), req.headers['idempotency-key'] || null), 201);
    }
    if (rota === 'atividades' && terceiro === 'baixa-estoque' && metodo === 'POST') {
      const { produtoId, quantidade } = await lerCorpo(req);
      return json(res, await movimentar(owner, { tipo: 'CONSUMO', atividadeId: id(segundo), produtoId, quantidade },
        req.headers['idempotency-key'] || null, true), 201);
    }
    if (rota === 'importacoes' && segundo === 'notas' && !terceiro && metodo === 'POST') {
      return json(res, await importarNota(owner, await lerCorpo(req), req.headers['idempotency-key']), 201);
    }
    if (metodo === 'DELETE' && segundo && terceiro === 'definitivo') {
      await excluirDefinitivamente(rota, owner, id(segundo));
      res.statusCode = 204;
      return res.end();
    }
    if (!Object.hasOwn(recursos, rota) || terceiro) ausente();
    if (metodo === 'GET') {
      return json(res, await banco().begin('isolation level repeatable read read only', async (tx) => {
        if (!segundo) return listar(tx, rota, owner, parametros);
        const r = await obter(tx, rota, owner, id(segundo));
        return (await apresentar(tx, rota, owner, [r]))[0];
      }));
    }
    if (metodo === 'POST' && !segundo) {
      const corpo = await lerCorpo(req);
      const registro = rota === 'produtos' && Object.hasOwn(corpo, 'estoqueInicial')
        ? await cadastrarProdutoComEstoque(owner, corpo)
        : await salvar(rota, owner, null, corpo);
      return json(res, registro, 201);
    }
    if (metodo === 'PATCH' && segundo) return json(res, await salvar(rota, owner, id(segundo), await lerCorpo(req)));
    if (metodo === 'DELETE' && segundo) {
      await arquivar(rota, owner, id(segundo));
      res.statusCode = 204;
      return res.end();
    }
    throw new ErroApi(405, 'Método não permitido.');
  } catch (e) {
    const conhecido = e instanceof ErroApi ? e : erroBanco(e);
    if (!conhecido) console.error('Falha na API Ronca', { nome: e.name, codigo: e.code, mensagem: e.code ? undefined : e.message });
    return json(res, { mensagem: conhecido?.message || 'Falha ao executar a operação.' }, conhecido?.status || 500);
  }
}
