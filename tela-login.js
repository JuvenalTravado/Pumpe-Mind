import { CONFIG } from './config.js';
import { auth } from './dados.js';
import { el, botao, campo, tentar, aviso, rascunho } from './ui.js';

export function telaLogin() {
  const email = campo('E-mail', { type: 'email', autocomplete: 'username', required: true });
  const senha = campo('Senha', { type: 'password', autocomplete: 'current-password', required: true, minlength: 8 });
  const enviar = el('button', { type: 'submit' }, 'Entrar');
  const form = el('form', {
    onsubmit: ev => { ev.preventDefault(); tentar(enviar, () => auth.entrar(email.input.value.trim(), senha.input.value)); }
  }, email.no, senha.no, enviar);

  const extra = CONFIG.PERMITIR_CADASTRO
    ? botao('Criar conta com este e-mail e senha', async () => {
        if (!form.reportValidity()) return;
        await auth.cadastrar(email.input.value.trim(), senha.input.value);
      }, 'secundario')
    : el('p', { class: 'nota' }, 'Não tem conta ou esqueceu a senha? Fale com quem administra o site.');

  return el('section', { class: 'estreito' }, el('h1', {}, 'Entrar'), form, extra);
}

export function telaConta(email) {
  const nova = campo('Nova senha (mínimo 8)', { type: 'password', autocomplete: 'new-password', minlength: 8 });
  const de_novo = campo('Repita a nova senha', { type: 'password', autocomplete: 'new-password' });
  return el('section', { class: 'estreito' },
    el('h1', {}, 'Minha conta'), el('p', {}, email), nova.no, de_novo.no,
    botao('Trocar senha', async () => {
      if (nova.input.value.length < 8) throw new Error('A senha precisa de pelo menos 8 caracteres.');
      if (nova.input.value !== de_novo.input.value) throw new Error('As senhas não são iguais.');
      await auth.trocarSenha(nova.input.value);
      nova.input.value = de_novo.input.value = '';
      aviso('Senha trocada.');
    }),
    el('h2', {}, 'Sessão'),
    botao('Sair deste aparelho', async () => {
      rascunho.limparTudo();
      await auth.sair();
    }, 'secundario'));
}
