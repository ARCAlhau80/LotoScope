"""Automação de preenchimento de volantes no Portal Loterias CAIXA.

Fluxo: abrir o portal, navegar para a loteria (resolvendo age-gate e cookies),
e para cada jogo preencher os números no volante e adicionar ao carrinho —
PARANDO antes do pagamento e mantendo o navegador ABERTO para o usuário
conferir e finalizar a compra.

Requisitos:
- Usar um perfil Chrome persistente (user-data-dir) para manter a sessão
  logada do usuário. Sem login, o portal redireciona para a página de acesso.
- Rodar com JANELA VISÍVEL (o anti-bot ShieldSquare da Caixa bloqueia headless).
- O driver (Selenium) é injetável para permitir testes com driver fake.
"""

import json
import re
import time
from typing import Any, Callable, Dict, List, Optional, Set, Tuple

PORTAL_URL = "https://www.loteriasonline.caixa.gov.br/silce-web/#/home"
PORTAL_BASE = PORTAL_URL.split("#/")[0]

# Mapeamento id da loteria -> rota do volante no SPA do portal.
# Lotofácil usa a rota padrão da modalidade; se o portal retornar
# "modalidade indisponível", tenta a rota especial (concurso da Independência).
LOTERIAS_ROTA: Dict[str, str] = {
    "lotofacil": "lotofacil",
    "megasena": "mega-sena",
    "quina": "quina",
    "duplasena": "dupla-sena",
    "lotomania": "lotomania",
    "timemania": "timemania",
    "diadesorte": "dia-de-sorte",
    "supersete": "super-sete",
    "maismilionaria": "mais-milionaria",
    "loteca": "loteca",
}

# Rotas do concurso especial (ex.: Lotofácil da Independência), usadas como
# fallback quando a rota padrão da modalidade retorna "indisponível".
LOTERIAS_ROTA_ESPECIAL: Dict[str, str] = {
    "lotofacil": "lotofacil/especial",
    "megasena": "mega-sena/especial",
}

# Mapeamento id da loteria -> código `modalidade` usado pelo portal no carrinho.
LOTERIAS_MODALIDADE: Dict[str, str] = {
    "lotofacil": "LOTOFACIL",
    "megasena": "MEGA_SENA",
    "quina": "QUINA",
    "duplasena": "DUPLA_SENA",
    "lotomania": "LOTOMANIA",
    "timemania": "TIMEMANIA",
    "diadesorte": "DIA_DE_SORTE",
    "supersete": "SUPER_7",
    "maismilionaria": "MAIS_MILIONARIA",
    "loteca": "LOTECA",
}

DEFAULT_TIMEOUT = 30.0


class LoteriaNaoSuportadaError(Exception):
    """Loteria sem rota mapeada no portal."""


class SemJogosError(Exception):
    """Nenhum jogo fornecido para aposta."""


def _criar_driver(attach_porta: Optional[int] = None, user_data_dir: Optional[str] = None,
                  headless: bool = False, _chrome_cls=None, _opts_cls=None):
    """Cria um driver Selenium, anexando a um Chrome já aberto ou abrindo um novo.

    attach_porta: se informado, conecta via CDP a um Chrome já aberto
                  (iniciado com --remote-debugging-port=<porta>), reutilizando
                  a sessão logada e NÃO fechando o navegador do usuário.
    user_data_dir: perfil persistente para abrir uma nova instância.
    """
    if _opts_cls is None:
        from selenium.webdriver.chrome.options import Options as ChromeOptions
        _opts_cls = ChromeOptions
    if _chrome_cls is None:
        from selenium import webdriver
        _chrome_cls = webdriver.Chrome

    if attach_porta:
        options = _opts_cls()
        options.add_experimental_option("debuggerAddress", f"127.0.0.1:{attach_porta}")
        return _chrome_cls(options=options)

    options = _opts_cls()
    if headless:
        options.add_argument("--headless=new")
    options.add_argument("--disable-gpu")
    options.add_argument("--no-sandbox")
    if user_data_dir:
        from pathlib import Path
        Path(user_data_dir).mkdir(parents=True, exist_ok=True)
        options.add_argument(f"--user-data-dir={user_data_dir}")
    return _chrome_cls(options=options)


def criar_driver_attach(porta: int, _chrome_cls=None, _opts_cls=None):
    """Conecta a um Chrome já aberto/logado via CDP (remote-debugging-port)."""
    return _criar_driver(attach_porta=porta, _chrome_cls=_chrome_cls, _opts_cls=_opts_cls)


def criar_driver_novo(user_data_dir: Optional[str] = None, headless: bool = False,
                      _chrome_cls=None, _opts_cls=None):
    """Abre uma nova instância do Chrome (com perfil persistente opcional)."""
    return _criar_driver(user_data_dir=user_data_dir, headless=headless,
                         _chrome_cls=_chrome_cls, _opts_cls=_opts_cls)


class AutomacaoCaixa:
    def __init__(self, driver: Any, timeout: float = DEFAULT_TIMEOUT):
        """driver: objeto com get(), find_element(by, value), quit() (ex.: selenium WebDriver)."""
        self.driver = driver
        self.timeout = timeout

    def abrir_portal(self) -> None:
        self.driver.get(PORTAL_URL)

    def _url_atual(self) -> str:
        try:
            return self.driver.current_url or ""
        except Exception:
            return ""

    def _spa_carregado(self) -> bool:
        """True se a página atual do portal já tem o SPA Angular carregado."""
        try:
            return bool(self.driver.execute_script(
                "return !!(window.angular && document.querySelector('[ng-app], [ng-controller], .ng-scope'));"
            ))
        except Exception:
            return False

    def _aguardar_saida_fila(self, timeout: float = 300.0) -> None:
        """Aguarda a Sala de Espera Virtual (FilaBRA) redirecionar de volta ao portal."""
        fim = time.time() + timeout
        while time.time() < fim:
            atual = self._url_atual().lower()
            if "filabra" not in atual:
                return
            time.sleep(2.0)

    def _url_para_rota(self, rota: str) -> str:
        """Monta a URL da rota preservando os tokens de fila/sessão da URL atual."""
        rota_hash = f"#/{rota}"
        atual = self._url_atual()
        if atual.startswith(PORTAL_BASE) and "filabra" not in atual.lower():
            base = atual.split("#", 1)[0]
        else:
            base = PORTAL_BASE
        return base + rota_hash

    def _navegar_rota(self, rota: str) -> None:
        """Navega para a rota do SPA sem perder a sessão/fila já ativa.

        - Se a fila virtual (FilaBRA) estiver aberta, aguarda o redirecionamento.
        - Se a página atual já está na rota desejada, NÃO recarrega (mantém a
          sessão logada e o token qfqid/qfts da URL).
        - Se o SPA já está carregado no portal, troca apenas o hash.
        """
        rota_hash = f"#/{rota}"
        if "filabra" in self._url_atual().lower():
            self._aguardar_saida_fila()
        atual = self._url_atual()
        if atual.startswith(PORTAL_BASE):
            if rota_hash in atual:
                return
            if self._spa_carregado():
                try:
                    self.driver.execute_script("window.location.hash = arguments[0];", rota_hash)
                    time.sleep(0.4)
                    return
                except Exception:
                    pass
            self.driver.get(self._url_para_rota(rota))
        else:
            self.driver.get(PORTAL_BASE + rota_hash)
        if "filabra" in self._url_atual().lower():
            self._aguardar_saida_fila()
            atual = self._url_atual()
            if atual.startswith(PORTAL_BASE) and rota_hash not in atual:
                if self._spa_carregado():
                    try:
                        self.driver.execute_script("window.location.hash = arguments[0];", rota_hash)
                        time.sleep(0.4)
                    except Exception:
                        pass

    def navegar_para_loteria(self, loteria: str, rota_especial: bool = False) -> None:
        if rota_especial:
            rota_esp = LOTERIAS_ROTA_ESPECIAL.get(loteria)
            if not rota_esp:
                raise LoteriaNaoSuportadaError(f"Concurso especial não suportado para: {loteria}")
            self._navegar_rota(rota_esp)
            if self.resolver_age_gate():
                self.driver.get(self._url_para_rota(rota_esp))
                if "filabra" in self._url_atual().lower():
                    self._aguardar_saida_fila()
            self.resolver_cookies()
            return
        rota = LOTERIAS_ROTA.get(loteria)
        if not rota:
            raise LoteriaNaoSuportadaError(f"Loteria não suportada: {loteria}")
        self._navegar_rota(rota)
        if self.resolver_age_gate():
            # O portal redireciona para a home após confirmar a idade;
            # é preciso navegar novamente para a loteria.
            self.driver.get(self._url_para_rota(rota))
            if "filabra" in self._url_atual().lower():
                self._aguardar_saida_fila()
        if self._modalidade_indisponivel() and loteria in LOTERIAS_ROTA_ESPECIAL:
            # Modalidade indisponível na rota padrão: tenta o concurso
            # especial (ex.: Lotofácil da Independência / Mega-Sena Especial).
            rota_especial = LOTERIAS_ROTA_ESPECIAL[loteria]
            self._navegar_rota(rota_especial)
            if self.resolver_age_gate():
                self.driver.get(self._url_para_rota(rota_especial))
                if "filabra" in self._url_atual().lower():
                    self._aguardar_saida_fila()
        self.resolver_cookies()

    def _modalidade_indisponivel(self) -> bool:
        """Detecta se o portal retornou 'modalidade indisponível' na página."""
        try:
            body = self.driver.find_element("tag name", "body")
            texto = (body.text or "").lower()
            return "indispon" in texto
        except Exception:
            return False

    def resolver_age_gate(self) -> bool:
        """Clica em 'Sim' na tela de maior de 18 anos, se presente.

        Retorna True se o botão existia e foi clicado (portanto houve redirect).
        """
        try:
            el = self.driver.find_element("id", "botaosim")
            el.click()
            return True
        except Exception:
            return False

    def resolver_cookies(self) -> None:
        """Aceita o aviso de cookies, se presente."""
        try:
            from selenium.webdriver.common.by import By
            for candidato in ("Aceitar", "Aceito"):
                try:
                    el = self.driver.find_element(By.XPATH, f"//button[normalize-space()='{candidato}']")
                    el.click()
                    return
                except Exception:
                    continue
        except Exception:
            pass

    def fechar_alertas(self) -> None:
        """Fecha banners de alerta que sobrepõem o volante (#mensagem_alert e .alert)."""
        try:
            from selenium.webdriver.common.by import By
            for seletor in ("#mensagem_alert", ".alert .close", ".alert button.close"):
                try:
                    els = self.driver.find_elements(By.CSS_SELECTOR, seletor)
                    for el in els:
                        try:
                            if el.is_displayed():
                                el.click()
                        except Exception:
                            pass
                except Exception:
                    continue
        except Exception:
            pass

    def _esperar_elemento(self, by: str, value: str) -> Any:
        """Aguarda o elemento existir no DOM (SPA carrega dinamicamente).

        Tenta localizar diretamente primeiro (rápido p/ drivers fake/testes);
        se não encontrar e for um driver Selenium real (tem session_id),
        usa WebDriverWait como fallback.
        """
        try:
            el = self.driver.find_element(by, value)
            if el is not None:
                return el
        except Exception:
            pass
        if not hasattr(self.driver, "session_id"):
            return None
        try:
            from selenium.webdriver.support.ui import WebDriverWait
            from selenium.webdriver.support import expected_conditions as EC

            return WebDriverWait(self.driver, self.timeout).until(
                EC.presence_of_element_located((by, value))
            )
        except Exception:
            pass
        return self.driver.find_element(by, value)

    def _rolar_ate_elemento(self, el: Any) -> None:
        """Rola até o elemento e espera ficar clicável (evita 'element click intercepted')."""
        try:
            el.scroll_into_view()
        except Exception:
            pass
        try:
            self.driver.execute_script("arguments[0].scrollIntoView({block:'center'});", el)
        except Exception:
            pass
        try:
            from selenium.webdriver.support.ui import WebDriverWait
            from selenium.webdriver.support import expected_conditions as EC

            WebDriverWait(self.driver, self.timeout).until(EC.element_to_be_clickable(el))
        except Exception:
            pass

    @staticmethod
    def _id_numero(loteria: str, numero: int) -> str:
        return f"n{numero:02d}"

    @staticmethod
    def _id_trevo(loteria: str, trevo: int) -> str:
        return f"t{trevo}"

    @staticmethod
    def _id_carrinho(loteria: str) -> str:
        return "colocarnocarrinho"

    @staticmethod
    def _id_limpar(loteria: str) -> str:
        return "limparvolante"

    @staticmethod
    def _id_aumentar(loteria: str) -> str:
        return "aumentarnumero"

    @staticmethod
    def _id_diminuir(loteria: str) -> str:
        return "diminuirnumero"

    def _ler_qtd_dezenas(self) -> Optional[int]:
        """Lê a quantidade de dezenas ativa do volante (span dentro de .input-mais-menos)."""
        try:
            from selenium.webdriver.common.by import By
            el = self._esperar_elemento(By.CSS_SELECTOR, ".input-mais-menos > span")
            return int(el.text.strip())
        except Exception:
            return None

    def ajustar_qtd_dezenas(self, loteria: str, quantidade: int) -> None:
        """Ajusta o seletor de quantidade de dezenas do volante até o desejado."""
        from selenium.webdriver.common.by import By

        atual = self._ler_qtd_dezenas()
        if atual is None or atual == quantidade:
            return
        if quantidade > atual:
            el = self._esperar_elemento(By.ID, self._id_aumentar(loteria))
            for _ in range(quantidade - atual):
                el.click()
                novo = self._ler_qtd_dezenas()
                if novo is None or novo <= atual:
                    break
                atual = novo
        else:
            el = self._esperar_elemento(By.ID, self._id_diminuir(loteria))
            for _ in range(atual - quantidade):
                el.click()
                novo = self._ler_qtd_dezenas()
                if novo is None or novo >= atual:
                    break
                atual = novo

    # ── Retomada de sessão: apostas já presentes no carrinho ──────────────
    def _aguardar_overlay(self, timeout: float = 10.0) -> None:
        """Aguarda o overlay de carregamento (#dimScreen) do SPA desaparecer."""
        if not hasattr(self.driver, "session_id"):
            return
        fim = time.time() + timeout
        while time.time() < fim:
            try:
                overlay = self.driver.find_element("id", "dimScreen")
                if overlay is None or not overlay.is_displayed():
                    return
            except Exception:
                return
            time.sleep(0.1)

    @staticmethod
    def _extrair_jogo(jogo: Any) -> Tuple[List[int], List[int], Optional[int]]:
        """Normaliza um jogo (dict ou lista de números) em (numeros, trevos, mes)."""
        if isinstance(jogo, dict):
            numeros = [int(n) for n in (jogo.get("numeros") or [])]
            trevos = [int(t) for t in (jogo.get("trevos") or [])]
            mes = jogo.get("mes")
            return numeros, trevos, (int(mes) if mes is not None else None)
        return [int(n) for n in jogo], [], None

    @staticmethod
    def _chave_aposta(numeros: List[int], trevos: Optional[List[int]] = None,
                      mes: Optional[int] = None) -> Tuple[Tuple[int, ...], Tuple[int, ...], Optional[int]]:
        """Chave de identidade da aposta (dezenas e trevos ordenados + mês, se houver)."""
        nums = tuple(sorted(int(n) for n in (numeros or [])))
        trv = tuple(sorted(int(t) for t in (trevos or [])))
        return nums, trv, mes

    def _ler_concurso_atual(self) -> Optional[int]:
        """Lê o número do concurso exibido na página (ex.: 'Concurso nº 3100')."""
        try:
            body = self.driver.find_element("tag name", "body")
            texto = body.text or ""
            for padrao in (r"Concurso\s+n[º°o]?\s*:?\s*(\d{2,})", r"Concurso\s*:\s*(\d{2,})"):
                m = re.search(padrao, texto, re.IGNORECASE)
                if m:
                    return int(m.group(1))
        except Exception:
            pass
        return None

    def ler_apostas_no_carrinho(self, loteria: Optional[str] = None,
                                concurso: Optional[int] = None) -> List[Dict[str, Any]]:
        """Lê as apostas já inseridas no carrinho (para retomar sem duplicar).

        Fonte principal: localStorage `ngStorage-apostasIncluidas` (lista completa
        do carrinho, mantida pelo portal). Fallback: escopo Angular
        `listaApostas` da seção "Apostas recentes".

        Retorna lista de dicts: numeros, trevos, mes, modalidade, concurso.
        Filtra por modalidade da loteria e, quando informado, pelo concurso atual.
        """
        dados_brutos = None
        try:
            bruto = self.driver.execute_script(
                "return window.localStorage ? window.localStorage.getItem('ngStorage-apostasIncluidas') : null;"
            )
            if bruto:
                dados_brutos = json.loads(bruto) if isinstance(bruto, str) else bruto
        except Exception:
            dados_brutos = None

        if not isinstance(dados_brutos, list):
            try:
                bruto = self.driver.execute_script(
                    "var el=document.querySelector('.volantes-box');"
                    "if(!el || !window.angular) return null;"
                    "var s=window.angular.element(el).scope();"
                    "return JSON.stringify((s && s.listaApostas) || []);"
                )
                if bruto:
                    dados_brutos = json.loads(bruto) if isinstance(bruto, str) else bruto
            except Exception:
                dados_brutos = None
        if not isinstance(dados_brutos, list):
            return []

        modalidade_esperada = LOTERIAS_MODALIDADE.get(loteria) if loteria else None
        apostas: List[Dict[str, Any]] = []
        for item in dados_brutos:
            if not isinstance(item, dict):
                continue
            numeros = item.get("numerosSelecionados") or item.get("numeros") or []
            if not numeros:
                continue
            trevos = item.get("numerosSelecionadosMaisMilionariaTrevo") or item.get("trevos") or []
            mes_obj = item.get("mesDeSorte")
            mes = mes_obj.get("numero") if isinstance(mes_obj, dict) else item.get("mes")
            mes = int(mes) if mes not in (None, 0, "") else None

            modalidade = str(item.get("modalidade") or item.get("descricaoModalidade") or "")
            if modalidade_esperada and modalidade and modalidade.upper() != modalidade_esperada:
                continue

            concurso_item = item.get("concursoAlvo", item.get("concurso"))
            try:
                concurso_item = int(concurso_item) if concurso_item is not None else None
            except (TypeError, ValueError):
                concurso_item = None
            if concurso is not None and concurso_item is not None and concurso_item != concurso:
                continue

            apostas.append({
                "numeros": [int(n) for n in numeros],
                "trevos": [int(t) for t in trevos] if trevos else [],
                "mes": mes,
                "modalidade": modalidade,
                "concurso": concurso_item,
            })
        return apostas

    def _contar_apostas_no_carrinho(self) -> Optional[int]:
        """Contagem rápida de apostas no carrinho (ou None se indisponível)."""
        try:
            n = self.driver.execute_script(
                "try{var a=JSON.parse(window.localStorage.getItem('ngStorage-apostasIncluidas')||'[]');"
                "return Array.isArray(a)?a.length:null;}catch(e){return null;}"
            )
            return int(n) if n is not None else None
        except Exception:
            return None

    def _aguardar_aposta_no_carrinho(self, contagem_antes: Optional[int],
                                     timeout: float = 8.0) -> bool:
        """Aguarda o portal registrar a aposta recém-adicionada no carrinho."""
        if contagem_antes is None:
            return True
        esperado = contagem_antes + 1
        fim = time.time() + timeout
        while time.time() < fim:
            atual = self._contar_apostas_no_carrinho()
            if atual is not None and atual >= esperado:
                return True
            time.sleep(0.15)
        atual = self._contar_apostas_no_carrinho()
        return atual is not None and atual >= esperado

    def _aposta_esta_no_carrinho(self, chave: Tuple, loteria: str,
                                 concurso: Optional[int]) -> bool:
        try:
            for aposta in self.ler_apostas_no_carrinho(loteria=loteria, concurso=concurso):
                if self._chave_aposta(aposta["numeros"], aposta.get("trevos"), aposta.get("mes")) == chave:
                    return True
        except Exception:
            pass
        return False

    def preencher_volante(self, loteria: str, numeros: List[int], trevos: Optional[List[int]] = None) -> None:
        from selenium.webdriver.common.by import By

        self._aguardar_overlay()
        self.fechar_alertas()
        self.ajustar_qtd_dezenas(loteria, len(numeros))
        for num in numeros:
            el = self._esperar_elemento(By.ID, self._id_numero(loteria, num))
            self._rolar_ate_elemento(el)
            el.click()
        # Loterias com trevos (ex.: Mais Milionária) marcam os trevos no volante
        # após as dezenas (ids t1..t6).
        for trevo in trevos or []:
            el = self._esperar_elemento(By.ID, self._id_trevo(loteria, trevo))
            self._rolar_ate_elemento(el)
            el.click()

    def adicionar_ao_carrinho(self, loteria: str) -> None:
        from selenium.webdriver.common.by import By

        self._aguardar_overlay()
        self.fechar_alertas()
        el = self._esperar_elemento(By.ID, self._id_carrinho(loteria))
        self._rolar_ate_elemento(el)
        el.click()

    def limpar_volante(self, loteria: str) -> None:
        from selenium.webdriver.common.by import By

        self._aguardar_overlay()
        el = self._esperar_elemento(By.ID, self._id_limpar(loteria))
        self._rolar_ate_elemento(el)
        el.click()

    # ── Loteca (volante de 14 jogos 1/X/2) ────────────────────────────────
    def preencher_volante_loteca(self, palpites: List[List[str]]) -> None:
        """Preenche um volante da Loteca.

        palpites: 14 listas; cada uma contém '1' (mandante), 'X' (empate) e/ou
        '2' (visitante). Mais de um valor no mesmo jogo = duplo/triplo.

        Estrutura do portal (validada em 08/12/2026):
          table.tab-loteca tbody tr  (14 linhas)
          a.loteca_palpite          (3 por linha: coluna 1, X, coluna 2)
        """
        from selenium.webdriver.common.by import By

        self.fechar_alertas()
        rows = self.driver.find_elements(By.CSS_SELECTOR, "table.tab-loteca tbody tr")
        if len(rows) != 14:
            raise RuntimeError(f"Volante da Loteca com {len(rows)} jogo(s) (esperado 14).")
        mapa = {"1": 0, "X": 1, "2": 2}
        for i, opcoes in enumerate(palpites):
            links = rows[i].find_elements(By.CSS_SELECTOR, "a.loteca_palpite")
            for op in opcoes:
                idx = mapa.get(str(op).upper())
                if idx is None or idx >= len(links):
                    continue
                el = links[idx]
                self._rolar_ate_elemento(el)
                el.click()

    def _fechar_modal_confirmacao(self) -> None:
        """Aceita/fecha modais que aparecem após 'Colocar no Carrinho'."""
        for id_ in ("confirmarModalSim", "confirmarModalConfirmacao", "fecharModalAlerta"):
            try:
                el = self.driver.find_element("id", id_)
                if el.is_displayed():
                    el.click()
                    return
            except Exception:
                continue

    def realizar_apostas_loteca(
        self,
        volantes: List[List[List[str]]],
        progresso_callback: Optional[Callable[[Dict], None]] = None,
    ) -> None:
        """Preenche cada volante da Loteca e adiciona ao carrinho (para antes do pagamento)."""
        if not volantes:
            raise SemJogosError("Nenhum volante fornecido para aposta")

        self.navegar_para_loteria("loteca")
        for idx, volante in enumerate(volantes, start=1):
            try:
                self.limpar_volante("loteca")
            except Exception:
                pass
            self.preencher_volante_loteca(volante)
            self.adicionar_ao_carrinho("loteca")
            self._fechar_modal_confirmacao()
            if progresso_callback:
                progresso_callback({"jogo": idx, "total": len(volantes), "status": "preenchido"})

    def realizar_apostas(
        self,
        loteria: str,
        jogos: List[Any],
        progresso_callback: Optional[Callable[[Dict], None]] = None,
        apagar_antes_de_cada_jogo: bool = True,
        rota_especial: bool = False,
        retomar: bool = True,
    ) -> Dict[str, Any]:
        """Preenche cada jogo no volante e adiciona ao carrinho.

        Para ANTES do pagamento/conferência e mantém o navegador ABERTO para o
        usuário conferir e finalizar. Exige sessão logada no perfil do Chrome.
        `rota_especial=True` força a rota do concurso especial (ex.: Mega-Sena
        Especial em #/mega-sena/especial).

        Retomada (`retomar=True`, padrão): lê as apostas já presentes no
        carrinho do portal, ignora os jogos já inseridos (comparando dezenas/
        trevos ordenados e o concurso atual) e continua a partir do primeiro
        restante, limpando eventual volante parcialmente preenchido.
        Retorna um resumo: {"total", "inseridos", "ignorados"}.
        """
        if not jogos:
            raise SemJogosError("Nenhum jogo fornecido para aposta")

        self.navegar_para_loteria(loteria, rota_especial=rota_especial)

        concurso_atual: Optional[int] = None
        chaves_no_carrinho: Set[Tuple] = set()
        if retomar:
            concurso_atual = self._ler_concurso_atual()
            for aposta in self.ler_apostas_no_carrinho(loteria=loteria, concurso=concurso_atual):
                chaves_no_carrinho.add(
                    self._chave_aposta(aposta["numeros"], aposta.get("trevos"), aposta.get("mes"))
                )

        total = len(jogos)
        inseridos = 0
        ignorados = 0

        for idx, jogo in enumerate(jogos, start=1):
            numeros, trevos, mes = self._extrair_jogo(jogo)
            chave = self._chave_aposta(numeros, trevos, mes)

            if retomar and chave in chaves_no_carrinho:
                ignorados += 1
                if progresso_callback:
                    progresso_callback({
                        "jogo": idx,
                        "total": total,
                        "status": "ignorado",
                        "motivo": "ja_no_carrinho",
                    })
                continue

            ultimo_erro: Optional[Exception] = None
            for tentativa in range(2):
                try:
                    if apagar_antes_de_cada_jogo or tentativa > 0:
                        try:
                            self.limpar_volante(loteria)
                        except Exception:
                            pass
                    self.preencher_volante(loteria, numeros, trevos)
                    contagem_antes = self._contar_apostas_no_carrinho() if retomar else None
                    self.adicionar_ao_carrinho(loteria)
                    if retomar and not self._aguardar_aposta_no_carrinho(contagem_antes):
                        raise RuntimeError("Aposta não apareceu no carrinho após adicionar")
                    ultimo_erro = None
                    break
                except Exception as e:
                    ultimo_erro = e
                    # Confere se a aposta entrou apesar do erro (evita duplicar).
                    if retomar and self._aposta_esta_no_carrinho(chave, loteria, concurso_atual):
                        ultimo_erro = None
                        break
                    if tentativa == 0:
                        self._aguardar_overlay()
                        time.sleep(0.8)
                        continue
                    raise

            if ultimo_erro is not None:
                raise ultimo_erro
            chaves_no_carrinho.add(chave)
            inseridos += 1
            if progresso_callback:
                progresso_callback({"jogo": idx, "total": total, "status": "preenchido"})

        if retomar and inseridos == 0:
            # Todos os jogos já estavam no carrinho: limpa eventual volante parcial.
            try:
                self.limpar_volante(loteria)
            except Exception:
                pass

        return {"total": total, "inseridos": inseridos, "ignorados": ignorados}

    def fechar(self) -> None:
        """Fecha o navegador. Use apenas para abortar/limpar, não após sucesso."""
        try:
            self.driver.quit()
        except Exception:
            pass