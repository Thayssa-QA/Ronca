const semAcentos = (texto) => texto.normalize('NFD').replace(/\p{M}/gu, '');
const limpar = (texto) => texto.trim().replace(/\s+/g, ' ');

function dataIso(valor) {
  const data = valor?.match(/^(\d{4}-\d{2}-\d{2})(?:T|$)/)?.[1];
  if (!data || data.startsWith('0000')) return '';
  const dia = new Date(data + 'T00:00:00Z');
  return Number.isFinite(dia.valueOf()) && dia.toISOString().startsWith(data) ? data : '';
}

function dataNoTexto(texto) {
  const [, dia, mes, ano] = texto.match(/\b(\d{2})\/(\d{2})\/(\d{4})\b/) || [];
  return ano ? dataIso([ano, mes, dia].join('-')) : '';
}

function dataEmissao(linhas) {
  const texto = semAcentos(linhas.join('\n'));
  const emissao = /\b(?:DATA\s+(?:DA?\s+|DE\s+)?(?:EMISSAO|COMPRA)|EMISSAO|EMITID[AO]\s+EM)\b[^\d]{0,80}(\d{2}\/\d{2}\/\d{4})/i;
  const indicada = texto.match(emissao);
  if (indicada) return dataNoTexto(indicada[1]);
  const datas = new Set(linhas.filter((linha) => /^\s*\d{2}\/\d{2}\/\d{4}\s+\d{2}:\d{2}/.test(linha)).map(dataNoTexto).filter(Boolean));
  return datas.size === 1 ? [...datas][0] : '';
}

function decimalNormalizado(valor, casas, brasileiro = false) {
  const entrada = brasileiro ? valor?.replaceAll('.', '').replace(',', '.') : valor;
  if (!/^\d{1,16}(?:\.\d{1,10})?$/.test(entrada || '')) return '';
  const [parteInteira, fracao = ''] = entrada.split('.');
  const semSeparador = BigInt(parteInteira + fracao.slice(0, casas).padEnd(casas, '0')) + (fracao[casas] >= '5' ? 1n : 0n);
  if (semSeparador >= 10n ** 16n) return '';
  const digitos = semSeparador.toString().padStart(casas + 1, '0');
  const decimais = digitos.slice(-casas).replace(/0+$/, '');
  return digitos.slice(0, -casas) + (decimais ? '.' + decimais : '');
}

function nomeEMarca(descricao) {
  const marca = descricao.match(/(?:^|\s)marca\s*[:=]\s*(.+)$/i);
  return marca
    ? { nome: limpar(descricao.slice(0, marca.index).replace(/[\s/|;-]+$/, '')), marca: limpar(marca[1]) }
    : { nome: limpar(descricao), marca: '' };
}

function elementos(no, nome) {
  return Array.from(no.getElementsByTagNameNS('*', nome));
}

function campoXml(no, nome) {
  return no ? elementos(no, nome)[0]?.textContent.trim() || '' : '';
}

export function lerXmlNota(texto) {
  if (/<!DOCTYPE|<!ENTITY/i.test(texto)) throw new Error('O XML da nota contém uma declaração incompatível.');
  const documento = new DOMParser().parseFromString(texto, 'application/xml');
  const [nota] = elementos(documento, 'infNFe');
  if (elementos(documento, 'parsererror').length || !nota || elementos(documento, 'infNFe').length !== 1) {
    throw new Error('Selecione o XML de uma NF-e ou NFC-e com os itens da compra.');
  }
  const [identificacao] = elementos(nota, 'ide');
  const dataCompra = dataIso(campoXml(identificacao, 'dhEmi') || campoXml(identificacao, 'dEmi'));
  const itens = elementos(nota, 'det').map((detalhe) => {
    const [produto] = elementos(detalhe, 'prod');
    const nomes = nomeEMarca(campoXml(produto, 'xProd'));
    return { ...nomes, marca: campoXml(produto, 'xMarca') || nomes.marca, dataCompra,
      codigo: campoXml(produto, 'cProd'), unidade: campoXml(produto, 'uCom'),
      quantidade: decimalNormalizado(campoXml(produto, 'qCom'), 4),
      valorUnitario: decimalNormalizado(campoXml(produto, 'vUnCom'), 2) };
  }).filter((item) => item.nome);
  return { dataCompra, itens };
}

const moeda = String.raw`(\d+(?:\.\d{3})*,\d{2,10})`;
const quantidade = String.raw`(\d+(?:\.\d{3})*(?:,\d{1,4})?)`;
const unidade = String.raw`([A-ZÀ-Ú][A-ZÀ-Ú0-9]{0,5})`;
const preco = String.raw`(?:R\$\s*)?` + moeda;

// O DANFE possui colunas fiscais (NCM, CST/CSOSN e CFOP) entre a descrição e a unidade.
const danfe = new RegExp(String.raw`^(\S{1,60})\s+(.+?)\s+\d{8}\s+\d{2,4}\s+\d{4}\s+` +
  unidade + String.raw`\s+` + quantidade + String.raw`\s+` + preco + String.raw`\s+` + preco + String.raw`(?:\s|$)`, 'i');
const cupom = new RegExp(String.raw`^(?:\d{1,3}\s+)?(\d[\w.-]{2,})\s+(.+?)\s+` +
  quantidade + String.raw`\s+` + unidade + String.raw`\s+(?:[x×]\s*)?` + preco + String.raw`\s+` + preco + '$', 'i');
const cupomCampos = new RegExp(String.raw`\bQ(?:TDE|TD|UANTIDADE)\s*[.:]*\s*` + quantidade +
  String.raw`\s+(?:UN(?:IDADE)?\s*[:.]\s*)?` + unidade +
  String.raw`\s+(?:VL|VLR|VALOR)\.?\s+UNIT(?:[ÁA]RIO)?[.:]*\s*` + preco, 'i');
const tabela = new RegExp(String.raw`^(.+?)\s+` + unidade + String.raw`\s+` + quantidade +
  String.raw`\s+` + preco + String.raw`\s+` + preco + '$', 'i');
const tabelaQtd = new RegExp(String.raw`^(.+?)\s+` + quantidade + String.raw`\s+` + unidade +
  String.raw`\s+` + preco + String.raw`\s+` + preco + '$', 'i');
const totais = /^(?:qtd\s+total|quantidade\s+total|subtotal|total|desconto|valor\s+(?:total|a pagar|pago)|troco|pagamento|forma de pagamento)\b/i;
const codigoCupom = /(?:\(\s*)?\b(?:C[ÓO]DIGO|C[ÓO]D\.)\s*[:.]\s*([^\s()]+)\s*\)?/i;

function inserirItem(itens, descricao, codigo, un, qtd, valor, dataCompra) {
  const nomes = nomeEMarca(descricao.replace(codigoCupom, ''));
  if (!/\p{L}/u.test(nomes.nome) || totais.test(semAcentos(nomes.nome))) return;
  itens.push({ ...nomes, codigo, unidade: un, dataCompra,
    quantidade: decimalNormalizado(qtd, 4, true), valorUnitario: decimalNormalizado(valor, 2, true) });
}

export function lerTextoNota(texto) {
  const linhas = texto.split(/\r?\n/).map(limpar).filter(Boolean);
  const dataCompra = dataEmissao(linhas);
  const itens = [];
  let dentroTabela = false;
  for (const [i, linha] of linhas.entries()) {
    const limpa = semAcentos(linha);
    if (/\b(?:DESCRICAO|PRODUTO|ITEM)\b.*\b(?:QTD|QTDE|QUANT|UNIT|TOTAL)\b/i.test(limpa) || /^DADOS DOS PRODUTOS/i.test(limpa)) {
      dentroTabela = true;
      continue;
    }
    if (totais.test(limpa)) {
      dentroTabela = false;
      continue;
    }

    const dadosDanfe = linha.match(danfe);
    const dadosCupom = linha.match(cupom);
    const camposCupom = linha.match(cupomCampos);
    const dadosTabela = dentroTabela ? linha.match(tabela) || linha.match(tabelaQtd) : null;
    if (dadosDanfe) {
      const [, codigo, descricao, un, qtd, valor] = dadosDanfe;
      inserirItem(itens, descricao, codigo, un, qtd, valor, dataCompra);
    } else if (dadosCupom) {
      const [, codigo, descricao, qtd, un, valor] = dadosCupom;
      inserirItem(itens, descricao, codigo, un, qtd, valor, dataCompra);
    } else if (camposCupom && (camposCupom.index || linhas[i - 1])) {
      const descricao = linha.slice(0, camposCupom.index).trim() || linhas[i - 1];
      const [, qtd, un, valor] = camposCupom;
      if (dentroTabela || codigoCupom.test(descricao)) {
        inserirItem(itens, descricao, descricao.match(codigoCupom)?.[1] || '', un, qtd, valor, dataCompra);
      }
    } else if (dadosTabela) {
      const [, descricao, primeiro, segundo, valor] = dadosTabela;
      const [un, qtd] = /^\d/.test(primeiro) ? [segundo, primeiro] : [primeiro, segundo];
      inserirItem(itens, descricao, descricao.match(codigoCupom)?.[1] || '', un, qtd, valor, dataCompra);
    }
  }
  return { dataCompra, itens };
}
