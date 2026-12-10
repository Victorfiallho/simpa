"""Conversões do importador do dataset do professor (notas 0–100, frequência em horas)."""

import pytest

from app.comandos.importar_dataset import dividir_frequencia, ler, nota_de_0_a_10, slug


@pytest.mark.parametrize(
    ("entrada", "esperado"),
    [
        ("98.9", "9.89"),
        ("60", "6.00"),
        ("59.95", "6.00"),  # arredonda para cima na metade (D06)
        ("59.94", "5.99"),
        ("0", "0.00"),
        ("100", "10.00"),
        ("", None),  # nota ainda não lançada no dataset
    ],
)
def test_nota_vira_escala_de_0_a_10(entrada, esperado):
    assert nota_de_0_a_10(entrada) == esperado


@pytest.mark.parametrize(
    ("carga", "faltas"),
    [(80, 0), (80, 27), (100, 27), (60, 60), (81, 1)],
)
def test_frequencia_dividida_preserva_carga_e_faltas(carga, faltas):
    partes = dividir_frequencia(carga, faltas)

    assert [p[0] for p in partes] == ["N1", "N2"]
    assert sum(p[1] for p in partes) == carga
    assert sum(p[2] for p in partes) == faltas
    assert all(0 <= falta <= aulas for _, aulas, falta in partes)


def test_frequencia_percentual_se_mantem():
    # 27 horas de falta em 100: 73% no dataset, 73% somando N1 e N2 no SIMPA.
    partes = dividir_frequencia(100, 27)
    presenca = sum(a - f for _, a, f in partes) / sum(a for _, a, _ in partes)
    assert presenca == pytest.approx(0.73)


def test_nome_do_docente_vira_nome_de_usuario():
    assert slug("Cecília") == "cecilia"
    assert slug("Ada Lovelace") == "ada.lovelace"


def test_le_csv_com_acentos(tmp_path):
    (tmp_path / "disciplinas.csv").write_text(
        "disciplina_id,nome\n1,Lógica de Programação\n", encoding="utf-8"
    )

    assert ler(tmp_path, "disciplinas") == [{"disciplina_id": "1", "nome": "Lógica de Programação"}]
