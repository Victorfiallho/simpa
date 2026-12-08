# Diagramas UML do SIMPA

Diagramas exigidos pelo RNF05. Estão em [Mermaid](https://mermaid.js.org/), que o GitHub desenha direto na página; para editar, basta mudar o texto.

## Casos de uso

O Mermaid não tem um diagrama de casos de uso próprio; a convenção aqui é a usual: atores à esquerda, casos de uso em elipses agrupados pelo serviço que os atende, e as linhas ligam cada ator ao que ele pode fazer (tabela de perfis da D03).

```mermaid
flowchart LR
    admin(["Ator: Administrador"])
    coord(["Ator: Coordenador"])
    prof(["Ator: Professor"])
    aluno(["Ator: Aluno"])
    sistema(["Ator: Serviço analítico"])

    subgraph auth[Serviço auth]
        uc1([Entrar no sistema])
        uc2([Gerenciar usuários])
        uc15([Consultar auditoria])
        uc16([Manter o próprio perfil])
    end

    subgraph academico[Serviço acadêmico]
        uc3([Cadastrar turmas e disciplinas])
        uc4([Cadastrar alunos])
        uc5([Inscrever aluno em disciplina])
        uc6([Lançar notas])
        uc7([Lançar frequência])
        uc8([Consultar aluno])
        uc9([Encerrar turma ou disciplina])
        uc10([Reabrir turma ou disciplina])
    end

    subgraph analitico[Serviço analítico]
        uc11([Consultar indicadores])
        uc12([Consultar risco e justificativa])
        uc13([Exportar relatórios])
        uc14([Recalcular risco da inscrição])
        uc17([Atender alertas])
        uc18([Simular cenários])
        uc19([Perguntar ao copiloto])
        uc20([Atender pedidos de apoio])
        uc21([Ver o próprio desempenho])
        uc22([Pedir apoio])
    end

    admin --- uc1 & uc2 & uc3 & uc4 & uc5 & uc6 & uc7 & uc8 & uc9 & uc10 & uc11 & uc12 & uc13 & uc15 & uc16 & uc17 & uc18 & uc19 & uc20
    coord --- uc1 & uc3 & uc4 & uc5 & uc8 & uc9 & uc11 & uc12 & uc13 & uc15 & uc16 & uc17 & uc18 & uc19 & uc20
    prof --- uc1 & uc6 & uc7 & uc8 & uc11 & uc12 & uc16
    aluno --- uc1 & uc16 & uc21 & uc22
    uc6 & uc7 -. "«include» evento" .-> uc14
    sistema --- uc14
```

| Caso de uso | Requisito | Estado |
|---|---|---|
| Entrar no sistema | RF09 | Pronto (`POST /api/auth/login`) |
| Gerenciar usuários | RF09, D03 | Pronto (só admin: criar, mudar perfil, desativar e redefinir senha; tela Usuários) |
| Cadastrar turmas, disciplinas e alunos | RF01, RF02 | Pronto |
| Inscrever aluno em disciplina | RF03, D01 | Pronto |
| Lançar notas e frequência | RF03, D02 | Pronto |
| Consultar aluno | RF04 | Pronto, com diagnóstico e histórico de risco na interface |
| Encerrar e reabrir | D10 | Pronto (reabrir só o admin) |
| Consultar indicadores | RF05 | Pronto (`/indicadores/...` e tela de Análises) |
| Consultar risco e justificativa | RF07 | Pronto (`/painel` e `/riscos/...`) |
| Exportar relatórios | RF11 | Pronto (CSV, XLSX e PDF) |
| Recalcular risco da inscrição | RF03, D11 | Pronto (worker a cada evento) |
| Consultar auditoria | RF12 | Pronto (`GET /api/auth/auditoria`, tela Auditoria; só admin e coordenador) |
| Manter o próprio perfil | RF09 | Pronto (`/api/auth/me`, tela Meu perfil; CPF sempre mascarado) |
| Atender alertas | RF07 | Pronto (tela Alertas: queda, frequência e abandono) |
| Simular cenários | RF07, D21 | Pronto (tela Cenários: quanto falta para sair do risco) |
| Perguntar ao copiloto | D21 | Pronto (respostas por regras, com os números do painel) |
| Atender pedidos de apoio | RF07 | Pronto (tela Pendências) |
| Ver o próprio desempenho e pedir apoio | RF04, RF07 | Pronto (área do aluno: só os próprios dados) |

As restrições da D03 estão aplicadas em todas as rotas: o professor só vê e lança nas próprias disciplinas, o aluno só vê os próprios dados e só o admin reabre o que está encerrado e gerencia usuários.

## Classes

Classes de domínio de cada serviço, com os atributos do DER e as operações dos services. As associações entre serviços diferentes são só por id (D13).

```mermaid
classDiagram
    direction LR

    namespace auth {
        class Usuario {
            +int id
            +str nome_usuario
            +str email
            -str senha_hash
            +str role
            +int aluno_id
            +bool ativo
            +autenticar(email, senha) Token
        }
        class PerfilUsuario {
            +int usuario_id
            +str nome_completo
            -str cpf
            +str telefone
            +bytes foto
        }
        class BloqueioLogin {
            +str chave
            +int falhas
            +datetime bloqueado_ate
        }
        class LogRequisicao {
            +int id
            +str correlation_id
            +int usuario_id
            +str rota
            +int status_http
            +int tempo_resposta_ms
        }
    }

    namespace academico {
        class Turma {
            +int id
            +str codigo
            +str nome
            +str periodo_letivo
            +str turno
            +str status
        }
        class Disciplina {
            +int id
            +str codigo
            +str nome
            +int carga_horaria
            +int professor_id
            +str status
            +encerrada() bool
        }
        class Aluno {
            +int id
            +str matricula
            +str nome_completo
            +str cpf
            +str email
            +str status
        }
        class Inscricao {
            +int id
            +str status
            +datetime criado_em
        }
        class Avaliacao {
            +int id
            +str tipo_avaliacao
            +str periodo_avaliacao
            +Decimal nota
            +Decimal peso
        }
        class Frequencia {
            +int id
            +str periodo_avaliacao
            +int aulas_previstas
            +int faltas
            +frequencia_percentual() Decimal
        }
        class RegistroSemanal {
            +date semana_inicio
            +bool presente
            +int atividades_previstas
            +int atividades_entregues
        }
        class EventoOutbox {
            +str id
            +str chave
            +str corpo
            +datetime enviado_em
            +int tentativas
        }
    }

    namespace analitico {
        class ResultadoRisco {
            +int id
            +int inscricao_id
            +Decimal media_final
            +Decimal frequencia_final
            +str status
            +bool atencao
            +str criterios_violados
            +str justificativa
        }
        class AtendimentoAlerta {
            +int aluno_id
            +int disciplina_id
            +str tipo
            +str estado
            +str nivel
        }
        class Acompanhamento {
            +int aluno_id
            +str tipo
            +date data
            +str observacao
            +bool visivel_ao_aluno
        }
        class SolicitacaoApoio {
            +int aluno_id
            +str motivo
            +str texto
            +str estado
        }
        class HistoricoApoio {
            +int solicitacao_id
            +str estado
            +datetime em
        }
        class EventoProcessado {
            +str event_id
            +datetime processado_em
        }
    }

    Turma "1" --> "0..*" Disciplina : oferta
    Turma "1" --> "0..*" Aluno : agrupa
    Aluno "1" --> "0..*" Inscricao : se inscreve
    Disciplina "1" --> "0..*" Inscricao : recebe
    Inscricao "1" *-- "0..*" Avaliacao : possui
    Inscricao "1" *-- "0..*" Frequencia : possui
    Inscricao "1" *-- "0..*" RegistroSemanal : possui
    Usuario "1" *-- "0..1" PerfilUsuario : completa
    SolicitacaoApoio "1" *-- "0..*" HistoricoApoio : registra
    Usuario "0..1" ..> "0..*" Disciplina : leciona (id)
    Usuario "0..1" ..> "0..1" Aluno : é o login de (id)
    Inscricao "1" ..> "0..*" ResultadoRisco : histórico (id)
    Usuario "0..1" ..> "0..*" LogRequisicao : origina (id)
    Aluno "1" ..> "0..*" AtendimentoAlerta : alerta (id)
    Aluno "1" ..> "0..*" Acompanhamento : acompanhamento (id)
    Aluno "1" ..> "0..*" SolicitacaoApoio : pede apoio (id)
    EventoOutbox "1" ..> "0..1" EventoProcessado : processado uma vez (id)
```

Linhas contínuas são FKs reais; linhas pontilhadas ligam serviços diferentes por id, sem FK (D13).

## Camadas de cada serviço

Todos os serviços seguem a mesma divisão. A seta indica "chama":

```mermaid
flowchart LR
    api["api/<br/>rotas HTTP"] --> services["services/<br/>regras de negócio"]
    services --> repositories["repositories/<br/>consultas"]
    repositories --> models["models/<br/>tabelas"]
    api -. valida com .-> schemas["schemas/<br/>DTOs Pydantic"]
    services -. publica .-> events["events/<br/>RabbitMQ"]
    services -. chama .-> clientes["clientes/<br/>outros serviços"]
```
