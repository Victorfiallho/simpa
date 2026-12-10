# Roteiro da apresentação — Entrega 3 (final)

Slides: "SIMPA — Apresentação Final (Entrega 3)" (17 slides; cada slide tem a fala completa nas notas do apresentador).

**Tempo total:** cerca de 11 minutos, incluindo 2 minutos de demonstração ao vivo. O enunciado pede de 8 a 12 minutos e a participação de **todos** os integrantes.

O que a página da entrega pede e onde aparece:

| Pedido da Entrega 3 | Slides |
|---|---|
| Sistema funcionando integralmente | 9–11 (telas reais) e 13 (demonstração ao vivo) |
| Arquitetura da solução | 3–4 |
| Segurança: autenticação, controle de acesso e logs | 5–7 |
| Análises realizadas pelo sistema | 8–11 |
| Testes | 12 |
| Desafios enfrentados | 15 |
| Melhorias ou evoluções futuras | 16 |

## Quem fala o quê

| Ordem | Integrante | Slides | Assunto | Tempo |
|---|---|---|---|---|
| 1 | Rafael | 1–2 | Abertura e o problema | 1 min |
| 2 | Victor | 3–4 | Arquitetura e camadas | 1 min 15 s |
| 3 | Breno | 5–6 | Autenticação, perfis, entradas e dados | 1 min 30 s |
| 4 | Samuel | 7 | Logs, auditoria e monitoramento | 1 min |
| 5 | Mario Jorge | 8–9 | Indicadores, risco e painel | 1 min 30 s |
| 6 | Fernando | 10–11 | Predição e recomendações | 1 min 15 s |
| 7 | Felipe | 12 | Testes e qualidade | 45 s |
| — | Victor (no computador) e Felipe (narra) | 13 | Demonstração ao vivo | 2 min |
| 8 | Wellington | 14–15 | Organização do grupo e desafios | 1 min 15 s |
| — | Rafael | 16–17 | Aprendizados, melhorias futuras e fechamento | 1 min |

Cada bloco termina com uma frase de passagem que chama o próximo pelo nome (está nas notas de cada slide).

## Falas resumidas

1. **Rafael — Abertura.** O SIMPA resolve um problema simples: a coordenação descobre o aluno em risco tarde demais. O sistema registra, analisa e antecipa.
2. **Victor — Arquitetura.** Três serviços (auth, acadêmico, analítico), cada um com o próprio banco, atrás de um gateway nginx. A nota e o evento são gravados juntos (outbox); o despachante publica no RabbitMQ e o worker recalcula o risco. Camadas api → services → repositories → models; padrões Repository, Outbox, consumidor idempotente e `Decimal`.
3. **Breno — Segurança.** JWT RS256 assinado só pelo auth; bcrypt; login inválido com 401 genérico; cada perfil vê só o que é dele. Entradas: SQL Injection testado, XSS recusado, parâmetro repetido → 400. Dados: CPF e e-mail mascarados; só dados sintéticos. Contar o vazamento entre professores que um teste encontrou.
4. **Samuel — Logs.** X-Request-ID gerado no gateway; logs JSON; LogRequisicao gravada pelo auth e consultada na tela de Auditoria (mostrar o `POST /login` 401). Nunca registra senha, token ou CPF completo. Filas monitoradas com Prometheus e Grafana.
5. **Mario Jorge — Análises.** Cada indicador responde a uma pergunta. Quatro situações: Em risco, Atenção, Indeterminado e Sem risco, sempre com justificativa escrita. No painel, com o dataset do professor filtrado em 2026.2: 66 de 120 alunos em risco (55%), por causa das notas e não das faltas.
6. **Fernando — Predição.** Regressão linear múltipla com β = (XᵀX)⁻¹Xᵀy (Álgebra Linear). Com o dataset do professor (331 inscrições de 2026.2), validação deixando cada inscrição de fora: R² 0,49, erro médio 1,08, 89% de acerto; 154 inscrições projetadas em risco. Limites: associação, não causa. Recomendações por critério; quem decide é a coordenação.
7. **Felipe — Qualidade.** Mais de 500 testes; cobertura auth 90%, acadêmico 87%, analítico 95%; CI recusa o envio abaixo de 80%. Testes entre serviços derrubam o RabbitMQ e o worker de propósito.
8. **Wellington — Grupo e desafios.** Divisão por frente, PRs revisados, decisões D01–D21 registradas. Desafios: monolito → serviços, eventos perdidos → outbox, vazamento entre professores → teste de regressão, fronteira de 6,00 → `Decimal`.
9. **Rafael — Fechamento.** Aprendizados e melhorias: usar os dados socioeconômicos e as evasões do dataset do professor para prever evasão, nuvem com HTTPS, backup agendado e um resumo por inscrição se a escala crescer.

## Demonstração ao vivo (2 min)

1. Login como `coordenacao@simpa.dev`; antes, uma senha errada para mostrar a mensagem genérica.
2. Visão geral: escolher 2026.2 no filtro de período, ler uma frase do cartão "O que os dados mostram" e trocar a turma no topo.
3. Escolher um aluno Sem risco, lançar no Swagger do acadêmico uma nota `0.00` com peso `10` na inscrição dele, recarregar e mostrar Em risco, a justificativa e a linha nova no histórico.
4. Análises → Predição; gaveta do aluno → recomendações.
5. Auditoria: a requisição recém-feita aparece com usuário, rota e status.

Se o tempo apertar, pule o passo 2: o slide 9 já mostra o painel.

## Antes da apresentação

- [ ] Docker Desktop aberto e o sistema no ar **com o dataset do professor importado** (README, seção "Usar o dataset do professor": `importar_dataset` e `recalcular`), para os números baterem com os slides 9 a 11.
- [ ] **Cuidado com `docker compose down -v`:** ele apaga bancos, filas e chaves. Use só se quiser começar do zero de propósito.
- [ ] Abas abertas: o sistema (já logado), o Swagger do acadêmico com o token no Authorize e os slides.
- [ ] `inscricao_id` do aluno da demonstração anotado.
- [ ] Um ensaio cronometrado com todos, passando as frases de passagem.
- [ ] Plano B: os slides 7, 9, 10 e 11 têm telas reais do sistema.

## Perguntas prováveis

| Pergunta | Quem responde | Resposta curta |
|---|---|---|
| Por que separar em serviços? | Victor | Cada parte evolui e cai sem derrubar o resto; o lançamento de nota não espera a análise. |
| E se o RabbitMQ cair? | Victor | A nota e o evento ficam gravados juntos na outbox; quando a fila volta, o despachante publica e o risco é recalculado, sem perda nem duplicação. |
| Como um serviço confia no token? | Breno | Só o auth tem a chave privada; os outros conferem a assinatura com a chave pública (JWKS). |
| Um professor vê os alunos de outro? | Breno | Não. Cada rota confere o perfil; há teste de regressão para isso. |
| O que fica no log? | Samuel | Usuário, rota, método, status, IP e tempo. Nunca senha, token ou CPF completo. |
| Por que Decimal e não float? | Mario Jorge | Para o valor exibido ser exatamente o usado na decisão na fronteira de 6,00. |
| Por que variância amostral só na N1? | Mario Jorge | A N1 é um recorte do semestre (amostra); o semestre completo da turma é o universo. |
| A predição é confiável? | Fernando | É apoio: 89% de acerto na situação final deixando cada caso de fora, com R² 0,49 (a N1 explica metade da N2). A regra oficial continua sendo o RF07. |
| Por que a frequência quase não pesa? | Fernando | Cada 10 pontos de frequência valem só +0,13 na N2: a nota da N1 já carrega quase toda a informação. |
| O Copiloto é IA generativa? | Fernando | Não. Responde por regras, com os mesmos números do painel. |
| Onde estão os testes? | Felipe | Em `services/*/tests` e `tests/`, rodando no GitHub Actions a cada envio. |
| Os dados são reais? | Rafael | Não. É o dataset sintético do professor (120 alunos, 2.949 registros), importado pela API; nenhum registro é de pessoa real. |
| Por que 55% em risco é tanto? | Mario Jorge | Basta uma disciplina com média abaixo de 6,00 ou frequência abaixo de 75%. O SIMPA avisa cedo, na N1; o próprio dataset tem 15% de reprovações por nota nos semestres fechados. |
