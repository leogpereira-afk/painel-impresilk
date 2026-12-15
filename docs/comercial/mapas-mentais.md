# Mapas Mentais na Central Comercial

O botão do cabeçalho abre a apresentação sob demanda. A consulta rápida procura nos títulos, ramos e atalhos. O treinamento avança pelas setas, pelo gesto lateral ou pelos controles. Home e End levam ao primeiro e ao último mapa. Esc fecha a consulta ou o leitor. A posição fica neste navegador por usuário e edição. O teste e as marcações de conferência são temporários.

## Como atualizar o material

1. Compare a edição com os documentos aprovados nas pastas do Comercial. Os links abrem os originais no Drive e respeitam as permissões do Google. O conteúdo incorporado é uma cópia revisada e não acompanha edições automáticas.
2. Trabalhe em local privado e guarde uma cópia da edição anterior para reversão. Nunca coloque textos internos, links reais, respostas ou credenciais no repositório público.
3. Use o validador `carregarEdicao` em `src/components/comercial/mapas/modelo.js`. A edição contém `versao` igual a 1, um identificador `edicao`, `mapas`, `links`, `procedimentos` por etapa e `questoes`. Preserve zeros à esquerda. Um destino numérico indica a posição do mapa a partir de 1. Uma string referencia uma chave de link. A alternativa correta começa em 0.
4. Depois de revisar as referências, publique a versão autorizada no registro protegido de treinamento. A ação `mapasMentais` de `painel-comercial` consulta uma chave fixa e exige a permissão comercial. Não há gravação de notas nem acesso direto do navegador à tabela.
5. Confira a edição retornada, a retomada, cada atalho e o retorno do mapa à questão. Para reverter a edição, restaure somente o registro preservado.

## Verificação local

- Rode `node --test tests/mapas-comerciais.test.mjs tests/comercial-edge.test.mjs`.
- Com Vite em modo review e Playwright, execute `NAV_BASE_URL=http://127.0.0.1:4296 node tests/browser/mapas-comerciais.mjs` ajustando a porta. A simulação usa apenas os exemplos de `src/review/mapas-comerciais.mjs` e bloqueia chamadas externas.
