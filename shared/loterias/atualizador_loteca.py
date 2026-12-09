"""Atualizador da Loteca (loteria esportiva, 14 jogos 1/X/2).

Difere dos demais atualizadores porque a API da Caixa não devolve `listaDezenas`:
o resultado de cada jogo é derivado do placar (`nuGolEquipeUm` × `nuGolEquipeDois`).

Tabela: Resultados_Loteca
    Concurso INT PRIMARY KEY
    Data_Sorteio VARCHAR(10)
    J1..J14 VARCHAR(1)          -- '1', 'X' ou '2'
    Equipes_JSON NVARCHAR(MAX)  -- [{sequencial, mandante, visitante, campeonato, data, golCasa, golFora}]
    Sorteado_JSON NVARCHAR(MAX) -- [0/1] por jogo
    DataGeracao DATETIME
"""

import json
import time
from typing import Dict, List, Optional

import requests

from .config_base import LotteryRegistry


BASE_URL = "https://servicebus2.caixa.gov.br/portaldeloterias/api/loteca"
HEADERS = {
    "User-Agent": "Mozilla/5.0 (compatible; LotoScope/1.0)",
    "Accept": "application/json",
}


def _normalizar_data(valor) -> Optional[str]:
    if not valor:
        return None
    s = str(valor).strip()
    if "/" in s:
        partes = s.split("/")
        if len(partes) == 3:
            return f"{partes[2]}-{partes[1]}-{partes[0]}"
    return s[:10]


def _derivar_resultado(gol_casa, gol_fora) -> Optional[str]:
    if gol_casa is None or gol_fora is None:
        return None
    if gol_casa > gol_fora:
        return "1"
    if gol_casa < gol_fora:
        return "2"
    return "X"


class AtualizadorLoteca:
    def __init__(self, get_connection=None):
        self.config = LotteryRegistry.get("loteca")
        if not self.config:
            raise ValueError("Loteca não registrada no registry")
        self._get_connection = get_connection
        self.max_retries = 3
        self.retry_delay = 2

    # ── conexão ────────────────────────────────────────────────
    def _obter_conexao(self):
        if self._get_connection:
            return self._get_connection()
        from shared.database import get_optimized_connection
        conn = get_optimized_connection()
        if conn is None:
            raise RuntimeError("Não foi possível conectar ao SQL Server.")
        return conn

    # ── DDL ────────────────────────────────────────────────────
    def criar_tabela(self) -> bool:
        j_cols = ", ".join(f"J{i} VARCHAR(1) NULL" for i in range(1, 15))
        ddl = f"""
        IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='{self.config.tabela_resultados}' AND xtype='U')
        BEGIN
            CREATE TABLE {self.config.tabela_resultados} (
                Concurso INT PRIMARY KEY,
                Data_Sorteio VARCHAR(10),
                {j_cols},
                Equipes_JSON NVARCHAR(MAX) NULL,
                Sorteado_JSON NVARCHAR(MAX) NULL,
                DataGeracao DATETIME DEFAULT GETDATE()
            );
            PRINT 'Tabela {self.config.tabela_resultados} criada';
        END
        ELSE
        BEGIN
            PRINT 'Tabela {self.config.tabela_resultados} ja existe';
        END
        """
        conn = self._obter_conexao()
        try:
            cur = conn.cursor()
            cur.execute(ddl)
            conn.commit()
            return True
        finally:
            cur.close()
            conn.close()

    # ── API ────────────────────────────────────────────────────
    def _fetch(self, concurso: Optional[int] = None) -> Optional[dict]:
        url = f"{BASE_URL}/{concurso}" if concurso else BASE_URL
        for tentativa in range(self.max_retries):
            try:
                r = requests.get(url, headers=HEADERS, timeout=30)
                if r.status_code == 200:
                    return r.json()
                if r.status_code in (500, 502, 503, 504):
                    time.sleep(self.retry_delay)
                    continue
                print(f"❌ API Loteca HTTP {r.status_code} em {url}")
                return None
            except requests.RequestException as e:
                print(f"❌ Erro de conexão Loteca: {e}")
                time.sleep(self.retry_delay)
        return None

    def obter_ultimo_concurso_api(self) -> Optional[int]:
        data = self._fetch()
        return int(data["numero"]) if data and "numero" in data else None

    def _extrair(self, data: dict) -> Dict:
        concurso = int(data.get("numero", 0))
        data_sorteio = _normalizar_data(data.get("dataApuracao"))
        jogos_raw: List[dict] = data.get("listaResultadoEquipeEsportiva") or []
        jogos = []
        resultados: List[Optional[str]] = []
        sorteados: List[int] = []
        for g in sorted(jogos_raw, key=lambda x: int(x.get("nuSequencial") or 0)):
            gol_casa = g.get("nuGolEquipeUm")
            gol_fora = g.get("nuGolEquipeDois")
            gol_casa = int(gol_casa) if gol_casa is not None else None
            gol_fora = int(gol_fora) if gol_fora is not None else None
            res = _derivar_resultado(gol_casa, gol_fora)
            sorteado = 1 if int(g.get("icSorteioResultado") or 0) == 1 else 0
            jogos.append({
                "sequencial": int(g.get("nuSequencial") or 0),
                "mandante": (g.get("nomeEquipeUm") or "").strip(),
                "visitante": (g.get("nomeEquipeDois") or "").strip(),
                "campeonato": (g.get("nomeCampeonato") or "").strip(),
                "data": _normalizar_data(g.get("dtJogo")),
                "golCasa": gol_casa,
                "golFora": gol_fora,
            })
            resultados.append(res)
            sorteados.append(sorteado)

        if len(jogos) != 14:
            raise ValueError(f"Concurso {concurso}: {len(jogos)} jogos (esperado 14)")
        return {
            "concurso": concurso,
            "data_sorteio": data_sorteio,
            "jogos": jogos,
            "resultados": resultados,
            "sorteados": sorteados,
        }

    # ── upsert ─────────────────────────────────────────────────
    def atualizar_concurso_individual(self, concurso: int) -> bool:
        print(f"\n📊 [Loteca] Atualizando concurso {concurso}...")
        data = self._fetch(concurso)
        if not data:
            return False
        try:
            info = self._extrair(data)
        except Exception as e:
            print(f"❌ {e}")
            return False

        cols = ["Concurso", "Data_Sorteio"] + [f"J{i}" for i in range(1, 15)] + ["Equipes_JSON", "Sorteado_JSON"]
        placeholders = ", ".join("?" for _ in cols)
        set_clause = ", ".join(f"{c} = ?" for c in cols if c != "Concurso")
        table = self.config.tabela_resultados

        valores = [info["data_sorteio"]] + info["resultados"] + [
            json.dumps(info["jogos"], ensure_ascii=False),
            json.dumps(info["sorteados"]),
        ]

        conn = self._obter_conexao()
        try:
            cur = conn.cursor()
            cur.execute(f"UPDATE {table} SET {set_clause} WHERE Concurso = ?", valores + [concurso])
            if cur.rowcount == 0:
                cur.execute(
                    f"INSERT INTO {table} ({', '.join(cols)}) VALUES ({placeholders})",
                    [concurso] + valores,
                )
            conn.commit()
            print(f"✅ [Loteca] Concurso {concurso} gravado")
            return True
        except Exception as e:
            print(f"❌ Erro ao gravar concurso {concurso}: {e}")
            return False
        finally:
            cur.close()
            conn.close()

    def atualizar_completo(self, qtde_por_vez: int = 5) -> int:
        try:
            conn = self._obter_conexao()
            try:
                cur = conn.cursor()
                cur.execute(f"SELECT MAX(Concurso) FROM {self.config.tabela_resultados}")
                row = cur.fetchone()
                ultimo_db = int(row[0]) if row and row[0] else 0
            finally:
                cur.close()
                conn.close()
        except Exception:
            ultimo_db = 0

        ultimo_api = self.obter_ultimo_concurso_api()
        if not ultimo_api:
            print("❌ Não foi possível obter o último concurso da Loteca.")
            return 0

        if ultimo_db >= ultimo_api:
            print(f"✅ [Loteca] Já atualizado (DB: {ultimo_db}, API: {ultimo_api})")
            return 0

        pendentes = list(range(ultimo_db + 1, ultimo_api + 1))
        print(f"🔄 [Loteca] {len(pendentes)} concurso(s) pendente(s) ({ultimo_db} → {ultimo_api})")

        total = 0
        for i in range(0, len(pendentes), qtde_por_vez):
            for c in pendentes[i:i + qtde_por_vez]:
                if self.atualizar_concurso_individual(c):
                    total += 1
                time.sleep(0.5)
        print(f"✅ [Loteca] Atualização completa: {total} concurso(s)")
        return total
