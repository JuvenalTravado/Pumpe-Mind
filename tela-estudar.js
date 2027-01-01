// R4: próximo estudo em destaque, fila, estudados hoje, cronômetro e registro.
import * as dados from './dados.js';
import * as P from './plano.js';
import * as C from './cronometro.js';
import { el, botao, campo, aviso, cabecalho, marcas, selo, limpo, contar, preferencia } from './ui.js';

const CATEGORIAS = { teoria: 'Teoria', revisao: 'Revisão', questoes: 'Questões' };
const MODOS = { progressivo: 'Progressivo', regressivo: 'Regressivo', pomodoro: 'Pomodoro' };

export async function telaEstudar(id, extra, userId, atualizar) {
  const x = await dados.carregarConcurso(id);
  let crono = C.ler(userId);
  // Cronômetro de concurso apagado ou sem disciplinas não tem como ser salvo: precisa dar para descartar.
  const descartar = () => el('div', { class: 'botoes' }, botao('Descartar o cronômetro', async () => {
    if (!confirm('Descartar este tempo sem salvar?')) return;
    C.gravar(userId, null);
    await atualizar();
  }, 'secundario'));
  const preso = () => (crono?.concurso === id ? descartar() : null);
  if (!x) return el('section', {}, el('p', {}, 'Concurso não encontrado.'), el('a', { href: '#/' }, 'Ver meus concursos'), preso());
  const { concurso, discs, tops, blocos, programa } = x;
  const [registros, revisoes] = await Promise.all([dados.registros(id), dados.revisoes.listar(id)]);
  const marca = marcas(discs);
  if (!discs.length) {
    return el('section', {}, cabecalho(concurso, 'Estudar'),
      el('div', { class: 'cartao vazio' }, el('p', {}, 'Importe o edital para começar a estudar.'),
        el('a', { class: 'botao', href: `#/importar/${id}` }, 'Importar edital')), preso());
  }

  if (crono && crono.concurso !== id) {
    return el('section', {}, cabecalho(concurso, 'Estudar'),
      el('div', { class: 'cartao vazio' }, el('p', {}, 'Há um cronômetro aberto em outro concurso.'),
        el('a', { class: 'botao', href: `#/estudar/${crono.concurso}` }, 'Ir até ele'), descartar()));
  }

  const nomeTopico = t => (t ? `${t.codigo} ${limpo(t.titulo)}` : 'Sem tópico específico');

  // --- fila de estudo ---
  function fila() {
    if (!programa || !blocos.length) return [];
    if (programa.tipo === 'ciclo') {
      const c = P.estadoCiclo(blocos, programa.ciclos_anteriores);
      return c.ordenados.filter(b => b.voltas === c.volta).map((b, i) => ({ ...b, quando: i === 0 ? 'Próxima sessão' : 'Depois' }));
    }
    const hoje = P.hoje();
    const est = P.estadoSemana(blocos, programa.desde).filter(b => !b.feito);
    return [
      ...est.filter(b => b.data === hoje).map(b => ({ ...b, quando: 'Hoje' })),
      ...est.filter(b => b.atrasado).map(b => ({ ...b, quando: 'Atrasado' })),
      ...est.filter(b => b.data > hoje).map(b => ({ ...b, quando: P.DIAS[P.diaDaSemana(b.data)] }))
    ];
  }
  const lista = fila();
  const porTopico = extra?.startsWith('t-') ? tops.find(t => t.id === extra.slice(2)) : null;
  const pedido = !porTopico && extra ? blocos.find(b => b.id === extra) : null;

  // --- revisão pedida pela tela Revisões: r- (cronômetro) ou m- (manual) ---
  const rev = /^[rm]-/.test(extra || '') ? revisoes.find(v => v.id === extra.slice(2) && !v.feito_registro_id) : null;
  const origem = rev ? registros.find(r => r.id === rev.registro_id) : null;
  const revCrono = origem && extra.startsWith('r-') ? rev : null;
  const revManual = origem && extra.startsWith('m-') ? rev : null;
  const mesmoAssunto = (o, disc, top) => o.disciplina_id === disc && (o.topico_id || null) === (top || null);
  if (revCrono && crono && crono.revisao !== revCrono.id) aviso('Termine ou descarte o cronômetro atual antes de revisar.', true);

  function iniciar(o) {
    crono = C.iniciar({
      concurso: id, revisao: o.revisao || null, bloco: o.bloco || null, disciplina: o.disciplina, topico: o.topico || '',
      categoria: o.categoria || 'teoria', modo: o.modo, minutos: o.minutos || 60,
      foco: o.foco || 25, pausa: o.pausa || 5, data: P.hoje(), rid: crypto.randomUUID()
    });
    C.gravar(userId, crono);
    preferencia.gravar('modo', o.modo);
    rodando();
    scrollTo(0, 0);
  }

  // --- escolha de disciplina, tópico e categoria ---
  function seletores(inicial) {
    const disc = el('select', {}, discs.map(d => el('option', { value: d.id }, d.nome)));
    const top = el('select', {});
    const preencher = () => top.replaceChildren(el('option', { value: '' }, 'Sem tópico específico'),
      ...tops.filter(t => t.disciplina_id === disc.value).sort((a, b) => a.ordem - b.ordem)
        .map(t => el('option', { value: t.id }, `${P.concluido(t, tops) ? '✓ ' : ''}${nomeTopico(t).slice(0, 90)}`)));
    disc.value = inicial.disciplina || discs[0].id;
    preencher();
    top.value = inicial.topico || '';
    disc.addEventListener('change', () => { preencher(); top.dispatchEvent(new Event('change')); });
    const cat = el('select', {}, Object.entries(CATEGORIAS).map(([v, n]) => el('option', { value: v }, n)));
    cat.value = inicial.categoria || 'teoria';
    return { disc, top, cat, no: [el('label', {}, 'Disciplina', disc), el('label', {}, 'Tópico', top), el('label', {}, 'Categoria', cat)] };
  }

  // --- desfaz só o que este registro marcou, e só se continuar como ele deixou ---
  const marcou = r => !!(r.bloco_id || r.topicos_marcados?.length);
  const livre = b => programa?.tipo !== 'ciclo' || b.voltas === Math.min(...blocos.map(y => y.voltas));
  async function desfazer(r) {
    const meus = tops.filter(t => r.topicos_marcados?.includes(t.id) && t.concluido_em === r.data);
    if (meus.length) {
      await dados.concluirTopicos(meus.map(t => t.id), null);
      meus.forEach(t => { t.concluido_em = null; });
    }
    const b = blocos.find(y => y.id === r.bloco_id);
    if (!b) return;
    if (r.bloco_volta !== null) {
      if (b.voltas !== r.bloco_volta + 1) return;
      await dados.atualizarSe('blocos', b.id, { voltas: r.bloco_volta }, { voltas: b.voltas });
      b.voltas = r.bloco_volta;
    } else if (b.feito_na === r.data) {
      await dados.atualizar('blocos', b.id, { feito_na: null });
      b.feito_na = null;
    }
  }

  // --- registro (cronômetro, manual e edição) ---
  function formulario(inicial, aoSalvar, antigo) {
    const s = seletores(inicial);
    const bloco = blocos.find(b => b.id === inicial.bloco);
    const data = campo('Data', { type: 'date', value: inicial.data || P.hoje(), max: P.hoje() });
    const minutos = campo('Minutos', { type: 'number', min: 0, max: 1440, step: 1, inputmode: 'numeric', value: inicial.minutosFeitos ?? '' });
    let gravado = antigo;   // o que já está no banco: é desfeito antes de regravar
    const paginas = campo('Páginas', { type: 'number', min: 0, step: 1, inputmode: 'numeric', value: inicial.paginas || '' });
    const acertos = campo('Acertos', { type: 'number', min: 0, step: 1, inputmode: 'numeric', value: inicial.acertos || '' });
    const erros = campo('Erros', { type: 'number', min: 0, step: 1, inputmode: 'numeric', value: inicial.erros || '' });
    const concluiu = el('input', { type: 'checkbox', class: 'marca-caixa' });
    const rotuloConcluiu = el('span', {});
    const ajustarRotulo = () => {
      const t = tops.find(y => y.id === s.top.value);
      const n = t ? P.descendentes(t.id, tops).length : 0;
      rotuloConcluiu.textContent = n ? `Concluí este tópico e ${contar(n, 'subtópico', 'subtópicos')}` : 'Concluí este tópico';
    };
    s.top.addEventListener('change', ajustarRotulo);
    ajustarRotulo();
    concluiu.checked = !!antigo?.topicos_marcados?.length;
    s.top.addEventListener('change', () => { concluiu.checked = false; });
    // No ciclo, um bloco já feito nesta volta não conta de novo.
    const podeMarcar = !!bloco && (!!antigo || livre(bloco));
    const feito = el('input', { type: 'checkbox', class: 'marca-caixa' });
    feito.checked = podeMarcar && (!!antigo || inicial.minutosFeitos >= bloco.minutos * 0.8);
    const rotuloFeito = el('label', { class: 'marcar' }, feito, 'Dar o bloco do plano como feito');
    const ajustarFeito = () => { rotuloFeito.hidden = s.disc.value !== bloco?.disciplina_id; };
    s.disc.addEventListener('change', ajustarFeito);
    ajustarFeito();
    const minhas = antigo ? revisoes.filter(v => v.registro_id === antigo.id && !v.feito_registro_id && !v.ignorada_em) : [];
    const programar = el('input', { type: 'checkbox', class: 'marca-caixa' });
    const prazos = campo('Revisar depois de (dias)', { type: 'text', inputmode: 'text',
      value: (minhas.length ? minhas.map(v => v.dias).sort((a, b) => a - b) : P.REVISAO.prazos).join(', ') });
    programar.checked = antigo ? !!minhas.length : s.cat.value === 'teoria' && !inicial.revisao;
    prazos.no.hidden = !programar.checked;
    let escolheu = !!antigo || !!inicial.revisao;   // depois disso a categoria não mexe mais na caixa
    programar.addEventListener('change', () => { escolheu = true; prazos.no.hidden = !programar.checked; });
    s.cat.addEventListener('change', () => {
      if (escolheu) return;
      programar.checked = s.cat.value === 'teoria';
      prazos.no.hidden = !programar.checked;
    });
    const revisao = revisoes.find(v => v.id === inicial.revisao);
    const rid = inicial.rid || crypto.randomUUID();   // o mesmo id evita registro duplicado ao repetir
    const inteiro = c => {
      const v = Number(c.input.value || 0);
      if (!Number.isInteger(v) || v < 0) throw new Error('Use números inteiros, sem negativos.');
      return v;
    };
    return el('div', {}, s.no, data.no,
      el('div', { class: 'par' }, minutos.no, paginas.no, acertos.no, erros.no),
      el('label', { class: 'marcar' }, concluiu, rotuloConcluiu),
      podeMarcar ? rotuloFeito : null,
      el('label', { class: 'marcar' }, programar, 'Programar revisões'),
      prazos.no,
      revisao ? el('p', { class: 'nota' }, `Ao salvar, a revisão de ${contar(revisao.dias, 'dia', 'dias')} será concluída.`) : null,
      botao(antigo ? 'Salvar alterações' : 'Salvar registro', async () => {
        const reg = {
          id: rid, concurso_id: id, disciplina_id: s.disc.value, topico_id: s.top.value || null,
          data: data.input.value || P.hoje(), categoria: s.cat.value, segundos: inteiro(minutos) * 60,
          paginas: inteiro(paginas), acertos: inteiro(acertos), erros: inteiro(erros)
        };
        if (!reg.segundos && !reg.paginas && !reg.acertos && !reg.erros) throw new Error('Informe minutos, páginas ou questões.');
        if (concluiu.checked && !reg.topico_id) throw new Error('Escolha o tópico para marcar como concluído.');
        const dias = programar.checked ? P.lerPrazos(prazos.input.value) : [];   // valida antes de gravar
        if (gravado) await desfazer(gravado);
        const t = concluiu.checked ? tops.find(y => y.id === reg.topico_id) : null;
        const pendentes = t ? P.folhasDe(t, tops).filter(f => !f.concluido_em) : [];
        const marcarBloco = podeMarcar && feito.checked && reg.disciplina_id === bloco.disciplina_id && livre(bloco);
        reg.topicos_marcados = pendentes.map(f => f.id);
        reg.bloco_id = marcarBloco ? bloco.id : null;
        reg.bloco_volta = marcarBloco && programa?.tipo === 'ciclo' ? bloco.voltas : null;
        await dados.criarOuAtualizar('registros', reg);
        gravado = reg;
        aoSalvar?.();   // o registro já está salvo: o cronômetro pode ser liberado
        if (pendentes.length) {
          await dados.concluirTopicos(reg.topicos_marcados, reg.data);
          pendentes.forEach(f => { f.concluido_em = reg.data; });
        }
        if (marcarBloco) {
          if (reg.bloco_volta !== null) {
            await dados.atualizarSe('blocos', bloco.id, { voltas: bloco.voltas + 1 }, { voltas: bloco.voltas });
            bloco.voltas += 1;
          } else {
            await dados.atualizar('blocos', bloco.id, { feito_na: reg.data });
            bloco.feito_na = reg.data;
          }
        }
        if (antigo || dias.length) await dados.programarRevisoes(id, reg.id, dias);
        let pendente = false;
        if (inicial.revisao) {
          const o = registros.find(r => r.id === revisao?.registro_id);
          if (o && mesmoAssunto(o, reg.disciplina_id, reg.topico_id)) await dados.concluirRevisao(revisao.id, reg.id);
          else pendente = true;
        }
        document.querySelector('dialog[open]')?.close();   // senão o aviso some junto com a janela
        aviso(pendente ? 'Registro salvo. A revisão continua pendente: disciplina ou tópico diferente.' : 'Registro salvo.', pendente);
        location.hash = `#/estudar/${id}`;
        await atualizar();
      }));
  }

  // --- cartão do próximo estudo ---
  const area = el('div', {});
  function parado() {
    const bloco = porTopico || revCrono ? null : pedido || lista[0] || null;
    const topico = revCrono ? tops.find(t => t.id === origem.topico_id) : porTopico || (bloco ? P.topicoDoBloco(bloco, tops) : null);
    const discId = (revCrono && origem.disciplina_id) || porTopico?.disciplina_id || bloco?.disciplina_id || discs[0].id;
    const semPlano = !bloco && !porTopico && !revCrono;

    const s = seletores({ disciplina: discId, topico: topico?.id, categoria: revCrono ? 'revisao' : 'teoria' });
    const minutos = campo('Minutos', { type: 'number', min: 1, max: 600, value: bloco?.minutos || 60 });
    const foco = campo('Foco (min)', { type: 'number', min: 1, max: 120, value: 25 });
    const pausa = campo('Pausa (min)', { type: 'number', min: 1, max: 60, value: 5 });
    let modo = preferencia.ler('modo', 'progressivo');
    const mostrarTempos = () => {
      minutos.no.hidden = modo !== 'regressivo';
      foco.no.hidden = pausa.no.hidden = modo !== 'pomodoro';
    };
    mostrarTempos();
    // Sobre o fundo escuro do destaque, os rótulos herdam o branco.
    [minutos, foco, pausa].forEach(c => { c.no.style.color = 'inherit'; });
    const tempos = el('div', { class: 'par' }, minutos.no, foco.no, pausa.no);
    const chaves = el('div', { class: 'segmentos', role: 'group', 'aria-label': 'Tipo de cronômetro' },
      Object.entries(MODOS).map(([v, n]) => el('button', {
        type: 'button', 'aria-pressed': String(v === modo),
        onclick: ev => {
          modo = v;
          mostrarTempos();
          chaves.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === ev.currentTarget)));
        }
      }, n)));
    const comecar = () => {
      if (![minutos, foco, pausa].every(c => Number(c.input.value) >= 1)) throw new Error('Os tempos precisam ser de 1 minuto ou mais.');
      iniciar({
        revisao: revCrono && mesmoAssunto(origem, s.disc.value, s.top.value) ? revCrono.id : null,
        bloco: bloco && s.disc.value === bloco.disciplina_id ? bloco.id : null, disciplina: s.disc.value, topico: s.top.value,
        categoria: s.cat.value, modo, minutos: Number(minutos.input.value), foco: Number(foco.input.value), pausa: Number(pausa.input.value)
      });
    };
    const m = marca.get(discId);

    area.replaceChildren(el('div', { class: 'destaque' },
      el('p', { class: 'quando' }, revCrono ? 'Revisão' : porTopico ? 'Tópico escolhido' : semPlano ? (programa && blocos.length ? 'Plano em dia' : 'Sem plano ainda') : bloco.quando || 'Bloco escolhido'),
      semPlano
        ? el('h2', {}, programa && blocos.length ? 'Nada pendente. Estude o que quiser.' : 'Estudo livre')
        : [el('h2', {}, selo(m), m.nome), el('p', { class: 'topico' }, nomeTopico(topico)),
          bloco ? el('p', { class: 'tempo' }, `${bloco.minutos} min`) : null],
      chaves,
      botao('Iniciar', comecar, 'grande'),
      tempos,
      el('details', { open: semPlano }, el('summary', {}, 'Trocar disciplina ou tópico'), s.no),
      !programa || !blocos.length ? el('p', {}, el('a', { href: `#/plano/${id}` }, 'Montar o plano de estudo')) : null));
  }

  function rodando() {
    const visor = el('div', { class: 'visor', role: 'timer' });
    const fase = el('p', { class: 'quando' });
    let anterior = null, timer = null;
    const desenhar = () => {
      const l = C.leitura(crono);
      visor.textContent = C.relogio(l.mostrar);
      fase.textContent = (!crono.desde ? 'Pausado. ' : '') +
        (crono.modo === 'pomodoro' ? `${l.fase === 'foco' ? 'Foco' : 'Pausa'}, Pomodoro ${l.pomodoro}. ` : l.fase === 'fim' ? 'Tempo esgotado. ' : '') +
        `Estudo contado: ${P.duracao(l.estudado)}.`;
      if (anterior && anterior !== l.fase) navigator.vibrate?.([300, 150, 300]);
      anterior = l.fase;
    };
    const tique = () => {
      if (!visor.isConnected) return clearInterval(timer);   // saiu da tela
      desenhar();
    };
    const pausa = botao(crono.desde ? 'Pausar' : 'Continuar', () => {
      crono = crono.desde ? C.pausar(crono) : C.retomar(crono);
      C.gravar(userId, crono);
      pausa.textContent = crono.desde ? 'Pausar' : 'Continuar';
      desenhar();
    }, 'secundario');
    const m = marca.get(crono.disciplina);
    area.replaceChildren(el('div', { class: 'destaque' },
      el('h2', {}, selo(m), m?.nome || ''),
      el('p', { class: 'topico' }, nomeTopico(tops.find(t => t.id === crono.topico))),
      visor, fase, el('div', { class: 'botoes' }, pausa,
        botao('Terminar e registrar', () => {
          crono = C.pausar(crono);
          C.gravar(userId, crono);
          clearInterval(timer);
          terminando();
        }, 'grande'),
        botao('Descartar', () => {
          if (!confirm('Descartar este tempo sem salvar?')) return;
          C.gravar(userId, null); crono = null; clearInterval(timer); parado();
        }, 'secundario'))));
    desenhar();
    timer = setInterval(tique, 500);
  }

  function terminando() {
    const l = C.leitura(crono);
    area.replaceChildren(el('div', { class: 'cartao' },
      el('h2', {}, 'Registrar estudo'),
      el('p', { class: 'nota' }, 'Confira os minutos antes de salvar.'),
      formulario({ ...crono, minutosFeitos: Math.max(1, Math.round(l.estudado / 60)) }, () => C.gravar(userId, null)),
      botao('Voltar ao cronômetro', () => rodando(), 'secundario')));
  }

  if (crono) rodando(); else parado();

  // --- fila, estudados hoje, manual e histórico ---
  const emDestaque = crono?.bloco || (porTopico || revCrono ? null : pedido?.id || lista[0]?.id);
  const proximos = lista.filter(b => b.id !== emDestaque).slice(0, 5);
  const deHoje = registros.filter(r => r.data === P.hoje());

  const linhaRegistro = r => {
    const t = tops.find(y => y.id === r.topico_id);
    return el('li', { class: 'linha-item' }, selo(marca.get(r.disciplina_id)),
      el('div', {}, el('strong', {}, marca.get(r.disciplina_id)?.nome),
        el('span', {}, `${t ? nomeTopico(t).slice(0, 80) + '. ' : ''}${CATEGORIAS[r.categoria]}, ${P.duracao(r.segundos)}` +
          (r.paginas ? `, ${r.paginas} pág.` : '') + (r.acertos + r.erros ? `, ${r.acertos} certas e ${r.erros} erradas` : '') +
          (r.data === P.hoje() ? '' : ` (${P.br(r.data)})`))),
      botao('Editar', () => editar(r), 'mini'),
      botao('Excluir', async () => {
        const ligado = revisoes.some(v => v.registro_id === r.id || v.feito_registro_id === r.id);
        if (ligado && !confirm('Este registro tem revisões ligadas: elas serão apagadas ou reabertas. Continuar?')) return;
        if (!confirm(marcou(r) ? 'Excluir este registro e desfazer o que ele marcou?'
          : 'Excluir este registro? Ele não tem marcação ligada: bloco e tópico ficam como estão.')) return;
        await desfazer(r);
        await dados.excluir('registros', r.id);
        await atualizar();
      }, 'mini perigo'));
  };

  function editar(r) {
    const janela = el('dialog', { class: 'folha' }, el('h2', {}, 'Editar registro'),
      formulario({
        disciplina: r.disciplina_id, topico: r.topico_id, categoria: r.categoria, data: r.data, bloco: r.bloco_id,
        rid: r.id, minutosFeitos: Math.round(r.segundos / 60), paginas: r.paginas, acertos: r.acertos, erros: r.erros
      }, null, r),
      botao('Cancelar', () => janela.close(), 'secundario'));
    janela.addEventListener('close', () => janela.remove());
    pagina.append(janela);
    janela.showModal();
  }

  const manual = el('details', { class: 'cartao' }, el('summary', {}, 'Registrar estudo manualmente'));
  manual.addEventListener('toggle', () => {
    if (manual.open && manual.children.length === 1) manual.append(formulario({}));
  });
  if (revManual) {
    manual.open = true;
    manual.append(formulario({ disciplina: origem.disciplina_id, topico: origem.topico_id, categoria: 'revisao', revisao: revManual.id }));
  }
  const antigos = registros.filter(r => r.data !== P.hoje()).slice(0, 30);

  const pagina = el('section', {}, cabecalho(concurso, 'Estudar'), revManual ? manual : null, area,
    el('div', { class: 'colunas' },
      el('div', { class: 'cartao' }, el('h2', {}, 'Próximos'), el('p', { class: 'nota' }, el('a', { href: `#/plano/${id}` }, 'Ver plano completo')),
        proximos.length ? el('ul', { class: 'itens' }, proximos.map(b => el('li', { class: 'linha-item' },
          selo(marca.get(b.disciplina_id)),
          el('div', {}, el('strong', {}, marca.get(b.disciplina_id)?.nome),
            el('span', {}, `${b.quando}, ${b.minutos} min. ${nomeTopico(P.topicoDoBloco(b, tops)).slice(0, 70)}`)),
          botao('Iniciar', () => {
            if (crono) throw new Error('Termine ou descarte o cronômetro atual.');
            iniciar({
              bloco: b.id, disciplina: b.disciplina_id, topico: P.topicoDoBloco(b, tops)?.id,
              modo: preferencia.ler('modo', 'progressivo'), minutos: b.minutos
            });
          }, 'mini'))))
          : el('p', { class: 'nota' }, 'Nada mais na fila.')),
      el('div', { class: 'cartao' }, el('h2', {}, `Estudados hoje: ${P.duracao(P.resumo(deHoje).segundos)}`),
        deHoje.length ? el('ul', { class: 'itens' }, deHoje.map(linhaRegistro)) : el('p', { class: 'nota' }, 'Nada registrado hoje.'))),
    revManual ? null : manual,
    antigos.length ? el('details', { class: 'cartao' }, el('summary', {}, 'Dias anteriores'),
      el('ul', { class: 'itens' }, antigos.map(linhaRegistro))) : null);
  return pagina;
}
