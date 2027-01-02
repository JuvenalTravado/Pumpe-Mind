// Ponto de entrada: login, menu, tema, cor, botão do cronômetro, navegação por #hash.
import * as dados from './dados.js';
import * as C from './cronometro.js';
import { el, aviso, botao, rascunho, preferencia, icone } from './ui.js';
import { telaLogin, telaConta } from './tela-login.js';
import { telaConcursos } from './tela-concursos.js';
import { telaConcurso } from './tela-concurso.js';
import { telaImportar } from './tela-importar.js';
import { telaPlano } from './tela-plano.js';
import { telaEstudar } from './tela-estudar.js';
import { telaEdital } from './tela-edital.js';
import { telaRevisoes } from './tela-revisoes.js';
import { telaInicio } from './tela-inicio.js';
import { telaTopico } from './tela-topico.js';
import { telaSimulado } from './tela-simulado.js';
import { telaErros } from './tela-erros.js';

const principal = document.getElementById('principal');
const topo = document.getElementById('topo');
let sessao = null;
let vez = 0;

const aplicarTema = t => { document.documentElement.dataset.tema = t; };
// Sem escolha salva neste aparelho, segue o sistema (e acompanha se ele mudar).
const escuroNoSistema = matchMedia('(prefers-color-scheme: dark)');
const temaAtual = () => preferencia.ler('tema', null) || (escuroNoSistema.matches ? 'escuro' : 'claro');
aplicarTema(temaAtual());
escuroNoSistema.addEventListener('change', () => aplicarTema(temaAtual()));
function botaoTema() {
  return el('button', {
    type: 'button', class: 'item tema', title: 'Alternar modo claro e escuro',
    onclick: () => {
      const novo = document.documentElement.dataset.tema === 'claro' ? 'escuro' : 'claro';
      aplicarTema(novo);
      preferencia.gravar('tema', novo);
    }
  }, icone('tema'), el('span', {}, 'Claro / escuro'));
}

// Cor do site, guardada neste aparelho. Combina com o claro/escuro (data-cor + data-tema no <html>).
const CORES = { azul: 'Azul', verde: 'Verde', roxo: 'Roxo', laranja: 'Laranja', sepia: 'Sépia' };
const corAtual = () => {
  const salva = preferencia.ler('cor', null);
  return Object.hasOwn(CORES, salva) ? salva : 'azul';
};
// Logo e ícone da aba acompanham a cor: arquivos logo-COR.png e icone-COR.png, na raiz do site.
const favicon = el('link', { rel: 'icon', type: 'image/png' });
document.head.append(favicon);
const aplicarCor = c => {
  document.documentElement.dataset.cor = c;
  favicon.href = `icone-${c}.png`;
  for (const img of document.querySelectorAll('img.logo')) img.src = `logo-${c}.png`;
};
// Proporção fixa (640 × 201): a logo encolhe na tela estreita sem distorcer.
const logo = (largura, estilo = '') => el('img', {
  class: 'logo', src: `logo-${document.documentElement.dataset.cor}.png`, alt: 'PumpeMind',
  width: largura, height: Math.round(largura * 201 / 640), style: 'display:block;max-width:100%;height:auto;' + estilo
});
aplicarCor(corAtual());
function seletorCor() {
  const lista = el('select', {}, Object.entries(CORES).map(([valor, nome]) => el('option', { value: valor }, nome)));
  lista.value = corAtual();
  lista.addEventListener('change', () => {
    aplicarCor(lista.value);
    preferencia.gravar('cor', lista.value);
  });
  return el('label', { class: 'escolha-cor' }, 'Cor do site ', lista);
}

// Botão flutuante do cronômetro, presente em todas as telas.
const flutuante = el('a', { id: 'flutuante', hidden: true });
document.body.append(flutuante);
const ultimo = () => (sessao ? preferencia.ler('ultimo:' + sessao.user.id, '') : '');
function atualizarFlutuante() {
  flutuante.hidden = !sessao;
  if (!sessao) return;
  const c = C.ler(sessao.user.id);
  const alvo = c?.concurso || ultimo();
  flutuante.href = alvo ? `#/estudar/${alvo}` : '#/';
  const texto = c ? C.relogio(C.leitura(c).mostrar) : '';
  flutuante.className = c ? (c.desde ? 'ativo' : 'pausado') : '';
  flutuante.setAttribute('aria-label', c ? `Cronômetro ${c.desde ? 'rodando' : 'pausado'}: ${texto}` : 'Abrir cronômetro');
  flutuante.replaceChildren(icone('relogio'), texto);
}
setInterval(atualizarFlutuante, 1000);

function menu(rota) {
  if (!sessao) { topo.replaceChildren(el('span', {}), botaoTema()); return; }   // a logo fica no formulário de login
  const c = ultimo();
  const item = (nome, ic, hash, rotas, soLargo) => el('a', {
    href: hash, class: 'item' + (soLargo ? ' so-largo' : ''), 'aria-current': rotas.includes(rota) ? 'page' : null
  }, icone(ic), el('span', {}, nome));
  const noConcurso = r => `#/${r}/${c}`;
  topo.replaceChildren(
    el('a', { href: c ? noConcurso('inicio') : '#/', class: 'marca' }, logo(150)),
    el('nav', { id: 'menu', 'aria-label': 'Principal' },
      // Sem concurso escolhido, só entra no menu o que leva a algum lugar.
      c ? [
        el('p', { class: 'grupo' }, 'Estudo'),
        item('Início', 'inicio', noConcurso('inicio'), ['inicio']),
        item('Estudar', 'estudar', noConcurso('estudar'), ['estudar']),
        item('Plano', 'plano', noConcurso('plano'), ['plano']),
        item('Edital', 'edital', noConcurso('edital'), ['edital']),
        item('Revisões', 'revisoes', noConcurso('revisoes'), ['revisoes']),
        item('Cartões', 'concurso', noConcurso('topico'), ['topico']),
        item('Simulado', 'lista', noConcurso('simulado'), ['simulado']),
        item('Caderno de erros', 'concurso', noConcurso('erros'), ['erros'], true)   // no celular: Início e Simulado
      ] : null,
      el('p', { class: 'grupo' }, 'Concurso'),
      c ? [
        item('Disciplinas', 'concurso', noConcurso('concurso'), ['concurso'], true),   // no celular: toque no nome do concurso
        item('Importar edital', 'importar', noConcurso('importar'), ['importar'], true)
      ] : null,
      item('Meus concursos', 'lista', '#/', [''], !!c),
      el('p', { class: 'grupo' }, 'Geral'),
      item('Conta', 'conta', '#/conta', ['conta'])),
    el('div', { class: 'rodape' }, botaoTema(),
      botao([icone('sair'), el('span', {}, 'Sair')], async () => {
        rascunho.limparTudo();
        await dados.auth.sair();
      }, 'item so-largo')));
}

async function desenhar({ manterPosicao = false } = {}) {
  const minha = ++vez;
  const y = scrollY;
  // Ao abrir o site (endereço sem #), vai para o Início do último concurso. "#/" continua sendo Meus concursos.
  if (sessao && !location.hash && ultimo()) history.replaceState(null, '', `#/inicio/${ultimo()}`);
  const [, rota = '', id, extra] = location.hash.split('/');
  if (sessao && id && ['inicio', 'concurso', 'plano', 'estudar', 'edital', 'revisoes', 'importar', 'topico', 'simulado', 'erros'].includes(rota)) preferencia.gravar('ultimo:' + sessao.user.id, id);
  menu(rota);
  atualizarFlutuante();
  try {
    let tela;
    const redesenhar = () => desenhar({ manterPosicao: true });
    if (!sessao) {
      tela = telaLogin();
      tela.prepend(logo(300, 'margin:0 auto 16px'));
    }
    else if (rota === 'inicio' && id) tela = await telaInicio(id, sessao.user.id, redesenhar);
    else if (rota === 'conta') {
      tela = telaConta(sessao.user.email);
      tela.append(seletorCor());
    }
    else if (rota === 'concurso' && id) tela = await telaConcurso(id, redesenhar);
    else if (rota === 'plano' && id) tela = await telaPlano(id, extra, redesenhar);
    else if (rota === 'estudar' && id) tela = await telaEstudar(id, extra, sessao.user.id, redesenhar);
    else if (rota === 'edital' && id) tela = await telaEdital(id, redesenhar);
    else if (rota === 'revisoes' && id) tela = await telaRevisoes(id, redesenhar);
    else if (rota === 'topico' && id) tela = await telaTopico(id, extra);
    else if (rota === 'simulado' && id) tela = await telaSimulado(id, sessao.user.id, redesenhar);
    else if (rota === 'erros' && id) tela = await telaErros(id, extra);
    else if (rota === 'importar' && id) tela = await telaImportar(id, sessao.user.id);
    else tela = await telaConcursos();
    if (minha !== vez) return;               // já pediram outra tela
    principal.replaceChildren(tela);
    scrollTo(0, manterPosicao ? y : 0);
    atualizarFlutuante();
  } catch (e) {
    console.error(e);
    if (minha !== vez) return;
    principal.replaceChildren(el('p', { class: 'erro-caixa' }, e.message),
      botao('Tentar de novo', () => desenhar()));
  }
}

async function comecar() {
  try {
    dados.iniciar();
    sessao = await dados.auth.sessao();
  } catch (e) {
    principal.replaceChildren(el('p', { class: 'erro-caixa' }, e.message));
    return;
  }
  dados.auth.aoMudar((evento, nova) => {
    const antes = sessao?.user.id;
    sessao = nova;
    if (antes !== nova?.user.id) desenhar();
  });
  addEventListener('hashchange', () => desenhar());

  // Sincronização: ao voltar para a aba, busca de novo (menos no meio de uma digitação).
  document.addEventListener('visibilitychange', () => {
    const ocupado = document.activeElement?.matches('input, textarea, select') || document.querySelector('dialog[open]');
    const rota = location.hash.split('/')[1] || '';
    if (document.visibilityState === 'visible' && sessao && !ocupado && ['', 'inicio', 'concurso', 'plano', 'edital', 'revisoes'].includes(rota)) {
      desenhar({ manterPosicao: true });
    }
  });
  addEventListener('offline', () => aviso('Sem internet: nada será salvo até a conexão voltar.', true));
  await desenhar();
}

comecar();
