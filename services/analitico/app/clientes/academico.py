"""Cliente da API interna do serviço acadêmico (D14).

O analítico não tem cópia das notas: busca os valores no acadêmico (D20). Para não trazer milhares
de inscrições a cada tela, a lista de um recorte fica num cache curto, que se invalida sozinho
quando o worker processa um evento novo (nota, frequência ou inscrição alterada).
"""

import logging
import threading
import time
from datetime import date
from decimal import Decimal

import httpx
from pydantic import BaseModel
from sqlalchemy import func, select

from app.core.config import get_settings
from app.core.database import get_sessionmaker
from app.core.excecoes import RecursoNaoEncontrado, ServicoIndisponivel
from app.models.evento_processado import EventoProcessado

logger = logging.getLogger("analitico.academico")


class Turma(BaseModel):
    id: int
    codigo: str | None
    nome: str
    status: str


class Disciplina(BaseModel):
    id: int
    codigo: str | None
    nome: str
    periodo_letivo: str
    turma_id: int
    professor_id: int | None
    status: str
    turma: Turma


class Aluno(BaseModel):
    id: int
    matricula: str
    nome_completo: str
    email: str
    turma_id: int
    status: str


class Avaliacao(BaseModel):
    periodo_avaliacao: str
    nota: Decimal
    peso: Decimal


class Frequencia(BaseModel):
    periodo_avaliacao: str
    aulas_previstas: int
    faltas: int


class Semana(BaseModel):
    """Presença e atividades de uma semana (a segunda-feira identifica a semana)."""

    semana_inicio: date
    presente: bool
    atividades_previstas: int
    atividades_entregues: int


class Inscricao(BaseModel):
    id: int
    status: str
    aluno: Aluno
    disciplina: Disciplina
    avaliacoes: list[Avaliacao]
    frequencias: list[Frequencia]
    semanas: list[Semana] = []


def _buscar(caminho: str, params: dict | None = None) -> httpx.Response:
    try:
        resposta = httpx.get(f"{get_settings().academico_url}{caminho}", params=params, timeout=15)
    except httpx.HTTPError as erro:
        raise ServicoIndisponivel("O serviço acadêmico não respondeu. Tente novamente.") from erro
    if resposta.status_code == 404:
        raise RecursoNaoEncontrado(resposta.json()["mensagem"])
    if resposta.is_error:
        raise ServicoIndisponivel("O serviço acadêmico respondeu com erro.")
    return resposta


def buscar_inscricao(inscricao_id: int) -> Inscricao:
    return Inscricao.model_validate(_buscar(f"/internal/inscricoes/{inscricao_id}").json()["dados"])


# ---------- Cache das inscrições por recorte (D20) ----------

# Prazo máximo de um resultado guardado. Notas e frequências invalidam na hora (pela versão abaixo);
# o prazo cobre o que não gera evento, como a troca do nome de um aluno.
VALIDADE_DO_CACHE_S = 60
_MAXIMO_DE_RECORTES = 32
_cache: dict[tuple, tuple[float, tuple, list["Inscricao"]]] = {}
_trava = threading.Lock()


def versao_dos_dados() -> tuple | None:
    """Muda sempre que o worker processa um evento do acadêmico. None se o banco não responder."""
    try:
        with get_sessionmaker()() as db:
            return tuple(
                db.execute(select(func.count(), func.max(EventoProcessado.processado_em))).one()
            )
    except Exception:  # sem versão confiável, não usa o cache
        logger.warning("versao dos dados indisponivel; cache ignorado", exc_info=True)
        return None


def limpar_cache() -> None:
    with _trava:
        _cache.clear()


def _baixar_inscricoes(params: dict) -> list[Inscricao]:
    dados = _buscar("/internal/inscricoes", params).json()["dados"]
    return [Inscricao.model_validate(item) for item in dados]


def buscar_inscricoes(
    *,
    turma_id: int | None = None,
    disciplina_id: int | None = None,
    aluno_id: int | None = None,
    periodo_letivo: str | None = None,
    usar_cache: bool = True,
) -> list[Inscricao]:
    """Inscrições do recorte com notas e frequências. `usar_cache=False` força a busca no
    acadêmico (o recálculo completo do risco usa assim)."""
    filtros = {
        "turma_id": turma_id,
        "disciplina_id": disciplina_id,
        "aluno_id": aluno_id,
        "periodo_letivo": periodo_letivo,
    }
    params = {chave: valor for chave, valor in filtros.items() if valor is not None}
    if not usar_cache:
        return _baixar_inscricoes(params)

    chave = tuple(sorted(params.items()))
    versao = versao_dos_dados()
    agora = time.monotonic()
    with _trava:
        guardado = _cache.get(chave)
    if (
        versao is not None
        and guardado is not None
        and guardado[1] == versao
        and agora - guardado[0] < VALIDADE_DO_CACHE_S
    ):
        return list(guardado[2])

    inscricoes = _baixar_inscricoes(params)
    if versao is not None:
        with _trava:
            if len(_cache) >= _MAXIMO_DE_RECORTES:
                _cache.pop(min(_cache, key=lambda k: _cache[k][0]))
            _cache[chave] = (agora, versao, inscricoes)
    return list(inscricoes)
