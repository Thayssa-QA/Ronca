import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { SignJWT, jwtVerify } from 'jose';
import { chaveJwt } from './contas.js';
import { banco, paraJson, tabela } from './banco.js';
import { auditar, bloquear, dto, inserir, lerCampos, obter, validarVinculos } from './registros.js';
import { ErroApi, hoje, id, invalido } from './regras.js';

const maximo = 20 * 1024 * 1024;
const tipos = ['application/pdf', 'image/jpeg', 'image/png', 'image/gif', 'image/webp'];
const emissor = 'ronca-upload';
let bucket;

export function armazenamento() {
  if (!bucket) {
    const url = process.env.SUPABASE_URL;
    const chave = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !chave) throw new ErroApi(503, 'O armazenamento de anexos ainda não foi configurado.');
    bucket = createClient(url, chave, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    }).storage.from(process.env.SUPABASE_STORAGE_BUCKET || 'ronca-anexos');
  }
  return bucket;
}

const caminho = (owner, chave) => `${owner}/${chave}`;

function validarMetadados(corpo) {
  const { tamanho, tipo, ...entrada } = corpo;
  if (!Number.isSafeInteger(tamanho) || tamanho < 1 || tamanho > maximo) {
    throw new ErroApi(413, 'Selecione um arquivo de até 20 MB.');
  }
  if (!tipos.includes(tipo)) throw new ErroApi(415, 'Envie fotos JPEG, PNG, GIF ou WebP, ou documentos PDF.');
  const { result } = lerCampos('anexos', { ...entrada, data: entrada.data || hoje(), tamanho, tipo });
  if (['ANTES', 'DURANTE', 'DEPOIS', 'DANO'].includes(result.fase) && !tipo.startsWith('image/')) invalido('Esta fase exige um arquivo de imagem.');
  const nome = result.nome.split(/[/\\]/).at(-1).replace(/[\u0000-\u001f\u007f]/g, '').trim();
  return { ...result, nome: nome || 'anexo' };
}

function anexoRepetido(anterior, metadados) {
  if (Object.entries(metadados).some(([campo, valor]) => anterior[campo] !== valor)) {
    throw new ErroApi(409, 'Este identificador já foi usado para outro anexo.');
  }
  return dto('anexos', anterior);
}

export async function autorizarEnvio(owner, corpo) {
  const { chaveEnvio, ...entrada } = corpo;
  if (chaveEnvio != null && (typeof chaveEnvio !== 'string' || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(chaveEnvio))) {
    invalido('Identificador do arquivo inválido.');
  }
  const metadados = validarMetadados(entrada);
  await validarVinculos(banco(), 'anexos', owner, metadados);
  const chave = chaveEnvio ?? randomUUID();
  if (chaveEnvio) {
    const anterior = await porChave(banco(), owner, chave);
    if (anterior) return { anexo: anexoRepetido(anterior, metadados) };
  }
  const ticket = await new SignJWT({ chave, metadados }).setProtectedHeader({ alg: 'HS256' })
    .setIssuer(emissor).setSubject(String(owner)).setExpirationTime('2h').sign(chaveJwt());
  const objeto = caminho(owner, chave);
  const storage = armazenamento();
  if (chaveEnvio && (await storage.info(objeto)).data) return { enviado: true, ticket };
  const { data, error } = await storage.createSignedUploadUrl(objeto);
  if (error || !data?.signedUrl) throw new ErroApi(502, 'O Supabase não autorizou o envio. Confira o bucket de anexos.');
  return { url: data.signedUrl, ticket };
}

async function lerTicket(owner, ticket) {
  if (typeof ticket !== 'string' || ticket.length > 10000) invalido('Autorização de envio inválida.');
  try {
    const { payload } = await jwtVerify(ticket, chaveJwt(), {
      issuer: emissor, subject: String(owner), algorithms: ['HS256'], requiredClaims: ['exp'],
    });
    return payload;
  } catch {
    invalido('Autorização de envio inválida ou expirada.');
  }
}

function tipoDoArquivo(bytes) {
  const texto = bytes.toString('ascii');
  if (texto.startsWith('%PDF-')) return 'application/pdf';
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg';
  if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png';
  if (texto.startsWith('GIF87a') || texto.startsWith('GIF89a')) return 'image/gif';
  if (texto.startsWith('RIFF') && texto.slice(8, 12) === 'WEBP') return 'image/webp';
  return null;
}

async function validarObjeto(objeto, meta) {
  const storage = armazenamento();
  const { data: info, error } = await storage.info(objeto);
  if (error || !info) invalido('O arquivo ainda não foi recebido pelo Supabase.');
  if (Number(info.size ?? info.metadata?.size) !== meta.tamanho) invalido('O tamanho do arquivo recebido difere da autorização.');
  const recebido = info.contentType ?? info.metadata?.mimetype;
  if (recebido && recebido.split(';')[0].trim().toLowerCase() !== meta.tipo) {
    await storage.remove([objeto]);
    throw new ErroApi(415, 'O tipo do arquivo recebido difere da autorização.');
  }
  const { data } = await storage.createSignedUrl(objeto, 30);
  if (!data?.signedUrl) throw new ErroApi(502, 'Não foi possível verificar o arquivo recebido.');
  const resposta = await fetch(data.signedUrl, { headers: { Range: 'bytes=0-11' }, signal: AbortSignal.timeout(15000) });
  if (!resposta.ok || !resposta.body) throw new ErroApi(502, 'Não foi possível verificar o arquivo recebido.');
  const leitor = resposta.body.getReader();
  let bytes = Buffer.alloc(0);
  try {
    while (bytes.length < 12) {
      const { done, value } = await leitor.read();
      if (done) break;
      bytes = Buffer.concat([bytes, Buffer.from(value.subarray(0, 12 - bytes.length))]);
    }
  } finally { await leitor.cancel(); }
  if (tipoDoArquivo(bytes) !== meta.tipo) {
    await storage.remove([objeto]);
    throw new ErroApi(415, 'O conteúdo do arquivo é incompatível com o formato informado.');
  }
}

async function porChave(tx, owner, chave) {
  const [anexo] = await tx`SELECT * FROM ${tabela(tx, 'anexos')} WHERE owner_id = ${owner} AND chave = ${chave} AND excluido_em IS NULL`;
  return anexo ? paraJson(anexo) : null;
}

export async function concluirEnvio(owner, corpo) {
  const { chave, metadados } = await lerTicket(owner, corpo.ticket);
  const anterior = await porChave(banco(), owner, chave);
  if (anterior) return anexoRepetido(anterior, metadados);
  await validarObjeto(caminho(owner, chave), metadados);
  return banco().begin(async (tx) => {
    await bloquear(tx, owner);
    const existente = await porChave(tx, owner, chave);
    if (existente) return anexoRepetido(existente, metadados);
    await validarVinculos(tx, 'anexos', owner, metadados);
    const anexo = await inserir(tx, 'anexos', { ...metadados, ownerId: owner, chave });
    await auditar(tx, owner, 'ENVIAR', 'anexos', anexo.id);
    return dto('anexos', anexo);
  });
}

export async function baixarAnexo(owner, identificador) {
  const anexo = await obter(banco(), 'anexos', owner, id(identificador));
  const { data, error } = await armazenamento().createSignedUrl(caminho(owner, anexo.chave), 60);
  if (error || !data?.signedUrl) throw new ErroApi(404, 'Arquivo não encontrado no armazenamento.');
  return data.signedUrl;
}

export async function assinarFotos(owner, ids) {
  if (!Array.isArray(ids) || !ids.length || ids.length > 24) invalido('Informe entre 1 e 24 fotos.');
  const identificadores = [...new Set(ids.map((valor) => id(valor, 'Foto')))];
  const sql = banco();
  const fotos = await sql`SELECT id, chave FROM ${tabela(sql, 'anexos')}
    WHERE owner_id = ${owner} AND excluido_em IS NULL AND tipo LIKE 'image/%' AND id IN ${sql(identificadores)}`;
  if (!fotos.length) return { fotos: [] };
  const caminhos = new Map(fotos.map((foto) => [caminho(owner, foto.chave), foto.id]));
  const { data, error } = await armazenamento().createSignedUrls([...caminhos.keys()], 180);
  if (error) throw new ErroApi(502, 'Não foi possível preparar as fotos.');
  return { fotos: data.filter((item) => !item.error && item.signedUrl && caminhos.has(item.path))
    .map((item) => ({ id: caminhos.get(item.path), url: item.signedUrl })) };
}
