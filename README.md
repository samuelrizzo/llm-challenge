# LLM Challenge: REST API Implementation Competition

Este repositório contém uma competição entre diferentes Modelos de Linguagem (LLMs) para implementar uma API REST idêntica usando os mesmos prompts, permitindo comparar a qualidade e eficiência das implementações geradas.

## Visão Geral

O desafio consiste em três prompts progressivos que constroem uma API REST completa:

1. **Prompt 1**: API básica com autenticação JWT e CRUD de posts
2. **Prompt 2**: Adição de cache Redis, seeding de dados e benchmarking
3. **Prompt 3**: Documentação completa com decisões técnicas

Cada LLM participante gera sua própria implementação em uma pasta separada, mantendo os mesmos requisitos funcionais.

## Participantes

- **gpt5.3/**: Implementação gerada pelo GPT-5.3
- **kimik2.5/**: Implementação gerada pelo Kimik-2.5
- **minimax2.5/**: Implementação gerada pelo Minimax-2.5
- **opus4.6-cc/**: Implementação gerada pelo Opus-4.6-CC

## Stack Tecnológica

Todas as implementações usam:
- **Runtime**: Bun
- **Linguagem**: TypeScript
- **ORM**: Prisma com PostgreSQL
- **Cache**: Redis
- **Autenticação**: JWT
- **Containerização**: Docker & Docker Compose

## Estrutura do Projeto

```
.
├── .gitignore
├── README.md (este arquivo)
├── prompt1.md (desafio inicial)
├── prompt2.md (extensões)
├── prompt3.md (documentação)
├── gpt5.3/ (implementação GPT-5.3)
├── kimik2.5/ (implementação Kimik-2.5)
├── minimax2.5/ (implementação Minimax-2.5)
└── opus4.6-cc/ (implementação Opus-4.6-CC)
```

Cada pasta de implementação contém:
- Código fonte em `src/`
- Configurações Docker
- Scripts de benchmark
- Resultados em `result.md`
- Documentação detalhada em `README.md`

## Como Executar

Para testar qualquer implementação:

1. Entre na pasta da implementação desejada
2. Copie `.env.example` para `.env` e configure as variáveis
3. Execute `docker-compose up --build`
4. Execute o seeding: `docker-compose exec api bun prisma/seed.ts`
5. Execute o benchmark: `docker-compose exec api bun scripts/benchmark.ts`

## Comparação de Resultados

Cada implementação gera um arquivo `result.md` com métricas de performance. Compare os resultados entre as pastas para ver qual LLM produziu a implementação mais eficiente.

## Critérios de Avaliação

- **Funcionalidade**: Implementação completa dos requisitos
- **Performance**: Métricas de benchmark (latência, throughput)
- **Qualidade do Código**: Legibilidade, estrutura, decisões técnicas
- **Documentação**: Clareza das explicações e decisões tomadas

## Contribuição

Este é um projeto de demonstração. Para adicionar novas implementações de LLMs, crie uma nova pasta seguindo a estrutura existente.