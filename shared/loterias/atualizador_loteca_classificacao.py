"""Classificação formal da Loteca — tabela Classificacao_Loteca.

Fonte padrão: ESPN (site.web.api.espn.com), pública e sem chave. Testada para
Brasileirão (bra.1/bra.2), Premier League, La Liga, Serie A, Bundesliga,
Ligue 1, Primeira Liga, Eredivisie, Argentina e Champions.

Uso:
    from shared.loterias.atualizador_loteca_classificacao import AtualizadorClassificacaoLoteca
    AtualizadorClassificacaoLoteca().atualizar()
"""

import datetime
import re
import time
import unicodedata
from typing import Dict, List, Optional

import requests

from .config_base import LotteryRegistry


BASE_URL = "https://site.web.api.espn.com/apis/v2/sports/soccer"
HEADERS = {
    "User-Agent": "Mozilla/5.0 (compatible; LotoScope/1.0)",
    "Accept": "application/json",
}

LIGAS_PADRAO = [
    "bra.1", "bra.2", "eng.1", "esp.1", "ita.1", "ger.1",
    "fra.1", "por.1", "ned.1", "arg.1", "uefa.champions",
]

_STOP = {"FC", "CF", "SC", "AC", "AF", "CD", "EC", "SE", "SP", "DE", "DO", "DA", "DOS", "DAS"}


def normalizar_nome(nome: str) -> str:
    s = unicodedata.normalize("NFD", nome or "")
    s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    s = re.sub(r"[^A-Za-z0-9 ]", " ", s.upper())
    s = " ".join(t for t in s.split() if t not in _STOP)
    return s.strip()


def _parse_stats(stats: List[dict]) -> Dict[str, float]:
    out: Dict[str, float] = {}
    for s in stats or []:
        try:
            out[str(s.get("name"))] = float(s.get("value"))
        except (TypeError, ValueError):
            continue
    return out


class AtualizadorClassificacaoLoteca:
    def __init__(self, get_connection=None):
        self.config = LotteryRegistry.get("loteca")
        if not self.config:
            raise ValueError("Loteca não registrada no registry")
        self._get_connection = get_connection
        self.tabela = "Classificacao_Loteca"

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
        ddl = f"""
        IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='{self.tabela}' AND xtype='U')
        BEGIN
            CREATE TABLE {self.tabela} (
                Id INT IDENTITY(1,1) PRIMARY KEY,
                Temporada VARCHAR(20) NOT NULL,
                Liga VARCHAR(40) NOT NULL,
                Time NVARCHAR(120) NOT NULL,
                TimeNormalizado NVARCHAR(120) NOT NULL,
                Posicao INT NULL,
                Pontos INT NULL,
                Jogos INT NULL,
                Vitorias INT NULL,
                Empates INT NULL,
                Derrotas INT NULL,
                GolsPro INT NULL,
                GolsContra INT NULL,
                SaldoGols INT NULL,
                Aproveitamento FLOAT NULL,
                Fonte VARCHAR(20) NULL,
                DataGeracao DATETIME DEFAULT GETDATE(),
                CONSTRAINT UQ_Classificacao_Loteca UNIQUE (Temporada, Liga, TimeNormalizado)
            );
            PRINT 'Tabela {self.tabela} criada';
        END
        ELSE
        BEGIN
            PRINT 'Tabela {self.tabela} ja existe';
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

    # ── ESPN ───────────────────────────────────────────────────
    def fetch_liga(self, liga: str, temporada: str) -> List[dict]:
        url = f"{BASE_URL}/{liga}/standings?season={temporada}"
        for tentativa in range(3):
            try:
                r = requests.get(url, headers=HEADERS, timeout=25)
                if r.status_code == 200:
                    return r.json()
                if r.status_code in (429, 500, 502, 503, 504):
                    time.sleep(2)
                    continue
                return {}
            except requests.RequestException:
                time.sleep(2)
        return {}

    def parse(self, data: dict, liga: str, temporada: str) -> List[dict]:
        entries = []
        children = data.get("children") or []
        for ch in children:
            entries.extend((ch.get("standings") or {}).get("entries") or [])
        if not entries:
            entries = (data.get("standings") or {}).get("entries") or []

        saida: List[dict] = []
        for e in entries:
            time_nome = ((e.get("team") or {}).get("displayName") or "").strip()
            if not time_nome:
                continue
            st = _parse_stats(e.get("stats") or [])
            jogos = int(st.get("gamesPlayed", 0))
            pontos = int(st.get("points", 0))
            saida.append({
                "temporada": temporada,
                "liga": liga,
                "time": time_nome,
                "time_normalizado": normalizar_nome(time_nome),
                "posicao": int(st.get("rank", 0)),
                "pontos": pontos,
                "jogos": jogos,
                "vitorias": int(st.get("wins", 0)),
                "empates": int(st.get("ties", 0)),
                "derrotas": int(st.get("losses", 0)),
                "gols_pro": int(st.get("pointsFor", 0)),
                "gols_contra": int(st.get("pointsAgainst", 0)),
                "saldo": int(st.get("pointDifferential", 0)),
                "aproveitamento": (pontos / jogos) if jogos > 0 else 0.0,
                "fonte": "ESPN",
            })
        return saida

    # ── upsert ─────────────────────────────────────────────────
    def _upsert(self, conn, t: dict) -> None:
        cur = conn.cursor()
        try:
            cur.execute(
                f"""UPDATE {self.tabela}
                    SET Time = ?, Posicao = ?, Pontos = ?, Jogos = ?, Vitorias = ?, Empates = ?,
                        Derrotas = ?, GolsPro = ?, GolsContra = ?, SaldoGols = ?, Aproveitamento = ?,
                        Fonte = ?, DataGeracao = GETDATE()
                    WHERE Temporada = ? AND Liga = ? AND TimeNormalizado = ?""",
                (t["time"], t["posicao"], t["pontos"], t["jogos"], t["vitorias"], t["empates"],
                 t["derrotas"], t["gols_pro"], t["gols_contra"], t["saldo"], t["aproveitamento"],
                 t["fonte"], t["temporada"], t["liga"], t["time_normalizado"]),
            )
            if cur.rowcount == 0:
                cur.execute(
                    f"""INSERT INTO {self.tabela}
                        (Temporada, Liga, Time, TimeNormalizado, Posicao, Pontos, Jogos, Vitorias,
                         Empates, Derrotas, GolsPro, GolsContra, SaldoGols, Aproveitamento, Fonte)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                    (t["temporada"], t["liga"], t["time"], t["time_normalizado"], t["posicao"],
                     t["pontos"], t["jogos"], t["vitorias"], t["empates"], t["derrotas"],
                     t["gols_pro"], t["gols_contra"], t["saldo"], t["aproveitamento"], t["fonte"]),
                )
        finally:
            cur.close()

    def atualizar(
        self,
        temporada: Optional[str] = None,
        ligas: Optional[List[str]] = None,
    ) -> int:
        temporada = temporada or datetime.date.today().strftime("%Y")
        ligas = ligas or LIGAS_PADRAO
        print(f"🔄 [Classificacao/Loteca] Temporada {temporada} · {len(ligas)} liga(s)")

        conn = self._obter_conexao()
        total = 0
        try:
            for liga in ligas:
                data = self.fetch_liga(liga, temporada)
                if not data:
                    print(f"   ⚠️ {liga}: sem dados")
                    continue
                times = self.parse(data, liga, temporada)
                for t in times:
                    self._upsert(conn, t)
                conn.commit()
                total += len(times)
                print(f"   ✅ {liga}: {len(times)} time(s)")
                time.sleep(0.3)
        finally:
            conn.close()
        print(f"✅ [Classificacao/Loteca] {total} linha(s) gravada(s)")
        return total
