---
version: 1
slug: "dashboard-src-components-jogosdiversossection-tsx"
primary_target: "dashboard/src/components/JogosDiversosSection.tsx"
related_targets: []
---

# Extensão: seletor de concurso na Grade Posicional

## Escopo
Superfície Operate em `dashboard/src/components/JogosDiversosSection.tsx`. O usuário analisa a Grade Posicional e precisa navegar entre resultados históricos e ver como cada sorteio ocupa N1…N15.

## Direction contract

THESIS: a seleção do concurso fica ao alcance da grade que interpreta, sem criar uma segunda fonte de estado.

OWN-WORLD: herdar integralmente o Night Observatory já registrado: fundo noturno, índigo estrutural, esmeralda apenas para o número sorteado, controles compactos e bordas tonais.

STORY: escolher um concurso anterior, ver o resultado marcado nas posições ordenadas e avançar/voltar; voltar a “Geral” restaura o concurso atual.

FIRST VIEWPORT: no cabeçalho da Grade Posicional, manter título e instrução; colocar à direita o seletor compacto existente (anterior, número digitável, próximo, Geral), com estado de carregamento e adaptação para mobile. As linhas N1…N15 e seus marcadores permanecem inalterados.

FORM: extensão local, code-led; reutilizar `SeletorConcursoBase` e `aplicarConcursoBase`, sincronizando com o seletor da grade de dezenas e as análises globais. Nenhum estado paralelo ou nova rota/API.

SEED KEY: local-extension-positional-concurso.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Estados e restrições
- Sem concurso explícito: “Geral” representa o concurso atual, igual ao seletor existente.
- Concurso anterior carregando: mostrar indicador discreto, manter a grade utilizável e impedir que uma resposta antiga sobrescreva a seleção mais recente.
- Sem resultado disponível: não inventar destaques; manter a navegação sincronizada e sinalizar indisponibilidade.
- Teclado e leitor de tela devem identificar o seletor e os botões anterior/próximo na Grade Posicional.
- Não alterar a seleção de dezenas, filtros, domínios posicionais nem a regra de geração.
