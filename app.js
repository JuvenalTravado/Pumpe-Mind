// Ponto de entrada: login, navegação por #hash e atualização ao voltar para a aba.
import * as dados from './dados.js';
import { el, aviso, botao, rascunho } from './ui.js';
import { telaLogin, telaConta } from './tela-login.js';
import { telaConcursos } from './tela-concursos.js';
import { telaConcurso } from './tela-concurso.js';
import { telaImportar } from './tela-importar.js';
import { telaPlano } from './tela-plano.js';
import { telaEstudar } from './tela-estudar.js';
import { telaEdital } from './tela-edital.js';

const principal = document.getElementById('principal');
const topo = document.getElementById('topo');
let sessao = null;
let vez = 0;

async function desenhar({ manterPosicao = false } = {}) {
  const minha = ++vez;
  const y = scrollY;
  topo.replaceChildren(el('a', { href: '#/', class: 'marca' }, 'Caderno de estudos'),
    sessao ? el('nav', {}, el('a', { href: '#/conta' }, 'Conta'), botao('Sair', async () => {
      rascunho.limparTudo();
      await dados.auth.sair();
    }, 'mini')) : '');
  try {
    let tela;
    const [, rota, id, extra] = location.hash.split('/');
    const redesenhar = () => desenhar({ manterPosicao: true });
    if (!sessao) tela = telaLogin();
    else if (rota === 'conta') tela = telaConta(sessao.user.email);
    else if (rota === 'concurso' && id) tela = await telaConcurso(id, redesenhar);
    else if (rota === 'plano' && id) tela = await telaPlano(id, redesenhar);
    else if (rota === 'estudar' && id) tela = await telaEstudar(id, extra, sessao.user.id, redesenhar);
    else if (rota === 'edital' && id) tela = await telaEdital(id, redesenhar);
    else if (rota === 'importar' && id) tela = await telaImportar(id, sessao.user.id);
    else tela = await telaConcursos();
    if (minha !== vez) return;               // já pediram outra tela
    principal.replaceChildren(tela);
    scrollTo(0, manterPosicao ? y : 0);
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
    const digitando = document.activeElement?.matches('input, textarea, select');
    const rota = location.hash.split('/')[1] || '';
    if (document.visibilityState === 'visible' && sessao && !digitando && ['', 'concurso', 'plano', 'edital'].includes(rota)) {
      desenhar({ manterPosicao: true });
    }
  });
  addEventListener('offline', () => aviso('Sem internet: nada será salvo até a conexão voltar.', true));
  await desenhar();
}

comecar();
