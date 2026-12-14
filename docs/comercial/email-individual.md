# E-mail individual no Comercial

A tela inicial mostra o atalho **Meu e-mail** quando há uma caixa conectada. Quem tem acesso a Orçamentos abre `/comercial/email`. Os demais usam `/meu-email` sem acesso a clientes, orçamentos ou CRM. O WhatsApp Web abre em outra aba por ação do usuário. O complemento antigo de abas fixas não é necessário para este fluxo.

## Como avaliar a prévia

Abra `Previa-Comercial.html` no Chrome e clique em **Abrir caixa** no aviso de e-mails não lidos. A conta de Ana é fictícia e a página não precisa de servidor. O botão **Simular envio** só modifica a caixa de exemplo. Use arquivos e textos de teste. Se o navegador permitir o IndexedDB, as mensagens, os rascunhos e as preferências continuam nele quando a página é recarregada. As ações de agenda e CRM usam dados de demonstração. O WhatsApp Web e os links externos só abrem por iniciativa do usuário.

1. Abra **Medidas da fachada**, da Marina Costa, e veja o anexo. Em **Ações comerciais**, consulte o cliente e o histórico. Abra **Enviar orçamento em PDF**, selecione o orçamento nº 8421 e anexe o resumo ao rascunho. A prévia do PDF fica no próprio editor.
2. Em **Configurações → Minha assinatura**, ajuste dados, foto e logomarca. Confira as versões para mensagem nova, resposta e encaminhamento. Na aba **Modelos**, edite os nove textos iniciais ou crie outro.
3. Em **Novo e-mail**, escolha um modelo, inclua Cc e Cco e arraste um PDF. Espere a indicação **Rascunho salvo**, minimize e retome em **Rascunhos**. Confira o arquivo em **Revisar envio** e faça uma simulação.
4. Abra **Spam** e use **Não é spam**. Em **Configurações → Filtros e regras**, confira a exceção. Experimente criar uma pasta e restaurar uma mensagem da Lixeira.

## Comportamento da caixa

- Na tela inicial, o contador consulta a Entrada em modo de leitura a cada dois minutos e no retorno à página. Mostra a quantidade de não lidos e destaca a chegada de um novo identificador na visita atual. O servidor devolve apenas a contagem e a chave mais recente, sem assunto, remetente ou texto. Quando não há não lidos, fica só o atalho. Nenhum alerta é mostrado para conta indisponível.
- A sessão do Painel identifica cada pessoa. A consulta é renovada a cada dois minutos com a lista visível e ociosa. Fechar o navegador interrompe a atualização pelo Painel. A caixa permanece no provedor. Cada consulta abre a própria conexão.
- As pastas mostram 20 itens por página. A busca cruza remetente, destinatário e assunto com datas, leitura e presença de anexos. A busca IMAP limita o trabalho a 24 pastas, até 400 candidatos por pasta e uma janela de 25 segundos entre lotes. O painel indica se os resultados forem parciais. Mensagens com o mesmo contato e assunto são agrupadas na página, com exceção de rascunhos, Spam e Lixeira.
- **Aguardando retorno** usa marcações individuais e procura os identificadores salvos, inclusive antigos. **Orçamentos pendentes** e **Clientes sem resposta** são estimativas sobre as 20 mensagens mais recentes da Entrada. Confirme a negociação na ficha do cliente.
- Ao consultar a Entrada, regras exatas de remetente têm prioridade. Favoritos, retornos e mensagens devolvidas manualmente ficam protegidos. A triagem por assunto ou domínio preserva contatos da carteira, respostas e termos comerciais. A classificação automática reconhece sinais de publicidade e notificações. A pasta Spam respeita o provedor e os bloqueios do vendedor. Se a carteira falhar, a triagem é pausada. Não há exclusão automática de e-mails na triagem.
- A leitura usa texto simples, sem carregar imagens remotas. O editor aceita texto formatado, imagens, modelos e links existentes do Google Drive. Inserir o link não transfere arquivos nem concede acesso. As ações de cliente dependem da carteira autorizada. O resumo em PDF parte de orçamento existente. Novos orçamentos continuam no Mubisys.
- A assinatura entra na revisão final. O salvamento do rascunho aguarda uma pausa de 750 ms na edição. A nova cópia deve ser confirmada pelo IMAP antes da remoção da revisão anterior criada pelo painel. Antes de sair, confira o estado do salvamento.
- O limite atual é de cinco anexos, com 4 MiB somados. São aceitos PDF, TXT, CSV, JPEG, PNG, WebP, DOCX, XLSX e PPTX. O limite de leitura da mensagem MIME é de 7 MiB. Use o webmail oficial para itens fora desses limites.
- O envio requer revisão e confirmação. Se o servidor não confirmar o envio, consulte Enviados antes de repetir. Se o SMTP aceitar a mensagem e a cópia em Enviados falhar, a interface avisa e não dispara de novo. Em caso de aceitação parcial, confira os endereços recusados antes de qualquer nova tentativa.

## Operação privada

A função `painel-email` valida a assinatura do crachá do Painel, a vigência e a revogação. A identificação da caixa parte de uma consulta feita no servidor à visão `painel_email_vinculos_ativos`, restrita ao serviço. O ID da conta, a ficha, o login e o eventual código de vendedor devem coincidir com o cadastro ativo. Um vínculo não concede nenhuma permissão sobre outros módulos. Cada caixa tem um identificador próprio. O remetente pertence sempre à própria sessão. A consulta de outra caixa depende da autorização de Direção descrita abaixo.

A tabela `painel_email_vinculos` guarda os endereços individuais aprovados com origem e vínculo exclusivo. Pode haver um cadastro sem conexão. Vincule apenas o endereço confirmado da pessoa. Não associe contas coletivas por semelhança de nomes e não substitua um endereço conflitante. Não grave dados reais em migrações, no repositório ou na interface pública.

As credenciais IMAP e SMTP ficam em [Edge Function Secrets](https://supabase.com/docs/guides/functions/secrets). Para determinar o nome da configuração, use o prefixo `PAINEL_EMAIL_` seguido de `credencial_id` sem hífens, em maiúsculas. Aplique a migração de referências antes de atualizar a função. Cada cadastro novo recebe uma referência exclusiva. Se a empresa já usa uma senha comum, o administrador pode associar explicitamente a mesma referência às caixas confirmadas. O servidor consulta somente a referência indicada. Endereço, titular, preferências e permissões continuam individuais. Para separar as senhas, crie uma referência nova por pessoa e provisione a senha individual no servidor antes de alterar a referência. Não substitua nem apague uma configuração ainda usada por outras contas. O painel não aceita senhas de correio pelo navegador. A ausência da credencial retorna ativação pendente. A configuração é acessível às funções do projeto, então restrinja a administração desse ambiente. Não compartilhe credenciais em mensagens, relatórios, código ou logs.

As conexões usam [os servidores de e-mail da Locaweb](https://www.locaweb.com.br/ajuda/wiki/configuracao-de-outlook-email-locaweb/) com TLS em IMAP 993 e SMTP 465. Antes de ativar a equipe, valide a conexão de uma conta piloto diretamente pela função. Um teste somente por um aplicativo externo não valida a integração. Em caso de revogação, desabilite o vínculo e preserve os dados de correio. Remova a credencial do servidor quando não houver outra caixa dependente. Para mudança de titular, use outro identificador de vínculo e nova credencial.

## Preferências e Silk

A migração `20261214163611_email_preferencias_comercial.sql` cria uma tabela por usuário e vendedor, com versão para detectar edições simultâneas. A coluna histórica `vendedor` usa a chave do vínculo de caixa na função atual, inclusive para outros setores. Contém preferências, modelos, regras, assinatura, chaves de pendências e origens de mensagens. A função autorizada usa o serviço para leitura, inclusão e atualização. A migração foi exercitada em banco efêmero de teste.

O Silk da prévia usa regras locais de texto. Para integrar um serviço aprovado, a função reconhece `SILK_EMAIL_URL`, `SILK_EMAIL_TOKEN` e `SILK_EMAIL_MODELO`. A URL deve apontar ao endpoint HTTPS completo compatível com Chat Completions. A ação exige confirmação para compartilhar até 12 mil caracteres do texto selecionado para análise. Esse texto pode conter dados de clientes. Anexos, contatos e histórico não são incluídos automaticamente. O vendedor revisa e aplica a sugestão.

## Escolher caixa

Na área de e-mail, o titular autorizado usa **Escolher caixa**, pesquisa pelo nome ou endereço e seleciona a conta. **Minha caixa** volta à caixa pessoal. Para consultar a equipe durante a escrita, minimize o rascunho e aguarde o salvamento. A escolha só dura enquanto a tela estiver aberta. O aviso do Início continua sendo o da própria conta.

A consulta permite listar pastas, pesquisar, ler mensagens e baixar anexos. Preserva a situação de leitura da equipe. A triagem automática, a edição de rascunhos, o envio, a alteração de configurações e as ferramentas de CRM e IA ficam desativados na caixa consultada. As verificações de leitura são executadas no servidor e no transporte.

### Operação da consulta

1. Aplique `email_consulta_direcao` depois de `email_referencia_credencial`. A autorização começa vazia. Somente um vínculo pode estar autorizado por vez. O login precisa também de sessão assinada de direção, vigente e sem revogação. Permissões amplas de módulos não substituem essa autorização.
2. Após aprovação, publique a função, confira o código servido e cadastre em `painel_email_direcao.vinculo_id` apenas o vínculo individual ativo do diretor confirmado. A visão privada revalida os dois vínculos a cada consulta. A lista enviada ao navegador contém somente identificador da caixa, nome, endereço e indicador de caixa própria. O histórico privado em `painel_email_consultas` guarda identificadores do leitor e da caixa, operação solicitada e data, sem conteúdo das mensagens.
3. Para suspender a consulta, retire somente o registro de autorização de `painel_email_direcao`. A próxima requisição delegada é negada. As caixas individuais e seus históricos permanecem intactos. Antes de reverter a função, retire a permissão e reverta a tela.
4. Confira as regras com `node --test tests/email-vinculos.test.mjs`, os testes Deno e `tests/browser/email-direcao.mjs` no servidor local em modo review. O perfil `comercial-direcao` da revisão e suas caixas usam dados fictícios.

## Verificação antes da publicação

1. Com autorização, valide as migrações de preferências e vínculos individuais e implante primeiro a função em ambiente de teste com o mapa de importações de `painel-email/deno.json` e seu `deno.lock`. Use a configuração de gateway das demais funções que validam o crachá próprio do Painel. A validação na função é obrigatória. Verifique se a execução do provedor permite os pacotes Node, a resolução do host e as conexões TLS necessárias.
2. Confira que a função rejeita sessões inválidas e logins sem vínculo. Vincule uma caixa piloto em ambiente privado. Valide pastas, leitura, movimentação com MOVE ou UIDPLUS, revisão de rascunho com UIDPLUS, destinatários, cópia em Enviados e integridade de anexos recebidos. Verifique se o servidor informa o novo identificador ao mover mensagens para a restauração e o acompanhamento. Alterações de leitura e envios reais precisam de autorização para o teste. Não use mensagem de cliente.
3. Somente após a validação do servidor e autorização de publicação, atualize a interface. Verifique a rota publicada com uma conta autorizada e uma conta sem acesso. Desative o vínculo se houver problema, preserve a caixa no serviço original e reverta a interface antes de retirar a função.
4. A prévia gerada em modo de revisão usa perfil e mensagens fictícias. Nenhum teste de demonstração substitui o teste do provedor.

## Testes locais

- Rode a suíte do Painel, a suíte de acessos, o lint e o build.
- Para a tela inicial e o acesso fora de Vendas, teste `tests/browser/aviso-email-inicio.mjs` e `tests/browser/meu-email.mjs` com os perfis fictícios da revisão local.
- Com a revisão local ativa, execute `tests/browser/central-comercial.mjs`, `tests/browser/atendimento-comercial.mjs` e `tests/browser/email-v2.mjs` com o mesmo ambiente Playwright. Os dois últimos aceitam o caminho absoluto da prévia por `EMAIL_PREVIA_LOCAL`.
- Rode `node --test src/components/comercial/editorEmail.test.mjs tests/email-preferencias.test.mjs tests/email-vinculos.test.mjs tests/documentos-home.test.mjs` para o editor e o banco de teste.
- Na raiz, use `--config supabase/functions/painel-email/deno.json --frozen --node-modules-dir=none` nas verificações Deno. Confira a função com Deno e rode os testes do adaptador com o lock de `supabase/functions/painel-email/deno.lock`. O teste `tests/email-comercial-servidor.mjs` usa um processo descartável com ambiente vazio, cache de dependências, autorização de ambiente e de nome do host, sem acesso à rede. Assinatura de teste, revogação simulada e RPC local não usam conta da empresa.
