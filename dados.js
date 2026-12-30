// Toda conversa com o Supabase passa por aqui.
// Gravação é sempre por registro e só com os campos alterados, para um aparelho
// não apagar o que o outro fez. No MESMO campo, vale a última gravação.
// E3 (plano grátis: 500 MB, 5 GB de tráfego, sem backup automático, pausa após
// 1 semana parado): por isso só buscamos o concurso aberto.
import { CONFIG } from './config.js';

let sb = null;

export function iniciar() {
  const { SUPABASE_URL: url, CHAVE_PUBLICA: chave } = CONFIG;
  if (url.startsWith('[') || chave.startsWith('[')) throw new Error('Preencha SUPABASE_URL e CHAVE_PUBLICA no arquivo config.js (veja o GUIA).');
  if (chaveSecreta(chave)) throw new Error('PERIGO: config.js contém uma chave SECRETA. Remova, troque a chave no painel do Supabase e use a publishable.');
  if (!window.supabase) throw new Error('A biblioteca do Supabase não carregou. Verifique a internet e recarregue.');
  sb = window.supabase.createClient(url, chave);
  return sb;
}

function chaveSecreta(chave) {
  if (chave.startsWith('sb_secret_')) return true;
  try {
    const meio = chave.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(meio)).role === 'service_role';
  } catch { return false; }
}

const MENSAGENS = [
  [/invalid login credentials/i, 'E-mail ou senha incorretos.'],
  [/email not confirmed/i, 'Conta não confirmada. No painel, desligue "Confirm email" ou confirme o usuário.'],
  [/signups not allowed|signup is disabled/i, 'Cadastro fechado. Peça a quem administra o site para criar sua conta.'],
  [/already registered/i, 'Este e-mail já tem conta.'],
  [/disciplinas_nome_unico/i, 'Já existe disciplina com esse nome neste concurso. Nada foi salvo. Renomeie, ou exclua a antiga antes.'],
  [/topicos_disciplina_id_codigo_key/i, 'Já existe tópico com esse número nesta disciplina.'],
  [/failed to fetch|networkerror|load failed/i, 'Sem conexão com o servidor. Verifique a internet. Se o projeto do Supabase ficou 1 semana parado, reative-o no painel.']
];

function conferir({ data, error }) {
  if (error) {
    const achada = MENSAGENS.find(([re]) => re.test(error.message));
    throw new Error(achada ? achada[1] : error.message);
  }
  return data;
}

// A API devolve no máximo 1000 linhas por pedido; busca em páginas.
async function todas(montar) {
  const tudo = [];
  for (let i = 0; ; i += 1000) {
    const parte = conferir(await montar().range(i, i + 999));
    tudo.push(...parte);
    if (parte.length < 1000) return tudo;
  }
}

export const auth = {
  async sessao() { return conferir(await sb.auth.getSession()).session; },
  aoMudar(fn) { sb.auth.onAuthStateChange((evento, sessao) => setTimeout(() => fn(evento, sessao), 0)); },
  async entrar(email, password) { conferir(await sb.auth.signInWithPassword({ email, password })); },
  async cadastrar(email, password) {
    const d = conferir(await sb.auth.signUp({ email, password }));
    if (!d.session) throw new Error('A conta não abriu sessão. Desligue "Confirm email" no Supabase (veja o GUIA).');
  },
  async trocarSenha(password) { conferir(await sb.auth.updateUser({ password })); },
  async sair() { conferir(await sb.auth.signOut({ scope: 'local' })); }
};

export const concursos = {
  listar: () => todas(() => sb.from('concursos').select('*').order('data_prova', { ascending: true, nullsFirst: false }).order('id')),
  async obter(id) { return conferir(await sb.from('concursos').select('*').eq('id', id).maybeSingle()); }
};

export const disciplinas = {
  listar: c => todas(() => sb.from('disciplinas').select('*').eq('concurso_id', c).order('ordem').order('id'))
};

export const topicos = {
  listar: c => todas(() => sb.from('topicos').select('*').eq('concurso_id', c).order('ordem').order('id'))
};

export async function criar(tabela, linha) {
  return conferir(await sb.from(tabela).insert(linha).select().single());
}

export async function atualizar(tabela, id, campos) {
  const d = conferir(await sb.from(tabela).update(campos).eq('id', id).select('id'));
  if (!d.length) throw new Error('Este item não existe mais (apagado em outro aparelho?). Recarregue.');
}

export async function excluir(tabela, id) {
  conferir(await sb.from(tabela).delete().eq('id', id));
}

export async function importarEdital(concursoId, lista) {
  return conferir(await sb.rpc('importar_edital', { p_concurso: concursoId, p_disciplinas: lista }));
}
