// R5: edital verticalizado com concluído, acerto %, último estudo, tempo e progresso.
import * as dados from './dados.js';
import * as P from './plano.js';
import { el, tentar } from './ui.js';

const abertas = new Set();

export async function telaEdital(id, atualizar) {
  const x = await dados.carregarConcurso(id);
  if (!x) return el('p', {}, 'Concurso não encontrado.');
  const { concurso, discs, tops } = x;
  const regs = await dados.registros(id);

  const numeros = (rs) => {
    const r = P.resumo(rs);
    return `Tempo ${P.duracao(r.segundos)} · Acerto ${r.percentual === null ? '—' : `${r.percentual}% (${r.acertos}/${r.acertos + r.erros})`} · Último ${P.br(r.ultimo)}`;
  };
  const barra = (feitos, total) => el('div', { class: 'progresso' },
    el('progress', { max: total || 1, value: feitos }),
    el('span', {}, `${feitos}/${total} (${total ? Math.round(100 * feitos / total) : 0}%)`));
  const todasFolhas = discs.flatMap(d => P.folhas(tops.filter(t => t.disciplina_id === d.id)));

  return el('section', {},
    el('a', { href: `#/concurso/${id}` }, '← ' + concurso.nome),
    el('h1', {}, 'Edital'),
    barra(todasFolhas.filter(t => t.concluido_em).length, todasFolhas.length),
    el('p', { class: 'nota' }, numeros(regs)),
    el('p', { class: 'nota' }, 'Acerto % = acertos ÷ (acertos + erros) × 100. Tópico com subtópicos soma os números deles.'),
    discs.map(d => {
      const daDisc = tops.filter(t => t.disciplina_id === d.id).sort((a, b) => a.ordem - b.ordem);
      const fs = P.folhas(daDisc);
      const filhos = new Map();
      daDisc.forEach(t => filhos.set(t.pai_id, [...(filhos.get(t.pai_id) || []), t]));
      const galho = t => [t, ...(filhos.get(t.id) || []).flatMap(galho)];
      const ramo = pai => el('ul', { class: 'arvore' }, (filhos.get(pai) || []).map(t => {
        const ids = new Set(galho(t).map(y => y.id));
        const folhasDoGalho = fs.filter(f => ids.has(f.id));
        const ehFolha = !filhos.has(t.id);
        const marca = el('input', {
          type: 'checkbox', class: 'marca-caixa',
          onchange: ev => tentar(ev.target, async () => {
            await dados.atualizar('topicos', t.id, { concluido_em: ev.target.checked ? P.hoje() : null });
            await atualizar();
          })
        });
        marca.checked = !!t.concluido_em;
        return el('li', {},
          ehFolha
            ? el('label', { class: 'marcar' }, marca, el('span', {}, el('b', {}, t.codigo + ' '), t.titulo))
            : el('div', {}, el('b', {}, t.codigo + ' '), t.titulo, ` (${folhasDoGalho.filter(f => f.concluido_em).length}/${folhasDoGalho.length})`),
          el('div', { class: 'nota' }, numeros(regs.filter(r => ids.has(r.topico_id)))),
          filhos.has(t.id) ? ramo(t.id) : null);
      }));
      const bloco = el('details', { open: abertas.has(d.id) },
        el('summary', {}, d.nome),
        el('div', { class: 'nota' }, numeros(regs.filter(r => r.disciplina_id === d.id))),
        ramo(null));
      bloco.addEventListener('toggle', () => bloco.open ? abertas.add(d.id) : abertas.delete(d.id));
      const feitos = fs.filter(f => f.concluido_em).length;
      return el('div', {}, bloco, barra(feitos, fs.length));
    }));
}
