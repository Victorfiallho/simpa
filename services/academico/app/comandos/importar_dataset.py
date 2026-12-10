"""Importa o dataset sintético do professor ("Dataset Modelo para a aplicação SIMPA").

Uso (com o Docker rodando e a pasta `CSV Normalizado` do dataset copiada para o container):

    docker compose cp "CSV Normalizado" academico:/tmp/dataset
    docker compose exec academico python -m app.comandos.importar_dataset /tmp/dataset
    docker compose exec analitico python -m app.comandos.recalcular

O último comando calcula o risco de tudo de uma vez (cerca de 15 s); sem ele, o worker leva
bastante tempo para processar os ~14 mil eventos da importação. A importação leva cerca de 8 min.

Tudo entra pela própria API, como no seed: as mesmas validações e os mesmos eventos (o worker do
analítico recalcula o risco de cada inscrição). O dataset é sintético; nenhum registro é de pessoa
real. Os CSVs não vão para o repositório.

Como o dataset vira o modelo do SIMPA (D01):

* cada docente vira um usuário professor no auth (`docente.<nome>`, senha `DEMO_SENHA`);
* cada semestre letivo × período curricular vira uma Turma (ex.: `ES-2026.2-P5`);
* cada turma ofertada do dataset (disciplina num semestre) vira uma Disciplina dessa Turma;
* cada aluno fica na Turma do seu período atual em 2026.2;
* cada registro acadêmico vira uma Inscrição, com N1 (peso 4) e N2 (peso 6) de 0 a 10 (o dataset
  usa 0 a 100) e a frequência dividida em N1 e N2 a partir das horas de falta e da carga horária;
* registros já fechados (aprovado ou reprovado) viram inscrições concluídas, e as disciplinas e
  turmas de semestres passados ficam encerradas (D10). O semestre atual fica aberto.

Se a turma `ES-2026.2-P1` já existir, não faz nada (pode rodar mais de uma vez).
"""

import csv
import os
import sys
import unicodedata
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path

import httpx

from app.core.config import get_settings

API = "http://localhost:8000"
CURSO = "Engenharia de Software"
SEMESTRE_ATUAL = "2026.2"
PESOS = {"N1": 4, "N2": 6}
TURNOS = {"noturno": "noturno", "matutino": "matutino", "vespertino": "vespertino"}
FECHADOS = {"APROVADO", "REPROVADO_NOTA", "REPROVADO_FREQUENCIA"}


def ler(pasta: Path, nome: str) -> list[dict[str, str]]:
    with (pasta / f"{nome}.csv").open(encoding="utf-8", newline="") as arquivo:
        return list(csv.DictReader(arquivo))


def nota_de_0_a_10(valor: str) -> str | None:
    """O dataset usa 0 a 100; o SIMPA, 0 a 10 com duas casas (D06)."""
    if not valor:
        return None
    nota = min(Decimal(10), max(Decimal(0), Decimal(valor) / 10))
    return str(nota.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def dividir_frequencia(carga: int, faltas: int) -> list[tuple[str, int, int]]:
    """Divide a carga e as faltas do semestre em N1 e N2 (aulas_previstas, faltas)."""
    aulas_n1 = carga // 2
    faltas_n1 = min(aulas_n1, (faltas + 1) // 2)
    aulas_n2 = carga - aulas_n1
    faltas_n2 = min(aulas_n2, faltas - faltas_n1)
    return [("N1", aulas_n1, faltas_n1), ("N2", aulas_n2, faltas_n2)]


def slug(texto: str) -> str:
    sem_acento = unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode()
    return ".".join(sem_acento.lower().split())


class Api:
    def __init__(self, base: str, token: str):
        self.cliente = httpx.Client(
            base_url=base,
            headers={"Authorization": f"Bearer {token}"},
            timeout=30,
            limits=httpx.Limits(max_connections=16),
        )

    def _verificar(self, resposta: httpx.Response) -> dict:
        if resposta.is_error:
            sys.exit(
                f"Falha em {resposta.request.method} {resposta.request.url}: "
                f"{resposta.status_code} {resposta.text}"
            )
        return resposta.json()

    def get(self, rota: str, **params) -> dict:
        return self._verificar(self.cliente.get(rota, params=params))

    def post(self, rota: str, corpo: dict) -> dict:
        return self._verificar(self.cliente.post(rota, json=corpo))["dados"]

    def patch(self, rota: str, corpo: dict) -> dict:
        return self._verificar(self.cliente.patch(rota, json=corpo))["dados"]


def entrar(senha: str) -> str:
    resposta = httpx.post(
        f"{get_settings().auth_url}/login",
        json={"email": "admin@simpa.dev", "senha": senha},
        timeout=20,
    )
    if resposta.is_error:
        sys.exit(f"Não foi possível entrar como admin: {resposta.text}")
    return resposta.json()["dados"]["access_token"]


def garantir_professores(token: str, senha: str, docentes: list[dict]) -> dict[str, int]:
    """Cria (ou reaproveita) um usuário professor por docente. Devolve docente_id → usuario_id."""
    auth = httpx.Client(
        base_url=get_settings().auth_url, headers={"Authorization": f"Bearer {token}"}, timeout=20
    )
    existentes = {
        u["nome_usuario"]: u["id"]
        for u in httpx.get(f"{get_settings().auth_url}/internal/usuarios").json()["dados"]
    }
    ids = {}
    for docente in docentes:
        nome = f"docente.{slug(docente['nome_sintetico'].removeprefix('Docente '))}"
        if nome not in existentes:
            resposta = auth.post(
                "/usuarios",
                json={
                    "nome_usuario": nome,
                    "email": f"{nome}@simpa.dev",
                    "senha": senha,
                    "role": "professor",
                },
            )
            if resposta.is_error:
                sys.exit(f"Não foi possível criar o professor {nome}: {resposta.text}")
            existentes[nome] = resposta.json()["dados"]["id"]
        ids[docente["docente_id"]] = existentes[nome]
    return ids


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit("Uso: python -m app.comandos.importar_dataset <pasta com os CSVs normalizados>")
    pasta = Path(sys.argv[1])
    senha = os.environ.get("DEMO_SENHA")
    if not senha:
        sys.exit("Defina DEMO_SENHA no .env (é a senha do admin e dos professores importados).")

    token = entrar(senha)
    api = Api(API, token)
    if api.get("/turmas", codigo=f"ES-{SEMESTRE_ATUAL}-P1")["total_registros"]:
        print("O dataset já foi importado. Nada a fazer.")
        return

    disciplinas_ds = {d["disciplina_id"]: d for d in ler(pasta, "disciplinas")}
    periodos = {p["periodo_id"]: p["numero_periodo"] for p in ler(pasta, "periodos_curriculares")}
    ofertas = ler(pasta, "turmas")
    alunos_ds = {a["aluno_id"]: a for a in ler(pasta, "alunos")}
    matriculas = {m["matricula_curso_id"]: m for m in ler(pasta, "matriculas_curso")}
    registros = ler(pasta, "registros_academicos")

    professores = garantir_professores(token, senha, ler(pasta, "docentes"))
    print(f"{len(professores)} professores prontos no auth.")

    # Turmas (semestre × período curricular) e disciplinas (ofertas do dataset).
    turmas: dict[tuple[str, str], int] = {}
    disciplina_da_oferta: dict[str, int] = {}
    for oferta in sorted(ofertas, key=lambda o: (o["ano_letivo"], o["semestre_letivo"])):
        semestre = f"{oferta['ano_letivo']}.{oferta['semestre_letivo']}"
        disciplina = disciplinas_ds[oferta["disciplina_id"]]
        periodo = periodos[disciplina["periodo_id"]]
        chave = (semestre, periodo)
        if chave not in turmas:
            turmas[chave] = api.post(
                "/turmas",
                {
                    "codigo": f"ES-{semestre}-P{periodo}",
                    "nome": f"ES · {periodo}º período",
                    "curso": CURSO,
                    "periodo_letivo": semestre,
                    "turno": TURNOS.get(oferta["turno"].lower(), "noturno"),
                },
            )["id"]
        disciplina_da_oferta[oferta["turma_id"]] = api.post(
            "/disciplinas",
            {
                "codigo": oferta["codigo_turma"],
                "nome": disciplina["nome"],
                "carga_horaria": int(oferta["carga_horaria"]),
                "periodo_letivo": semestre,
                "turma_id": turmas[chave],
                "professor_id": professores[oferta["docente_id"]],
            },
        )["id"]
    print(f"{len(turmas)} turmas e {len(disciplina_da_oferta)} disciplinas criadas.")

    # Alunos, na turma do período atual no semestre corrente.
    aluno_da_matricula: dict[str, int] = {}
    for matricula in matriculas.values():
        aluno = alunos_ds[matricula["aluno_id"]]
        turma = turmas[(SEMESTRE_ATUAL, matricula["periodo_atual"])]
        aluno_da_matricula[matricula["matricula_curso_id"]] = api.post(
            "/alunos",
            {
                "matricula": f"{int(aluno['aluno_id']):04d}",
                "nome_completo": aluno["nome_sintetico"],
                "email": f"{aluno['codigo_academico'].lower()}@aluno.simpa.dev",
                "data_nascimento": aluno["data_nascimento"] or None,
                "curso": CURSO,
                "turma_id": turma,
            },
        )["id"]
    print(f"{len(aluno_da_matricula)} alunos criados.")

    # Inscrições com notas e frequência, em paralelo por aluno.
    por_aluno: dict[str, list[dict]] = defaultdict(list)
    for registro in registros:
        por_aluno[registro["matricula_curso_id"]].append(registro)

    def importar_aluno(matricula_id: str) -> tuple[int, int, int]:
        inscricoes = notas = frequencias = 0
        for registro in sorted(por_aluno[matricula_id], key=lambda r: int(r["registro_id"])):
            inscricao = api.post(
                "/inscricoes",
                {
                    "aluno_id": aluno_da_matricula[matricula_id],
                    "disciplina_id": disciplina_da_oferta[registro["turma_id"]],
                },
            )["id"]
            inscricoes += 1
            for periodo, coluna in (("N1", "nota_n1"), ("N2", "nota_n2")):
                valor = nota_de_0_a_10(registro[coluna])
                if valor is not None:
                    api.post(
                        "/avaliacoes",
                        {
                            "inscricao_id": inscricao,
                            "tipo_avaliacao": "prova",
                            "periodo_avaliacao": periodo,
                            "nota": valor,
                            "peso": str(PESOS[periodo]),
                        },
                    )
                    notas += 1
            if registro["faltas_horas"] and registro["carga_horaria_cursada"]:
                carga = int(registro["carga_horaria_cursada"])
                faltas = min(carga, int(registro["faltas_horas"]))
                for periodo, aulas, faltas_periodo in dividir_frequencia(carga, faltas):
                    api.post(
                        "/frequencias",
                        {
                            "inscricao_id": inscricao,
                            "periodo_avaliacao": periodo,
                            "aulas_previstas": aulas,
                            "faltas": faltas_periodo,
                        },
                    )
                    frequencias += 1
            if registro["situacao"] in FECHADOS:
                api.patch(f"/inscricoes/{inscricao}", {"status": "concluida"})
        return inscricoes, notas, frequencias

    with ThreadPoolExecutor(max_workers=8) as paralelo:
        totais = list(paralelo.map(importar_aluno, sorted(por_aluno, key=int)))
    inscricoes, notas, frequencias = (sum(t[i] for t in totais) for i in range(3))
    print(f"{inscricoes} inscrições, {notas} notas e {frequencias} frequências lançadas.")

    # Semestres passados: disciplinas e turmas encerradas (D10).
    encerradas = 0
    for oferta in ofertas:
        semestre = f"{oferta['ano_letivo']}.{oferta['semestre_letivo']}"
        if semestre != SEMESTRE_ATUAL:
            api.patch(
                f"/disciplinas/{disciplina_da_oferta[oferta['turma_id']]}", {"status": "encerrada"}
            )
            encerradas += 1
    for (semestre, _), turma in turmas.items():
        if semestre != SEMESTRE_ATUAL:
            api.patch(f"/turmas/{turma}", {"status": "encerrada"})
    print(f"{encerradas} disciplinas de semestres passados encerradas.")
    print("Importação concluída. O worker do analítico recalcula o risco em segundo plano.")


if __name__ == "__main__":
    main()
