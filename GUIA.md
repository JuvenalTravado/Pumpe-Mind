# Guia de instalação

Faça num computador. Tempo estimado: 30 a 60 minutos. Os nomes de menu são dos painéis como os conheço e podem ter mudado.

## A. Supabase

1. Entre em https://supabase.com, crie uma conta e um projeto no plano Free. Escolha a região de São Paulo, se aparecer. Guarde a senha do banco fora do repositório.
2. Abra **SQL Editor**, cole todo o `01-banco.sql` e clique em **Run**. Esperado: "Success".
3. Numa consulta nova, cole todo o `02-teste-acesso.sql` e rode. Esperado: uma linha `PASSOU: 9 verificações de acesso`. Se aparecer `FALHOU` ou outro erro, **pare** e me mande o texto.
4. Em **Authentication → Sign In / Providers**:
   - No provedor **Email**, desligue **Confirm email**. Assim o login não depende de envio de e-mail.
   - Desligue **Allow new users to sign up** (recomendado).
5. Em **Authentication → Users → Add user → Create new user**, crie sua conta e a de cada amigo, marcando **Auto Confirm User**. Use uma senha provisória diferente para cada um e peça para trocarem em **Conta**.
6. Copie a **Project URL** (botão **Connect**) e a **publishable key** (**Settings → API Keys**, começa com `sb_publishable_`). **Nunca** copie a `secret` nem a `service_role`.

Se preferir que os amigos se cadastrem sozinhos: deixe o cadastro ligado no passo 4 e mude `PERMITIR_CADASTRO` para `true`. Nesse caso, qualquer pessoa que ache o endereço cria conta. Ela não vê os seus dados, mas gasta a sua cota.

## B. Arquivos

Abra o `config.js` e troque `[SUPABASE_URL]` e `[CHAVE_PUBLICA]` pelos valores do passo 6, mantendo as aspas.

## C. GitHub Pages

1. Em https://github.com, crie um repositório **público** (por exemplo, `estudos`).
2. **Add file → Upload files** e envie: `index.html`, `estilo.css`, todos os `.js`, os dois `.sql` e este guia. Os arquivos ficam na raiz, sem pastas. Clique em **Commit changes**.
3. **Não envie** o PDF do edital (tem nome e e-mail de outra pessoa) nem o `edital-teste-STTP.txt`.
4. **Settings → Pages → Build and deployment**: Source = **Deploy from a branch**, branch `main`, pasta `/ (root)`. **Save**.
5. Aguarde alguns minutos. O endereço aparece na própria página de Pages.

## D. Como testar (marque sim ou não)

1. Entrar com a sua conta mostra "Nenhum concurso ainda"?
2. Criar dois concursos, um com data e outro sem, funciona?
3. Em **Importar edital**, o PDF preenche o passo 1?
4. **Copiar prompt**, colar em outra IA e trazer a resposta mostra a revisão?
5. Colar o `edital-teste-STTP.txt` no passo 3 mostra **7 disciplinas e 200 tópicos**?
6. Depois de salvar, o celular (mesma conta) mostra o mesmo? (Saia da aba e volte para atualizar.)
7. Editar um tópico no celular e outro no computador mantém as duas mudanças?
8. A conta de um amigo não mostra nada seu?

## E. Atualizar para a etapa 2

Nesta ordem (os arquivos antes do banco dão erro nas telas novas):

1. No Supabase, **SQL Editor**: rode o `03-banco-etapa2.sql`. Esperado: "Success". Se aparecer aviso de operação destrutiva, é por causa dos comandos `drop`/`revoke` de regras de acesso; o script não apaga dados.
2. Numa consulta nova, rode o `04-teste-acesso-etapa2.sql`. Esperado: `PASSOU: etapa 2, 7 verificações de acesso`.
3. No GitHub, **Add file → Upload files**: envie os arquivos do zip da etapa 2 (mesmos nomes substituem os antigos) e faça **Commit changes**.
4. Espere até uns 10 minutos e recarregue o site.

## F. Como testar a etapa 2 (sim ou não)

1. No concurso, aparecem os botões **Estudar**, **Plano** e **Edital**?
2. Em **Plano**, **Ver a conta** mostra a fórmula com os pontos (ex.: 60 para Trânsito)?
3. **Gerar plano** (ciclo, 10 h) cria os blocos? **Subir**, **Descer** e mudar minutos funcionam?
4. Em um bloco, **Estudar → Iniciar**: trocar de app por 2 minutos e voltar mantém o tempo certo?
5. **Terminar e registrar** com 8 acertos, 2 erros e "Concluí este tópico": o **Edital** mostra 80% e o progresso?
6. O bloco estudado aparece como feito e o seguinte fica destacado?
7. O registro feito no celular aparece no computador?
8. No tipo **quadro semanal**, os blocos caem nos dias com horas?

Limites: o cronômetro em andamento fica só no aparelho onde começou; o Pomodoro não avisa com a tela apagada ou em outro app (o tempo continua certo); um bloco nunca tem menos de 45 min.

## G. Atualizar para a interface nova

Não há SQL novo. No GitHub: **Add file → Upload files**, envie os arquivos do zip da interface e faça **Commit changes**. O `config.js` não vai no zip. Depois de alguns minutos, recarregue o site (se parecer misturado, recarregue de novo).

## Esqueci a senha

Não há recuperação por e-mail nesta versão. Quem administra roda no SQL Editor:

```sql
update auth.users
set encrypted_password = extensions.crypt('SENHA-NOVA', extensions.gen_salt('bf'))
where email = 'pessoa@exemplo.com';
```

Atenção: este é um atalho que **não é um procedimento oficial** e que **não testei num Supabase real**. Teste uma vez com uma conta descartável. Não salve essa consulta com a senha.

## Riscos que você está aceitando

- **Sem confirmação de e-mail:** ninguém prova que o e-mail é seu. E-mail digitado errado na criação só se corrige no painel.
- **Sem recuperação de senha por e-mail:** o envio padrão do Supabase só entrega para o time do projeto e tem limite de 2 por hora.
- **Sem backup automático** no plano grátis. Até a etapa 4 (exportar backup), não há cópia.
- **Pausa:** o projeto pausa após 1 semana parado. Reative no painel.
- **Precisa de internet:** não há modo offline.
- **Dois aparelhos no mesmo campo:** vale a última gravação.
- **Você, como administrador, vê os dados de todos** pelo painel. Avise seus amigos.
- **Endereço compartilhado:** outros sites em GitHub Pages da mesma conta dividem a mesma origem no navegador e poderiam ler a sessão de login. Não publique ali páginas com código que você não confia.
- **GitHub Pages** não serve para negócio ou SaaS. Se um dia for cobrar, mude de hospedagem.
