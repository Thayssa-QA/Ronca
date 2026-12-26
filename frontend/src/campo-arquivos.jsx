import React, { useRef } from 'react';
import { Camera, Upload } from 'lucide-react';
import { tiposFoto } from './envio-anexo.js';

export function EscolherArquivos({ aoEscolher, multiplo = false, aceitarPdf = false, desativado = false, children }) {
  const camera = useRef(null);
  const arquivos = useRef(null);
  const rotulo = aceitarPdf ? 'Escolher arquivos' : multiplo ? 'Escolher fotos' : 'Escolher foto';

  function selecionar(e) {
    const selecionados = Array.from(e.target.files);
    e.target.value = '';
    if (selecionados.length) aoEscolher(selecionados);
  }

  return <>
    <input ref={camera} type="file" accept={tiposFoto} capture="environment" onChange={selecionar} hidden />
    <input ref={arquivos} type="file" accept={aceitarPdf ? `${tiposFoto},application/pdf` : tiposFoto}
      multiple={multiplo} onChange={selecionar} hidden />
    <div className="barra-acoes">
      <button type="button" className="botao" disabled={desativado} onClick={() => camera.current.click()}><Camera size={17} />Tirar foto</button>
      <button type="button" className="botao" disabled={desativado} onClick={() => arquivos.current.click()}><Upload size={16} />{rotulo}</button>
      {children}
    </div>
  </>;
}
