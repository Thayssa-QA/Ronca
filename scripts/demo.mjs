import { readFile } from 'node:fs/promises';
import { autorizarEnvio, concluirEnvio } from '../server/arquivos.js';
import { banco, tabela } from '../server/banco.js';
import { criarConta } from '../server/contas.js';
import { movimentar } from '../server/estoque.js';
import { salvar, todos } from '../server/registros.js';
import { hoje } from '../server/regras.js';

const db = banco();
const email = 'demo@ronca.local';

async function demonstracao() {
  const [existente] = await db`SELECT u.id, p.nome AS perfil FROM ${tabela(db, 'usuarios')} u
    JOIN ${tabela(db, 'perfis')} p ON p.id = u.perfil_id WHERE u.email = ${email}`;
  if (existente && existente.perfil !== 'DEMONSTRACAO') throw new Error('O e-mail da demonstração já pertence a uma conta comum.');
  const senha = process.env.RONCA_DEMO_PASSWORD || '';
  if (!existente && senha.length < 10) throw new Error('Defina RONCA_DEMO_PASSWORD com pelo menos 10 caracteres.');
  const { id: owner } = existente || await criarConta('Oficina Ronca', email, senha, 'DEMONSTRACAO');

  async function cadastro(rota, campo, dados) {
    const itens = await todos(db, rota, owner);
    const normalizar = rota === 'produtos' && campo === 'nome' ? (valor) => valor.toUpperCase() : (valor) => valor;
    const valor = normalizar(dados[campo]);
    return itens.find((x) => normalizar(x[campo]) === valor) || salvar(rota, owner, null, dados);
  }

  async function categoria(rota, nome) {
    const itens = await todos(db, rota, owner);
    return itens.find((x) => x.nome === nome)?.id || (await salvar(rota, owner, null, { nome })).id;
  }

  const data = hoje();
  const veiculo = await cadastro('veiculos', 'placa', { marca: 'Chevrolet', modelo: 'Opala Especial', ano: 1974, placa: 'DJS-1974' });
  const projeto = await cadastro('projetos', 'nome', { nome: 'Opala Especial 1974', veiculoId: veiculo.id,
    inicio: data, status: 'EM_ANDAMENTO', orcamento: 48000, valorHora: 60 });
  const categoriaId = await categoria('categorias-pecas', 'Funilaria');
  const tipoServicoId = await categoria('tipos-servicos', 'Lixamento');
  const peca = await cadastro('pecas', 'codigo', { nome: 'Capô dianteiro', codigo: 'DEMO-FUN-01',
    projetoId: projeto.id, categoriaId, status: 'EM_RESTAURACAO', custoEstimado: 2800 });
  await cadastro('etapas', 'nome', { nome: 'Preparação do capô', projetoId: projeto.id, pecaId: peca.id, tipoServicoId,
    status: 'EM_ANDAMENTO', peso: 4, complexidade: 5, minutosEstimados: 360, inicio: data, prazo: data });
  const atividade = await cadastro('atividades', 'descricao', { descricao: 'Lixamento e preparação da superfície do capô',
    projetoId: projeto.id, tipoServicoId, data, inicio: '08:00', termino: '12:30', intervaloMinutos: 30, responsavel: 'Mariana', pecaIds: [peca.id] });
  const produto = await cadastro('produtos', 'nome', { nome: 'Primer PU', categoriaId: await categoria('categorias-produtos', 'Tintas e primários'),
    unidade: 'L', estoqueMinimo: 2 });
  const despesa = await cadastro('despesas', 'descricao', { descricao: 'Compra de primer PU para demonstração', projetoId: projeto.id,
    categoriaId: await categoria('categorias-despesas', 'Materiais'), quantidade: 5, valorUnitario: 160, status: 'PAGA', data, dataPagamento: data });
  await movimentar(owner, { produtoId: produto.id, tipo: 'ENTRADA', quantidade: 5, valorUnitario: 160, despesaId: despesa.id,
    data: despesa.data }, 'ronca-demo-entrada-primer');
  await movimentar(owner, { produtoId: produto.id, tipo: 'CONSUMO', quantidade: 1.25, atividadeId: atividade.id }, 'ronca-demo-consumo-primer');

  const storageConfigurado = Boolean(process.env.SUPABASE_URL && (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY));
  if (storageConfigurado) {
    const anexos = await todos(db, 'anexos', owner);
    for (const [arquivo, nome, fase] of [['opala-antes.webp', 'Opala antes da restauração.webp', 'ANTES'],
      ['opala.webp', 'Opala após a restauração da carroceria.webp', 'DEPOIS']]) {
      if (anexos.some((a) => a.projetoId === projeto.id && a.nome === nome)) continue;
      const bytes = await readFile(new URL('../backend/src/main/resources/demo/' + arquivo, import.meta.url));
      const { url, ticket } = await autorizarEnvio(owner, { nome, fase, projetoId: projeto.id, tipo: 'image/webp', tamanho: bytes.length, data });
      const resposta = await fetch(url, { method: 'PUT', body: bytes, headers: { 'Content-Type': 'image/webp', 'x-upsert': 'false' } });
      if (!resposta.ok) throw new Error('O armazenamento não aceitou a foto de demonstração.');
      await concluirEnvio(owner, { ticket });
    }
  }

  console.log(`Dados demonstrativos disponíveis para ${email}.${storageConfigurado ? '' : ' Configure o bucket e repita o comando para inserir as fotos.'}`);
}

try { await demonstracao(); }
finally { await db.end(); }
