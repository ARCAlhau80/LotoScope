"""Sonda a API /api/fechamento para os cenarios-chave e resume o resultado.

Uso: python tools/covering/probe_api.py [url]
"""
import json
import sys
import time
import urllib.error
import urllib.request

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:3003"

CASOS = [
    # (loteria, k, t, usarLottoDesign)
    ("lotofacil", 15, 5, False),
    ("lotofacil", 15, 5, True),
    ("lotofacil", 15, 11, False),
    ("lotofacil", 15, 11, True),
    ("lotofacil", 16, 5, False),
    ("lotofacil", 16, 5, True),
    ("lotofacil", 20, 5, False),
    ("lotofacil", 20, 5, True),
    ("lotofacil", 20, 11, False),
    ("lotofacil", 20, 11, True),
    ("lotofacil", 20, 12, True),
    ("megasena", 6, 4, False),
    ("megasena", 8, 4, False),
]


def probe(loteria, k, t, lotto):
    corpo = {
        "loteria": loteria,
        "k": k,
        "t": t,
        "maxApostas": 0,
        "seed": 7,
        "usarLottoDesign": lotto,
        "garantiaCondicional": False,
    }
    req = urllib.request.Request(
        f"{BASE}/api/fechamento",
        data=json.dumps(corpo).encode(),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    inicio = time.time()
    try:
        with urllib.request.urlopen(req, timeout=185) as resp:
            dados = json.loads(resp.read())
    except urllib.error.HTTPError as e:
        dados = {"sucesso": False, "error": e.read().decode()[:160]}
    except Exception as e:  # noqa: BLE001
        dados = {"sucesso": False, "error": str(e)[:160]}
    return dados, time.time() - inicio


print(f"{'loteria':10} {'k':>3} {'t':>3} {'lotto':5} {'ok':2} {'apostas':>8} {'LB':>8} {'%':>6} {'s':>6}  modo")
for loteria, k, t, lotto in CASOS:
    d, dt = probe(loteria, k, t, lotto)
    if not d.get("sucesso"):
        print(f"{loteria:10} {k:>3} {t:>3} {str(lotto):5} nao  {'':>8} {'':>8} {'':>6} {dt:>6.1f}  {d.get('error','')[:80]}")
        continue
    cob = d.get("cobertura") or {}
    print(
        f"{loteria:10} {k:>3} {t:>3} {str(lotto):5} ok   "
        f"{d.get('totalApostas',0):>8} {d.get('limiteInferior',0):>8} "
        f"{cob.get('garantiaPercentual',0):>6} {dt:>6.1f}  {d.get('modo','')}"
    )
