import React, { useEffect, useRef, useState } from 'react';
import { numero, query, tituloMes } from './api.js';
import { Carregando, Cartao, Falha, Selecao, useDados } from './ui.jsx';

const dataExtensa = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'full', timeZone: 'UTC' });
const atalhos = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 };
const semana = [['Seg', 3], ['Qua', 5], ['Sex', 7]];

function quantidade(total, singular, plural) {
  return `${numero(total)} ${total === 1 ? singular : plural}`;
}

function montarDias({ inicio, fim, dias }) {
  const contagens = new Map(dias.map((dia) => [dia.data, dia]));
  const data = new Date(inicio + 'T00:00:00Z');
  const deslocamento = data.getUTCDay();
  const ultimo = Date.parse(fim + 'T00:00:00Z');
  const grade = [];

  while (data.valueOf() <= ultimo) {
    const iso = data.toISOString().slice(0, 10);
    const { trabalhos = 0, diario = 0 } = contagens.get(iso) || {};
    grade.push({
      iso, trabalhos, diario, total: trabalhos + diario, rotulo: dataExtensa.format(data),
      coluna: Math.floor((deslocamento + grade.length) / 7) + 2, linha: data.getUTCDay() + 2,
    });
    data.setUTCDate(data.getUTCDate() + 1);
  }

  return grade;
}

function GradeAtividade({ dados }) {
  const dias = montarDias(dados);
  const meses = dias.filter(({ iso }, i) => i === 0 || iso.endsWith('-01'));
  const [indice, selecionar] = useState(dias.length - 1);
  const selecionado = dias[indice];
  const janela = useRef(null);

  useEffect(() => {
    const elemento = janela.current;
    elemento.scrollLeft = elemento.scrollWidth;
  }, []);

  function navegarDias(evento) {
    const passo = atalhos[evento.key];
    if (!passo) return;
    evento.preventDefault();
    const destino = indice + passo;
    if (destino < 0 || destino >= dias.length) return;
    janela.current.querySelector(`[data-dia="${destino}"]`)?.focus();
  }

  return <>
    <div ref={janela} className="calendario-janela">
      <div className="grade-atividade" style={{ '--semanas': dias.at(-1).coluna - 1 }} role="group" aria-label="Atividades por dia">
        {semana.map(([dia, linha]) => <span className="calendario-semana" key={dia} style={{ gridRow: linha }} aria-hidden="true">{dia}</span>)}
        {meses.map(({ iso, coluna }, i) => i === 0 && meses[1]?.coluna - coluna < 3 ? null :
          <span className="calendario-mes" key={iso} style={{ gridColumn: coluna }} aria-hidden="true">{tituloMes(iso)}</span>)}
        {dias.map(({ iso, coluna, linha, total, rotulo }, i) => {
          const descricao = `${rotulo} · ${quantidade(total, 'registro', 'registros')}`;
          return <button type="button" key={iso} className="calendario-dia" data-dia={i} data-nivel={Math.min(total, 4)}
            style={{ gridColumn: coluna, gridRow: linha }} aria-label={descricao} title={descricao} aria-pressed={indice === i}
            tabIndex={indice === i ? 0 : -1} onFocus={() => selecionar(i)} onClick={() => selecionar(i)} onKeyDown={navegarDias} />;
        })}
      </div>
    </div>
    <div className="calendario-rodape">
      <p className="calendario-detalhe" aria-live="polite">
        <time dateTime={selecionado.iso}>{selecionado.rotulo}</time>
        {selecionado.total
          ? ` · ${quantidade(selecionado.trabalhos, 'trabalho iniciado', 'trabalhos iniciados')} e ${quantidade(selecionado.diario, 'registro no diário', 'registros no diário')}`
          : ' · Nenhum registro'}
      </p>
      <div className="calendario-legenda">
        <span>Menos</span>
        {[0, 1, 2, 3, 4].map((nivel) => <span key={nivel} className="calendario-cor" data-nivel={nivel} aria-hidden="true" />)}
        <span>Mais</span>
      </div>
    </div>
  </>;
}

export function CalendarioAtividade({ revisao }) {
  const [ano, setAno] = useState('');
  const { dados, erro, carregando } = useDados('/trabalhos/calendario' + query({ ano }), revisao);
  const [anos, setAnos] = useState([]);
  useEffect(() => {
    if (!dados) return;
    setAnos(Array.from({ length: dados.anoAtual - dados.primeiroAno + 1 }, (_, i) => {
      const nome = String(dados.anoAtual - i);
      return { id: nome.padStart(4, '0'), nome };
    }));
  }, [dados]);

  const total = dados?.dias.reduce((soma, dia) => soma + dia.trabalhos + dia.diario, 0);
  return <Cartao className="calendario-atividade" titulo="Calendário de atividades"
    descricao={dados && quantidade(total, 'registro no período', 'registros no período')}
    acao={<Selecao label="Período" valor={ano} aoMudar={setAno} vazio="Últimos 365 dias" opcoes={anos} />}>
    <Falha mensagem={erro} />
    {carregando && <Carregando texto="Carregando atividades…" />}
    {dados && <GradeAtividade key={dados.inicio + dados.fim} dados={dados} />}
  </Cartao>;
}
