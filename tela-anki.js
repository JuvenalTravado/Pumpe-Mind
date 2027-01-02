// Importar do Anki (.apkg ou .txt) e gerenciar baralhos. #/topico/ID/importar. Nada é gravado antes de confirmar.
import * as dados from './dados.js';
import { lerArquivo, montar, nos } from './anki.js';
import { lerApkg } from './apkg.js';
import { el, botao, tentar, aviso, campo, barra, cabecalho, contar, limpo } from './ui.js';

document.head.append(el('style', {}, `.texto-anki { overflow-wrap: anywhere; overflow-x: auto; }
.texto-anki [style*="--cor-anki"] { color: var(--cor-anki); }
:root[data-tema="escuro"] .texto-anki [style*="--cor-anki"] { color: color-mix(in srgb, var(--cor-anki) 55%, white); }
.texto-anki img { max-width: 100%; height: auto; }
.texto-anki audio { display: block; max-width: 100%; }`));

// O nome da mídia é o SHA-1 do conteúdo: o mesmo nome é sempre o mesmo arquivo, então baixa uma vez só.
const enderecos = new Map();
// Um lado do cartão: importado com formatação ou texto comum. obter(nome) devolve o Blob da mídia.
export function lado(c, qual, obter = nome => dados.midia.baixar(c.baralho_id, nome)) {
  if (!c.html) return el('p', { class: 'texto-livre' }, c[qual]);
  const no = el('div', { class: 'texto-anki' }, nos(c[qual]));
  for (const m of no.querySelectorAll('[data-midia]')) {
    const nome = m.dataset.midia;
    if (!enderecos.has(nome)) enderecos.set(nome, obter(nome).then(blob => URL.createObjectURL(blob)));
    enderecos.get(nome).then(url => { m.src = url; }, () => { enderecos.delete(nome); m.replaceWith('[mídia não carregou]'); });
  }
  return no;
}

const mb = n => `${(n / 1048576).toFixed(1).replace('.', ',')} MB`;
const nomesDeMidia = c => [...(c.frente + c.verso).matchAll(/data-midia="([^"]+)"/g)].map(m => m[1]);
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
  dados.midia.limparSobras().catch(e => console.warn(e));   // arquivos de baralhos apagados junto com tópico ou disciplina

  function desenharLista() {
    lista.replaceChildren(el('h2', {}, `Baralhos (${baralhos.length})`), ...baralhos.map(b => {
      const total = existentes.filter(c => c.baralho_id === b.id).length;
      const nome = campo('Nome', { type: 'text', maxlength: 120, value: b.nome });
      const limite = campo('Cartões novos por dia', { type: 'number', min: 0, max: 999, value: b.novos_por_dia });
      // Conferir a mídia sem revisar: não mexe no agendamento. De 10 em 10, para não baixar tudo.
      const comMidia = existentes.filter(c => c.baralho_id === b.id && nomesDeMidia(c).length);
      const vitrine = el('div', {});
      let mostrados = 0;
      const ver = comMidia.length ? botao(`Ver cartões com imagem ou áudio (${comMidia.length})`, async () => {
        vitrine.append(...comMidia.slice(mostrados, mostrados += 10)
          .map(c => el('div', { class: 'cartao' }, lado(c, 'frente'), el('hr'), lado(c, 'verso'))));
        ver.textContent = `Ver mais (${comMidia.length - mostrados})`;
        ver.hidden = mostrados >= comMidia.length;
      }, 'mini secundario') : null;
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
          }, 'mini perigo')), ver, vitrine);
    }));
  }

  async function mostrarPrevia(lido, nomeArquivo) {
    if (lido.colunas.length < 2) throw new Error('O arquivo precisa ter pelo menos duas colunas (frente e verso).');
    const uso = lido.midia?.size ? await dados.midia.uso() : null;
    const livre = uso ? Math.max(0, Math.min(uso.limite_conta - uso.minha, uso.limite_total - uso.total)) : 0;
    const colunas = lido.colunas.map(c => [c.i, c.nome]);
    const frente = escolha('Coluna da frente', colunas, colunas[0][0]);
    const verso = escolha('Coluna do verso', colunas, colunas[1][0]);
    const inverso = el('input', { type: 'checkbox' });
    const nome = campo('Nome do baralho', { type: 'text', maxlength: 120, value: lido.nomeSugerido || nomeArquivo.replace(/\.[^.]+$/, '') });
    const disc = escolha('Disciplina', discs.map(d => [d.id, d.nome]));
    const topico = escolha('Tópico (opcional)', []);
    const limite = campo('Cartões novos por dia', { type: 'number', min: 0, max: 999, value: 20 });
    const resumo = el('div', {}), progresso = el('div', {});
    let r, enviar = [], arquivos = [], peso = 0;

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
      const cartoes = enviar, midias = arquivos;
      let b = achar();
      if (!b && peso > livre) throw new Error(`Não cabe: a mídia tem ${mb(peso)} e há ${mb(livre)} livres. Nada foi salvo.`);
      if (b) { await dados.atualizar('baralhos', b.id, destino); Object.assign(b, destino); }
      else { b = await dados.criar('baralhos', { concurso_id: id, nome: titulo, ...destino }); baralhos.push(b); }
      const passo = oQue => (feitos, total) => progresso.replaceChildren(barra(feitos, total),
        el('p', { class: 'nota' }, `${oQue}: ${feitos} de ${total}`));
      if (midias.length) {   // a mídia sobe primeiro, para nenhum cartão apontar para arquivo que não existe
        const prontos = [];
        for (const m of midias) prontos.push({ nome: m.nome, blob: await m.ler() });
        await dados.midia.enviar(b.id, prontos, passo('Arquivos'));
      }
      // Sem vence, fsrs nem versao: reimportar não zera o progresso.
      await dados.importarCartoes(cartoes.map(c => ({ concurso_id: id, baralho_id: b.id, topico_id: destino.topico_id,
        origem: c.origem, frente: c.frente, verso: c.verso, html: c.html })), passo('Cartões'));
      existentes = await dados.cartoes.listar(id);
      previa.replaceChildren(el('p', { class: 'cartao' }, `${cartoes.length} cartões importados. `,
        el('a', { href: `#/topico/${id}` }, 'Revisar')));
      arquivo.value = '';
      desenharLista();
    });

    function calcular() {
      r = montar(lido, { frente: Number(frente.input.value), verso: Number(verso.input.value), inverso: inverso.checked });
      const noSite = new Map(existentes.filter(c => c.origem).map(c => [c.origem, c]));
      // Não troca um cartão que já tem imagem ou áudio por outro a que a mídia faltou (.txt depois do .apkg).
      enviar = r.cartoes.filter(c => !(c.faltaMidia && noSite.has(c.origem)
        && nomesDeMidia(noSite.get(c.origem)).length > nomesDeMidia(c).length));
      arquivos = [...new Set(enviar.flatMap(nomesDeMidia))].map(n => r.midia.get(n)).filter(Boolean);
      peso = arquivos.reduce((soma, m) => soma + m.tamanho, 0);
      const n = enviar.length, novos = enviar.filter(c => !noSite.has(c.origem)).length, mantidos = r.cartoes.length - n;
      const porDia = Number(limite.input.value);
      resumo.replaceChildren(
        el('p', {}, el('strong', {}, `${contar(n, 'cartão', 'cartões')}: ${novos} novos e ${n - novos} já existentes (só o texto é atualizado).`)),
        el('p', { class: 'nota' }, porDia > 0 ? `A ${porDia} por dia, os novos entram em ${contar(Math.ceil(novos / porDia), 'dia', 'dias')}.`
          : 'Com limite 0, nenhum cartão novo entra na fila.'),
        mantidos ? el('p', { class: 'nota' }, `${mantidos} já têm mídia no site e ficam como estão.`) : '',
        arquivos.length ? el('p', { class: peso > livre ? 'erro-caixa' : 'nota' },
          `Imagens e áudios: ${contar(arquivos.length, 'arquivo', 'arquivos')}, ${mb(peso)}. Livre para você: ${mb(livre)}.`) : '',
        r.comMidia + r.puladosPorMidia ? el('p', { class: 'erro-caixa' },
          `${lido.midia ? 'Há mídia ausente ou não aceita (SVG, vídeo ou acima de 5 MB)' : 'Imagens e áudios não vêm no .txt'}: `
          + `${r.comMidia} cartões entram sem parte deles e ${r.puladosPorMidia} ficam de fora.`) : '',
        r.repetidos ? el('p', { class: 'nota' }, `${r.repetidos} repetidos no arquivo entram uma vez só.`) : '',
        el('h2', {}, 'Exemplos'),
        ...r.cartoes.slice(0, 5).map(c => {
          const obter = nome => r.midia.get(nome).ler();
          return el('div', { class: 'cartao' }, lado(c, 'frente', obter), el('hr'), lado(c, 'verso', obter));
        }),
        r.erros.length ? el('details', {}, el('summary', {}, `Linhas com erro (${r.erros.length})`),
          el('ul', {}, r.erros.slice(0, 100).map(e => el('li', {}, `${lido.midia ? 'Nota' : 'Linha'} ${e.linha}: ${e.motivo}`))),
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

  const arquivo = el('input', { type: 'file', accept: '.apkg,.colpkg,.txt,.tsv,text/plain' });
  arquivo.addEventListener('change', () => tentar(arquivo, async () => {
    const f = arquivo.files[0];
    previa.replaceChildren(f ? el('p', { class: 'cartao' }, 'Lendo o arquivo...') : '');
    if (!f) return;
    try { await mostrarPrevia(/\.(apkg|colpkg)$/i.test(f.name) ? await lerApkg(f) : await lerArquivo(f), f.name); }
    catch (e) { previa.replaceChildren(); throw e; }
  }));

  desenharLista();
  return el('section', {}, cabecalho(concurso, 'Importar do Anki', el('a', { class: 'botao secundario', href: `#/topico/${id}` }, 'Voltar')),
    discs.length ? el('div', { class: 'cartao' }, el('label', {}, 'Arquivo do Anki: .apkg (com "Incluir mídia") ou .txt', arquivo))
      : el('p', { class: 'cartao' }, 'Importe o edital primeiro: o baralho precisa de uma disciplina.'),
    previa, lista);
}
