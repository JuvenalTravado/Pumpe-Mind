// Um concurso: dados, disciplinas e tópicos. Cada edição grava só o registro alterado.
import * as dados from './dados.js';
import { el, botao, campo, diasAte, aviso, tentar, contar, limpo, marcas, selo } from './ui.js';

const abertas = new Set();   // disciplinas abertas continuam abertas ao atualizar

export async function telaConcurso(id, atualizarTela) {
  const concurso = await dados.concursos.obter(id);
  if (!concurso) return el('section', {}, el('p', {}, 'Concurso não encontrado.'), el('a', { href: '#/' }, 'Voltar'));
  const [discs, tops] = await Promise.all([dados.disciplinas.listar(id), dados.topicos.listar(id)]);

  const gravar = async fn => { await fn(); await atualizarTela(); };
  const nome = campo('Nome', { type: 'text', maxlength: 200, value: concurso.nome });
  const data = campo('Data da prova', { type: 'date', value: concurso.data_prova || '' });

  return el('section', {},
    el('a', { href: '#/' }, '← Meus concursos'),
    el('h1', {}, concurso.nome),
    el('p', {}, diasAte(concurso.data_prova)),
    // Estudar, Plano e Edital ficam no menu. Importar não cabe na barra do celular.
    el('div', { class: 'botoes' },
      el('a', { class: 'botao secundario', href: `#/importar/${id}` }, 'Importar edital')),
    el('details', {}, el('summary', {}, 'Editar ou excluir este concurso'),
      nome.no, data.no,
      botao('Salvar alterações', () => gravar(async () => {
        const mudou = {};
        if (nome.input.value.trim() !== concurso.nome) mudou.nome = nome.input.value.trim();
        if ((data.input.value || null) !== concurso.data_prova) mudou.data_prova = data.input.value || null;
        if (mudou.nome === '') throw new Error('O nome não pode ficar vazio.');
        if (Object.keys(mudou).length) await dados.atualizar('concursos', id, mudou);
        aviso('Salvo.');
      })),
      botao('Excluir concurso', async () => {
        if (!confirm(`Excluir "${concurso.nome}" com disciplinas, tópicos, plano e registros de estudo? Não dá para desfazer.`)) return;
        await dados.excluir('concursos', id);
        try {   // o menu não pode continuar apontando para o concurso excluído
          Object.keys(localStorage).filter(k => k.startsWith('pref:ultimo:') && localStorage.getItem(k) === id)
            .forEach(k => localStorage.removeItem(k));
        } catch {}
        location.hash = '#/';
      }, 'perigo')),
    el('h2', {}, `Disciplinas (${discs.length})`),
    discs.length ? null : el('p', {}, 'Nenhuma. Use "Importar edital".'),
    discs.map(d => blocoDisciplina(d, tops.filter(t => t.disciplina_id === d.id), id, gravar, marcas(discs).get(d.id))));
}

function blocoDisciplina(d, tops, concursoId, gravar, marca) {
  const peso = el('select', {
    onchange: ev => tentar(ev.target, () => gravar(() =>
      dados.atualizar('disciplinas', d.id, { peso: ev.target.value ? Number(ev.target.value) : null })))
  }, ['', 1, 2, 3, 4, 5].map(v => el('option', { value: v }, v === '' ? '?' : String(v))));
  peso.value = d.peso ?? '';
  const pontos = el('input', {
    type: 'number', min: '0.01', step: '0.01', inputmode: 'decimal', value: d.pontos ?? '',
    onchange: ev => tentar(ev.target, () => gravar(() =>
      dados.atualizar('disciplinas', d.id, { pontos: ev.target.value ? Number(ev.target.value) : null })))
  });

  const filhos = new Map();
  tops.forEach(t => filhos.set(t.pai_id, [...(filhos.get(t.pai_id) || []), t]));
  const ramo = pai => el('ul', { class: 'arvore' }, (filhos.get(pai) || []).map(t => el('li', {},
    el('div', { class: 'linha' },
      el('span', {}, el('b', {}, t.codigo + ' '), limpo(t.titulo)),
      botao('Editar', async () => {
        const v = prompt('Novo texto do tópico:', t.titulo);
        if (v?.trim() && v.trim() !== t.titulo) await gravar(() => dados.atualizar('topicos', t.id, { titulo: v.trim() }));
      }, 'mini'),
      botao('Excluir', async () => {
        if (confirm(`Excluir o tópico ${t.codigo} e os subtópicos dele? Os registros ficam, mas sem tópico.`)) await gravar(() => dados.excluir('topicos', t.id));
      }, 'mini perigo')),
    filhos.has(t.id) ? ramo(t.id) : null)));

  const novo = el('input', { type: 'text', maxlength: 2000, placeholder: 'Novo tópico' });
  const bloco = el('details', { open: abertas.has(d.id) },
    el('summary', {}, selo(marca), `${d.nome} · peso ${d.peso ?? '?'} · ${contar(tops.length, 'item', 'itens')}`),
    el('div', { class: 'par' }, el('label', {}, 'Peso', peso), el('label', {}, 'Pontos na prova (opcional)', pontos)),
    ramo(null),
    el('div', { class: 'linha' }, novo, botao('Adicionar', async () => {
      if (!novo.value.trim()) return;
      const proximo = 1 + Math.max(0, ...tops.filter(t => !t.pai_id).map(t => parseInt(t.codigo, 10)));
      await gravar(() => dados.criar('topicos', {
        concurso_id: concursoId, disciplina_id: d.id, codigo: String(proximo),
        titulo: novo.value.trim(), ordem: 1 + Math.max(0, ...tops.map(t => t.ordem))
      }));
    }, 'mini')),
    botao('Renomear disciplina', async () => {
      const v = prompt('Novo nome:', d.nome);
      if (v?.trim() && v.trim() !== d.nome) await gravar(() => dados.atualizar('disciplinas', d.id, { nome: v.trim() }));
    }, 'secundario'),
    botao('Excluir disciplina', async () => {
      if (confirm(`Excluir "${d.nome}", ${contar(tops.length, 'item', 'itens')}, blocos do plano e TODOS os registros de estudo dela?`)) await gravar(() => dados.excluir('disciplinas', d.id));
    }, 'perigo'));
  bloco.addEventListener('toggle', () => bloco.open ? abertas.add(d.id) : abertas.delete(d.id));
  return bloco;
}
