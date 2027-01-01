// Som para estudar: player montado no body, então não reinicia ao trocar de tela.
import { el, aviso, preferencia } from './ui.js';
import { FAIXAS, endereco } from './faixas.js';

// --- último som usado neste aparelho ---
let salvo = {};
try { salvo = JSON.parse(preferencia.ler('som', '{}')) || {}; } catch {}
let faixa = FAIXAS.find(f => f.id === salvo.id) || FAIXAS[0];
let parte = faixa.partes[salvo.parte] ? salvo.parte : 0;
let volume = salvo.volume >= 0 && salvo.volume <= 1 ? salvo.volume : 1;
const repetir = { ...salvo.repetir };   // escolha por faixa
const repete = () => faixa.partes.length === 1 || (repetir[faixa.id] ?? faixa.repetirUma);
const salvar = () => preferencia.gravar('som', JSON.stringify({ id: faixa.id, parte, repetir, volume }));

// --- áudio ---
const audio = new Audio();
audio.preload = 'none';   // nada é baixado antes de tocar
audio.volume = volume;
// No iPhone o volume é só pelos botões do aparelho: a escrita é ignorada.
const podeVolume = (() => { const t = new Audio(); t.volume = 0.5; return t.volume === 0.5; })();
const ms = navigator.mediaSession;

function tocar() {
  if (!audio.getAttribute('src') || audio.error) audio.src = endereco(faixa, parte);
  audio.loop = repete();
  audio.play().catch(e => { if (e.name === 'NotAllowedError') aviso('O navegador bloqueou o som. Toque em "Tocar".', true); });
  salvar();
}

function escolher(novaFaixa, i, comSom = !audio.paused) {
  faixa = novaFaixa;
  parte = (i + faixa.partes.length) % faixa.partes.length;
  audio.src = endereco(faixa, parte);
  audio.loop = repete();
  if (comSom) tocar(); else salvar();
  pintar();
}

// --- "Estudar com som": usa o botão da própria tela Estudar, que já sabe o bloco e o modo ---
let espera = null;
function estudarComSom() {
  if (audio.paused) tocar();   // precisa ser dentro do toque
  abrir(false);
  const f = document.getElementById('flutuante');
  const destino = f?.getAttribute('href');
  if (!destino || destino === '#/') {
    location.hash = '#/';
    return aviso('Som ligado. Abra um concurso para iniciar o cronômetro.');
  }
  const estado = f.className;   // '', 'ativo' ou 'pausado'
  if (!location.hash.startsWith(destino)) location.hash = destino;
  clearInterval(espera);
  if (estado === 'ativo') return;
  const rotulo = estado === 'pausado' ? 'Continuar' : 'Iniciar';
  let tentativas = 0;
  espera = setInterval(() => {
    const tela = document.getElementById('principal');
    const b = location.hash.startsWith(destino) && tela.querySelector('h1')?.textContent === 'Estudar'
      && [...tela.querySelectorAll('.destaque button')].find(x => x.textContent === rotulo);
    if (b) b.click();
    else if (++tentativas < 40) return;   // até 10 s para a tela carregar
    else aviso('Som ligado, mas o cronômetro não iniciou. Inicie pela tela Estudar.', true);
    clearInterval(espera);
  }, 250);
}

// --- tela do player ---
const botao = (rotulo, fn, classe = 'secundario', extra = {}) =>
  el('button', { type: 'button', class: classe, onclick: fn, ...extra }, rotulo);

const sons = FAIXAS.map(f => {
  const varias = FAIXAS.filter(x => x.categoria === f.categoria).length > 1;
  return botao(varias ? f.nome : f.categoria, () => {
    if (f !== faixa) return escolher(f, 0, true);
    tocar();
  }, 'secundario', { 'data-id': f.id });
});
const seletor = el('select', { onchange: () => escolher(faixa, Number(seletor.value), true) });
const caixa = el('input', {
  type: 'checkbox', class: 'marca-caixa',
  onchange: () => { repetir[faixa.id] = caixa.checked; audio.loop = repete(); salvar(); }
});
const partes = el('div', { class: 'som-partes' },
  el('label', {}, 'Parte', seletor),
  el('div', { class: 'som-setas' },
    botao('Anterior', () => escolher(faixa, parte - 1)), botao('Próxima', () => escolher(faixa, parte + 1))),
  el('label', { class: 'marcar' }, caixa, 'Repetir só esta parte'));
const controleVolume = podeVolume ? el('label', {}, 'Volume', el('input', {
  type: 'range', min: 0, max: 1, step: 0.05, value: volume,
  oninput: ev => { volume = audio.volume = Number(ev.target.value); salvar(); }
})) : null;

const painel = el('div', { id: 'som-painel', class: 'som-painel', role: 'region', 'aria-label': 'Som para estudar', hidden: true },
  el('div', { class: 'som-lista', role: 'group', 'aria-label': 'Sons' }, sons), partes, controleVolume);
const estudar = botao('Estudar com som', estudarComSom, 'som-estudar');
const alternar = botao('Tocar', () => (audio.paused ? tocar() : audio.pause()), 'som-tocar');
const abridor = botao('Sons', () => abrir(painel.hidden), 'secundario som-abrir',
  { 'aria-expanded': 'false', 'aria-controls': 'som-painel' });

function abrir(sim) {
  painel.hidden = !sim;
  abridor.setAttribute('aria-expanded', String(sim));
}

function pintar() {
  const n = faixa.partes.length;
  alternar.textContent = audio.paused ? 'Tocar' : 'Pausar';
  alternar.setAttribute('aria-label', `${alternar.textContent} ${faixa.nome}`);
  sons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.id === faixa.id)));
  if (seletor.dataset.faixa !== faixa.id) {
    seletor.replaceChildren(...faixa.partes.map((_, i) => el('option', { value: i }, `${i + 1} de ${n}`)));
    seletor.dataset.faixa = faixa.id;
  }
  seletor.value = String(parte);
  caixa.checked = repete();
  partes.hidden = n === 1;
  if (ms && audio.getAttribute('src')) {
    ms.metadata = new MediaMetadata({ title: n > 1 ? `${faixa.nome}, parte ${parte + 1}` : faixa.nome, artist: 'Caderno de estudos' });
    ms.playbackState = audio.paused ? 'paused' : 'playing';
  }
}

// "Estudar com som" só aparece com login e com o cronômetro parado ou pausado.
function sincronizar() {
  const f = document.getElementById('flutuante');
  estudar.hidden = !f || f.hidden || f.className === 'ativo';
}

audio.addEventListener('play', pintar);
audio.addEventListener('pause', pintar);
audio.addEventListener('ended', () => escolher(faixa, parte + 1, true));   // não dispara com repetição ligada
audio.addEventListener('error', () => aviso(`Não foi possível carregar o som (${faixa.nome}). Confira a internet.`, true));
if (ms) {
  const acoes = {
    play: tocar, pause: () => audio.pause(), stop: () => audio.pause(),
    previoustrack: () => escolher(faixa, parte - 1), nexttrack: () => escolher(faixa, parte + 1)
  };
  for (const [acao, fn] of Object.entries(acoes)) { try { ms.setActionHandler(acao, fn); } catch {} }
}
document.addEventListener('keydown', ev => { if (ev.key === 'Escape') abrir(false); });

document.body.append(el('div', { id: 'som' }, painel, el('div', { class: 'som-barra' }, estudar, alternar, abridor)));
pintar();
sincronizar();
setInterval(sincronizar, 1000);
