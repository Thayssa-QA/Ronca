import { lerTextoNota, lerXmlNota } from './dados-nota.js';

const tamanhoMaximo = 15 * 1024 * 1024;
const maxPaginas = 10;
const ladoMaximo = 2600;

function pasta(url) {
  return new URL('.', new URL(url, location.href)).href;
}

async function interrompivel(tarefa, signal) {
  signal.throwIfAborted();
  let interromper;
  const cancelamento = new Promise((_, rejeitar) => {
    interromper = () => rejeitar(signal.reason);
    signal.addEventListener('abort', interromper, { once: true });
  });
  try { return await Promise.race([tarefa, cancelamento]); }
  finally { signal.removeEventListener('abort', interromper); }
}

function textoPdf(itens) {
  const linhas = [];
  for (const item of itens.filter((item) => item.str?.trim()).sort((a, b) => b.transform[5] - a.transform[5])) {
    const y = item.transform[5];
    const ultima = linhas.at(-1);
    if (ultima && Math.abs(y - ultima.y) <= 2) ultima.itens.push(item);
    else linhas.push({ y, itens: [item] });
  }
  return linhas.map(({ itens }) => {
    let fim = -Infinity;
    let texto = '';
    for (const item of itens.sort((a, b) => a.transform[4] - b.transform[4])) {
      const x = item.transform[4];
      if (x - fim > 0.8 && texto) texto += ' ';
      texto += item.str;
      fim = x + item.width;
    }
    return texto.trim();
  }).join('\n');
}

async function abrirOcr(progresso, signal) {
  const [{ createWorker, PSM }, { default: workerPath }, { default: corePath }, { default: modelo }] = await Promise.all([
    import('tesseract.js'),
    import('tesseract.js/dist/worker.min.js?url'),
    import('tesseract.js-core/tesseract-core-lstm.wasm.js?url'),
    import('@tesseract.js-data/por/4.0.0_best_int/por.traineddata.gz?url'),
  ]);
  signal.throwIfAborted();

  let rejeitarInicializacao;
  const falha = new Promise((_, rejeitar) => { rejeitarInicializacao = rejeitar; });
  const inicializacao = createWorker('por', 1, {
    workerPath: new URL(workerPath, location.href).href,
    corePath: new URL(corePath, location.href).href,
    langPath: pasta(modelo),
    workerBlobURL: false,
    errorHandler: (erro) => rejeitarInicializacao(new Error(String(erro))),
    logger: ({ status, progress }) => {
      if (status === 'recognizing text' && !signal.aborted) progresso(Math.round(progress * 100));
    },
  }).then(async (worker) => {
    if (signal.aborted) {
      await worker.terminate();
      signal.throwIfAborted();
    }
    return worker;
  });

  const ocr = await interrompivel(Promise.race([inicializacao, falha]), signal);
  const parar = () => { void ocr.terminate(); };
  signal.addEventListener('abort', parar, { once: true });
  try {
    signal.throwIfAborted();
    await interrompivel(ocr.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK, preserve_interword_spaces: '1' }), signal);
    return {
      async ler(canvas) { return (await interrompivel(ocr.recognize(canvas), signal)).data.text; },
      async fechar() {
        signal.removeEventListener('abort', parar);
        await ocr.terminate();
      },
    };
  } catch (erro) {
    signal.removeEventListener('abort', parar);
    await ocr.terminate();
    throw erro;
  }
}

async function abrirPdf(arquivo) {
  const [{ getDocument, GlobalWorkerOptions }, { default: workerUrl }, ...decodificadores] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
    import('pdfjs-dist/wasm/openjpeg.wasm?url'),
    import('pdfjs-dist/wasm/jbig2.wasm?url'),
    import('pdfjs-dist/wasm/qcms_bg.wasm?url'),
  ]);
  GlobalWorkerOptions.workerSrc = workerUrl;
  return getDocument({ data: await arquivo.arrayBuffer(), enableXfa: false,
    wasmUrl: pasta(decodificadores[0].default), canvasMaxAreaInBytes: 48 * 1024 * 1024, maxImageSize: 24_000_000 });
}

async function lerPdf(arquivo, reconhecer, progresso, signal, forcarOcr) {
  const tarefa = await abrirPdf(arquivo);
  let fechando;
  const fechar = () => { fechando ||= tarefa.destroy(); return fechando; };
  const parar = () => { void fechar().catch(() => {}); };
  signal.addEventListener('abort', parar, { once: true });
  try {
    signal.throwIfAborted();
    const pdf = await tarefa.promise;
    if (pdf.numPages > maxPaginas) throw new Error(`Selecione um PDF de até ${maxPaginas} páginas.`);
    const textos = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      signal.throwIfAborted();
      progresso(`Lendo página ${n} de ${pdf.numPages}…`);
      const pagina = await pdf.getPage(n);
      const texto = forcarOcr ? '' : textoPdf((await pagina.getTextContent()).items);
      if (texto.replace(/\s/g, '').length >= 35) textos.push(texto);
      else {
        const original = pagina.getViewport({ scale: 1 });
        const viewport = pagina.getViewport({ scale: Math.min(3, ladoMaximo / Math.max(original.width, original.height)) });
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        try {
          await pagina.render({ canvas, viewport }).promise;
          textos.push(await reconhecer(canvas, `Página ${n} de ${pdf.numPages}`));
        } finally { canvas.width = canvas.height = 0; }
      }
      pagina.cleanup();
    }
    return textos.join('\n\n');
  } finally {
    signal.removeEventListener('abort', parar);
    await fechar();
  }
}

async function lerImagem(arquivo, reconhecer) {
  const imagem = await createImageBitmap(arquivo);
  const canvas = document.createElement('canvas');
  try {
    const escala = Math.min(1.8, ladoMaximo / Math.max(imagem.width, imagem.height));
    canvas.width = Math.max(1, Math.round(imagem.width * escala));
    canvas.height = Math.max(1, Math.round(imagem.height * escala));
    const contexto = canvas.getContext('2d', { alpha: false });
    contexto.fillStyle = '#fff';
    contexto.fillRect(0, 0, canvas.width, canvas.height);
    contexto.drawImage(imagem, 0, 0, canvas.width, canvas.height);
    return await reconhecer(canvas, 'Imagem');
  } finally {
    imagem.close();
    canvas.width = canvas.height = 0;
  }
}

export async function lerNota(arquivo, { progresso, signal, forcarOcr = false }) {
  signal.throwIfAborted();
  if (arquivo.size === 0 || arquivo.size > tamanhoMaximo) throw new Error('Selecione um arquivo de até 15 MB com conteúdo.');
  const extensao = arquivo.name.split('.').at(-1).toLowerCase();
  if (extensao === 'xml') return { ...lerXmlNota(await arquivo.text()), texto: '', pdf: false };
  const pdf = extensao === 'pdf';
  if (!pdf && !['png', 'jpg', 'jpeg', 'webp'].includes(extensao)) throw new Error('Selecione um XML, PDF, JPG, PNG ou WebP.');

  let ocr;
  let etapa;
  async function reconhecer(canvas, descricao) {
    signal.throwIfAborted();
    etapa = descricao;
    if (!ocr) {
      progresso('Preparando o OCR em português…');
      ocr = await abrirOcr((percentual) => progresso(`${etapa} · OCR ${percentual}%`), signal);
    }
    return ocr.ler(canvas);
  }

  try {
    const texto = pdf
      ? await lerPdf(arquivo, reconhecer, progresso, signal, forcarOcr)
      : await lerImagem(arquivo, reconhecer);
    signal.throwIfAborted();
    return { ...lerTextoNota(texto), texto, pdf: pdf && !forcarOcr };
  } finally { await ocr?.fechar(); }
}
