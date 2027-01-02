// Caderno de erros: semanas, filtros e modo revisão. Não cria registros, então não mexe nas estatísticas.
import * as dados from './dados.js';
import * as P from './plano.js';
import { cartaoBanco } from './tela-simulado.js';
import { el, botao, cabecalho, marcas, selo, limpo, contar } from './ui.js';

const LETRAS = 'abcde';
const semanaDe = q => P.inicioDaSemana(q.errada_em);
const pendente = q => !q.superada_em;
const rotuloSemana = ini => `${P.br(ini).slice(0, 5)} a ${P.br(P.somarDias(ini, 6))}`;

function embaralhar(lista) {
  for (let i = lista.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [lista[i], lista[j]] = [lista[j], lista[i]];
  }
}

// semana: uma data (AAAA-MM-DD) vinda do endereço; sem ela, mostra todas as pendentes.
export async function telaErros(concursoId, semana) {
  const info = await dados.carregarConcurso(concursoId);
  if (!info) return el('p', { class: 'erro-caixa' }, 'Concurso não encontrado.');
  const { concurso, tops } = info;
  const discs = [...info.discs].sort((a, b) => a.ordem - b.ordem);
  const marca = marcas(discs);
  const topico = new Map(tops.map(t => [t.id, t]));
  const discDe = q => topico.get(q.topico_id)?.disciplina_id;
  const nomeTopico = t => (t ? `${t.codigo} ${limpo(t.titulo)}` : '');
  const filtro = { semana: /^\d{4}-\d{2}-\d{2}$/.test(semana) ? P.inicioDaSemana(semana) : '', disc: '', topico: '' };
  let questoes = [], cadastro = null;
  const raiz = el('div', {});
  const mostrar = (...nos) => raiz.replaceChildren(el('div', {}, cabecalho(concurso, 'Caderno de erros'), nos));

  async function carregar() {
    questoes = await dados.questoes.listar(concursoId);
    cadastro = el('details', {}, el('summary', {}, 'Cadastrar questão errada fora do site'),
      cartaoBanco({ concursoId, discs, tops, questoes, errada: true, aoSalvar: carregar }));
    inicio();
  }

  async function superar(q, data) {
    await dados.atualizar('questoes', q.id, { superada_em: data });
    q.superada_em = data;
  }

  function inicio() {
    const caderno = questoes.filter(q => q.errada_em);
    const semanas = [...new Set([P.inicioDaSemana(P.hoje()), filtro.semana, ...caderno.map(semanaDe)])]
      .filter(Boolean).sort().reverse();
    const lista = caderno
      .filter(q => (filtro.semana ? semanaDe(q) === filtro.semana : pendente(q))
        && (!filtro.disc || discDe(q) === filtro.disc)
        && (!filtro.topico || q.topico_id === filtro.topico))
      .sort((a, b) => a.errada_em.localeCompare(b.errada_em));
    const pendentes = lista.filter(pendente);

    const select = (rotulo, chave, opcoes) => {
      const s = el('select', { onchange: () => { filtro[chave] = s.value; if (chave === 'disc') filtro.topico = ''; inicio(); } },
        opcoes.map(([v, t]) => el('option', { value: v }, t)));
      s.value = filtro[chave];
      return el('label', {}, rotulo, s);
    };
    const comErro = new Set(caderno.map(q => q.topico_id));
    const opcoesSemana = [['', `Todas as pendentes (${caderno.filter(pendente).length})`],
      ...semanas.map(s => [s, `${rotuloSemana(s)}: ${contar(caderno.filter(q => semanaDe(q) === s && pendente(q)).length, 'pendente', 'pendentes')}`])];
    const opcoesDisc = [['', 'Todas'], ...discs.filter(d => caderno.some(q => discDe(q) === d.id)).map(d => [d.id, limpo(d.nome)])];
    const opcoesTopico = [['', 'Todos'], ...tops.filter(t => comErro.has(t.id) && (!filtro.disc || t.disciplina_id === filtro.disc))
      .sort((a, b) => a.codigo.localeCompare(b.codigo, 'pt', { numeric: true }))
      .map(t => [t.id, nomeTopico(t).slice(0, 80)])];

    const linha = q => el('li', { class: 'linha-item' }, selo(marca.get(discDe(q))),
      el('div', {}, q.enunciado.length > 90 ? `${q.enunciado.slice(0, 90)}…` : q.enunciado,
        el('span', {}, `${nomeTopico(topico.get(q.topico_id))}. Errada em ${P.br(q.errada_em)}${q.superada_em ? '. Superada' : ''}`)),
      q.superada_em ? botao('Reabrir', async () => { await superar(q, null); inicio(); }, 'mini')
        : botao('Revisar', () => revisar([q]), 'mini'));

    mostrar(
      el('div', { class: 'cartao' },
        select('Semana do erro', 'semana', opcoesSemana),
        el('div', { class: 'par' }, select('Disciplina', 'disc', opcoesDisc), select('Tópico', 'topico', opcoesTopico)),
        pendentes.length
          ? botao(`Revisar ${contar(pendentes.length, 'pendente', 'pendentes')}`, () => revisar(pendentes))
          : el('p', { class: 'nota' }, caderno.length ? 'Nenhuma pendente com esses filtros.'
            : 'Caderno vazio. As erradas dos simulados entram sozinhas.')),
      lista.length ? el('div', { class: 'cartao' }, el('ul', { class: 'itens' }, lista.map(linha))) : null,
      cadastro);
  }

  function revisar(fila) {
    let i = 0, certas = 0, superadas = 0;
    const fim = () => mostrar(el('div', { class: 'cartao' },
      el('h2', {}, `${certas} de ${fila.length} certas`),
      el('p', {}, `Superadas agora: ${superadas}.`),
      botao('Voltar ao caderno', inicio)));

    function questao() {
      if (i >= fila.length) return fim();
      const q = fila[i];
      const certoErrado = q.alternativas.join() === 'Certo,Errado';
      const ordem = q.alternativas.map((_, j) => j);
      if (!certoErrado) embaralhar(ordem);
      let resposta = null;
      const seguir = () => { i++; questao(); };
      const opcoes = ordem.map(j => {
        const input = el('input', { type: 'radio', class: 'marca-caixa', name: 'revisao', onchange: () => { resposta = j; riscar(false); } });
        const nota = el('span', {});
        const tesoura = el('button', { type: 'button', class: 'tesoura', style: 'opacity:.8', 'aria-label': `Eliminar ou restaurar: ${q.alternativas[j]}`,
          'aria-pressed': 'false', onclick: () => riscar(!no.classList.contains('riscada')) }, '✂\uFE0E');
        const no = el('div', { class: 'alternativa' }, tesoura,
          el('label', { class: 'opcao' }, input, el('span', {}, q.alternativas[j], nota)));
        function riscar(sim) {
          no.classList.toggle('riscada', sim);
          tesoura.setAttribute('aria-pressed', sim);
          if (sim && resposta === j) { resposta = null; input.checked = false; }
        }
        return { j, input, nota, tesoura, no };
      });
      const pe = el('div', {});
      pe.append(botao('Conferir', () => {
        if (resposta === null) throw new Error('Marque uma alternativa.');
        const certa = resposta === q.gabarito;
        if (certa) certas++;
        for (const o of opcoes) {
          o.input.disabled = o.tesoura.disabled = true;
          if (o.j === q.gabarito) o.no.classList.remove('riscada');   // a certa volta a ficar legível
          const sinal = o.j === q.gabarito ? '✔ Certa' : o.j === resposta ? '✘ Sua resposta' : '';
          // a letra original mantém o comentário ("a letra B está errada") fazendo sentido
          o.nota.textContent = [sinal, certoErrado ? '' : `No cadastro: ${LETRAS[o.j]})`].filter(Boolean).join('. ');
        }
        pe.replaceChildren(el('div', {},
          el('p', {}, el('span', { class: `etiqueta ${certa ? 'ok' : 'ruim'}` }, certa ? 'Acertou' : 'Errou: continua pendente')),
          q.comentario ? el('p', { class: 'texto-livre nota' }, q.comentario) : null,
          el('div', { class: 'botoes' },
            certa ? botao('Marcar como superada', async () => { await superar(q, P.hoje()); superadas++; seguir(); }) : null,
            botao(certa ? 'Manter pendente' : 'Próxima', seguir, 'secundario'))));
      }));
      mostrar(
        el('div', { class: 'cartao' },
          el('strong', {}, `Questão ${i + 1} de ${fila.length}`),
          el('p', { class: 'nota' }, `${limpo(marca.get(discDe(q))?.nome || '')}. ${nomeTopico(topico.get(q.topico_id))}`),
          el('p', { class: 'texto-livre' }, q.enunciado),
          opcoes.map(o => o.no), pe),
        botao('Sair da revisão', inicio, 'mini'));
      scrollTo(0, 0);
    }
    questao();
  }

  await carregar();
  return raiz;
}
