import React, { useId, useLayoutEffect, useRef, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { dataBr, dataIsoBr, mascararDataBr } from './api.js';

export function CampoData({ label, valor, aoMudar, requerido = false, desativado = false }) {
  const id = useId();
  const entrada = useRef(null);
  const calendario = useRef(null);
  const cursor = useRef(null);
  const [rascunho, setRascunho] = useState(null);
  const [visitado, setVisitado] = useState(false);
  const texto = rascunho && rascunho.valor === valor ? rascunho.texto : valor ? dataBr(valor) : '';
  const invalido = texto ? !dataIsoBr(texto) : requerido;
  const mensagem = texto ? 'Digite uma data válida no formato DD/MM/AAAA.' : 'Informe a data no formato DD/MM/AAAA.';
  const exibirErro = invalido && visitado && !desativado;
  const temCalendario = typeof HTMLInputElement !== 'undefined' && typeof HTMLInputElement.prototype.showPicker === 'function';

  useLayoutEffect(() => {
    entrada.current.setCustomValidity(invalido ? mensagem : '');
    if (cursor.current != null && document.activeElement === entrada.current) {
      entrada.current.setSelectionRange(cursor.current, cursor.current);
    }
    cursor.current = null;
  });

  function digitar(evento) {
    const digitado = evento.target.value;
    const formatado = mascararDataBr(digitado);
    const iso = dataIsoBr(formatado);
    const posicao = evento.target.selectionStart;
    if (formatado !== digitado && posicao != null && posicao < digitado.length) {
      const digitosAntes = digitado.slice(0, posicao).replace(/\D/g, '').length;
      cursor.current = digitosAntes + Number(digitosAntes > 2) + Number(digitosAntes > 4);
    }
    if (formatado && !iso) setRascunho({ valor, texto: formatado });
    else {
      setRascunho(null);
      aoMudar(iso);
    }
  }

  function selecionar(evento) {
    setRascunho(null);
    aoMudar(evento.target.value);
  }

  return <div className="campo campo-data">
    <label htmlFor={id}>{label}</label>
    <div className="campo-data-controle">
      <input ref={entrada} id={id} type="text" inputMode="numeric" autoComplete="off" placeholder="DD/MM/AAAA"
        value={texto} required={requerido} disabled={desativado} aria-invalid={exibirErro || undefined}
        aria-describedby={exibirErro ? id + '-erro' : undefined} onChange={digitar}
        onBlur={() => setVisitado(true)} onInvalid={() => setVisitado(true)} />
      {temCalendario && <>
        <button type="button" className="botao icone" disabled={desativado} aria-label={`Abrir calendário para ${label}`}
          onClick={() => {
            try { calendario.current.showPicker(); } catch { entrada.current.focus(); }
          }}><CalendarDays size={16} aria-hidden /></button>
        <input ref={calendario} className="campo-data-seletor" type="date" lang="pt-BR" tabIndex={-1} aria-hidden="true"
          disabled={desativado} value={valor || ''} onChange={selecionar} />
      </>}
    </div>
    {exibirErro && <span className="campo-data-erro" id={id + '-erro'}>{mensagem}</span>}
  </div>;
}
