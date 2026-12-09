"""Parser e validação de jogos para o módulo Apostador.

Suporta arquivos TXT/CSV (números separados por ';' ou ',', um jogo por linha)
e XLSX (1ª coluna, mesmas regras do Apostador C# original).
"""

from dataclasses import dataclass, field
from pathlib import Path
from typing import List, Dict, Any


class JogoInvalidoError(Exception):
    """Linha do arquivo não pôde ser interpretada como jogo."""


class FormatoNaoSuportadoError(Exception):
    """Extensão de arquivo sem suporte."""


@dataclass
class JogoApostador:
    """Jogo de loteria com trevos (Mais Milionária) e/ou Mês da Sorte (Dia de Sorte)."""
    numeros: List[int]
    trevos: List[int] = field(default_factory=list)
    mes: int | None = None


def _parse_mes_explicito(texto: str) -> int | None:
    """Reconhece o formato `M:<mês>` (1-12) usado na exportação do gerador."""
    import re
    m = re.match(r"^\s*m\s*:\s*(\d{1,2})\s*$", texto, re.IGNORECASE)
    if not m:
        return None
    numero = int(m.group(1))
    return numero if 1 <= numero <= 12 else None


def _split_jogo(linha: str) -> List[int]:
    import re
    partes = re.split(r"[;,]", linha.strip())
    numeros: List[int] = []
    for parte in partes:
        texto = parte.strip()
        if not texto:
            continue
        try:
            numeros.append(int(texto))
        except ValueError:
            raise JogoInvalidoError(f"Número inválido: '{texto}'")
    return sorted(numeros)


def _parse_linha_com_trevos(linha: str, mes_sorte: bool = False) -> "JogoApostador":
    """Interpreta uma linha com dezenas e trevos/mês.

    Formatos aceitos:
        "<dezenas>|<trevos>"  — ex.: "1,2,3,4,5,6|3,5"
        "<dezenas>|M:<mês>"   — ex.: "1,2,...,7|M:10" (Dia de Sorte)
    Linhas sem '|' são tratadas como apenas dezenas.
    """
    if "|" in linha:
        dezenas_txt, extra_txt = linha.split("|", 1)
        if mes_sorte:
            mes = _parse_mes_explicito(extra_txt)
            if mes is not None:
                return JogoApostador(numeros=_split_jogo(dezenas_txt), mes=mes)
        return JogoApostador(
            numeros=_split_jogo(dezenas_txt),
            trevos=_split_jogo(extra_txt),
        )
    return JogoApostador(numeros=_split_jogo(linha))


def parse_jogos_texto(texto: str, tem_trevos: bool = False, mes_sorte: bool = False) -> List[Any]:
    """Interpreta o conteúdo de um arquivo de texto/CSV.

    Cada linha não vazia representa um jogo. Números separados por ';' ou ','.
    Uma linha que não seja numérica e não pareça jogo (ex.: header) é ignorada.

    tem_trevos=True (loterias com trevos): retorna List[JogoApostador] com
    dezenas e trevos separados. mes_sorte=True (Dia de Sorte) faz o mesmo e
    reconhece o sufixo "|M:<mês>"; caso contrário retorna List[List[int]].
    """
    jogos: List[Any] = []
    for linha in texto.splitlines():
        linha_limpa = linha.strip()
        if not linha_limpa:
            continue
        if not any(c.isdigit() for c in linha_limpa):
            continue
        if tem_trevos or mes_sorte:
            jogo = _parse_linha_com_trevos(linha_limpa, mes_sorte=mes_sorte)
            if not jogo.numeros and not jogo.trevos:
                continue
            jogos.append(jogo)
        else:
            numeros = _split_jogo(linha_limpa)
            if not numeros:
                continue
            jogos.append(numeros)
    return jogos


def parse_jogos_xlsx(caminho: str, tem_trevos: bool = False, mes_sorte: bool = False) -> List[Any]:
    """Lê jogos de uma planilha .xlsx (1ª coluna, números separados por ';')."""
    try:
        from openpyxl import load_workbook
    except ImportError as exc:
        raise FormatoNaoSuportadoError(
            "openpyxl não instalado. Instale com: pip install openpyxl"
        ) from exc

    wb = load_workbook(caminho, read_only=True, data_only=True)
    jogos: List[Any] = []
    try:
        ws = wb.active
        for linha in ws.iter_rows(min_col=1, max_col=1, values_only=True):
            valor = linha[0]
            if valor is None:
                continue
            texto = str(valor).strip()
            if not texto:
                continue
            if not any(c.isdigit() for c in texto):
                continue
            if tem_trevos or mes_sorte:
                jogo = _parse_linha_com_trevos(texto, mes_sorte=mes_sorte)
                if jogo.numeros or jogo.trevos:
                    jogos.append(jogo)
            else:
                numeros = _split_jogo(texto)
                if numeros:
                    jogos.append(numeros)
    finally:
        wb.close()
    return jogos


def parse_arquivo_jogos(caminho: str, tem_trevos: bool = False, mes_sorte: bool = False) -> List[Any]:
    """Interpreta um arquivo de jogos pela extensão (.txt/.csv/.xlsx)."""
    ext = Path(caminho).suffix.lower()
    if ext in (".txt", ".csv"):
        texto = Path(caminho).read_text(encoding="utf-8", errors="replace")
        return parse_jogos_texto(texto, tem_trevos=tem_trevos, mes_sorte=mes_sorte)
    if ext == ".xlsx":
        return parse_jogos_xlsx(caminho, tem_trevos=tem_trevos, mes_sorte=mes_sorte)
    raise FormatoNaoSuportadoError(f"Extensão não suportada: '{ext}'")


def validar_jogos(
    cfg: Any,
    jogos: List[Any],
) -> Dict[str, Any]:
    """Valida uma lista de jogos contra a config da loteria.

    cfg deve expor: numero_minimo, numero_maximo, numeros_por_jogo.
    Para loterias com trevos (cfg.tem_trevos), cada jogo pode ser um
    JogoApostador (numeros + trevos) ou uma lista plana onde os últimos
    cfg.trevos_por_jogo valores são os trevos.

    Retorna:
        {"validos": [{"id", "numeros", "trevos"}], "invalids": [...]}
    """
    tem_trevos = getattr(cfg, "tem_trevos", False)
    trevos_por_jogo = getattr(cfg, "trevos_por_jogo", 0) or 0
    mes_sorte = getattr(cfg, "mes_sorte", False)
    validos: List[Dict[str, Any]] = []
    invalidos: List[Dict[str, Any]] = []

    for idx, jogo in enumerate(jogos, start=1):
        mes: int | None = None
        if isinstance(jogo, JogoApostador):
            numeros = sorted(jogo.numeros)
            trevos = sorted(jogo.trevos) if tem_trevos else []
            mes = jogo.mes
        elif tem_trevos:
            lista = list(jogo)
            if trevos_por_jogo and len(lista) > trevos_por_jogo:
                trevos = sorted(lista[-trevos_por_jogo:])
                numeros = sorted(lista[:-trevos_por_jogo])
            else:
                numeros = sorted(lista)
                trevos = []
        else:
            numeros = sorted(jogo)
            trevos = []
        erro = _validar_jogo(cfg, numeros)
        if erro is None and tem_trevos:
            erro = _validar_trevos(cfg, trevos)
        if erro is None and mes_sorte and mes is not None and not 1 <= mes <= 12:
            erro = f"Mês da Sorte inválido: {mes} (esperado 1-12)"
        item: Dict[str, Any] = {"id": idx, "numeros": numeros, "trevos": trevos}
        if mes_sorte:
            item["mes"] = mes
        if erro:
            item["mensagem"] = erro
            invalidos.append(item)
        else:
            validos.append(item)

    return {"validos": validos, "invalids": invalidos}


def _validar_trevos(cfg: Any, trevos: List[int]) -> str | None:
    qtd = len(trevos)
    if qtd != cfg.trevos_por_jogo:
        return f"Esperado {cfg.trevos_por_jogo} trevos, recebido {qtd}"
    if len(set(trevos)) != len(trevos):
        return "Trevo duplicado no jogo"
    fora = [t for t in trevos if not cfg.validar_trevo(t)]
    if fora:
        return f"Trevo fora da faixa ({cfg.trevos_min}-{cfg.trevo_maximo}): {fora[0]}"
    return None


LOTECA_OPCOES = {"1", "X", "2"}


def parse_jogos_loteca_texto(texto: str) -> List[List[List[str]]]:
    """Interpreta volantes da Loteca.

    Cada linha = um volante com 14 jogos. Aceita:
      - 14 tokens separados por espaço/;/,/|  (ex.: "1 1X 2 ...")
      - uma string de 14 caracteres 1/X/2 (ex.: "11221122112211")
    Linhas em branco e comentários (#) são ignorados.
    """
    import re

    jogos: List[List[List[str]]] = []
    for linha in texto.splitlines():
        limpa = linha.strip()
        if not limpa or limpa.startswith("#"):
            continue
        tokens = [t for t in re.split(r"[\s;,|]+", limpa) if t]
        if len(tokens) == 1 and len(tokens[0]) == 14:
            tokens = list(tokens[0])
        tokens = [t.upper() for t in tokens]
        if len(tokens) != 14:
            continue
        if not all(t and all(c in LOTECA_OPCOES for c in t) for t in tokens):
            continue
        jogos.append([list(dict.fromkeys(t)) for t in tokens])
    return jogos


def validar_jogos_loteca(jogos: List[List[List[str]]]) -> Dict[str, Any]:
    """Valida volantes da Loteca (14 jogos, 1-3 prognósticos por jogo)."""
    validos: List[Dict[str, Any]] = []
    invalidos: List[Dict[str, Any]] = []
    for idx, jogo in enumerate(jogos, start=1):
        if len(jogo) != 14:
            invalidos.append({"id": idx, "palpites": jogo, "mensagem": "Esperado 14 jogos"})
            continue
        if any(len(p) < 1 or len(p) > 3 for p in jogo):
            invalidos.append({"id": idx, "palpites": jogo, "mensagem": "Cada jogo deve ter 1, 2 ou 3 prognósticos"})
            continue
        duplos = sum(1 for p in jogo if len(p) == 2)
        triplos = sum(1 for p in jogo if len(p) == 3)
        validos.append({
            "id": idx,
            "palpites": jogo,
            "duplos": duplos,
            "triplos": triplos,
            "numeros": [(p[0] if len(p) == 1 else "".join(p)) for p in jogo],
        })
    return {"validos": validos, "invalids": invalidos}


def _validar_jogo(cfg: Any, numeros: List[int]) -> str | None:
    min_dezenas = getattr(cfg, "numeros_por_aposta", None) or cfg.numeros_por_jogo
    max_dezenas = getattr(cfg, "max_dezenas", None) or min_dezenas
    min_val = cfg.numero_minimo
    max_val = cfg.numero_maximo

    qtd = len(numeros)
    if qtd < min_dezenas or qtd > max_dezenas:
        faixa = (
            f"{min_dezenas}" if min_dezenas == max_dezenas
            else f"{min_dezenas}-{max_dezenas}"
        )
        return f"Esperado {faixa} dezenas, recebido {qtd}"
    if len(set(numeros)) != len(numeros):
        return "Número duplicado no jogo"
    fora = [n for n in numeros if n < min_val or n > max_val]
    if fora:
        return f"Número fora da faixa ({min_val}-{max_val}): {fora[0]}"
    return None