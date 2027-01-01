// Revisões: atrasadas, programadas, ignoradas e concluídas.
// "Revisar" abre a tela Estudar em #/estudar/ID/r-REVISAO (cronômetro) ou m-REVISAO (manual).
import * as dados from './dados.js';
import * as P from './plano.js';
import { el, botao, cabecalho, marcas, selo, limpo, contar } from './ui.js';

const CATEGORIAS = { teoria: 'Teoria', revisao: 'Revisão', questoes: 'Questões' };
const ABAS = { atrasada: 'Atrasadas', programada: 'Programadas', ignorada: 'Ignoradas', concluida: 'Concluídas' };
const VAZIO = {
  atrasada: 'Nenhuma revisão atrasada.', programada: 'Nenhuma revisão programada.',
  ignorada: 'Nenhuma revisão ignorada.', concluida: 'Nenhuma revisão concluída.'
};
const abaAberta = new Map();   // por concurso

const dadosDe = r => `${P.br(r.data)}, ${CATEGORIAS[r.categoria]}, ${P.duracao(r.segundos)}` +
  (r.paginas ? `, ${r.paginas} pág.` : '') + (r.acertos + r.erros ? `, ${r.acertos} certas e ${r.erros} erradas` : '');

export async function telaRevisoes(id, atualizar) {
  const x = await dados.carregarConcurso(id);
  if (!x) return el('section', {}, el('p', {}, 'Concurso não encontrado.'), el('a', { href: '#/' }, 'Ver meus concursos'));
  const { concurso, discs, tops } = x;
  const [registros, revisoes] = await Promise.all([dados.registros(id), dados.revisoes.listar(id)]);
  const marca = marcas(discs);
  const todas = P.montarRevisoes(revisoes, registros);

  if (!todas.length) {
    return el('section', {}, cabecalho(concurso, 'Revisões'),
      el('div', { class: 'cartao vazio' }, el('p', {}, 'Nenhuma revisão ainda. Ao registrar um estudo, marque "Programar revisões".'),
        el('a', { class: 'botao', href: `#/estudar/${id}` }, 'Estudar')));
  }

  const grupos = Object.fromEntries(Object.keys(ABAS).map(k => [k, todas.filter(v => v.situacao === k)]));
  grupos.concluida.sort((a, b) => b.feito.data.localeCompare(a.feito.data));
  let aba = abaAberta.get(id) || (grupos.atrasada.length ? 'atrasada' : 'programada');

  async function ignorar(v, data) {
    await dados.atualizar('revisoes', v.id, { ignorada_em: data });
    await atualizar();
  }

  function etiquetaNota(n) {
    if (!n) return el('span', {}, 'Sem nota (estudo sem tópico)');
    const classe = n.nota >= 80 ? 'ok' : n.nota >= 60 ? 'medio' : 'ruim';
    return el('span', { class: 'etiqueta ' + classe }, `Nota ${n.nota}`);
  }

  function cartao(v) {
    const t = tops.find(y => y.id === v.origem.topico_id);
    const m = marca.get(v.origem.disciplina_id);
    const aberta = v.situacao === 'atrasada' || v.situacao === 'programada';
    const quando = v.hoje ? 'Para hoje'
      : v.situacao === 'atrasada' ? `Atrasada desde ${P.br(v.data)}`
      : v.situacao === 'programada' ? `Prevista para ${P.br(v.data)}`
      : v.situacao === 'ignorada' ? `Ignorada em ${P.br(v.ignorada_em)}`
      : `Concluída em ${P.br(v.feito.data)}`;
    return el('div', { class: 'cartao' },
      el('h2', {}, selo(m), m?.nome || ''),
      el('p', {}, t ? [el('b', {}, t.codigo + ' '), limpo(t.titulo)] : 'Sem tópico específico'),
      el('p', { class: 'numeros' },
        el('span', {}, quando), el('span', {}, `Prazo de ${contar(v.dias, 'dia', 'dias')}`),
        v.antecipada ? el('span', { class: 'etiqueta medio' }, 'Antecipada por acerto baixo') : null,
        etiquetaNota(v.nota)),
      el('p', { class: 'nota' }, `Estudo original: ${dadosDe(v.origem)}`),
      v.feito ? el('p', { class: 'nota' }, `Revisão feita: ${dadosDe(v.feito)}`) : null,
      aberta ? el('div', { class: 'botoes' },
        el('a', { class: 'botao', href: `#/estudar/${id}/r-${v.id}` }, 'Revisar'),
        el('a', { class: 'botao secundario', href: `#/estudar/${id}/m-${v.id}` }, 'Registrar manualmente'),
        botao('Ignorar', () => ignorar(v, P.hoje()), 'secundario')) : null,
      v.situacao === 'ignorada' ? el('div', { class: 'botoes' }, botao('Restaurar', () => ignorar(v, null), 'secundario')) : null);
  }

  const chaves = el('div', { class: 'segmentos', role: 'group', 'aria-label': 'Situação das revisões', style: 'flex-wrap:wrap' });
  const lista = el('div', {});
  function desenhar() {
    chaves.replaceChildren(...Object.entries(ABAS).map(([k, nome]) => el('button', {
      type: 'button', 'aria-pressed': String(k === aba),
      onclick: () => { aba = k; abaAberta.set(id, k); desenhar(); }
    }, `${nome} (${grupos[k].length})`)));
    const itens = aba === 'concluida' ? grupos[aba].slice(0, 30) : grupos[aba];
    lista.replaceChildren(...(itens.length ? itens.map(cartao) : [el('p', { class: 'cartao vazio' }, VAZIO[aba])]),
      ...(itens.length < grupos[aba].length ? [el('p', { class: 'nota' }, 'Mostrando as 30 mais recentes.')] : []));
  }
  desenhar();

  const paraHoje = todas.filter(v => v.hoje).length;
  const R = P.REVISAO;
  return el('section', {}, cabecalho(concurso, 'Revisões'),
    paraHoje ? el('p', {}, el('b', {}, `${paraHoje} para hoje`), ', na aba Programadas.') : null,
    chaves,
    el('p', { class: 'nota' },
      `Nota do tópico = acerto (%) × 0,5^(dias sem estudar ÷ ${R.meiaVida}). Sem questões, o acerto vale ${R.semQuestoes}. ` +
      `Com acerto abaixo de ${R.acertoBaixo}%, o prazo cai pela metade. É uma heurística para priorizar, não mede o que você lembra.`),
    lista);
}
