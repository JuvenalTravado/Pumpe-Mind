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
  [/could not find.*(programas|blocos|registros|conhecimento|no_programa|concluido_em|salvar_programa)|(programas|blocos|registros|conhecimento|no_programa|concluido_em).*does not exist/i, 'Falta atualizar o banco: rode o 03-banco-etapa2.sql no SQL Editor.'],
  [/could not find.*materiais|materiais.*does not exist/i, 'Falta atualizar o banco: rode o 06-banco-materiais.sql no SQL Editor.'],
  [/materiais_url_check/i, 'Link inválido. Use um endereço completo, sem espaços, começando com http:// ou https://.'],
  [/materiais_titulo_check/i, 'Título do link longo demais (máximo de 200 caracteres).'],
  [/row-level security.*materiais/i, 'Este tópico não existe mais (apagado em outro aparelho?). Recarregue.'],
  [/could not find.*revisoes|revisoes.*does not exist/i, 'Falta atualizar o banco: rode o 07-banco-revisoes.sql no SQL Editor.'],
  [/revisoes_dias_check/i, 'Prazo de revisão inválido: use de 1 a 365 dias.'],
  [/revisoes_feito_registro_id_key/i, 'Este registro já concluiu outra revisão.'],
  [/row-level security.*revisoes/i, 'O estudo desta revisão não existe mais (apagado em outro aparelho?). Recarregue.'],
  [/could not find.*(baralho|origem|'html'|iniciado_em|midia_uso)|(baralhos|baralho_id|origem|iniciado_em|midia_uso).*does not exist|bucket not found/i, 'Falta atualizar o banco: rode o 12-banco-anki.sql no SQL Editor.'],
  [/baralhos_nome_check/i, 'Dê um nome ao baralho (até 120 caracteres).'],
  [/"baralhos_nome"/i, 'Já existe um baralho com esse nome neste concurso.'],
  [/baralhos_novos_por_dia_check/i, 'O limite de cartões novos por dia vai de 0 a 999.'],
  [/row-level security.*baralhos/i, 'A disciplina ou o tópico deste baralho não existe mais. Recarregue.'],
  [/could not find.*(resumos|cartoes)|(resumos|cartoes).*does not exist/i, 'Falta atualizar o banco: rode o 09-banco-cartoes.sql no SQL Editor.'],
  [/resumos_texto_check/i, 'Resumo longo demais (máximo de 50.000 caracteres).'],
  [/resumos_topico_id_key/i, 'O resumo deste tópico já foi criado em outro aparelho. Copie o seu texto e recarregue.'],
  [/cartoes_(frente|verso)_check/i, 'Preencha a frente (até 2.000 caracteres) e o verso (até 5.000).'],
  [/row-level security.*(resumos|cartoes)/i, 'O tópico ou o baralho não existe mais (apagado em outro aparelho?). Recarregue.'],
  [/could not find.*(questoes|simulados|finalizar_simulado)|(questoes|simulados|finalizar_simulado).*does not exist/i, 'Falta atualizar o banco: rode o 10-banco-simulados.sql no SQL Editor.'],
  [/questoes_enunciado_check/i, 'Preencha o enunciado (até 5.000 caracteres).'],
  [/questoes_alternativas_check/i, 'Use de 2 a 5 alternativas, nenhuma vazia.'],
  [/questoes_comentario_check/i, 'Comentário longo demais (máximo de 5.000 caracteres).'],
  [/"questoes_check"/i, 'O gabarito precisa ser uma das alternativas.'],
  [/simulados_itens_check/i, 'O simulado precisa ter de 1 a 200 questões.'],
  [/row-level security.*questoes/i, 'Este tópico não existe mais (apagado em outro aparelho?). Recarregue.'],
  [/row-level security.*simulados|simulados_concurso_id_user_id_fkey/i, 'Este concurso não existe mais (apagado em outro aparelho?). Recarregue.'],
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

// Links de material. Para adicionar e remover, use criar e excluir.
export const materiais = {
  listar: c => todas(() => sb.from('materiais').select('*').eq('concurso_id', c).order('criado_em').order('id'))
};

// Revisões programadas. Para ignorar ou restaurar, use atualizar com ignorada_em.
export const revisoes = {
  listar: c => todas(() => sb.from('revisoes').select('*').eq('concurso_id', c).order('criado_em').order('id'))
};

// Resumo (um por tópico) e flashcards. Para gravar, use criar, atualizar, atualizarSe e excluir.
export const resumos = {
  async obter(topicoId) { return conferir(await sb.from('resumos').select('*').eq('topico_id', topicoId).maybeSingle()); }
};
export const cartoes = {
  listar: c => todas(() => sb.from('cartoes').select('*').eq('concurso_id', c).order('vence').order('id'))
};

// Baralhos importados do Anki. Para criar e editar (nome, novos_por_dia), use criar e atualizar.
export const baralhos = {
  listar: c => todas(() => sb.from('baralhos').select('*').eq('concurso_id', c).order('criado_em').order('id')),
  // Apaga a mídia primeiro: se falhar, o baralho continua na lista para tentar de novo. Os cartões saem junto.
  async excluir(id) {
    await midia.apagar(id);
    await excluir('baralhos', id);
  }
};

// Grava em lotes. Quem já existe (mesma origem no concurso) só tem o texto atualizado: vence, fsrs e
// versao não podem vir nas linhas. Todas as linhas precisam ter as mesmas chaves.
// Se cair no meio, repetir a importação completa o que faltou, sem duplicar.
export async function importarCartoes(linhas, progresso, lote = 200) {
  for (let i = 0; i < linhas.length; i += lote) {
    conferir(await sb.from('cartoes').upsert(linhas.slice(i, i + lote), { onConflict: 'concurso_id,origem' }));
    progresso?.(Math.min(i + lote, linhas.length), linhas.length);
  }
}

// --- imagens e áudios: pasta privada {usuário}/{baralho}/{arquivo} ---
const BALDE = 'anki-midia';
const balde = () => sb.storage.from(BALDE);
const minhaPasta = async () => (await auth.sessao()).user.id;
const mb = n => (n < 1048576 ? `${Math.ceil(n / 1024)} KB` : `${(n / 1048576).toFixed(1).replace('.', ',')} MB`);

async function listarPasta(caminho) {
  const tudo = [];
  for (let i = 0; ; i += 1000) {
    const parte = conferir(await balde().list(caminho, { limit: 1000, offset: i, sortBy: { column: 'name', order: 'asc' } }));
    tudo.push(...parte);
    if (parte.length < 1000) return tudo;
  }
}

export const midia = {
  // { minha, total, limite_conta, limite_total }, em bytes.
  async uso() { return conferir(await sb.rpc('midia_uso'))[0]; },

  // arquivos: [{ nome, blob }], com blob.type preenchido. Pula o que já foi enviado.
  async enviar(baralhoId, arquivos, progresso) {
    const pasta = `${await minhaPasta()}/${baralhoId}`;
    const ja = new Set((await listarPasta(pasta)).map(f => f.name));
    const faltam = arquivos.filter(a => !ja.has(a.nome));
    const novos = faltam.reduce((n, a) => n + a.blob.size, 0);
    const u = await midia.uso();
    const livre = Math.max(0, Math.min(u.limite_conta - u.minha, u.limite_total - u.total));
    if (novos > livre) throw new Error(`Não cabe: a mídia tem ${mb(novos)} e há ${mb(livre)} livres. Nada foi enviado.`);
    let feitos = arquivos.length - faltam.length;
    for (const a of faltam) {
      const { error } = await balde().upload(`${pasta}/${a.nome}`, a.blob, { contentType: a.blob.type });
      if (error && !/already exists|duplicate/i.test(error.message)) {
        if (/row-level security/i.test(error.message)) throw new Error('Limite de espaço para mídia atingido.');
        if (/maximum allowed size/i.test(error.message)) throw new Error(`"${a.nome}" passa de 5 MB.`);
        if (/mime type/i.test(error.message)) throw new Error(`Tipo de arquivo não aceito: "${a.nome}".`);
        conferir({ error });
      }
      progresso?.(++feitos, arquivos.length);
    }
  },

  async baixar(baralhoId, nome) {
    return conferir(await balde().download(`${await minhaPasta()}/${baralhoId}/${nome}`));
  },

  async apagar(baralhoId) {
    const pasta = `${await minhaPasta()}/${baralhoId}`;
    const caminhos = (await listarPasta(pasta)).map(f => `${pasta}/${f.name}`);
    for (let i = 0; i < caminhos.length; i += 1000) conferir(await balde().remove(caminhos.slice(i, i + 1000)));
  },

  // Excluir tópico, disciplina ou concurso apaga o baralho no banco, mas não os arquivos. Isto apaga as sobras.
  async limparSobras() {
    const pastas = await listarPasta(await minhaPasta());
    if (!pastas.length) return;
    const vivos = new Set((await todas(() => sb.from('baralhos').select('id').order('id'))).map(b => b.id));
    for (const p of pastas) if (!vivos.has(p.name)) await midia.apagar(p.name);
  }
};

// Banco de questões. Para gravar, use criarOuAtualizar (aceita uma lista, tudo ou nada), atualizar e excluir.
export const questoes = {
  listar: c => todas(() => sb.from('questoes').select('*').eq('concurso_id', c).order('criado_em').order('id'))
};

// Simulados: só os 20 mais recentes, porque cada um carrega a cópia das questões (ver E3).
// Para montar, use criar. Excluir também apaga os registros que a correção lançou.
export const simulados = {
  async listar(c) {
    return conferir(await sb.from('simulados').select('*').eq('concurso_id', c)
      .order('criado_em', { ascending: false }).order('id').limit(20));
  },
  // Todos os finalizados, do mais antigo ao mais novo: base dos filtros acertei/errei.
  historico: c => todas(() => sb.from('simulados').select('itens,finalizado_em').eq('concurso_id', c)
    .not('finalizado_em', 'is', null).order('finalizado_em').order('id'))
};

// Corrige no banco e lança nas estatísticas uma única vez. respostas: número da alternativa ou null.
// Se outro aparelho já finalizou, devolve o resultado salvo (as respostas enviadas agora são ignoradas).
export async function finalizarSimulado(id, respostas, data, segundos) {
  return conferir(await sb.rpc('finalizar_simulado',
    { p_simulado: id, p_respostas: respostas, p_data: data, p_segundos: Math.round(segundos) }));
}

// Deixa as revisões pendentes de um estudo iguais à lista de prazos (lista vazia remove as pendentes).
// Concluídas e ignoradas ficam. Repetir o envio não duplica.
export async function programarRevisoes(concursoId, registroId, prazos) {
  if (prazos.length) {
    conferir(await sb.from('revisoes').upsert(
      prazos.map(dias => ({ concurso_id: concursoId, registro_id: registroId, dias })),
      { onConflict: 'registro_id,dias', ignoreDuplicates: true }));
  }
  let q = sb.from('revisoes').delete().eq('registro_id', registroId)
    .is('feito_registro_id', null).is('ignorada_em', null);
  if (prazos.length) q = q.not('dias', 'in', `(${prazos.join(',')})`);
  conferir(await q);
}

// Dá baixa na revisão. Não troca a baixa que outro aparelho já deu.
export async function concluirRevisao(id, registroId) {
  const d = conferir(await sb.from('revisoes').update({ feito_registro_id: registroId, ignorada_em: null })
    .eq('id', id).or(`feito_registro_id.is.null,feito_registro_id.eq.${registroId}`).select('id'));
  if (!d.length) throw new Error('O estudo foi salvo, mas esta revisão já foi concluída ou excluída em outro aparelho.');
}

export async function criar(tabela, linha) {
  return conferir(await sb.from(tabela).insert(linha).select().single());
}

export async function atualizar(tabela, id, campos) {
  const d = conferir(await sb.from(tabela).update(campos).eq('id', id).select('id'));
  if (!d.length) throw new Error('Este item não existe mais (apagado em outro aparelho?). Recarregue.');
}

// Marca ou desmarca vários tópicos de uma vez (cada um continua sendo um registro).
export async function concluirTopicos(ids, data) {
  conferir(await sb.from('topicos').update({ concluido_em: data }).in('id', ids));
}

export async function excluir(tabela, id) {
  conferir(await sb.from(tabela).delete().eq('id', id));
}

// Grava só se o registro ainda estiver como a tela viu (dois aparelhos não contam em dobro).
export async function atualizarSe(tabela, id, campos, condicao) {
  let q = sb.from(tabela).update(campos).eq('id', id);
  for (const [k, v] of Object.entries(condicao)) q = q.eq(k, v);
  if (!conferir(await q.select('id')).length) throw new Error('Isto já mudou em outro aparelho. Recarregue a tela.');
}

// O id é criado no aparelho: repetir o envio depois de uma falha atualiza, não duplica.
export async function criarOuAtualizar(tabela, linha) {
  conferir(await sb.from(tabela).upsert(linha));
}

export const registros = c => todas(() => sb.from('registros').select('*').eq('concurso_id', c)
  .order('data', { ascending: false }).order('criado_em', { ascending: false }).order('id'));

export async function carregarConcurso(id) {
  const concurso = await concursos.obter(id);
  if (!concurso) return null;
  const [discs, tops, programas, blocos] = await Promise.all([
    disciplinas.listar(id), topicos.listar(id),
    todas(() => sb.from('programas').select('*').eq('concurso_id', id).order('id')),
    todas(() => sb.from('blocos').select('*').eq('concurso_id', id).order('ordem').order('id'))
  ]);
  return { concurso, discs, tops, programa: programas[0] || null, blocos };
}

export async function salvarPrograma(concursoId, programa, blocos) {
  conferir(await sb.rpc('salvar_programa', { p_concurso: concursoId, p_programa: programa, p_blocos: blocos }));
}

export async function importarEdital(concursoId, lista) {
  return conferir(await sb.rpc('importar_edital', { p_concurso: concursoId, p_disciplinas: lista }));
}
