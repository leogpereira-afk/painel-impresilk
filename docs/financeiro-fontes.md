# Financeiro do Painel • mapa de acesso e de dados

A prévia local usa registros fictícios. O caminho de produção consulta as fontes do grupo por uma função do Painel, sem repetir a coleta do Mubisys. A publicação do código não concede acesso por si só. As permissões são nominais. Esta versão não faz lançamentos, baixas, pagamentos, cobranças, protestos nem transmissões fiscais.

## Quem pode consultar

A conta titular da Direção tem acesso completo às consultas, conferências e documentos do módulo. O servidor confirma a identidade da conta no cadastro central e no crachá assinado do Painel. A conta precisa estar ativa, vigente e com papel ativo no Painel.

Para a equipe, o servidor exige conta pessoal ativa, com prazo válido e senha definitiva. Confere a assinatura e o vencimento do crachá, a revogação central e o vínculo por ID com o RH. A ficha deve estar ativa, sem desligamento, pertencer à Impresilk ou à Universo e estar no setor ativo de ID financeiro da última versão do organograma. O vínculo é por ID do colaborador, sem ausência ou exclusão. Aceita a área Financeiro ou, na área Gestão, um cargo financeiro cadastrado na mesma área. O nome livre do cargo não basta. Falha de consulta impede a autorização.

Para a equipe, cada permissão precisa estar presente no crachá, em `painel_contas.permissoes` e no papel ativo do Painel em `acesso_papel.permissoes`. O acesso geral e o curinga não concedem o módulo à equipe. Após eventual ajuste autorizado, entrar de novo para emitir o crachá atualizado.

| Permissão | O que permite com vínculo confirmado |
| --- | --- |
| `financeiro` | Carteira operacional, vendas e fornecedores identificados. Obrigatória em todas as ações. |
| `financeiro-pessoas` | Títulos restritos, pagamentos e custos individuais com vínculo comprovado. |
| `financeiro-fiscal` | Emitentes, histórico fiscal por CNPJ, referências de notas e fila de conferência de entregas. |
| `financeiro-conferencia` | Ferramentas de conferência de cartões e divergências. Não concede acesso a bancos. |
| `bancos` | ID, nome do banco e empresa identificada. Sem informações de agência, conta ou chaves Pix. |
| `financeiro-documentos` ou `documentos` | A permissão específica permite apenas a consulta no Financeiro e não concede gestão do acervo. Documentos empresariais permitidos, cópias e veículos vinculados. Documentos fiscais exigem também a permissão fiscal. Documentos de pessoa física ficam de fora. |
| `financeiro-exportar` | Ação de baixar o PDF do acervo, em conjunto com o acesso ao documento. A visualização autorizada de um PDF no navegador não impede cópia pelo leitor do próprio dispositivo. |

A Direção pode delegar consulta financeira e conferência de cartões a uma conta ativa vinculada ao RH. A concessão nominal exige as permissões nos cadastros e no crachá, além de uma autorização privada pelo ID da conta central em `financeiro_delegacoes`.

## O que o servidor reaproveita

| Origem no projeto | Consulta e critério | O que continua a conferir |
| --- | --- | --- |
| Acessos, Painel e RH | `acesso_revogado`, `acesso_conta`, `acesso_papel`, `painel_contas` e `registros` de colaboradores, áreas e status. | Conta sem vínculo pelo ID, papel inativo ou permissões divergentes impedem o acesso. |
| Coleta diária do Mubisys na DRE | `dre_analises_diarias`, após conferir a elegibilidade do titular da origem com `dre_analises_permitido`. O servidor confere corte e atualização, descompacta o lote e seleciona campos autorizados. | O titular técnico e o pacote original jamais são entregues ao operador. A consulta reduzida não dá acesso à DRE da Direção. |
| Pagar e receber | Títulos e baixas por ID do ERP. Entradas operacionais. Baixas desde 2026 e vencidos anteriores em aberto conforme o lote. O valor pago e o saldo do título são distintos. | A baixa é única dentro de cada lado da carteira. A marca de conciliação no ERP não comprova o OFX. `baixasCompletas` só vale com histórico confirmado. O abatimento efetivo vem da quitação. |
| Comercial | O.S. válida com ID de cliente e de pedido. A ligação ao recebível exige O.S., empresa, cliente e pedido coincidentes. O líquido considera o desconto da O.S. e a margem usa apenas custo validado. | Devoluções sem ligação individual, múltiplas O.S. e histórico de cobrança identificado só por nome ficam sem atribuição automática. |
| RH e Mubisys | Pagamento exige vínculo pessoal do lote e coincidência de baixa, título, empresa, valor e data. Custo por competência exige título com baixa vinculada. Pendente continua separado. | Sem permissão individual saem da carteira os títulos de pessoas, vínculos com o RH inclusive em revisão e fornecedores sem identificação segura. Encargos sem vínculo não são rateados. |
| Contas Atrasadas | Em falha da posição diária, `painel_cache` de recebíveis fornece somente abertos com empresa comprovada. A origem fica marcada como parcial. | Sem posição segura, os saldos ficam indisponíveis. O cache antigo de pagar não segrega folha e empresa de modo suficiente. |
| Fiscal | `painel_fiscal_meses` e `painel_fiscal_emitentes`. Mesmo cálculo de meses do painel fiscal. Valores dos meses em centavos, os demais em reais. Uma entrega pode entrar na fila mesmo sem nota confirmada. | A referência de NF no recebível não comprova autorização. Faltam contratos, regime, classificação fiscal dos itens e documentos individuais para confirmar faixa, obrigação ou NCM. |
| Documento & Seguros e Patrimônio | Mesmo serviço de leitura de controles e versões do Painel. Titular empresarial, vínculo por ID e categoria permitida. O CRLV exige placa única, exercício atual, registro de conferência na origem e ausência de conflito. | A presença do PDF atual é verificada no armazenamento. O Drive mantém a verificação do acesso ao abrir. Documentos sem conferência explícita e requisitos sem vínculo ficam a conferir. Um veículo sem titular comprovado não aparece no recorte empresarial. |
| Taxas de cartão baixadas | Baixas registradas na conta original 2.10.5 do Mubisys. A tela indica o valor a conferir quando o histórico ou a classificação do título exige revisão. | A conferência de MDR e antecipação por lote depende do demonstrativo da adquirente, do NSU e do crédito OFX vinculado. |
| Bancos e protestos | Cadastro de bancos pelo cache existente. | O painel sinaliza extrato inicial e confirmação de cartório pendentes. |
| Plano e centros de custo | Código de origem do Mubisys e código da DRE são distintos. O centro textual é informativo. | Faltam vínculos aprovados com a versão do plano, folha lançável, centro e empresa. O guia orienta. A classificação permanece para validação. |

## Chamadas, auditoria e arquivos

A função `painel-financeiro` recebe POST com `acao` igual a `acesso`, `consulta` ou `arquivo` e `empresa` igual a `impresilk`, `universo` ou `todas`. Só a última ação de arquivo aceita `arquivoId` e `baixar`. A abertura recebe a identificação do controle. Caminhos internos, links privados e versões não são aceitos do cliente. O serviço seleciona a versão corrente e reconfere a identificação no fim da leitura.

As respostas usam `no-store`. A permissão é conferida novamente antes de entregar dados ou cópias. A RPC existente `porta_registrar` registra a tentativa autorizada com usuário, ação e escopo da empresa, sem conteúdo do arquivo, saldo ou identificação de terceiros. Um erro retornado pela RPC impede a consulta. A rotina de auditoria legada pode absorver falhas internas e não atesta persistência por evento. A ação simples de confirmar acesso não busca carteiras nem emite registro financeiro.

Um CRLV só pode receber o sinal verde se a consulta e a vigência estiverem confirmadas, houver arquivo acessível e o prazo de aviso ainda não tiver começado. Para o veículo, a lista de exigências também precisa estar vinculada e conferida. O cadastro empresarial não dispõe de um campo geral de conferência para todos os documentos. Uma exigência sem vínculo não comprova a falta do documento. Os avisos simulados ficam no Painel.

## Como verificar localmente

- `TZ=UTC node --test tests/financeiro-servidor.test.mjs` executa a porta da função com assinaturas de teste e banco em memória, incluindo revogação no meio da consulta e do download.
- `TZ=UTC node --test tests/financeiro-fiscal-docs.test.mjs tests/fiscal-servidor.test.mjs src/lib/calc/crlv.test.mjs tests/documentos-home.test.mjs tests/documentos-edge.test.mjs` verifica os cálculos e o acervo reutilizados.
- `node scripts/conferir-papel.mjs` confere também a função de porta única. O verificador de portas por ação não cobre essa estrutura.
- Em validação privada autorizada, conferir as permissões nominais, a fonte diária e sua data de corte, os vínculos dos titulares, um título parcial de cada empresa e a versão do PDF antes de liberar o uso. Os testes locais não atestam o estado dos cadastros reais.
