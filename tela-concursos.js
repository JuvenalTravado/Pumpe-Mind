import * as dados from './dados.js';
import { el, botao, campo, diasAte } from './ui.js';

export async function telaConcursos() {
  const lista = await dados.concursos.listar();
  const nome = campo('Nome do concurso', { type: 'text', maxlength: 200 });
  const data = campo('Data da prova (pode ficar vazia)', { type: 'date' });

  return el('section', {},
    el('h1', {}, 'Meus concursos'),
    lista.length
      ? el('ul', { class: 'lista' }, lista.map(c => el('li', {},
          el('a', { href: `#/concurso/${c.id}` }, el('strong', {}, c.nome), el('span', {}, diasAte(c.data_prova))))))
      : el('p', {}, 'Nenhum concurso ainda. Crie o primeiro abaixo.'),
    el('h2', {}, 'Novo concurso'), nome.no, data.no,
    botao('Criar concurso', async () => {
      if (!nome.input.value.trim()) throw new Error('Dê um nome ao concurso.');
      const c = await dados.criar('concursos', { nome: nome.input.value.trim(), data_prova: data.input.value || null });
      location.hash = `#/concurso/${c.id}`;
    }));
}
