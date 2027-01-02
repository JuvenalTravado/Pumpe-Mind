// Importar do Anki (.txt) e gerenciar baralhos. #/topico/ID/importar. Nada é gravado antes de confirmar.
import * as dados from './dados.js';
import { lerArquivo, montar, nos } from './anki.js';
import { el, botao, tentar, aviso, campo, barra, cabecalho, contar, limpo } from './ui.js';

document.head.append(el('style', {}, `.texto-anki { overflow-wrap: anywhere; overflow-x: auto; }
.texto-anki [style*="--cor-anki"] { color: var(--cor-anki); }
:root[data-tema="escuro"] .texto-anki [style*="--cor-anki"] { color: color-mix(in srgb, var(--cor-anki) 55%, white); }`));

// Um lado do cartão: importado com formatação ou texto comum.
export const lado = (c, qual) => c.html
  ? el('div', { class: 'texto-anki' }, nos(c[qual]))
  : el('p', { class: 'texto-livre' }, c[qual]);

const opcoes = lista => lista.map(([v, t]) => el('option', { value: v }, t));
function escolha(rotulo, lista, valor) {
  const input = el('select', {}, opcoes(lista));
  if (valor !== undefined) input.value = valor;
  return { input, no: el('label', {}, rotulo, input) };
}

export async function telaAnki(id) {
  const x = await dados.carregarConcurso(id);
  if (!x) return el('section', {}, el('p', {}, 'Concurso não encontrado.'), el('a', { href: '#/' }, 'Ver meus concursos'));
  const { concurso, discs, tops } = x;
  let [baralhos, existentes] = await Promise.all([dados.baralhos.listar(id), dados.cartoes.listar(id)]);
  const previa = el('div', {}), lista = el('div', {});

  function desenharLista() {
    lista.replaceChildren(el('h2', {}, `Baralhos (${baralhos.length})`), ...baralhos.map(b => {
      const total = existentes.filter(c => c.baralho_id === b.id).length;
      const nome = campo('Nome', { type: 'text', maxlength: 120, value: b.nome });
      const limite = campo('Cartões novos por dia', { type: 'number', min: 0, max: 999, value: b.novos_por_dia });
      return el('details', { class: 'cartao' }, el('summary', {}, `${b.nome} (${contar(total, 'cartão', 'cartões')})`),
        nome.no, limite.no, el('div', { class: 'botoes' },
          botao('Salvar', async () => {
            const campos = { nome: nome.input.value.trim(), novos_por_dia: Number(limite.input.value) };
            await dados.atualizar('baralhos', b.id, campos);
            Object.assign(b, campos);
            desenharLista();
            aviso('Baralho salvo.');
          }, 'mini'),
          botao('Excluir', async () => {
            if (!confirm(`Excluir o baralho "${b.nome}", com ${total} cartões e o progresso deles? Não dá para desfazer.`)) return;
            await dados.baralhos.excluir(b.id);
            baralhos = baralhos.filter(y => y !== b);
            existentes = existentes.filter(c => c.baralho_id !== b.id);
            desenharLista();
            aviso('Baralho excluído.');
          }, 'mini perigo')));
    }));
  }

  function mostrarPrevia(lido, nomeArquivo) {
    if (lido.colunas.length < 2) throw new Error('O arquivo precisa ter pelo menos duas colunas (frente e verso).');
    const colunas = lido.colunas.map(c => [c.i, c.nome]);
    const frente = escolha('Coluna da frente', colunas, colunas[0][0]);
    const verso = escolha('Coluna do verso', colunas, colunas[1][0]);
    const inverso = el('input', { type: 'checkbox' });
    const nome = campo('Nome do baralho', { type: 'text', maxlength: 120, value: lido.nomeSugerido || nomeArquivo.replace(/\.[^.]+$/, '') });
    const disc = escolha('Disciplina', discs.map(d => [d.id, d.nome]));
    const topico = escolha('Tópico (opcional)', []);
    const limite = campo('Cartões novos por dia', { type: 'number', min: 0, max: 999, value: 20 });
    const resumo = el('div', {}), progresso = el('div', {});
    let r;

    const preencherTopicos = () => topico.input.replaceChildren(...opcoes([['', 'Sem tópico'],
      ...tops.filter(t => t.disciplina_id === disc.input.value).map(t => [t.id, `${t.codigo} ${limpo(t.titulo)}`.slice(0, 80)])]));
    const achar = () => baralhos.find(b => b.nome.trim().toLowerCase() === nome.input.value.trim().toLowerCase());
    // Nome de baralho que já existe: repete o destino dele, para não mudar nada sem querer.
    function usarDestino() {
      const b = achar();
      if (b) disc.input.value = b.disciplina_id;
      preencherTopicos();
      if (b) { topico.input.value = b.topico_id || ''; limite.input.value = b.novos_por_dia; }
    }

    const confirmar = botao('Importar', async () => {
      const titulo = nome.input.value.trim(), porDia = Number(limite.input.value);
      if (!titulo) throw new Error('Dê um nome ao baralho.');
      if (!Number.isInteger(porDia) || porDia < 0 || porDia > 999) throw new Error('O limite diário vai de 0 a 999.');
      const destino = { disciplina_id: disc.input.value, topico_id: topico.input.value || null, novos_por_dia: porDia };
      const cartoes = r.cartoes;
      let b = achar();
      if (b) { await dados.atualizar('baralhos', b.id, destino); Object.assign(b, destino); }
      else { b = await dados.criar('baralhos', { concurso_id: id, nome: titulo, ...destino }); baralhos.push(b); }
      // Sem vence, fsrs nem versao: reimportar não zera o progresso.
      await dados.importarCartoes(cartoes.map(c => ({ concurso_id: id, baralho_id: b.id, topico_id: destino.topico_id,
        origem: c.origem, frente: c.frente, verso: c.verso, html: c.html })),
      (feitos, total) => progresso.replaceChildren(barra(feitos, total), el('p', { class: 'nota' }, `${feitos} de ${total}`)));
      existentes = await dados.cartoes.listar(id);
      previa.replaceChildren(el('p', { class: 'cartao' }, `${cartoes.length} cartões importados. `,
        el('a', { href: `#/topico/${id}` }, 'Revisar')));
      arquivo.value = '';
      desenharLista();
    });

    function calcular() {
      r = montar(lido, { frente: Number(frente.input.value), verso: Number(verso.input.value), inverso: inverso.checked });
      const origens = new Set(existentes.map(c => c.origem));
      const n = r.cartoes.length, novos = r.cartoes.filter(c => !origens.has(c.origem)).length;
      const porDia = Number(limite.input.value);
      resumo.replaceChildren(
        el('p', {}, el('strong', {}, `${contar(n, 'cartão', 'cartões')}: ${novos} novos e ${n - novos} já existentes (só o texto é atualizado).`)),
        el('p', { class: 'nota' }, porDia > 0 ? `A ${porDia} por dia, os novos entram em ${contar(Math.ceil(novos / porDia), 'dia', 'dias')}.`
          : 'Com limite 0, nenhum cartão novo entra na fila.'),
        r.comMidia + r.puladosPorMidia ? el('p', { class: 'erro-caixa' },
          `Imagens e áudios não vêm no .txt: ${r.comMidia} cartões entram sem parte deles e ${r.puladosPorMidia} ficam de fora.`) : '',
        r.repetidos ? el('p', { class: 'nota' }, `${r.repetidos} repetidos no arquivo entram uma vez só.`) : '',
        el('h2', {}, 'Exemplos'),
        ...r.cartoes.slice(0, 5).map(c => el('div', { class: 'cartao' }, lado(c, 'frente'), el('hr'), lado(c, 'verso'))),
        r.erros.length ? el('details', {}, el('summary', {}, `Linhas com erro (${r.erros.length})`),
          el('ul', {}, r.erros.slice(0, 100).map(e => el('li', {}, `Linha ${e.linha}: ${e.motivo}`))),
          r.erros.length > 100 ? el('p', {}, `E mais ${r.erros.length - 100}.`) : '') : '');
      confirmar.textContent = `Importar ${contar(n, 'cartão', 'cartões')}`;
      confirmar.disabled = !n;
    }

    for (const campoDe of [frente.input, verso.input, inverso, limite.input]) campoDe.addEventListener('change', calcular);
    disc.input.addEventListener('change', preencherTopicos);
    nome.input.addEventListener('change', () => { usarDestino(); calcular(); });
    usarDestino();
    calcular();
    previa.replaceChildren(el('div', { class: 'cartao' }, frente.no, verso.no,
      el('label', {}, inverso, ' Criar também o cartão inverso'),
      nome.no, disc.no, topico.no, limite.no, resumo, progresso, el('div', { class: 'botoes' }, confirmar)));
  }

  const arquivo = el('input', { type: 'file', accept: '.txt,.tsv,text/plain' });
  arquivo.addEventListener('change', () => tentar(arquivo, async () => {
    previa.replaceChildren();
    if (arquivo.files[0]) mostrarPrevia(await lerArquivo(arquivo.files[0]), arquivo.files[0].name);
  }));

  desenharLista();
  return el('section', {}, cabecalho(concurso, 'Importar do Anki', el('a', { class: 'botao secundario', href: `#/topico/${id}` }, 'Voltar')),
    discs.length ? el('div', { class: 'cartao' }, el('label', {}, 'Arquivo .txt (no Anki: Exportar, "Notes in Plain Text")', arquivo))
      : el('p', { class: 'cartao' }, 'Importe o edital primeiro: o baralho precisa de uma disciplina.'),
    previa, lista);
}
