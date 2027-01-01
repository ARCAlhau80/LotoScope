import json
import pytest
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))


class FakeDriver:
    """Driver fake com memória de interações para testar a automação."""

    def __init__(self):
        self.current_url = ""
        self.clicked = []
        self.visited = []
        self.by = {}
        self.scrolled = []
        self.cart_json = None
        self.cart_extra = 0

    def get(self, url):
        self.visited.append(url)
        self.current_url = url

    def find_element(self, by, value):
        if by == "tag name" and value == "body":
            el = FakeElement("body", self)
            el._text = getattr(self, "body_text", "")
            return el
        return self.by.get((by, value))

    def execute_script(self, script, arg=None):
        if arg is not None:
            self.scrolled.append(getattr(arg, "id_", None))
        if self.cart_json is not None and "ngStorage-apostasIncluidas" in script:
            if "Array.isArray" in script:
                try:
                    base = json.loads(self.cart_json) if isinstance(self.cart_json, str) else self.cart_json
                    return len(base) + self.cart_extra
                except Exception:
                    return None
            return self.cart_json if isinstance(self.cart_json, str) else json.dumps(self.cart_json)
        return None

    def quit(self):
        self.quit_called = True


class FakeElement:
    def __init__(self, id_, driver):
        self.id_ = id_
        self.driver = driver
        self._text = None
        self._displayed = True

    def click(self):
        self.driver.clicked.append(self.id_)
        if self.id_ == "colocarnocarrinho":
            self.driver.cart_extra += 1

    def scroll_into_view(self):
        self.driver.scrolled.append(self.id_)

    def is_displayed(self):
        return self._displayed

    @property
    def text(self):
        return self._text if self._text is not None else self.id_


class TestAutomacaoCaixa:
    def test_abrir_portal(self):
        from shared.apostador.automacao import AutomacaoCaixa
        driver = FakeDriver()
        auto = AutomacaoCaixa(driver)
        auto.abrir_portal()
        assert "loteriasonline.caixa.gov.br" in driver.visited[0]

    def test_navegar_para_loteria_lotofacil(self):
        from shared.apostador.automacao import AutomacaoCaixa
        driver = FakeDriver()
        auto = AutomacaoCaixa(driver)
        auto.navegar_para_loteria("lotofacil")
        assert "#/lotofacil" in driver.visited[-1]

    def test_navegar_para_loteria_duplasena(self):
        from shared.apostador.automacao import AutomacaoCaixa
        driver = FakeDriver()
        auto = AutomacaoCaixa(driver)
        auto.navegar_para_loteria("duplasena")
        assert "#/dupla-sena" in driver.visited[-1]

    def test_preencher_volante_seleciona_cada_numero(self):
        from shared.apostador.automacao import AutomacaoCaixa
        driver = FakeDriver()
        for i in range(1, 26):
            driver.by[("id", f"n{i:02d}")] = FakeElement(f"n{i:02d}", driver)
        auto = AutomacaoCaixa(driver)
        auto.preencher_volante("lotofacil", [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15])
        assert driver.clicked == [f"n{i:02d}" for i in range(1, 16)]

    def test_preencher_volante_respeita_id_com_zero(self):
        from shared.apostador.automacao import AutomacaoCaixa
        driver = FakeDriver()
        for i in range(1, 10):
            driver.by[("id", f"n0{i}")] = FakeElement(f"n0{i}", driver)
        auto = AutomacaoCaixa(driver)
        auto.preencher_volante("lotofacil", [5])
        assert driver.clicked == ["n05"]

    def test_adicionar_ao_carrinho(self):
        from shared.apostador.automacao import AutomacaoCaixa
        driver = FakeDriver()
        driver.by[("id", "colocarnocarrinho")] = FakeElement("colocarnocarrinho", driver)
        auto = AutomacaoCaixa(driver)
        auto.adicionar_ao_carrinho("lotofacil")
        assert driver.clicked == ["colocarnocarrinho"]

    def test_limpar_volante(self):
        from shared.apostador.automacao import AutomacaoCaixa
        driver = FakeDriver()
        driver.by[("id", "limparvolante")] = FakeElement("limparvolante", driver)
        auto = AutomacaoCaixa(driver)
        auto.limpar_volante("lotofacil")
        assert driver.clicked == ["limparvolante"]

    def test_realizar_apostas_itera_jogos_e_reporta_progresso(self):
        from shared.apostador.automacao import AutomacaoCaixa
        driver = FakeDriver()
        for i in range(1, 26):
            driver.by[("id", f"n{i:02d}")] = FakeElement(f"n{i:02d}", driver)
        driver.by[("id", "limparvolante")] = FakeElement("limparvolante", driver)
        driver.by[("id", "colocarnocarrinho")] = FakeElement("colocarnocarrinho", driver)

        jogos = [list(range(1, 16)), list(range(2, 17))]
        progresso = []
        auto = AutomacaoCaixa(driver)
        auto.realizar_apostas("lotofacil", jogos, progresso_callback=lambda p: progresso.append(p))

        assert progresso == [{"jogo": 1, "total": 2, "status": "preenchido"}, {"jogo": 2, "total": 2, "status": "preenchido"}]
        assert "colocarnocarrinho" in driver.clicked
        assert driver.clicked.count("limparvolante") == 2

    def test_realizar_apostas_sem_jogos_lanca_erro(self):
        from shared.apostador.automacao import AutomacaoCaixa, SemJogosError
        auto = AutomacaoCaixa(FakeDriver())
        with pytest.raises(SemJogosError):
            auto.realizar_apostas("lotofacil", [])

    def test_selector_numero_loteria(self):
        from shared.apostador.automacao import AutomacaoCaixa
        assert AutomacaoCaixa._id_numero("lotofacil", 1) == "n01"
        assert AutomacaoCaixa._id_numero("lotofacil", 25) == "n25"

    def test_selector_carrinho_loteria(self):
        from shared.apostador.automacao import AutomacaoCaixa
        assert AutomacaoCaixa._id_carrinho("lotofacil") == "colocarnocarrinho"

    def test_selector_trevo_loteria(self):
        from shared.apostador.automacao import AutomacaoCaixa
        assert AutomacaoCaixa._id_trevo("maismilionaria", 1) == "t1"
        assert AutomacaoCaixa._id_trevo("maismilionaria", 6) == "t6"

    def test_preencher_volante_seleciona_dezenas_e_trevos(self):
        from shared.apostador.automacao import AutomacaoCaixa
        driver = FakeDriver()
        for i in range(1, 7):
            driver.by[("id", f"n{i:02d}")] = FakeElement(f"n{i:02d}", driver)
        for t in range(1, 7):
            driver.by[("id", f"t{t}")] = FakeElement(f"t{t}", driver)
        auto = AutomacaoCaixa(driver)
        auto.preencher_volante("maismilionaria", [1, 2, 3, 4, 5, 6], trevos=[3, 5])
        assert "n01" in driver.clicked and "n06" in driver.clicked
        assert "t3" in driver.clicked and "t5" in driver.clicked

    def test_realizar_apostas_com_trevos(self):
        from shared.apostador.automacao import AutomacaoCaixa
        driver = FakeDriver()
        for i in range(1, 7):
            driver.by[("id", f"n{i:02d}")] = FakeElement(f"n{i:02d}", driver)
        for t in range(1, 7):
            driver.by[("id", f"t{t}")] = FakeElement(f"t{t}", driver)
        driver.by[("id", "limparvolante")] = FakeElement("limparvolante", driver)
        driver.by[("id", "colocarnocarrinho")] = FakeElement("colocarnocarrinho", driver)
        auto = AutomacaoCaixa(driver)
        auto.realizar_apostas("maismilionaria", [{"numeros": [1, 2, 3, 4, 5, 6], "trevos": [3, 5]}])
        assert "t3" in driver.clicked and "t5" in driver.clicked
        assert "colocarnocarrinho" in driver.clicked

    def test_url_loteria_desconhecida_lanca_erro(self):
        from shared.apostador.automacao import AutomacaoCaixa, LoteriaNaoSuportadaError
        auto = AutomacaoCaixa(FakeDriver())
        with pytest.raises(LoteriaNaoSuportadaError):
            auto.navegar_para_loteria("loteria_fantasma")

    def test_rota_lotofacil_usa_rota_padrao(self):
        from shared.apostador.automacao import AutomacaoCaixa, PORTAL_URL
        driver = FakeDriver()
        auto = AutomacaoCaixa(driver)
        auto.navegar_para_loteria("lotofacil")
        assert driver.visited[-1] == PORTAL_URL.split("#/")[0] + "#/lotofacil"

    def test_fallback_rota_especial_quando_modalidade_indisponivel(self):
        from shared.apostador.automacao import AutomacaoCaixa, PORTAL_BASE
        driver = FakeDriver()
        driver.body_text = "Modalidade indisponível no momento"
        auto = AutomacaoCaixa(driver)
        auto.navegar_para_loteria("lotofacil")
        assert PORTAL_BASE + "#/lotofacil" in driver.visited
        assert driver.visited[-1] == PORTAL_BASE + "#/lotofacil/especial"

    def test_sem_fallback_quando_modalidade_disponivel(self):
        from shared.apostador.automacao import AutomacaoCaixa, PORTAL_BASE
        driver = FakeDriver()
        driver.body_text = "Escolha seus números"
        auto = AutomacaoCaixa(driver)
        auto.navegar_para_loteria("lotofacil")
        assert driver.visited[-1] == PORTAL_BASE + "#/lotofacil"

    def test_rota_especial_megasena_direta(self):
        from shared.apostador.automacao import AutomacaoCaixa, PORTAL_BASE
        driver = FakeDriver()
        auto = AutomacaoCaixa(driver)
        auto.navegar_para_loteria("megasena", rota_especial=True)
        assert driver.visited[-1] == PORTAL_BASE + "#/mega-sena/especial"

    def test_navegar_mesma_rota_nao_recarrega_pagina(self):
        from shared.apostador.automacao import AutomacaoCaixa, PORTAL_BASE
        driver = FakeDriver()
        url = PORTAL_BASE + "?qfqid=abc&qfts=123#/mega-sena/especial"
        driver.current_url = url
        auto = AutomacaoCaixa(driver)
        auto.navegar_para_loteria("megasena", rota_especial=True)
        assert driver.visited == []
        assert driver.current_url == url

    def test_navegar_preserva_tokens_de_fila_na_url(self):
        from shared.apostador.automacao import AutomacaoCaixa, PORTAL_BASE
        driver = FakeDriver()
        driver.current_url = PORTAL_BASE + "?qfqid=abc&qfts=123#/home"
        auto = AutomacaoCaixa(driver)
        auto.navegar_para_loteria("megasena", rota_especial=True)
        assert driver.visited[-1] == PORTAL_BASE + "?qfqid=abc&qfts=123#/mega-sena/especial"

    def test_rota_especial_loteria_sem_especial_lanca_erro(self):
        from shared.apostador.automacao import AutomacaoCaixa, LoteriaNaoSuportadaError
        auto = AutomacaoCaixa(FakeDriver())
        with pytest.raises(LoteriaNaoSuportadaError):
            auto.navegar_para_loteria("quina", rota_especial=True)

    def test_fallback_megasena_para_mega_sena_especial(self):
        from shared.apostador.automacao import AutomacaoCaixa, PORTAL_BASE
        driver = FakeDriver()
        driver.body_text = "Modalidade indisponível no momento"
        auto = AutomacaoCaixa(driver)
        auto.navegar_para_loteria("megasena")
        assert PORTAL_BASE + "#/mega-sena" in driver.visited
        assert driver.visited[-1] == PORTAL_BASE + "#/mega-sena/especial"

    def test_sem_fallback_para_loteria_sem_concurso_especial(self):
        from shared.apostador.automacao import AutomacaoCaixa, PORTAL_BASE
        driver = FakeDriver()
        driver.body_text = "Modalidade indisponível no momento"
        auto = AutomacaoCaixa(driver)
        auto.navegar_para_loteria("quina")
        assert driver.visited[-1] == PORTAL_BASE + "#/quina"

    def test_resolver_age_gate_clica_sim(self):
        from shared.apostador.automacao import AutomacaoCaixa
        driver = FakeDriver()
        driver.by[("id", "botaosim")] = FakeElement("botaosim", driver)
        auto = AutomacaoCaixa(driver)
        auto.resolver_age_gate()
        assert driver.clicked == ["botaosim"]

    def test_resolver_age_gate_sem_botao_nao_quebra(self):
        from shared.apostador.automacao import AutomacaoCaixa
        driver = FakeDriver()
        auto = AutomacaoCaixa(driver)
        auto.resolver_age_gate()
        assert driver.clicked == []

    def test_navegar_renavega_apos_age_gate(self):
        from shared.apostador.automacao import AutomacaoCaixa, PORTAL_BASE
        driver = FakeDriver()
        driver.by[("id", "botaosim")] = FakeElement("botaosim", driver)
        auto = AutomacaoCaixa(driver)
        auto.navegar_para_loteria("lotofacil")
        assert driver.visited.count(PORTAL_BASE + "#/lotofacil") == 2

    def test_preencher_volante_espera_por_elemento(self):
        from shared.apostador.automacao import AutomacaoCaixa
        driver = FakeDriver()
        driver.by[("id", "n01")] = FakeElement("n01", driver)
        auto = AutomacaoCaixa(driver)
        auto.preencher_volante("lotofacil", [1])
        assert driver.clicked == ["n01"]

    def test_preencher_volante_rola_ate_elemento(self):
        from shared.apostador.automacao import AutomacaoCaixa
        driver = FakeDriver()
        driver.by[("id", "n01")] = FakeElement("n01", driver)
        auto = AutomacaoCaixa(driver)
        auto.preencher_volante("lotofacil", [1])
        assert "n01" in driver.scrolled

    def test_fechar_alertas_clica_fechar(self):
        from shared.apostador.automacao import AutomacaoCaixa
        driver = FakeDriver()
        fechar = FakeElement("close_btn", driver)
        fechar.is_displayed = lambda: True
        driver.find_elements = lambda by, value: [fechar] if value == ".alert .close" else []
        auto = AutomacaoCaixa(driver)
        auto.fechar_alertas()
        assert "close_btn" in driver.clicked

    def test_fechar_alertas_sem_alerta_nao_quebra(self):
        from shared.apostador.automacao import AutomacaoCaixa
        driver = FakeDriver()
        driver.find_elements = lambda by, value: []
        auto = AutomacaoCaixa(driver)
        auto.fechar_alertas()
        assert driver.clicked == []

    def test_nao_fecha_navegador_apos_preencher(self):
        from shared.apostador.automacao import AutomacaoCaixa
        driver = FakeDriver()
        for i in range(1, 26):
            driver.by[("id", f"n{i:02d}")] = FakeElement(f"n{i:02d}", driver)
        driver.by[("id", "colocarnocarrinho")] = FakeElement("colocarnocarrinho", driver)
        driver.by[("id", "limparvolante")] = FakeElement("limparvolante", driver)
        auto = AutomacaoCaixa(driver)
        auto.realizar_apostas("lotofacil", [list(range(1, 16))])
        assert not getattr(driver, "quit_called", False)

    def test_adicionar_ao_carrinho_nao_interage_com_login(self):
        from shared.apostador.automacao import AutomacaoCaixa
        driver = FakeDriver()
        # Sem carrinho disponível (não logado) e sem login a clicar
        auto = AutomacaoCaixa(driver)
        try:
            auto.adicionar_ao_carrinho("lotofacil")
        except Exception:
            pass
        # Nenhum clique em elementos de login
        assert "botaosim" not in driver.clicked
        assert driver.clicked == []


class TestAjustarQtdDezenas:
    def _setup_volante(self, valor_atual, driver):
        valor = FakeElement("valor_atual", driver)
        valor._text = str(valor_atual)
        driver.by[("css selector", ".input-mais-menos > span")] = valor
        mais = FakeElement("aumentarnumero", driver)
        menos = FakeElement("diminuirnumero", driver)
        driver.by[("id", "aumentarnumero")] = mais
        driver.by[("id", "diminuirnumero")] = menos
        return mais, menos

    def test_nao_clica_quando_qtd_ja_igual(self):
        from shared.apostador.automacao import AutomacaoCaixa
        driver = FakeDriver()
        self._setup_volante(15, driver)
        auto = AutomacaoCaixa(driver)
        auto.ajustar_qtd_dezenas("lotofacil", 15)
        assert driver.clicked == []

    def test_aumenta_ate_a_qtd_desejada(self):
        from shared.apostador.automacao import AutomacaoCaixa
        driver = FakeDriver()
        mais, menos = self._setup_volante(15, driver)
        # Simula que cada clique no + incrementa o valor
        def fake_click():
            driver.clicked.append(mais.id_)
            valor = driver.by[("css selector", ".input-mais-menos > span")]
            valor._text = str(int(valor._text) + 1)
        mais.click = fake_click
        auto = AutomacaoCaixa(driver)
        auto.ajustar_qtd_dezenas("lotofacil", 17)
        assert driver.clicked == ["aumentarnumero", "aumentarnumero"]

    def test_diminui_ate_a_qtd_desejada(self):
        from shared.apostador.automacao import AutomacaoCaixa
        driver = FakeDriver()
        mais, menos = self._setup_volante(20, driver)
        def fake_click():
            driver.clicked.append(menos.id_)
            valor = driver.by[("css selector", ".input-mais-menos > span")]
            valor._text = str(int(valor._text) - 1)
        menos.click = fake_click
        auto = AutomacaoCaixa(driver)
        auto.ajustar_qtd_dezenas("lotofacil", 18)
        assert driver.clicked == ["diminuirnumero", "diminuirnumero"]

    def test_preencher_volante_ajusta_qtd_antes_de_clicar(self):
        from shared.apostador.automacao import AutomacaoCaixa
        driver = FakeDriver()
        mais, menos = self._setup_volante(15, driver)
        def fake_click():
            driver.clicked.append(mais.id_)
            valor = driver.by[("css selector", ".input-mais-menos > span")]
            valor._text = str(int(valor._text) + 1)
        mais.click = fake_click
        for i in range(1, 18):
            driver.by[("id", f"n{i:02d}")] = FakeElement(f"n{i:02d}", driver)
        auto = AutomacaoCaixa(driver)
        auto.preencher_volante("lotofacil", list(range(1, 17)))
        assert driver.clicked.count("aumentarnumero") == 1
        assert "n01" in driver.clicked and "n16" in driver.clicked

    def test_megasena_ajusta_de_6_para_20(self):
        from shared.apostador.automacao import AutomacaoCaixa
        driver = FakeDriver()
        mais, menos = self._setup_volante(6, driver)
        def fake_click():
            driver.clicked.append(mais.id_)
            valor = driver.by[("css selector", ".input-mais-menos > span")]
            valor._text = str(int(valor._text) + 1)
        mais.click = fake_click
        auto = AutomacaoCaixa(driver)
        auto.ajustar_qtd_dezenas("megasena", 20)
        assert driver.clicked == ["aumentarnumero"] * 14

    def test_preencher_volante_megasena_20_dezenas(self):
        from shared.apostador.automacao import AutomacaoCaixa
        driver = FakeDriver()
        mais, menos = self._setup_volante(6, driver)
        def fake_click():
            driver.clicked.append(mais.id_)
            valor = driver.by[("css selector", ".input-mais-menos > span")]
            valor._text = str(int(valor._text) + 1)
        mais.click = fake_click
        for i in range(1, 21):
            driver.by[("id", f"n{i:02d}")] = FakeElement(f"n{i:02d}", driver)
        auto = AutomacaoCaixa(driver)
        auto.preencher_volante("megasena", list(range(1, 21)))
        assert driver.clicked.count("aumentarnumero") == 14
        assert "n01" in driver.clicked and "n20" in driver.clicked


class TestModoAttach:
    def test_criar_driver_attach_usa_debugger_address(self):
        from shared.apostador.automacao import criar_driver_attach
        import types
        capturado = {}

        def fake_chrome(**kwargs):
            capturado["kwargs"] = kwargs
            return "FAKE_DRIVER"

        fake_cls = types.SimpleNamespace(Chrome=fake_chrome)
        driver = criar_driver_attach(porta=9222, _chrome_cls=fake_cls.Chrome, _opts_cls=None)
        assert driver == "FAKE_DRIVER"

    def test_criar_driver_attach_configura_debugger_address(self):
        from shared.apostador.automacao import criar_driver_attach
        import types

        chamadas = {}

        class FakeOpts:
            def __init__(self):
                self.exp = []
                self.args = []

            def add_experimental_option(self, k, v):
                self.exp.append((k, v))

            def add_argument(self, a):
                self.args.append(a)

        def fake_chrome(options=None, **kwargs):
            chamadas["options"] = options
            return "FAKE_DRIVER"

        fake_cls = types.SimpleNamespace(Chrome=fake_chrome)
        criar_driver_attach(porta=9222, _chrome_cls=fake_cls.Chrome, _opts_cls=FakeOpts)
        opts = chamadas["options"]
        assert ("debuggerAddress", "127.0.0.1:9222") in opts.exp

    def test_criar_driver_novo_usa_user_data_dir(self):
        from shared.apostador.automacao import criar_driver_novo
        import types

        chamadas = {}

        class FakeOpts:
            def __init__(self):
                self.args = []

            def add_argument(self, a):
                self.args.append(a)

        def fake_chrome(options=None, **kwargs):
            chamadas["options"] = options
            return "FAKE_DRIVER"

        fake_cls = types.SimpleNamespace(Chrome=fake_chrome)
        criar_driver_novo(user_data_dir=r"C:\temp\perfil", _chrome_cls=fake_cls.Chrome, _opts_cls=FakeOpts, headless=False)
        opts = chamadas["options"]
        assert any("user-data-dir=C:\\temp\\perfil" in a for a in opts.args)


class TestRetomadaSessao:
    """Retomada: lê apostas já no carrinho, limpa volante parcial e continua."""

    def _setup_megasena(self, driver, cart_bets=None, body_text="Concurso nº 3100"):
        driver.body_text = body_text
        if cart_bets is not None:
            driver.cart_json = json.dumps(cart_bets)
        for i in range(1, 61):
            driver.by[("id", f"n{i:02d}")] = FakeElement(f"n{i:02d}", driver)
        driver.by[("id", "limparvolante")] = FakeElement("limparvolante", driver)
        driver.by[("id", "colocarnocarrinho")] = FakeElement("colocarnocarrinho", driver)

    def test_retomada_ignora_apostas_ja_no_carrinho_e_continua(self):
        from shared.apostador.automacao import AutomacaoCaixa
        driver = FakeDriver()
        self._setup_megasena(driver, cart_bets=[{
            "modalidade": "MEGA_SENA",
            "numerosSelecionados": [1, 2, 6, 25, 26, 53],
            "concursoAlvo": 3100,
        }])
        jogos = [[1, 2, 6, 25, 26, 53], [1, 2, 8, 25, 28, 53]]
        progresso = []
        auto = AutomacaoCaixa(driver)
        resumo = auto.realizar_apostas(
            "megasena", jogos, progresso_callback=progresso.append, rota_especial=True
        )
        assert resumo == {"total": 2, "inseridos": 1, "ignorados": 1}
        assert progresso == [
            {"jogo": 1, "total": 2, "status": "ignorado", "motivo": "ja_no_carrinho"},
            {"jogo": 2, "total": 2, "status": "preenchido"},
        ]
        assert driver.clicked.count("colocarnocarrinho") == 1
        assert "n06" not in driver.clicked  # aposta já existente não é preenchida
        assert "n28" in driver.clicked  # aposta restante é preenchida
        assert driver.clicked.index("limparvolante") < driver.clicked.index("n08")

    def test_retomada_todas_ja_no_carrinho_limpa_volante_parcial_e_nao_adiciona(self):
        from shared.apostador.automacao import AutomacaoCaixa
        driver = FakeDriver()
        driver.body_text = "Concurso nº 3100"
        driver.cart_json = json.dumps([{
            "modalidade": "MEGA_SENA",
            "numerosSelecionados": [1, 2, 6, 25, 26, 53],
            "concursoAlvo": 3100,
        }])
        driver.by[("id", "limparvolante")] = FakeElement("limparvolante", driver)
        driver.by[("id", "colocarnocarrinho")] = FakeElement("colocarnocarrinho", driver)
        auto = AutomacaoCaixa(driver)
        resumo = auto.realizar_apostas("megasena", [[1, 2, 6, 25, 26, 53]])
        assert resumo == {"total": 1, "inseridos": 0, "ignorados": 1}
        assert "colocarnocarrinho" not in driver.clicked
        assert driver.clicked == ["limparvolante"]

    def test_retomada_nao_confunde_modalidade_nem_concurso(self):
        from shared.apostador.automacao import AutomacaoCaixa
        driver = FakeDriver()
        self._setup_megasena(driver, cart_bets=[
            {"modalidade": "MEGA_SENA", "numerosSelecionados": [1, 2, 3, 4, 5, 6], "concursoAlvo": 3101},
            {"modalidade": "QUINA", "numerosSelecionados": [1, 2, 3, 4, 5], "concursoAlvo": 3100},
        ])
        auto = AutomacaoCaixa(driver)
        resumo = auto.realizar_apostas("megasena", [[1, 2, 3, 4, 5, 6]], rota_especial=True)
        assert resumo == {"total": 1, "inseridos": 1, "ignorados": 0}
        assert driver.clicked.count("colocarnocarrinho") == 1

    def test_retomada_compara_trevos_ordenados(self):
        from shared.apostador.automacao import AutomacaoCaixa
        driver = FakeDriver()
        driver.body_text = ""
        driver.cart_json = json.dumps([{
            "modalidade": "MAIS_MILIONARIA",
            "numerosSelecionados": [1, 2, 3, 4, 5, 6],
            "numerosSelecionadosMaisMilionariaTrevo": [3, 5],
        }])
        for i in range(1, 7):
            driver.by[("id", f"n{i:02d}")] = FakeElement(f"n{i:02d}", driver)
            driver.by[("id", f"t{i}")] = FakeElement(f"t{i}", driver)
        driver.by[("id", "limparvolante")] = FakeElement("limparvolante", driver)
        driver.by[("id", "colocarnocarrinho")] = FakeElement("colocarnocarrinho", driver)
        auto = AutomacaoCaixa(driver)
        jogos = [
            {"numeros": [1, 2, 3, 4, 5, 6], "trevos": [5, 3]},  # mesma aposta (ordem difere)
            {"numeros": [1, 2, 3, 4, 5, 6], "trevos": [1, 2]},  # trevos diferentes: nova
        ]
        resumo = auto.realizar_apostas("maismilionaria", jogos)
        assert resumo == {"total": 2, "inseridos": 1, "ignorados": 1}
        assert "t3" not in driver.clicked and "t5" not in driver.clicked
        assert "t1" in driver.clicked and "t2" in driver.clicked

    def test_retomada_desligada_preenche_tudo(self):
        from shared.apostador.automacao import AutomacaoCaixa
        driver = FakeDriver()
        self._setup_megasena(driver, cart_bets=[{
            "modalidade": "MEGA_SENA",
            "numerosSelecionados": [1, 2, 6, 25, 26, 53],
            "concursoAlvo": 3100,
        }])
        auto = AutomacaoCaixa(driver)
        resumo = auto.realizar_apostas(
            "megasena", [[1, 2, 6, 25, 26, 53]], rota_especial=True, retomar=False
        )
        assert resumo == {"total": 1, "inseridos": 1, "ignorados": 0}
        assert driver.clicked.count("colocarnocarrinho") == 1

    def test_ler_apostas_no_carrinho_le_localstorage_e_filtra(self):
        from shared.apostador.automacao import AutomacaoCaixa
        driver = FakeDriver()
        driver.cart_json = json.dumps([
            {"modalidade": "MEGA_SENA", "numerosSelecionados": [1, 2, 6, 25, 26, 53],
             "numerosSelecionadosMaisMilionariaTrevo": [], "concursoAlvo": 3100},
            {"modalidade": "MEGA_SENA", "numerosSelecionados": [1, 2, 3, 4, 5, 6],
             "concursoAlvo": 3101},
            {"modalidade": "QUINA", "numerosSelecionados": [3, 4, 5, 6, 7],
             "concursoAlvo": 3100},
        ])
        auto = AutomacaoCaixa(driver)
        apostas = auto.ler_apostas_no_carrinho(loteria="megasena", concurso=3100)
        assert len(apostas) == 1
        assert apostas[0]["numeros"] == [1, 2, 6, 25, 26, 53]
        assert apostas[0]["modalidade"] == "MEGA_SENA"
        assert apostas[0]["concurso"] == 3100

    def test_chave_aposta_independe_da_ordem(self):
        from shared.apostador.automacao import AutomacaoCaixa
        assert (AutomacaoCaixa._chave_aposta([53, 26, 25, 6, 2, 1])
                == AutomacaoCaixa._chave_aposta([1, 2, 6, 25, 26, 53]))


if __name__ == '__main__':
    pytest.main([__file__, '-v'])