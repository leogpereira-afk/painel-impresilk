# E-commerce

O GitHub Pages publica a entrada pelo segundo HTML do Vite em `ecommerce/`. O conteúdo fica no bucket privado `painel-ecommerce`. Não versionar o aplicativo compilado com produtos, o pacote, o caderno ou os dados salvos por quem usa o sistema.

A função independente `painel-ecommerce` é publicada separadamente para preservar as outras funções do Painel. Usar como raiz a pasta `supabase/`, com a entrada `independentes/painel-ecommerce/index.ts`, seu módulo `acesso.mjs` e `functions/_shared/cripto.ts`. A validação do JWT próprio do Painel é feita pela função, com verificação de expiração, Direção e revogação em cada consulta. Manter o verificador de JWT do gateway desativado somente nesta função para que a validação própria funcione.

Para atualizar a versão, enviar os três arquivos para uma pasta nova, sem sobrescrever a anterior. Comparar os hashes do download com os originais e confirmar que a leitura pública falha. Atualizar a versão na função e em `ecommerce/entrada.js`, os tamanhos e SHA-256 no cliente e o hash do script na política de conteúdo de `ecommerce/index.html`. Validar o servidor antes de publicar a entrada. Em caso de reversão manter cliente e função na mesma versão.

As edições das fichas ficam no navegador. O recurso Dados e backup transfere uma cópia entre o arquivo local e a versão web. O pacote de distribuição não inclui edições de usuários.
