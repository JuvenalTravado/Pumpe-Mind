// Início: desempenho por disciplina, com os assuntos ao abrir a linha.
import * as P from './plano.js';
import { el, selo, marcas, limpo, contar } from './ui.js';

const MIN_TENDENCIA = 10;   // questões em cada período para mostrar a diferença
const abertas = new Set();  // disciplinas abertas continuam assim quando o filtro muda

const feitas = r => r.acertos + r.erros;
// pior desempenho primeiro; empate: mais questões; sem questões vai para o fim
const pior = (a, b) => (a.r.percentual ?? 101) - (b.r.percentual ?? 101) || feitas(b.r) - feitas(a.r);

function tendencia(agora, antes) {
  const a = P.resumo(agora), b = P.resumo(antes);
  if (feitas(a) < MIN_TENDENCIA || feitas(b) < MIN_TENDENCIA) return null;
  const dif = a.percentual - b.percentual;
  const [classe, texto] = dif > 0 ? ['sobe', `↗\uFE0E +${dif}`] : dif < 0 ? ['desce', `↘\uFE0E ${dif}`] : ['', '→\uFE0E 0'];
  const explica = `${dif > 0 ? '+' : ''}${dif} pontos (antes ${b.percentual}%)`;
  return el('span', { class: `td-sinal ${classe}`, title: explica, 'aria-label': explica }, texto);
}

// As colunas de uma linha (disciplina ou assunto).
function celulas(nome, r, sinal, marca) {
  const total = feitas(r);
  return [
    el('div', { class: 'td-nome' }, marca, el('div', {}, el('strong', {}, nome),
      el('small', { class: 'td-resumo' }, total
        ? `${contar(total, 'resolvida', 'resolvidas')}: ${contar(r.acertos, 'certa', 'certas')}, ${contar(r.erros, 'errada', 'erradas')}`
        : 'Sem questões'))),
    [total, r.acertos, r.erros].map(n => el('span', { class: 'td-num' }, String(n))),
    el('div', { class: 'td-pct' }, el('strong', {}, r.percentual === null ? '—' : `${r.percentual}%`), sinal,
      total && total < MIN_TENDENCIA ? el('small', {}, 'poucas') : null)
  ];
}

// regs: registros já filtrados por período, disciplina e assunto.
// comparar: { agora, antes, explica } com as duas listas usadas na seta.
export function tabelaDisciplinas({ discs, so, tops, regs, comparar, periodo }) {
  const marca = marcas(discs);   // sempre com todas, para a cor não mudar com o filtro
  const linhas = discs.filter(d => !so || d.id === so).map(d => ({ d, doD: regs.filter(x => x.disciplina_id === d.id) }))
    .map(l => ({ ...l, r: P.resumo(l.doD) }))
    .sort((a, b) => pior(a, b) || a.d.ordem - b.d.ordem);

  const assuntos = (d, doD) => {
    const ids = [...new Set(doD.filter(x => x.acertos + x.erros > 0).map(x => x.topico_id))];
    return ids.map(id => ({ id, r: P.resumo(doD.filter(x => x.topico_id === id)) })).sort(pior).map(({ id, r }) => {
      const t = tops.find(x => x.id === id);
      const mesmo = x => x.disciplina_id === d.id && x.topico_id === id;
      return el('div', { class: 'td-grade td-assunto' },
        celulas(t ? `${t.codigo} ${limpo(t.titulo)}` : 'Sem assunto definido', r,
          tendencia(comparar.agora.filter(mesmo), comparar.antes.filter(mesmo))),
        el('span', {}));
    });
  };

  const linha = ({ d, doD, r }) => {
    const da = x => x.disciplina_id === d.id;
    const edital = P.progressoEdital(tops.filter(t => t.disciplina_id === d.id));
    const dentro = assuntos(d, doD);
    const no = el('details', { class: 'td-linha', open: abertas.has(d.id) },
      el('summary', { class: 'td-grade' },
        celulas(limpo(d.nome), r, tendencia(comparar.agora.filter(da), comparar.antes.filter(da)), selo(marca.get(d.id)))),
      el('div', { class: 'td-dentro' },
        el('p', { class: 'nota' }, `Tempo no período: ${P.duracao(r.segundos)}. Edital: ${edital.concluidos} de ${contar(edital.total, 'tópico concluído', 'tópicos concluídos')}.`),
        dentro.length ? dentro : el('p', { class: 'nota' }, 'Nenhuma questão por assunto neste período.')));
    no.addEventListener('toggle', () => { if (no.open) abertas.add(d.id); else abertas.delete(d.id); });
    return no;
  };

  return el('div', { class: 'cartao desempenho' },
    el('h2', {}, 'Desempenho por disciplina'),
    el('p', { class: 'nota' }, `${periodo}. Pior desempenho primeiro; toque para ver os assuntos.`),
    el('div', { class: 'td-grade td-cab', 'aria-hidden': 'true' },
      ['Disciplina', 'Resolvidas', 'Acertos', 'Erros', 'Desempenho', ''].map((t, i) =>
        el('span', { class: i > 0 && i < 4 ? 'td-num' : i === 4 ? 'td-pct' : '' }, t))),
    linhas.map(linha),
    el('p', { class: 'nota' }, `Seta: pontos de diferença ${comparar.explica}. Só aparece com ${MIN_TENDENCIA} ou mais questões em cada período.`));
}
