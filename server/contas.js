import bcrypt from 'bcryptjs';
import { SignJWT, jwtVerify } from 'jose';
import { banco, tabela } from './banco.js';
import { auditar, bloquear, inserir } from './registros.js';
import { ErroApi, ausente, booleano, invalido } from './regras.js';

const emissor = 'ronca-oficina';
const catalogos = {
  'categorias-pecas': ['Funilaria', 'Pintura', 'Motor', 'Transmissão', 'Suspensão', 'Freios', 'Sistema elétrico', 'Interior', 'Acabamento', 'Estrutura e chassi'],
  'tipos-servicos': ['Desmontagem', 'Remoção de ferrugem', 'Corte de chapa', 'Soldagem', 'Desamassamento', 'Aplicação de massa plástica', 'Lixamento',
    'Aplicação de wash primer', 'Aplicação de primer PU', 'Pintura', 'Aplicação de verniz', 'Polimento', 'Montagem', 'Inspeção final'],
  'categorias-despesas': ['Peças', 'Materiais', 'Ferramentas', 'Equipamentos', 'Serviços terceirizados', 'Transporte', 'Fretes', 'Manutenção de equipamentos', 'Mão de obra', 'Outras despesas'],
  'categorias-produtos': ['Tintas e primários', 'Abrasivos', 'Chaparia', 'Soldagem', 'Limpeza', 'Consumíveis'],
  'categorias-ferramentas': ['Ferramentas manuais', 'Elétricas', 'Pneumáticas', 'Equipamentos', 'Medição'],
};
const naturezas = new Map([
  ['Peças', 'PECAS'], ['Materiais', 'MATERIAIS'], ['Ferramentas', 'FERRAMENTAS'], ['Equipamentos', 'FERRAMENTAS'],
  ['Manutenção de equipamentos', 'FERRAMENTAS'], ['Mão de obra', 'MAO_DE_OBRA'],
]);
const senhaInexistente = '$2b$12$z2g3L5wl7EmLOOm7E223au8ZnTGUFGpxc6bH5QP5OGyoVgG0KmNsW';
const naoAutenticado = () => { throw new ErroApi(401, 'E-mail ou senha inválidos, ou sessão expirada.'); };

export function configuracao() {
  return { cadastro: booleano(process.env.RONCA_REGISTRATION ?? 'true'), demo: booleano(process.env.RONCA_DEMO) };
}

export function chaveJwt() {
  const chave = new TextEncoder().encode(process.env.RONCA_JWT_SECRET ?? '');
  if (chave.length < 32) throw new Error('RONCA_JWT_SECRET deve ter pelo menos 32 bytes.');
  return chave;
}

export async function autenticar(authorization) {
  const match = /^Bearer (\S+)$/i.exec(authorization ?? '');
  if (!match) naoAutenticado();
  const chave = chaveJwt();
  try {
    const { payload } = await jwtVerify(match[1], chave, { issuer: emissor, algorithms: ['HS256'], requiredClaims: ['exp', 'sub'] });
    if (!/^\d+$/.test(payload.sub) || Number(payload.sub) < 1 || !Number.isSafeInteger(Number(payload.sub))) naoAutenticado();
    return Number(payload.sub);
  } catch {
    naoAutenticado();
  }
}

function validarNome(nome) {
  if (typeof nome !== 'string' || !nome.trim() || nome.trim().length > 120) invalido('Informe um nome com até 120 caracteres.');
  return nome.trim();
}

function emailNormalizado(email) {
  if (typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    invalido('Informe um e-mail válido.');
  }
  return email.trim().toLowerCase();
}

function validarSenha(senha, nova = false) {
  if (typeof senha !== 'string' || !senha.trim() || Buffer.byteLength(senha) > 72 || (nova && senha.length < 10)) {
    invalido(nova ? 'A senha deve ter pelo menos 10 caracteres e até 72 bytes.' : 'Informe uma senha válida.');
  }
}

async function buscar(tx, chave, valor) {
  const [usuario] = await tx`SELECT u.id, u.nome, u.email, u.senha, p.nome AS perfil FROM ${tabela(tx, 'usuarios')} u
    JOIN ${tabela(tx, 'perfis')} p ON p.id = u.perfil_id WHERE u.${tx(chave)} = ${valor}`;
  return usuario;
}

async function sessao(usuario) {
  const { id, nome, email, perfil } = usuario;
  const token = await new SignJWT({ perfil }).setProtectedHeader({ alg: 'HS256' }).setSubject(String(id))
    .setIssuer(emissor).setIssuedAt().setExpirationTime('8h').sign(chaveJwt());
  return { token, usuario: { id, nome, email, perfil } };
}

export async function criarConta(nome, email, senha, perfil = 'GESTOR') {
  nome = validarNome(nome);
  email = emailNormalizado(email);
  validarSenha(senha, true);
  const hash = await bcrypt.hash(senha, 12);
  return banco().begin(async (tx) => {
    const [usuario] = await tx`INSERT INTO ${tabela(tx, 'usuarios')} (nome, email, senha, perfil_id)
      VALUES (${nome}, ${email}, ${hash}, (SELECT id FROM ${tabela(tx, 'perfis')} WHERE nome = ${perfil}))
      RETURNING id, nome, email`;
    for (const [rota, nomes] of Object.entries(catalogos)) {
      for (const item of nomes) {
        const valores = { ownerId: usuario.id, nome: item };
        if (rota === 'categorias-despesas') valores.natureza = naturezas.get(item) ?? 'OUTRAS';
        await inserir(tx, rota, valores);
      }
    }
    return { ...usuario, perfil };
  });
}

export async function cadastro(corpo) {
  if (!configuracao().cadastro) throw new ErroApi(403, 'O cadastro está fechado.');
  chaveJwt();
  return sessao(await criarConta(corpo.nome, corpo.email, corpo.senha));
}

export async function login(corpo) {
  const email = emailNormalizado(corpo.email);
  validarSenha(corpo.senha);
  const usuario = await buscar(banco(), 'email', email);
  if (!await bcrypt.compare(corpo.senha, usuario?.senha || senhaInexistente) || !usuario) naoAutenticado();
  return sessao(usuario);
}

export async function perfil(owner) {
  const usuario = await buscar(banco(), 'id', owner);
  if (!usuario) ausente();
  const { senha, ...resposta } = usuario;
  return resposta;
}

export async function editarConta(owner, corpo) {
  const nome = validarNome(corpo.nome);
  return banco().begin(async (tx) => {
    await bloquear(tx, owner);
    const usuario = await buscar(tx, 'id', owner);
    let hash = usuario.senha;
    if (corpo.novaSenha != null) {
      if (usuario.perfil === 'DEMONSTRACAO') throw new ErroApi(403, 'A senha de demonstração é definida pelo administrador.');
      validarSenha(corpo.novaSenha, true);
      validarSenha(corpo.senhaAtual);
      if (!await bcrypt.compare(corpo.senhaAtual, hash)) invalido('Senha atual inválida.');
      hash = await bcrypt.hash(corpo.novaSenha, 12);
    }
    await tx`UPDATE ${tabela(tx, 'usuarios')} SET nome = ${nome}, senha = ${hash} WHERE id = ${owner}`;
    await auditar(tx, owner, 'ATUALIZAR', 'conta', owner);
    return { id: usuario.id, nome, email: usuario.email, perfil: usuario.perfil };
  });
}
