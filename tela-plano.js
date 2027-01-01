// R3: criação do plano em passos, quadro semanal e ciclo.
import * as dados from './dados.js';
import * as P from './plano.js';
import { el, botao, campo, aviso, tentar, cabecalho, marcas, selo, barra, rosca, limpo, contar } from './ui.js';

const assistentes = new Map();   // o que foi preenchido sobrevive a redesenhos
const semanas = new Map();       // semana que está sendo vista (0 = atual)
const PASSOS = ['Modelo', 'Disciplinas', 'Horas', 'Blocos', 'Conhecimento', 'Prévia'];

export async function telaPlano(id, extra, atualizar) {
  const x = await dados.carregarConcurso(id);
  if (!x) return el('section', {}, el('p', {}, 'Concurso não encontrado.'), el('a', { href: '#/' }, 'Ver meus concursos'));
  const { concurso, discs, tops, programa, blocos } = x;
  const marca = marcas(discs);
  const nome = d => marca.get(d)?.nome || '?';
  const gravar = async fn => { await fn(); await atualizar(); };

  if (!discs.length) {
    return el('section', {}, cabecalho(concurso, 'Plano de estudo'),
      el('div', { class: 'cartao vazio' }, el('p', {}, 'Importe o edital antes de montar o plano.'),
        el('a', { class: 'botao', href: `#/importar/${id}` }, 'Importar edital')));
  }
  const temPlano = programa && blocos.length;
  if (extra === 'montar' || !temPlano) return assistente();

  const raiz = el('section', {}, cabecalho(concurso, 'Plano de estudo',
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
      concurso_id: id, disciplina_id: discs[0].id, minutos: 60, dia,
      ordem: 1 + Math.max(0, ...blocos.map(b => b.ordem)),
      voltas: dia === null ? Math.min(...blocos.map(b => b.voltas)) : 0
    })), 'mini secundario');
  }

  // ---------- ciclo ----------
  function ciclo() {
    const c = P.estadoCiclo(blocos, programa.ciclos_anteriores);
    const feitos = c.ordenados.filter(b => b.voltas > c.volta).length;
    const porDisc = discs.map(d => ({ d, min: c.ordenados.filter(b => b.disciplina_id === d.id).reduce((s, b) => s + b.minutos, 0) })).filter(y => y.min);
    const marcarFeito = b => b.voltas > c.volta
      ? botao('Desfazer', () => gravar(() => dados.atualizarSe('blocos', b.id, { voltas: b.voltas - 1 }, { voltas: b.voltas })), 'secundario')
      : botao('Marcar feito', async () => {
        if (feitos === c.ordenados.length - 1 && !confirm('Este é o último bloco: o ciclo fecha e não dá para desfazer. Marcar?')) return;
        await gravar(() => dados.atualizarSe('blocos', b.id, { voltas: b.voltas + 1 }, { voltas: b.voltas }));
      }, 'secundario');

    return el('div', { class: 'colunas ciclo' },
      el('div', { class: 'cartao' },
        rosca(c.ordenados.map(b => ({
          valor: b.minutos, cor: marca.get(b.disciplina_id).cor, feito: b.voltas > c.volta, destaque: b.id === c.proximo?.id,
          titulo: `${nome(b.disciplina_id)}, ${b.minutos} min`
        })), [el('strong', {}, `${feitos}/${c.ordenados.length}`), el('span', {}, 'sessões neste ciclo')],
          `Ciclo com ${contar(c.ordenados.length, 'sessão', 'sessões')}, ${feitos} feitas`),
        el('p', { class: 'centralizado' }, el('strong', {}, contar(c.completos, 'ciclo completo', 'ciclos completos'))),
        el('ul', { class: 'legenda' }, porDisc.map(y => el('li', {}, selo(marca.get(y.d.id)), el('span', {}, y.d.nome), el('b', {}, P.duracao(y.min * 60)))))),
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
                estado ? el('span', { class: 'etiqueta ' + (estado === 'feita' ? 'ok' : 'info') }, estado === 'feita' ? 'Feita' : 'Próxima') : null)),
            estado === 'proxima' ? el('a', { class: 'botao', href: `#/estudar/${id}/${b.id}` }, 'Estudar agora') : null);
        })),
        novoBloco(null, 'Adicionar sessão')));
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

    // registros só são buscados para semanas passadas
    let passados = null;
    const dias = el('div', { class: 'semana' });
    const montar = () => dias.replaceChildren(...P.DIAS.map((rotulo, i) => cartaoDia(rotulo, i, P.somarDias(ini, i), desloc, estado, passados)));
    montar();
    if (desloc < 0) dados.registros(id).then(r => { passados = r; montar(); }).catch(e => aviso(e.message, true));

    alvo.append(nav, resumo, avisoSobras,
      desloc === 0 && atrasados.length ? el('div', { class: 'alerta linha-alerta' },
        el('span', {}, contar(atrasados.length, 'bloco atrasado', 'blocos atrasados')),
        botao('Replanejar', async () => {
          const r = P.replanejar(estado, programa.minutos_dias);
          if (r.excesso.length && !confirm('Vai passar das horas do dia:\n' + r.excesso.map(e => `${P.br(e.data)}: +${e.minutos} min`).join('\n') + '\nContinuar?')) return;
          await gravar(() => Promise.all(r.mudancas.map(m => dados.atualizar('blocos', m.id, { adiado_para: m.adiado_para }))));
        })) : '', dias);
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
      else if (desloc > 0 || data > hoje) { situacao = 'Programado'; classe = ''; }
      else if (feitos === doDia.length) { situacao = 'Feito'; classe = 'ok'; }
      else if (data === hoje) { situacao = 'Hoje'; classe = 'info'; }
      else if (data < programa.desde) { situacao = 'Antes do plano'; classe = ''; }
      else { situacao = 'Pendente'; classe = 'ruim'; }
      itens = doDia.map((b, k) => {
        const top = P.topicoDoBloco(b, tops);
        const conteudo = [selo(marca.get(b.disciplina_id)), el('strong', {}, nome(b.disciplina_id)),
          el('span', {}, `${b.minutos} min${b.feito && desloc === 0 ? ', feito' : ''}`),
          el('span', { class: 'corta' }, top ? `${top.codigo} ${limpo(top.titulo)}` : 'Tópicos concluídos')];
        const atributos = { class: 'sessao-dia' + (desloc === 0 && b.feito ? ' feita' : ''), style: `--c:${marca.get(b.disciplina_id).cor};--h:${b.minutos}` };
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
    return el('div', { class: 'dia' + (data === hoje ? ' hoje' : '') },
      el('div', { class: 'dia-topo' }, el('strong', {}, `${rotulo.slice(0, 3)} ${P.br(data).slice(0, 5)}`),
        el('span', { class: 'etiqueta ' + classe }, situacao)),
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
        disc: Object.fromEntries(discs.map(d => [d.id, { usar: d.no_programa, conhecimento: d.conhecimento || 3, peso: d.peso || '', pontos: d.pontos ? Number(d.pontos) : '' }]))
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
          return [el('h2', {}, 'Quanto tempo você tem?'), s.no];
        }
        return [el('h2', {}, 'Quantas horas em cada dia?'), el('div', { class: 'par' }, P.DIAS.map((n, i) => {
          const c = campo(n, { type: 'number', min: 0, max: 14, step: 0.25, inputmode: 'decimal', value: a.dias[i] });
          c.input.addEventListener('input', () => { a.dias[i] = c.input.value; });
          return c.no;
        }))];
      },
      () => {
        const escolha = (rotulo, chave) => {
          const s = el('select', { onchange: () => { a[chave] = Number(s.value); } }, [45, 50, 60, 75, 90].map(v => el('option', { value: v }, `${v} min`)));
          s.value = a[chave];
          return el('label', {}, rotulo, s);
        };
        return [el('h2', {}, 'Quanto dura cada bloco?'), el('div', { class: 'par' }, escolha('Mínimo', 'min'), escolha('Máximo', 'max')),
          el('p', { class: 'nota' }, 'Toda disciplina marcada recebe pelo menos um bloco mínimo por semana. Um mínimo alto tira tempo das disciplinas que valem mais.')];
      },
      () => [el('h2', {}, 'O que você sabe e quanto vale?'),
        el('p', { class: 'nota' }, 'Valor usado na conta: pontos na prova, se todas tiverem; senão o peso, se todas tiverem; senão valor igual para todas.'),
        discs.filter(d => a.disc[d.id].usar).map(d => {
          const o = a.disc[d.id];
          const sabe = el('select', { onchange: () => { o.conhecimento = Number(sabe.value); } },
            [[1, '1, quase nada'], [2, '2, pouco'], [3, '3, médio'], [4, '4, bom'], [5, '5, domino']].map(([v, t]) => el('option', { value: v }, t)));
          sabe.value = o.conhecimento;
          const peso = el('select', { onchange: () => { o.peso = peso.value; } }, ['', 1, 2, 3, 4, 5].map(v => el('option', { value: v }, v === '' ? '?' : String(v))));
          peso.value = o.peso;
          const pontos = el('input', { type: 'number', min: 0.01, step: 0.01, inputmode: 'decimal', value: o.pontos, oninput: () => { o.pontos = pontos.value; } });
          return el('fieldset', {}, el('legend', {}, selo(marca.get(d.id)), d.nome),
            el('div', { class: 'trio' }, el('label', {}, 'Conhecimento', sabe), el('label', {}, 'Peso', peso), el('label', {}, 'Pontos', pontos)));
        })],
      () => {
        let m;
        try { m = montar(); }
        catch (e) { return [el('h2', {}, 'Prévia'), el('p', { class: 'erro-caixa' }, e.message)]; }
        const { r } = m;
        const total = r.blocos.reduce((s, b) => s + b.minutos, 0);
        const porDisc = r.linhas.map(l => {
          const bs = r.blocos.filter(b => b.disciplina_id === l.d.id);
          return { l, n: bs.length, min: bs.reduce((s, b) => s + b.minutos, 0) };
        });
        return [el('h2', {}, 'Prévia da distribuição'),
          el('div', { class: 'previa' },
            rosca(porDisc.map(y => ({ valor: y.min, cor: marca.get(y.l.d.id).cor, titulo: `${y.l.d.nome}, ${P.duracao(y.min * 60)}` })),
              [el('strong', {}, P.duracao(total * 60)), el('span', {}, 'por semana')], 'Distribuição do tempo por disciplina'),
            el('ul', { class: 'legenda' }, porDisc.map(y => el('li', {}, selo(marca.get(y.l.d.id)),
              el('span', {}, y.l.d.nome), el('b', {}, `${P.duracao(y.min * 60)} em ${contar(y.n, 'bloco', 'blocos')}`))))),
          el('details', {}, el('summary', {}, 'Ver a conta'),
            el('p', {}, el('strong', {}, 'Fatia = valor × (6 − conhecimento) ÷ soma de todas')),
            el('p', { class: 'nota' }, `Valor: ${r.escala === 'iguais' ? '1 para todas' : r.escala + ' de cada disciplina'}. Conhecimento: o que você informou. Soma: ${r.soma}. Quem ficaria abaixo de ${a.min} min recebe ${a.min}.`),
            el('ul', {}, r.linhas.map(l => el('li', {}, `${l.d.nome}: ${l.valor} × (6 − ${l.conhecimento}) = ${l.nota}; ${l.nota} ÷ ${r.soma} = ${Math.round(100 * l.nota / r.soma)}%`)))),
          temPlano ? el('p', { class: 'alerta' }, 'Gerar substitui os blocos atuais, inclusive suas edições. Registros de estudo são mantidos.') : null];
      }
    ];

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
          if (a.passo === 3 && a.min > a.max) throw new Error('O mínimo não pode ser maior que o máximo.');
          a.passo++; mostrar(); scrollTo(0, 0);
        }),
        temPlano ? botao('Cancelar', () => { assistentes.delete(id); location.hash = `#/plano/${id}`; }, 'secundario') : null
      ].filter(Boolean));
    }
    mostrar();
    return el('section', {}, cabecalho(concurso, temPlano ? 'Refazer plano' : 'Montar plano'), trilha, corpo, rodape);
  }
}
