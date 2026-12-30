// R2: texto colado ou PDF -> prompt para outra IA -> revisão -> salvar.
import * as dados from './dados.js';
import { analisar, promptComTexto } from './parser.js';
import { lerPdf } from './leitor-pdf.js';
import { conferirComOriginal } from './conferencia.js';
import { el, botao, rascunho, aviso, tentar } from './ui.js';

export async function telaImportar(id, userId) {
  const concurso = await dados.concursos.obter(id);
  if (!concurso) return el('section', {}, el('p', {}, 'Concurso não encontrado.'), el('a', { href: '#/' }, 'Voltar'));
  const chave = tipo => `${userId}:${id}:${tipo}`;

  const caixa = (tipo, dica) => {
    const t = el('textarea', { rows: 10, placeholder: dica, spellcheck: 'false' });
    t.value = rascunho.ler(chave(tipo));
    t.addEventListener('input', () => { rascunho.gravar(chave(tipo), t.value); if (tipo === 'final') revisar(); });
    return t;
  };
  const original = caixa('original', 'Cole aqui o texto do edital (ou escolha o PDF acima).');
  const final = caixa('final', '# Disciplina | peso ?\n1 tópico\n1.1 subtópico');
  const notaPdf = el('div', { class: 'nota' });
  const revisao = el('div', {});
  const salvar = botao('Salvar no concurso', async () => {
    const r = analisar(final.value);
    if (r.erros.length) throw new Error('Corrija os erros antes de salvar.');
    const n = await dados.importarEdital(id, r.disciplinas);
    rascunho.apagar(chave('original'));
    rascunho.apagar(chave('final'));
    aviso(`Salvo: ${r.disciplinas.length} disciplinas e ${n} tópicos.`);
    location.hash = `#/concurso/${id}`;
  });
  const bloquear = () => { salvar.disabled = true; };

  const arquivo = el('input', {
    type: 'file', accept: 'application/pdf,.pdf',
    onchange: ev => tentar(ev.target, async () => {
      const f = ev.target.files[0];
      if (!f) return;
      notaPdf.textContent = 'Lendo o PDF...';
      try {
        const r = await lerPdf(f);
        if (r.escaneado) {
          notaPdf.textContent = 'Este PDF não tem texto (provavelmente é escaneado). O site não faz OCR. Use outra versão do edital ou digite o conteúdo.';
          return;
        }
        original.value = r.texto;
        rascunho.gravar(chave('original'), r.texto);
        notaPdf.replaceChildren(
          el('p', {}, `${r.paginas} páginas lidas. Tabelas que são imagem NÃO entram no texto.`),
          r.semTexto.length ? el('p', { class: 'alerta' }, `Sem texto nas páginas: ${r.semTexto.join(', ')}.`) : '',
          r.repetidas.length ? el('details', {}, el('summary', {}, `${r.repetidas.length} linhas repetidas removidas`),
            el('ul', {}, r.repetidas.map(l => el('li', {}, l)))) : '');
      } catch (e) { notaPdf.textContent = ''; throw e; }
      finally { ev.target.value = ''; }
    })
  });

  const copiar = botao('Copiar prompt + texto para outra IA', async () => {
    if (!original.value.trim()) throw new Error('Cole o texto do edital ou escolha um PDF primeiro.');
    const tudo = promptComTexto(original.value);
    try {
      await navigator.clipboard.writeText(tudo);
      aviso('Copiado. Cole na outra IA e traga a resposta para o passo 3.');
    } catch {
      manual.hidden = false;
      manual.value = tudo;
      manual.select();
      aviso('Seu navegador bloqueou a cópia. Copie o texto selecionado.', true);
    }
  });
  const manual = el('textarea', { rows: 6, hidden: true, readonly: true });

  function revisar() {
    if (!final.value.trim()) { revisao.replaceChildren(); bloquear(); return; }
    const r = analisar(final.value);
    const total = r.disciplinas.reduce((s, d) => s + d.topicos.length, 0);
    const itens = (titulo, lista, classe) => lista.length
      ? el('div', { class: classe }, el('strong', {}, `${titulo} (${lista.length})`),
          el('ul', {}, lista.slice(0, 30).map(x => el('li', {}, x))),
          lista.length > 30 ? el('p', {}, `... e mais ${lista.length - 30}.`) : '')
      : '';
    const linha = x => (x.n ? `Linha ${x.n}: ` : '') + x.msg;
    const conf = original.value.trim() ? conferirComOriginal(original.value, r.disciplinas) : null;

    revisao.replaceChildren(
      el('p', {}, el('strong', {}, `${r.disciplinas.length} disciplinas, ${total} tópicos.`)),
      itens('Erros: corrija para salvar', r.erros.map(linha), 'erro-caixa'),
      itens('Avisos', r.avisos.map(linha), 'alerta'),
      conf ? itens('Confira: não parece estar no original', conf.suspeitos, 'alerta') : '',
      conf ? itens('Confira: talvez tenha ficado de fora', conf.omitidos, 'alerta') : '',
      conf ? el('p', { class: 'nota' }, 'A comparação com o original é aproximada. Ela não substitui sua leitura.') : '',
      ...r.disciplinas.map(d => el('details', {},
        el('summary', {}, `${d.nome} · peso ${d.peso ?? '?'} · ${d.topicos.length}`),
        el('ul', { class: 'arvore' }, d.topicos.map(t =>
          el('li', { style: `margin-left:${(t.codigo.split('.').length - 1) * 16}px` }, `${t.codigo} ${t.titulo}`))))));
    salvar.disabled = r.erros.length > 0;
  }

  original.addEventListener('change', revisar);
  revisar();

  return el('section', {},
    el('a', { href: `#/concurso/${id}` }, '← ' + concurso.nome),
    el('h1', {}, 'Importar edital'),
    el('h2', {}, '1. Texto original'), el('label', {}, 'PDF (opcional)', arquivo), notaPdf, original,
    el('h2', {}, '2. Converter'), copiar, manual,
    el('p', { class: 'nota' }, 'Já está no formato? Pule para o passo 3.'),
    el('h2', {}, '3. Cole o resultado e revise'), final, revisao, salvar);
}
