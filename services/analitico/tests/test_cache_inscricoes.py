"""Cache das inscrições trazidas do acadêmico (D20): reaproveita e se invalida sozinho."""

import pytest

from app.clientes import academico


@pytest.fixture
def ambiente(monkeypatch):
    """Acadêmico e versão dos dados controlados pelo teste; cache vazio antes e depois."""
    estado = {"versao": (1, "t1"), "chamadas": []}

    def baixar(params):
        estado["chamadas"].append(dict(params))
        return [f"inscricao-{len(estado['chamadas'])}"]

    monkeypatch.setattr(academico, "_baixar_inscricoes", baixar)
    monkeypatch.setattr(academico, "versao_dos_dados", lambda: estado["versao"])
    academico.limpar_cache()
    yield estado
    academico.limpar_cache()


def test_mesmo_recorte_busca_uma_vez(ambiente):
    primeira = academico.buscar_inscricoes(turma_id=1)
    segunda = academico.buscar_inscricoes(turma_id=1)

    assert primeira == segunda
    assert len(ambiente["chamadas"]) == 1


def test_recortes_diferentes_nao_se_misturam(ambiente):
    academico.buscar_inscricoes(turma_id=1)
    academico.buscar_inscricoes(turma_id=2)
    academico.buscar_inscricoes(turma_id=1, periodo_letivo="2026.2")

    assert len(ambiente["chamadas"]) == 3


def test_evento_processado_invalida_o_cache(ambiente):
    academico.buscar_inscricoes(turma_id=1)
    ambiente["versao"] = (2, "t2")  # o worker processou uma nota nova

    academico.buscar_inscricoes(turma_id=1)

    assert len(ambiente["chamadas"]) == 2


def test_prazo_vencido_busca_de_novo(ambiente, monkeypatch):
    academico.buscar_inscricoes(turma_id=1)
    monkeypatch.setattr(academico, "VALIDADE_DO_CACHE_S", 0)

    academico.buscar_inscricoes(turma_id=1)

    assert len(ambiente["chamadas"]) == 2


def test_sem_versao_confiavel_nao_usa_cache(ambiente):
    ambiente["versao"] = None

    academico.buscar_inscricoes(turma_id=1)
    academico.buscar_inscricoes(turma_id=1)

    assert len(ambiente["chamadas"]) == 2


def test_recalculo_completo_ignora_o_cache(ambiente):
    academico.buscar_inscricoes()
    academico.buscar_inscricoes(usar_cache=False)

    assert len(ambiente["chamadas"]) == 2


def test_quem_chama_recebe_uma_lista_propria(ambiente):
    lista = academico.buscar_inscricoes(turma_id=1)
    lista.clear()

    assert academico.buscar_inscricoes(turma_id=1) != []
