// R3: criação do plano em passos, quadro semanal e ciclo.
// No topo de cada modelo, o cartão "agora" leva direto ao estudo.
import * as dados from './dados.js';
import * as P from './plano.js';
import { el, botao, campo, aviso, tentar, cabecalho, marcas, selo, barra, rosca, limpo, contar } from './ui.js';

const assistentes = new Map();   // o que foi preenchido sobrevive a redesenhos
const semanas = new Map();       // semana que está sendo vista (0 = atual)
const PASSOS = ['Modelo', 'Disciplinas', 'Horas', 'Nível', 'Prévia'];

export async function telaPlano(id, extra, atualizar) {
  const x = await dados.carregarConcurso(id);
  if (!x) return el('section', {}, el('p', {}, 'Concurso não encontrado.'), el('a', { href: '#/' }, 'Ver meus concursos'));
  const { concurso, discs, tops, programa, blocos } = x;
  const marca = marcas(discs);
  const nome = d => marca.get(d)?.nome || '?';
  const gravar = async fn => { await fn(); await atualizar(); };

  if (!discs.length) {
    return el('section', { class: 'tela-plano' }, cabecalho(concurso, 'Plano de estudo'),
      el('div', { class: 'cartao vazio' }, el('p', {}, 'Importe o edital antes de montar o plano.'),
        el('a', { class: 'botao', href: `#/importar/${id}` }, 'Importar edital')));
  }
  const temPlano = programa && blocos.length;
  if (extra === 'montar' || !temPlano) return assistente();

  const raiz = el('section', { class: 'tela-plano' }, cabecalho(concurso, 'Plano de estudo',
    el('a', { class: 'botao secundario', href: `#/plano/${id}/montar` }, 'Refazer plano')));
  raiz.append(programa.tipo === 'ciclo' ? ciclo() : quadro());
  return raiz;

  // ---------- janela de um bloco ----------
  function janela(b, posicao) {
    const daDisc = tops.filter(t => t.disciplina_id === b.disciplina_id).sort((a, c) => a.ordem - c.ordem);
    const top = el('select', {
      onchange: ev => tentar(ev.target, () => gravar(() => dados.atualizar('blocos', b.id, { topico_id: ev.target.value || null })))
    }, el('option', { value: '' }, 'Seguir a ordem do edital'),
      daDisc.map(t => el('option', { value: t.id }, `${P.concluido(t, tops) ? '✓ ' : ''}${t.codigo} ${limpo(t.titulo).slice(0, 70)}`)));
    top.value = b.topico_id || '';
    const disc = el('select', {
      onchange: ev => tentar(ev.target, () => gravar(() => dados.atualizar('blocos', b.id, { disciplina_id: ev.target.value, topico_id: null })))
    }, discs.map(d => el('option', { value: d.id }, d.nome)));
    disc.value = b.disciplina_id;
    const mins = el('input', {
      type: 'number', min: P.MIN, max: P.MAX, step: 5, value: b.minutos,
      onchange: ev => tentar(ev.target, () => {
        const v = Number(ev.target.value);
        if (!Number.isInteger(v) || v < P.MIN || v > P.MAX) throw new Error(`Bloco deve ter de ${P.MIN} a ${P.MAX} minutos.`);
        return gravar(() => dados.atualizar('blocos', b.id, { minutos: v }));
      })
    });
    const atual = P.topicoDoBloco(b, tops);
    const d = el('dialog', { class: 'folha' },
      el('h2', {}, selo(marca.get(b.disciplina_id)), nome(b.disciplina_id)),
      el('p', {}, atual ? `${atual.codigo} ${limpo(atual.titulo)}` : 'Todos os tópicos concluídos'),
      el('div', { class: 'botoes' },
        el('a', { class: 'botao', href: `#/estudar/${id}/${b.id}` }, 'Estudar'),
        posicao.marcar, posicao.subir, posicao.descer),
      el('label', {}, 'Tópico', top), el('label', {}, 'Disciplina', disc), el('label', {}, 'Minutos', mins), posicao.dia,
      el('div', { class: 'botoes' },
        botao('Excluir bloco', async () => {
          if (confirm('Excluir este bloco do plano?')) await gravar(() => dados.excluir('blocos', b.id));
        }, 'perigo'),
        botao('Fechar', () => d.close(), 'secundario')));
    d.addEventListener('close', () => d.remove());
    raiz.append(d);
    d.showModal();
  }

  // Muda a posição gravando um único registro.
  function mover(lista, i, passo, rotulo) {
    const j = i + passo;
    if (j < 0 || j >= lista.length) return null;
    const alem = lista[j + passo];
    const ordem = alem ? (lista[j].ordem + alem.ordem) / 2 : lista[j].ordem + passo;
    return botao(rotulo, () => gravar(() => dados.atualizar('blocos', lista[i].id, { ordem })), 'secundario');
  }

  function novoBloco(dia, rotulo) {
    return botao(rotulo, () => gravar(() => dados.criar('blocos', {
      concurso_id: id, disciplina_id: (discs.find(d => d.no_programa !== false) || discs[0]).id, minutos: 60, dia,
      ordem: 1 + Math.max(0, ...blocos.map(b => b.ordem)),
      voltas: dia === null ? Math.min(...blocos.map(b => b.voltas)) : 0
    })), 'mini secundario');
  }

  // ---------- cartão "agora": começar a estudar em um toque ----------
  function agora(b, quando, marcar, depois) {
    const top = P.topicoDoBloco(b, tops);
    return el('div', { class: 'destaque' },
      el('p', { class: 'quando' }, quando),
      selo(marca.get(b.disciplina_id)),
      el('h2', {}, nome(b.disciplina_id)),
      el('p', { class: 'topico' }, top ? `${top.codigo} ${limpo(top.titulo)}` : 'Tópicos concluídos'),
      el('div', { class: 'botoes' }, el('a', { class: 'botao', href: `#/estudar/${id}/${b.id}` }, 'Estudar agora'), marcar),
      depois ? el('p', { class: 'depois' }, depois) : null);
  }

  // ---------- ciclo ----------
  function ciclo() {
    const c = P.estadoCiclo(blocos, programa.ciclos_anteriores);
    const feitos = c.ordenados.filter(b => b.voltas > c.volta).length;
    const total = c.ordenados.reduce((s, b) => s + b.minutos, 0);
    const porDisc = discs.map(d => ({ d, min: c.ordenados.filter(b => b.disciplina_id === d.id).reduce((s, b) => s + b.minutos, 0) })).filter(y => y.min);
    const marcarFeito = b => b.voltas > c.volta
      ? botao('Desfazer', () => gravar(() => dados.atualizarSe('blocos', b.id, { voltas: b.voltas - 1 }, { voltas: b.voltas })), 'secundario')
      : botao('Marcar feito', async () => {
        if (feitos === c.ordenados.length - 1 && !confirm('Este é o último bloco: o ciclo fecha e não dá para desfazer. Marcar?')) return;
        await gravar(() => dados.atualizarSe('blocos', b.id, { voltas: b.voltas + 1 }, { voltas: b.voltas }));
      }, 'secundario');
    const seguinte = c.ordenados.filter(b => b.voltas === c.volta && b.id !== c.proximo?.id)[0];

    return el('div', {},
      c.proximo ? agora(c.proximo, `Próxima sessão do ciclo, ${c.proximo.minutos} min`, marcarFeito(c.proximo),
        seguinte ? `Depois: ${nome(seguinte.disciplina_id)}, ${seguinte.minutos} min` : 'Última sessão deste ciclo.') : null,
      el('div', { class: 'colunas ciclo' },
        el('div', { class: 'cartao' },
          rosca(c.ordenados.map(b => ({
            valor: b.minutos, cor: marca.get(b.disciplina_id).cor, feito: b.voltas > c.volta, destaque: b.id === c.proximo?.id,
            titulo: `${nome(b.disciplina_id)}, ${b.minutos} min`
          })), [el('strong', {}, `${feitos}/${c.ordenados.length}`), el('span', {}, 'sessões neste ciclo')],
            `Ciclo com ${contar(c.ordenados.length, 'sessão', 'sessões')}, ${feitos} feitas`),
          el('p', { class: 'centralizado' }, el('strong', {}, contar(c.completos, 'ciclo completo', 'ciclos completos'))),
          el('ul', { class: 'legenda' }, porDisc.map(y => el('li', {}, selo(marca.get(y.d.id)), el('span', {}, y.d.nome),
            el('b', {}, `${P.duracao(y.min * 60)}, ${Math.round(100 * y.min / total)}%`))))),
        el('div', { class: 'cartao' },
          el('h2', {}, 'Sequência de sessões'),
          el('p', { class: 'nota' }, 'No ciclo não há atraso: a próxima sessão espera por você. Toque numa sessão para editar.'),
          el('ol', { class: 'sequencia' }, c.ordenados.map((b, i) => {
            const top = P.topicoDoBloco(b, tops);
            const estado = b.voltas > c.volta ? 'feita' : b.id === c.proximo?.id ? 'proxima' : '';
            return el('li', { class: estado },
              el('button', {
                type: 'button', class: 'sessao', style: `--c:${marca.get(b.disciplina_id).cor}`,
                onclick: () => janela(b, { marcar: marcarFeito(b), subir: mover(c.ordenados, i, -1, 'Subir'), descer: mover(c.ordenados, i, 1, 'Descer') })
              }, el('span', { class: 'ordem' }, String(i + 1)), selo(marca.get(b.disciplina_id)),
                el('span', { class: 'texto' }, el('strong', {}, nome(b.disciplina_id)),
                  el('span', {}, top ? `${top.codigo} ${limpo(top.titulo)}` : 'Tópicos concluídos')),
                el('span', { class: 'fim' }, el('b', {}, `${b.minutos} min`),
                  estado ? el('span', { class: 'etiqueta ' + (estado === 'feita' ? 'ok' : 'info') }, estado === 'feita' ? 'Feita' : 'Próxima') : null)));
          })),
          novoBloco(null, 'Adicionar sessão'))));
  }

  // ---------- quadro semanal ----------
  function quadro() {
    const desloc = semanas.get(id) || 0;
    const hoje = P.hoje();
    const ini = P.somarDias(P.inicioDaSemana(hoje), 7 * desloc);
    const alvo = el('div', {});
    const irPara = n => { semanas.set(id, n); alvo.replaceWith(quadro()); };
    const estado = P.estadoSemana(blocos, programa.desde);
    const atrasados = estado.filter(b => b.atrasado);

    // Só aviso, sem reposição: o que ficou sem fazer na semana passada.
    // Bloco já feito nesta semana fica fora, porque feito_na guarda só a última data.
    const sobras = desloc ? [] : P.estadoSemana(blocos, programa.desde, P.somarDias(ini, -7))
      .filter(b => !b.feito && !(b.feito_na >= ini) && b.data >= programa.desde
        && (!b.criado_em || P.iso(new Date(b.criado_em)) <= b.data));
    const avisoSobras = sobras.length ? el('details', { class: 'alerta' },
      el('summary', {}, `Semana passada: ${contar(sobras.length, 'bloco sem fazer', 'blocos sem fazer')}`),
      el('ul', {}, sobras.map(b => el('li', {}, `${P.DIAS[P.diaDaSemana(b.data)]}: ${nome(b.disciplina_id)}, ${b.minutos} min`))),
      el('p', { class: 'nota' }, 'É só um aviso: esses blocos não acumulam. Os já feitos nesta semana não entram na conta.')) : '';

    const nav = el('div', { class: 'navega' },
      botao('‹', () => irPara(desloc - 1), 'secundario'),
      el('strong', {}, `${P.br(ini).slice(0, 5)} a ${P.br(P.somarDias(ini, 6)).slice(0, 5)}`),
      botao('›', () => irPara(desloc + 1), 'secundario'),
      desloc ? botao('Semana atual', () => irPara(0), 'mini secundario') : null);
    nav.children[0].setAttribute('aria-label', 'Semana anterior');
    nav.children[2].setAttribute('aria-label', 'Próxima semana');

    const resumo = el('div', {});
    if (desloc === 0) {
      const feitos = estado.filter(b => b.feito).length;
      resumo.append(el('p', {}, `${feitos} de ${contar(estado.length, 'bloco feito', 'blocos feitos')} nesta semana`), barra(feitos, estado.length));
    } else {
      resumo.append(el('p', { class: 'nota' }, desloc < 0
        ? 'Semana passada: mostra o que você registrou. O plano antigo não é guardado.'
        : 'Semana futura: mostra o plano como está hoje.'));
    }

    // cartão "agora": o primeiro bloco pendente de hoje
    function cartaoAgora() {
      const deHoje = estado.filter(b => b.data === hoje);
      const pendentes = deHoje.filter(b => !b.feito);
      const proximo = estado.find(b => b.data > hoje && !b.feito);
      const resumoProximo = proximo ? `Próximo: ${P.DIAS[P.diaDaSemana(proximo.data)]}, ${nome(proximo.disciplina_id)}, ${proximo.minutos} min` : '';
      if (!pendentes.length) {
        return el('div', { class: 'destaque' },
          el('h2', {}, deHoje.length ? 'Hoje está feito' : 'Hoje não há bloco programado'),
          resumoProximo ? el('p', { class: 'depois' }, resumoProximo) : null);
      }
      const b = pendentes[0];
      const resto = pendentes.slice(1).map(x => `${nome(x.disciplina_id)} (${x.minutos} min)`).join(', ');
      return agora(b, `Hoje, bloco ${deHoje.length - pendentes.length + 1} de ${deHoje.length}, ${b.minutos} min`,
        botao('Marcar feito', () => gravar(() => dados.atualizar('blocos', b.id, { feito_na: P.hoje() })), 'secundario'),
        resto ? `Ainda hoje: ${resto}` : resumoProximo);
    }

    // registros só são buscados para semanas passadas
    let passados = null;
    const dias = el('div', { class: 'semana' });
    const tira = el('div', { class: 'tira' });
    const montar = () => {
      const cartoes = P.DIAS.map((rotulo, i) => cartaoDia(rotulo, i, P.somarDias(ini, i), desloc, estado, passados));
      dias.replaceChildren(...cartoes);
      tira.replaceChildren(...cartoes.map((cartao, i) => {
        const data = P.somarDias(ini, i);
        const situacao = cartao.querySelector('.etiqueta').textContent;
        const classe = situacao === 'Feito' || situacao === 'Estudado' ? 'ok' : situacao === 'Pendente' ? 'ruim' : '';
        const sinal = classe === 'ok' ? '✓' : classe === 'ruim' ? '!' : situacao === 'Livre' || situacao === 'Sem registro' ? '–' : '•';
        const b = botao([el('span', {}, P.DIAS[i].slice(0, 3)), el('b', {}, data.slice(8)), el('span', { 'aria-hidden': 'true' }, sinal)],
          () => cartao.scrollIntoView({ behavior: 'smooth', block: 'start' }), classe + (data === hoje ? ' hoje' : ''));
        b.setAttribute('aria-label', `${P.DIAS[i]} ${P.br(data).slice(0, 5)}: ${situacao}`);
        return b;
      }));
    };
    montar();
    if (desloc < 0) dados.registros(id).then(r => { passados = r; montar(); }).catch(e => aviso(e.message, true));

    const replanejar = botao('Replanejar', async () => {
      const r = P.replanejar(estado, programa.minutos_dias);
      if (r.excesso.length && !confirm('Vai passar das horas do dia:\n' + r.excesso.map(e => `${P.br(e.data)}: +${e.minutos} min`).join('\n') + '\nContinuar?')) return;
      await gravar(() => Promise.all(r.mudancas.map(m => dados.atualizar('blocos', m.id, { adiado_para: m.adiado_para }))));
    });

    alvo.append(...[
      desloc === 0 ? cartaoAgora() : null,
      desloc === 0 && atrasados.length ? el('div', { class: 'alerta linha-alerta' },
        el('strong', {}, contar(atrasados.length, 'bloco atrasado', 'blocos atrasados')), replanejar,
        el('ul', { class: 'atrasos' }, atrasados.slice(0, 3).map(b => el('li', {}, selo(marca.get(b.disciplina_id)),
          el('span', {}, `${P.DIAS[P.diaDaSemana(b.data)]}: ${nome(b.disciplina_id)}, ${b.minutos} min`),
          el('a', { href: `#/estudar/${id}/${b.id}` }, 'Estudar')))),
        atrasados.length > 3 ? el('span', { class: 'mais' }, `Mais ${atrasados.length - 3} no quadro abaixo. Replanejar move todos.`) : null) : null,
      nav, resumo, tira, dias, avisoSobras || null
    ].filter(Boolean));
    return alvo;
  }

  function cartaoDia(rotulo, i, data, desloc, estado, passados) {
    const hoje = P.hoje();
    let itens, situacao, classe;
    if (desloc < 0) {
      const regs = (passados || []).filter(r => r.data === data);
      situacao = !passados ? 'Carregando' : regs.length ? 'Estudado' : 'Sem registro';
      classe = regs.length ? 'ok' : '';
      itens = regs.map(r => el('div', { class: 'sessao-dia feita', style: `--c:${marca.get(r.disciplina_id)?.cor};--h:${Math.round(r.segundos / 60)}` },
        selo(marca.get(r.disciplina_id)), el('strong', {}, nome(r.disciplina_id)), el('span', {}, P.duracao(r.segundos))));
    } else {
      const doDia = desloc === 0 ? estado.filter(b => b.data === data)
        : blocos.filter(b => b.dia === i).sort((a, b) => a.ordem - b.ordem);
      const feitos = desloc === 0 ? doDia.filter(b => b.feito).length : 0;
      if (!doDia.length) { situacao = 'Livre'; classe = ''; }
      else if (desloc === 0 && feitos === doDia.length) { situacao = 'Feito'; classe = 'ok'; }
      else if (desloc > 0 || data > hoje) { situacao = 'Programado'; classe = ''; }
      else if (data === hoje) { situacao = 'Hoje'; classe = 'info'; }
      else if (data < programa.desde) { situacao = 'Antes do plano'; classe = ''; }
      else { situacao = 'Pendente'; classe = 'ruim'; }
      itens = doDia.map((b, k) => {
        const top = P.topicoDoBloco(b, tops);
        const conteudo = [el('span', { class: 'topo' }, selo(marca.get(b.disciplina_id)), el('span', {}, `${b.feito && desloc === 0 ? '✓ ' : ''}${b.minutos} min`)),
          el('strong', {}, nome(b.disciplina_id)),
          el('span', { class: 'corta' }, top ? `${top.codigo} ${limpo(top.titulo)}` : 'Tópicos concluídos')];
        const atributos = { class: 'sessao-dia planejado' + (desloc === 0 && b.feito ? ' feita' : ''), style: `--c:${marca.get(b.disciplina_id).cor};--h:${b.minutos}`,
          title: `${nome(b.disciplina_id)}, ${b.minutos} min${b.feito && desloc === 0 ? ', feito' : ''}` };
        if (desloc !== 0) return el('div', atributos, conteudo);
        return el('button', {
          type: 'button', ...atributos,
          onclick: () => {
            const trocaDia = el('select', {
              onchange: ev => tentar(ev.target, () => gravar(() => dados.atualizar('blocos', b.id, { dia: Number(ev.target.value), adiado_para: null })))
            }, P.DIAS.map((n, v) => el('option', { value: v }, n)));
            trocaDia.value = b.dia;
            janela(b, {
              marcar: botao(b.feito ? 'Desfazer' : 'Marcar feito', () => gravar(() => dados.atualizar('blocos', b.id, { feito_na: b.feito ? null : P.hoje() })), 'secundario'),
              subir: mover(doDia, k, -1, 'Subir'), descer: mover(doDia, k, 1, 'Descer'),
              dia: el('label', {}, 'Dia fixo na semana', trocaDia)
            });
          }
        }, conteudo);
      });
    }
    const minutos = desloc < 0
      ? Math.round((passados || []).filter(r => r.data === data).reduce((s, r) => s + r.segundos, 0) / 60)
      : (desloc === 0 ? estado.filter(b => b.data === data) : blocos.filter(b => b.dia === i)).reduce((s, b) => s + b.minutos, 0);
    return el('div', { class: 'dia' + (data === hoje ? ' hoje' : '') },
      el('div', { class: 'dia-topo' }, el('strong', {}, `${rotulo.slice(0, 3)} ${P.br(data).slice(0, 5)}`),
        el('span', { class: 'etiqueta ' + classe }, situacao)),
      minutos ? el('span', { class: 'dia-total' }, P.duracao(minutos * 60)) : null,
      itens, desloc === 0 ? novoBloco(i, '+ bloco') : null);
  }

  // ---------- assistente em passos ----------
  function assistente() {
    let a = assistentes.get(id);
    if (!a) {
      a = {
        passo: 0, tipo: programa?.tipo || 'ciclo',
        semana: programa ? programa.minutos_semana / 60 : 10,
        dias: P.DIAS.map((_, i) => programa?.minutos_dias?.[i] !== undefined ? programa.minutos_dias[i] / 60 : (i < 5 ? 2 : 0)),
        min: P.MIN, max: P.MAX,
        disc: Object.fromEntries(discs.map(d => [d.id, { usar: d.no_programa !== false, conhecimento: d.conhecimento || 3, peso: d.peso || '', pontos: d.pontos ? Number(d.pontos) : '' }]))
      };
      assistentes.set(id, a);
    }
    discs.forEach(d => { a.disc[d.id] ??= { usar: true, conhecimento: 3, peso: '', pontos: '' }; });
    const escolhidas = () => discs.filter(d => a.disc[d.id].usar).map(d => ({
      ...d, conhecimento: a.disc[d.id].conhecimento, peso: Number(a.disc[d.id].peso) || null, pontos: Number(a.disc[d.id].pontos) || null
    }));
    function montar() {
      const opc = { min: a.min, max: a.max };
      if (a.tipo === 'ciclo') {
        const total = Math.round(Number(a.semana) * 60);
        if (!(total >= 45 && total <= 6000)) throw new Error('Informe de 1 a 100 horas por semana.');
        return { r: P.gerarCiclo(escolhidas(), total, opc), prog: { tipo: 'ciclo', minutos_dias: [], minutos_semana: total } };
      }
      const min = a.dias.map(h => Math.round(Number(h || 0) * 60));
      const r = P.gerarSemana(escolhidas(), min, opc);
      return { r, prog: { tipo: 'semanal', minutos_dias: min, minutos_semana: r.blocos.reduce((s, b) => s + b.minutos, 0) } };
    }

    const corpo = el('div', { class: 'cartao' });
    const trilha = el('ol', { class: 'passos' });
    const rodape = el('div', { class: 'botoes' });

    function duracaoBlocos() {
      const escolha = (rotulo, chave) => {
        const s = el('select', { onchange: () => { a[chave] = Number(s.value); } }, [45, 50, 60, 75, 90].map(v => el('option', { value: v }, `${v} min`)));
        s.value = a[chave];
        return el('label', {}, rotulo, s);
      };
      return el('details', {}, el('summary', {}, 'Duração de cada bloco (padrão: 45 a 90 min)'),
        el('div', { class: 'par' }, escolha('Mínimo', 'min'), escolha('Máximo', 'max')),
        el('p', { class: 'nota' }, 'Toda disciplina marcada recebe pelo menos um bloco mínimo por semana. Um mínimo alto tira tempo das que valem mais.'));
    }

    const passos = [
      () => [el('h2', {}, 'Qual modelo?'),
        ['ciclo', 'semanal'].map(v => {
          const r = el('input', { type: 'radio', name: 'modelo', value: v, class: 'marca-caixa', onchange: () => { a.tipo = v; } });
          r.checked = a.tipo === v;
          return el('label', { class: 'opcao' }, r, el('span', {}, el('strong', {}, v === 'ciclo' ? 'Ciclo de estudos' : 'Quadro semanal'),
            el('span', { class: 'nota' }, v === 'ciclo' ? 'Sessões em sequência. Perdeu um dia? Continua de onde parou.' : 'Blocos em dias fixos, com aviso de atraso.')));
        })],
      () => {
        const contador = el('p', { class: 'alerta' });
        const contarMarcadas = () => {
          const n = escolhidas().length;
          contador.textContent = `${contar(n, 'disciplina marcada', 'disciplinas marcadas')}. ` + (n > 6 ? 'Sugestão: comece com 5 ou 6. ' : '') +
            'Antes de desmarcar, confira no edital oficial se há acerto mínimo em cada disciplina.';
        };
        contarMarcadas();
        return [el('h2', {}, 'Quais disciplinas entram?'), contador,
          discs.map(d => {
            const c = el('input', { type: 'checkbox', class: 'marca-caixa', onchange: ev => { a.disc[d.id].usar = ev.target.checked; contarMarcadas(); } });
            c.checked = a.disc[d.id].usar;
            return el('label', { class: 'opcao' }, c, selo(marca.get(d.id)), el('span', {}, d.nome));
          })];
      },
      () => {
        if (a.tipo === 'ciclo') {
          const s = campo('Horas por semana', { type: 'number', min: 1, max: 100, step: 0.5, inputmode: 'decimal', value: a.semana });
          s.input.addEventListener('input', () => { a.semana = s.input.value; });
          return [el('h2', {}, 'Quanto tempo você tem?'), s.no, duracaoBlocos()];
        }
        return [el('h2', {}, 'Quantas horas em cada dia?'), el('div', { class: 'par' }, P.DIAS.map((n, i) => {
          const c = campo(n, { type: 'number', min: 0, max: 14, step: 0.25, inputmode: 'decimal', value: a.dias[i] });
          c.input.addEventListener('input', () => { a.dias[i] = c.input.value; });
          return c.no;
        })), duracaoBlocos()];
      },
      () => passoNivel(),
      () => passoPrevia()
    ];

    // Peso e conhecimento com o efeito na semana aparecendo a cada toque.
    function passoNivel() {
      const situacao = el('p', {});
      const fatias = new Map();
      const recalcular = () => {
        const lista = escolhidas();
        const faltam = campoNome => lista.filter(d => !d[campoNome]).map(d => d.nome);
        const semPeso = faltam('peso'), semPontos = faltam('pontos');
        let texto, alerta = false;
        if (!semPontos.length) texto = 'A conta usa os pontos da prova (eles valem mais que o peso).';
        else if (!semPeso.length) texto = 'A conta usa o peso de cada disciplina.';
        else if (semPeso.length === lista.length) texto = 'Sem peso informado: todas valem igual.';
        else { alerta = true; texto = `Falta peso em ${semPeso.slice(0, 2).join(', ')}${semPeso.length > 2 ? ` e mais ${semPeso.length - 2}` : ''}. Enquanto faltar, TODAS valem igual.`; }
        let r = null;
        try { r = montar().r; } catch (e) { texto = e.message; alerta = true; }
        situacao.className = alerta ? 'alerta' : 'nota';
        situacao.textContent = texto;
        // o aviso acompanha a rolagem: no celular ele ficava acima da tela, sem ninguém ver
        situacao.style.cssText = alerta ? 'position:sticky;top:8px;z-index:2' : '';
        const total = r ? r.blocos.reduce((s, b) => s + b.minutos, 0) : 0;
        for (const [discId, no] of fatias) {
          const min = r ? r.blocos.filter(b => b.disciplina_id === discId).reduce((s, b) => s + b.minutos, 0) : 0;
          no.textContent = r ? `${P.duracao(min * 60)}, ${Math.round(100 * min / total)}%` : '';
        }
      };
      const opcoes = (rotulo, valores, atual, escolher) => {
        const grupo = el('div', { class: 'segmentos', role: 'group', 'aria-label': rotulo });
        grupo.append(...valores.map(v => {
          const b = botao(v === '' ? '?' : String(v), () => {
            escolher(v);
            [...grupo.children].forEach(x => x.setAttribute('aria-pressed', String(x === b)));
            recalcular();
          });
          b.setAttribute('aria-pressed', String(String(v) === String(atual)));
          return b;
        }));
        return [el('span', { class: 'rotulo' }, rotulo), grupo];
      };
      const linhas = discs.filter(d => a.disc[d.id].usar).map(d => {
        const o = a.disc[d.id];
        const fatia = el('span', { class: 'fatia' });
        fatias.set(d.id, fatia);
        const pesos = ['', 1, 2, 3, 4, 5];
        if (o.peso !== '' && !pesos.includes(Number(o.peso))) pesos.push(Number(o.peso));
        const pontos = el('input', { type: 'number', min: 0.01, step: 0.01, inputmode: 'decimal', value: o.pontos, oninput: () => { o.pontos = pontos.value; recalcular(); } });
        return el('fieldset', {}, el('legend', {}, selo(marca.get(d.id)), el('span', { class: 'nome' }, d.nome), fatia),
          opcoes('O quanto você sabe (1 = quase nada, 5 = domino)', [1, 2, 3, 4, 5], o.conhecimento, v => { o.conhecimento = v; }),
          opcoes('Peso no edital (? = não sei)', pesos, o.peso, v => { o.peso = v; }),
          el('details', {}, el('summary', {}, 'Pontos na prova (opcional)'), el('label', {}, 'Pontos', pontos)));
      });
      recalcular();
      return [el('h2', {}, 'O que você sabe e quanto vale?'), situacao, linhas];
    }

    function passoPrevia() {
      let m;
      try { m = montar(); }
      catch (e) { return [el('h2', {}, 'Prévia'), el('p', { class: 'erro-caixa' }, e.message)]; }
      const { r, prog } = m;
      const total = r.blocos.reduce((s, b) => s + b.minutos, 0);
      const pedido = a.tipo === 'ciclo' ? Math.round(Number(a.semana) * 60) : Math.round(a.dias.reduce((s, h) => s + Number(h || 0), 0) * 60);
      const porDisc = r.linhas.map(l => {
        const bs = r.blocos.filter(b => b.disciplina_id === l.d.id);
        return { l, n: bs.length, min: bs.reduce((s, b) => s + b.minutos, 0) };
      });
      const chip = b => el('span', { class: 'chip' }, selo(marca.get(b.disciplina_id)), `${b.minutos} min`);
      return [el('h2', {}, 'Prévia da distribuição'),
        el('div', { class: 'previa' },
          rosca(porDisc.map(y => ({ valor: y.min, cor: marca.get(y.l.d.id).cor, titulo: `${y.l.d.nome}, ${P.duracao(y.min * 60)}` })),
            [el('strong', {}, P.duracao(total * 60)), el('span', {}, 'por semana')], 'Distribuição do tempo por disciplina'),
          el('ul', { class: 'legenda' }, porDisc.map(y => el('li', {}, selo(marca.get(y.l.d.id)),
            el('span', {}, y.l.d.nome), el('b', {}, `${P.duracao(y.min * 60)} em ${contar(y.n, 'bloco', 'blocos')}`))))),
        total !== pedido ? el('p', { class: 'nota' }, `Você informou ${P.duracao(pedido * 60)}; os blocos somam ${P.duracao(total * 60)}, por causa do arredondamento e dos limites de cada bloco.`) : null,
        el('h2', {}, a.tipo === 'ciclo' ? 'Ordem das sessões' : 'Como fica a semana'),
        a.tipo === 'ciclo'
          ? el('ul', { class: 'previa-dias' }, el('li', {}, r.blocos.map(chip)))
          : el('ul', { class: 'previa-dias' }, P.DIAS.map((n, i) => {
            const bs = r.blocos.filter(b => b.dia === i);
            return el('li', {}, el('strong', {}, n.slice(0, 3)), bs.length ? bs.map(chip) : el('span', { class: 'nota' }, prog.minutos_dias[i] ? 'menos que o bloco mínimo' : 'livre'));
          })),
        el('details', {}, el('summary', {}, 'Ver a conta'),
          el('p', {}, el('strong', {}, 'Fatia = valor × (6 − conhecimento) ÷ soma de todas')),
          el('p', { class: 'nota' }, `Valor: ${r.escala === 'iguais' ? '1 para todas' : r.escala + ' de cada disciplina'}. Conhecimento: o que você informou. Soma: ${r.soma}. Quem ficaria abaixo de ${a.min} min recebe ${a.min}.`),
          el('ul', {}, r.linhas.map(l => el('li', {}, `${l.d.nome}: ${l.valor} × (6 − ${l.conhecimento}) = ${l.nota}; ${l.nota} ÷ ${r.soma} = ${Math.round(100 * l.nota / r.soma)}%`)))),
        temPlano ? el('p', { class: 'alerta' }, 'Gerar substitui os blocos atuais, inclusive suas edições. Registros de estudo são mantidos.') : null];
    }

    async function gerar() {
      const { r, prog } = montar();
      for (const d of discs) {
        const o = a.disc[d.id];
        const novo = { no_programa: o.usar, conhecimento: o.conhecimento, peso: Number(o.peso) || null, pontos: Number(o.pontos) || null };
        const antigo = { no_programa: d.no_programa, conhecimento: d.conhecimento, peso: d.peso, pontos: d.pontos === null ? null : Number(d.pontos) };
        const mudou = Object.fromEntries(Object.entries(novo).filter(([k, v]) => v !== antigo[k]));
        if (Object.keys(mudou).length) await dados.atualizar('disciplinas', d.id, mudou);
      }
      await dados.salvarPrograma(id, { ...prog, desde: P.hoje() }, r.blocos);
      assistentes.delete(id);
      semanas.delete(id);
      aviso('Plano gerado.');
      location.hash = `#/plano/${id}`;
      await atualizar();
    }

    function mostrar() {
      trilha.replaceChildren(...PASSOS.map((n, i) => el('li', { class: i === a.passo ? 'atual' : i < a.passo ? 'feito' : '', 'aria-current': i === a.passo ? 'step' : null }, el('span', {}, n))));
      corpo.replaceChildren(...[passos[a.passo]()].flat(Infinity).filter(Boolean));
      const ultimo = a.passo === passos.length - 1;
      rodape.replaceChildren(...[
        a.passo ? botao('Voltar', () => { a.passo--; mostrar(); }, 'secundario') : null,
        ultimo ? botao('Gerar plano', gerar) : botao('Continuar', () => {
          if (a.passo === 1 && !escolhidas().length) throw new Error('Marque pelo menos uma disciplina.');
          if (a.passo === 2 && a.min > a.max) throw new Error('O mínimo não pode ser maior que o máximo.');
          a.passo++; mostrar(); scrollTo(0, 0);
        }),
        temPlano ? botao('Cancelar', () => { assistentes.delete(id); location.hash = `#/plano/${id}`; }, 'secundario') : null
      ].filter(Boolean));
    }
    mostrar();
    return el('section', { class: 'tela-plano' }, cabecalho(concurso, temPlano ? 'Refazer plano' : 'Montar plano'), trilha, corpo, rodape);
  }
}
