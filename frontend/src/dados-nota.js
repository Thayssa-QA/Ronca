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
  const texto = semAcentos(linhas.map(limpar).join('\n'));
  const emissao = /\b(?:DATA\s+(?:(?:D[AO]|DE)\s+)?(?:EMISSAO|COMPRA|PEDIDO)|EMISSAO|PEDIDO\s+(?:FEITO|REALIZADO)\s+EM)\b[\s:.-]*(\d{2}\/\d{2}\/\d{4})/i;
  const indicada = texto.match(emissao);
  if (indicada) return dataNoTexto(indicada[1]);
  const campoDanfe = linhas.findIndex((linha) => /\bDATA (?:DA |DE )?EMISSAO\s*:?$/i.test(semAcentos(limpar(linha))));
  if (campoDanfe >= 0) {
    const dataNaColuna = linhas[campoDanfe + 1]?.match(/(?:^|\s)(\d{2}\/\d{2}\/\d{4})(?:\s+\d{2}:\d{2}(?::\d{2})?)?$/);
    if (dataNaColuna) return dataNoTexto(dataNaColuna[1]);
  }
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

const marcasNoFim = [
  [/\bATLAS(?: PINCEIS)?$/i, 'Atlas'],
  [/\bALLCHEM$/i, 'Allchem'],
  [/\b(?:PINCEIS )?TIGRE$/i, 'Tigre'],
  [/(?<=\s{2})3M$/, '3M'],
  [/\bPHILIPS(?: IL)?$/i, 'Philips'],
  [/\bMAXI RUBBER$/i, 'Maxi Rubber'],
  [/\bBOSCH$/i, 'Bosch'],
];

function nomeEMarca(descricao) {
  descricao = descricao.trim();
  const marca = descricao.match(/(?:^|\s)marca\s*[:=]\s*(.+)$/i);
  if (marca) return { nome: limpar(descricao.slice(0, marca.index).replace(/[\s/|;-]+$/, '')), marca: limpar(marca[1]) };
  for (const [sufixo, nome] of marcasNoFim) {
    const posicao = semAcentos(descricao).search(sufixo);
    if (posicao > 0 && /\s/.test(descricao[posicao - 1])) return { nome: limpar(descricao.slice(0, posicao)), marca: nome };
  }
  return { nome: limpar(descricao), marca: '' };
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
const danfe = new RegExp(String.raw`^(\S{1,60})\s+(?:(.+?)\s+)?\d{8}\s+\d{2,4}\s+\d{4}\s+` +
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
const totais = /^(?:qtd\.?\s+total|quantidade\s+total|subtotal|total|desconto|valor\s+(?:total|a pagar|pago)|troco|pagamento|forma de pagamento)\b/i;
const codigoCupom = /(?:\(\s*)?\b(?:C[ÓO]DIGO|C[ÓO]D\.)\s*[:.]\s*([^\s()]+)\s*\)?/i;
const dadosProdutos = /^DADOS (?:DO|DOS) PRODUTOS?\b/i;
const fimDanfe = /^(?:CALCULO DO ISSQN|DADOS ADICIONAIS|INFORMACOES COMPLEMENTARES|RESERVADO AO FISCO)\b/i;
const complemento = /^(?:[-–]\s*|(?:MODELO|REF\.?)\s*[:–-]?\s+|\d+(?:[.,]\d+)?\s*(?:V|W|MM|CM|HZ|KG|L)\b)/i;

function pareceDescricao(linha) {
  return linha && /\p{L}{2}/u.test(linha) &&
    !/^(?:C[ÓO]DIGO|DADOS|PRODUTO\b|DESCRI[ÇC][ÃA]O|NCM|(?:ICMS|IPI)(?:\s|$))/i.test(linha) &&
    !fimDaTabela(linha) && !complemento.test(linha);
}

function fimDaTabela(linha) {
  const simples = semAcentos(limpar(linha));
  return totais.test(simples) || fimDanfe.test(simples);
}

function inserirItem(itens, descricao, codigo, un, qtd, valor, dataCompra) {
  const nomes = nomeEMarca(descricao.replace(codigoCupom, '').replace(/^\([A-Z]\)\s+/i, ''));
  if (!/\p{L}/u.test(nomes.nome) || totais.test(semAcentos(nomes.nome))) return;
  itens.push({ ...nomes, codigo, unidade: un, dataCompra,
    quantidade: decimalNormalizado(qtd, 4, true), valorUnitario: decimalNormalizado(valor, 2, true) });
}

const subtotalProdutos = /\bSUBTOTAL (?:DOS |DE )?PRODUTOS\b/i;
const quantidadePedido = /(?:^|\s)[x×]\s*(\d{1,6}|[iIlL])\b/i;
const valorPedido = new RegExp(String.raw`R\s*\$\s*` + moeda, 'gi');

function itensPedido(linhas, dataCompra, linhasOcr) {
  const resumo = linhas.findIndex((linha) => subtotalProdutos.test(limpar(linha)));
  if (resumo < 0 || !linhas.some((linha) => /\bTOTAL DO PEDIDO\b/i.test(limpar(linha)))) return [];
  const itens = [];
  for (let i = 1; i < resumo; i++) {
    const linha = linhas[i];
    const qtd = linha.match(quantidadePedido);
    if (!qtd) continue;
    const posicao = qtd.index + qtd[0].length;
    const precos = [...linha.slice(posicao).matchAll(valorPedido)];
    if (!precos.length) continue;

    let nome = linha.slice(0, qtd.index).trim() || linhas[i - 1];
    if (linhasOcr) {
      const anterior = linhasOcr[i - 1];
      const palavras = linhasOcr[i].palavras;
      // O título e a quantidade começam na mesma coluna. Ignore texto reconhecido na foto ao lado.
      const ancora = palavras.find(({ texto }, indice) =>
        quantidadePedido.exec(texto + ' ' + (palavras[indice + 1]?.texto || ''))?.index === 0);
      if (!ancora) continue;
      const esquerda = ancora.bbox.x0 - Math.max(4, (ancora.bbox.y1 - ancora.bbox.y0) * 0.6);
      const antes = [];
      for (const palavra of palavras) {
        if (palavra === ancora) break;
        if (palavra.bbox.x0 >= esquerda) antes.push(palavra.texto);
      }
      nome = antes.join(' ') || anterior.palavras.filter(({ bbox }) => bbox.x0 >= esquerda).map(({ texto }) => texto).join(' ');
    }
    if (!pareceDescricao(nome) || /\bP[ÁA]GINA DA LOJA\b/i.test(nome)) continue;
    const quantidade = /^\d+$/.test(qtd[1]) ? qtd[1] : '1';
    // Quando o preço anterior e o atual aparecem juntos, o valor à direita é o atual.
    inserirItem(itens, nome, '', 'UN', quantidade, precos.at(-1)[1], dataCompra);
  }
  return itens;
}

export function lerTextoNota(texto, paginasOcr = []) {
  const linhas = texto.split(/\r?\n/).map((linha) => linha.trim()).filter(Boolean);
  const dataCompra = dataEmissao(linhas);
  const itens = [];
  let dentroTabela = false;
  let dentroDanfe = false;
  let ultimaLinhaUsada = -1;
  for (const [i, linha] of linhas.entries()) {
    if (i <= ultimaLinhaUsada) continue;
    const limpa = semAcentos(limpar(linha));
    if (dadosProdutos.test(limpa) || /\b(?:DESCRICAO|PRODUTO|ITEM)\b.*\b(?:QTD|QTDE|QUANT|UNIT|TOTAL)\b/i.test(limpa)) {
      dentroTabela = true;
      if (dadosProdutos.test(limpa) || /\bNCM\b.*\bCFOP\b/i.test(limpa)) dentroDanfe = true;
      ultimaLinhaUsada = i;
      continue;
    }
    if (fimDaTabela(linha)) {
      dentroTabela = false;
      dentroDanfe = false;
      ultimaLinhaUsada = i;
      continue;
    }

    const dadosDanfe = linha.match(danfe);
    const dadosCupom = linha.match(cupom);
    const camposCupom = linha.match(cupomCampos);
    const dadosTabela = dentroTabela ? linha.match(tabela) || linha.match(tabelaQtd) : null;
    if (dadosDanfe && (dadosDanfe[2] || dentroDanfe)) {
      const [, codigo, descricao, un, qtd, valor] = dadosDanfe;
      const anterior = i - 1 > ultimaLinhaUsada && pareceDescricao(linhas[i - 1]) ? linhas[i - 1] : '';
      const nome = descricao || anterior;
      if (nome) {
        const seguinte = linhas[i + 1];
        const temComplemento = seguinte && complemento.test(seguinte) && !danfe.test(seguinte);
        inserirItem(itens, temComplemento ? nome + ' ' + seguinte : nome, codigo, un, qtd, valor, dataCompra);
        ultimaLinhaUsada = i + Number(Boolean(temComplemento));
      }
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
  if (itens.length) return { dataCompra, itens };
  const pedidos = paginasOcr.flatMap((pagina) => itensPedido(pagina.map(({ texto }) => limpar(texto)), dataCompra, pagina));
  return { dataCompra, itens: pedidos.length ? pedidos : itensPedido(linhas, dataCompra) };
}
