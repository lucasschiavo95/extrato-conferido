"""Gera os documentos fictícios da demo e a leitura preparada deles.

Uso: python3 ferramentas/gerar_exemplos.py
Precisa de reportlab, pillow e numpy.
"""
import json, os, random
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas

RAIZ = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
FONTES = os.path.join(os.path.dirname(os.path.abspath(__file__)), "fontes")
SAIDA = os.path.join(RAIZ, "site", "exemplos")
random.seed(11); np.random.seed(11)

SALDO_INICIAL = 1843277
# dia, sentido, valor em centavos, linhas do histórico no extrato, histórico limpo, contraparte, conta, dúvida
L = [
 (3,"C",231840,["REC VENDAS CARTAO DEB","LOTE 004417"],"Vendas no cartão de débito","Adquirente cartão","3.1.01",""),
 (3,"D",326000,["PIX ENVIADO","MOINHO SAO BENTO ALIM REF NF 8841"],"Pix Moinho São Bento, NF 8841","Moinho São Bento","4.1.01",""),
 (4,"D",118736,["DEB AUT ENERGIA ELETRICA","UC 0099123 VENC 04/11"],"Energia elétrica, débito automático","Energia elétrica","4.2.02",""),
 (5,"D",987015,["FOLHA PAGTO SALARIOS 10/2026"],"Folha de pagamento de outubro","Folha de pagamento","2.1.03",""),
 (5,"C",145000,["PIX RECEBIDO","ESCOLA PEQUENO PASSO"],"Pix recebido Escola Pequeno Passo","Escola Pequeno Passo","3.1.01",""),
 (6,"D",8990,["TAR PACOTE SERVICOS PJ"],"Tarifa do pacote de serviços","Banco Modelo","4.3.01",""),
 (6,"C",674218,["REC VENDAS CARTAO CRED","LOTE 004463"],"Vendas no cartão de crédito","Adquirente cartão","3.1.01",""),
 (9,"D",420000,["PAGTO TITULO","IMOB CASA CLARA ALUGUEL 11/26"],"Aluguel de novembro, Imobiliária Casa Clara","Imobiliária Casa Clara","4.2.01",""),
 (10,"C",290575,["REC VENDAS CARTAO DEB","LOTE 004519"],"Vendas no cartão de débito","Adquirente cartão","3.1.01",""),
 (10,"D",193460,["PIX ENVIADO","LATICINIOS SERRA AZUL"],"Pix Laticínios Serra Azul","Laticínios Serra Azul","4.1.01",""),
 (12,"D",18740,["COMPRA CARTAO 4412","CP COM LTDA"],"Compra no cartão, CP Com Ltda","CP Com Ltda","4.2.05","O extrato só traz o nome abreviado da loja, sem dizer o que foi comprado."),
 (12,"C",24000,["PIX RECEBIDO","MARINA L S"],"Pix recebido Marina L S","Marina L S","3.1.01","Pix de pessoa física. Parece encomenda, mas pode ser outra coisa."),
 (16,"D",300000,["PIX ENVIADO","MARCOS A RIBEIRO"],"Pix Marcos A Ribeiro","Marcos A Ribeiro","2.3.01","Valor redondo para pessoa física. Pode ser retirada de sócio, salário ou serviço."),
 (16,"C",731892,["REC VENDAS CARTAO CRED","LOTE 004588"],"Vendas no cartão de crédito","Adquirente cartão","3.1.01",""),
 (17,"D",14990,["DEB ASSINATURA SISTEMA PDV"],"Assinatura do sistema de PDV","Sistema PDV","4.2.06",""),
 (17,"D",14990,["DEB ASSINATURA SISTEMA PDV"],"Assinatura do sistema de PDV","Sistema PDV","4.2.06",""),
 (18,"D",341522,["PAGTO DAS SIMPLES NACIONAL","PA 10/2026"],"DAS do Simples Nacional de outubro","Simples Nacional","2.1.02",""),
 (19,"D",112608,["PAGTO FGTS DIGITAL 10/2026"],"FGTS de outubro","FGTS","2.1.04",""),
 (19,"C",800000,["TED RECEBIDA","M A RIBEIRO"],"TED recebida M A Ribeiro","M A Ribeiro","2.1.05","Entrada alta de pessoa física. Pode ser empréstimo de sócio ou aporte, e a conta muda."),
 (23,"D",298000,["PIX ENVIADO","MOINHO SAO BENTO ALIM REF NF 8907"],"Pix Moinho São Bento, NF 8907","Moinho São Bento","4.1.01",""),
 (24,"D",12990,["DEB AUT INTERNET FIBRA"],"Internet, débito automático","Internet fibra","4.2.03",""),
 (25,"C",310730,["REC VENDAS CARTAO DEB","LOTE 004671"],"Vendas no cartão de débito","Adquirente cartão","3.1.01",""),
 (26,"D",42000,["PIX ENVIADO","GRAFICA PONTO E COR"],"Pix Gráfica Ponto e Cor","Gráfica Ponto e Cor","4.2.08",""),
 (27,"D",1050,["TAR PIX ENVIADO QTDE 6"],"Tarifa de Pix enviado","Banco Modelo","4.3.01",""),
 (30,"C",2367,["RENDIMENTO APLIC AUTOM"],"Rendimento da aplicação automática","Banco Modelo","3.1.02",""),
 (30,"C",698541,["REC VENDAS CARTAO CRED","LOTE 004702"],"Vendas no cartão de crédito","Adquirente cartão","3.1.01",""),
]

def brl(c):
    return f"{c/100:,.2f}".replace(",", "_").replace(".", ",").replace("_", ".")

def extrato():
    W, H = A4
    c = canvas.Canvas(os.path.join(SAIDA, "extrato-novembro.pdf"), pagesize=A4, invariant=1)
    c.setTitle("Extrato fictício")
    linhas, saldo = [], SALDO_INICIAL
    x_data, x_hist, x_doc, x_val, x_sal = 40, 84, 300, 452, 552

    def topo(p):
        c.setFillGray(.13); c.rect(0, H-58, W, 58, stroke=0, fill=1)
        c.setFillGray(1); c.setFont("Helvetica-Bold", 17); c.drawString(40, H-37, "BANCO MODELO")
        c.setFont("Helvetica", 7.5); c.drawRightString(W-40, H-28, "INTERNET BANKING EMPRESAS")
        c.drawRightString(W-40, H-39, f"EMITIDO EM 02/12/2026 08:14   PAG {p}/2")
        c.setFillGray(0); c.setFont("Helvetica-Bold", 8.5)
        c.drawString(40, H-78, "PADARIA TRIGO BOM LTDA"); c.setFont("Helvetica", 8)
        c.drawString(40, H-90, "AG 0001   CONTA 12345-6   CNPJ 00.000.000/0000-00")
        c.drawRightString(W-40, H-78, "EXTRATO DE CONTA CORRENTE"); c.drawRightString(W-40, H-90, "PERIODO 01/11/2026 A 30/11/2026")
        y = H-108; c.setFillGray(.88); c.rect(36, y-4, W-72, 14, stroke=0, fill=1); c.setFillGray(0)
        c.setFont("Helvetica-Bold", 7.5)
        c.drawString(x_data, y, "DATA"); c.drawString(x_hist, y, "HISTORICO"); c.drawString(x_doc, y, "DOCUMENTO")
        c.drawRightString(x_val, y, "VALOR R$"); c.drawRightString(x_sal, y, "SALDO R$")
        return y-18

    y = topo(1); c.setFont("Helvetica", 8.2)
    c.drawString(x_data, y, "30/10"); c.drawString(x_hist, y, "SALDO ANTERIOR"); c.drawRightString(x_sal, y, brl(saldo)+" C"); y -= 17
    dia_ant, pagina = None, 1
    for i, (dia, s, v, hist, limpo, quem, conta, duv) in enumerate(L):
        if i == 15:   # quebra de página no meio de um dia, como acontece de verdade
            c.setFont("Helvetica-Oblique", 7.5); c.drawRightString(W-40, y-6, "CONTINUA NA PROXIMA PAGINA")
            c.setFont("Helvetica", 6.4); c.setFillGray(.35)
            c.drawString(40, 46, "Sujeito a alteracoes ate o final do expediente bancario. Os saldos nao consideram cheques em compensacao.")
            c.drawString(40, 37, "Documento ficticio, criado para demonstracao. Nao representa instituicao, empresa ou transacao real.")
            c.showPage(); pagina = 2; y = topo(2); c.setFillGray(0); dia_ant = None
        saldo += v if s == "C" else -v
        assert saldo > 0, (dia, saldo)
        c.setFont("Helvetica", 8.2)
        if dia != dia_ant: c.drawString(x_data, y, f"{dia:02d}/11")
        dia_ant = dia
        rec = 5 if i % 7 == 3 else 0
        c.drawString(x_hist+rec, y, hist[0]); c.drawString(x_doc, y, f"{(i*7919+20417)%999999:06d}")
        c.drawRightString(x_val, y, brl(v)+(" D" if s == "D" else " C"))
        ultimo = i == len(L)-1 or L[i+1][0] != dia
        if ultimo: c.drawRightString(x_sal, y, brl(saldo)+" C")
        linhas.append(dict(pagina=pagina, data=f"2026-11-{dia:02d}", valor=v, sentido=s, historico=limpo, contraparte=quem,
                           conta=conta, duvida=duv, saldoApos=saldo if ultimo else None))
        y -= 10.5
        for h in hist[1:]:
            c.setFont("Helvetica", 7.4); c.drawString(x_hist+rec+8, y, h); y -= 10.5
        y -= 9
        if i == 6:
            c.setFont("Helvetica-Bold", 7); c.setFillGray(.4)
            c.drawString(x_hist, y, "*** ANTECIPE SEUS RECEBIVEIS. CONSULTE SEU GERENTE ***"); c.setFillGray(0); y -= 18
    y -= 4; c.setFont("Helvetica-Bold", 8.5); c.drawString(x_hist, y, "SALDO FINAL EM 30/11/2026"); c.drawRightString(x_sal, y, brl(saldo)+" C")
    y -= 14; c.setFont("Helvetica", 8); c.drawString(x_hist, y, "LIMITE CHEQUE ESPECIAL"); c.drawRightString(x_sal, y, "10.000,00")
    c.setFont("Helvetica", 6.4); c.setFillGray(.35)
    c.drawString(40, 37, "Documento ficticio, criado para demonstracao. Nao representa instituicao, empresa ou transacao real.")
    c.save()
    return linhas, saldo

def foto(papel, nome, angulo, fundo):
    """Põe o papel numa mesa, com giro, dobra, sombra e ruído de câmera."""
    p = papel.convert("RGB"); a = np.asarray(p).astype(float)
    h, w = a.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    a *= (0.93 + 0.07*np.sin(xx/w*3.0+.5))[..., None]
    dobra = np.exp(-((yy-h*.47-xx*.03)/7.0)**2)*22
    a = np.clip(a-dobra[..., None], 0, 255)
    p = Image.fromarray(a.astype("uint8"))
    W, H = int(w*1.22), int(h*1.13)
    mesa = np.zeros((H, W, 3)) + np.array(fundo)
    veio = np.cumsum(np.random.randn(H, 1), axis=0)*.5 + np.random.randn(H, W)*2
    mesa = np.clip(mesa+veio[..., None], 0, 255).astype("uint8")
    base = Image.fromarray(mesa).filter(ImageFilter.GaussianBlur(1))
    masc = Image.new("L", p.size, 255).rotate(angulo, expand=True, resample=Image.BICUBIC)
    giro = p.rotate(angulo, expand=True, resample=Image.BICUBIC)
    ox, oy = (W-giro.width)//2, (H-giro.height)//2
    somb = Image.new("L", (W, H), 0); somb.paste(masc, (ox+12, oy+16)); somb = somb.filter(ImageFilter.GaussianBlur(14))
    base = Image.composite(Image.new("RGB", (W, H), (18, 14, 12)), base, somb.point(lambda v: int(v*.55)))
    base.paste(giro, (ox, oy), masc)
    f = np.asarray(base).astype(float)
    yy, xx = np.mgrid[0:H, 0:W]
    f *= (1.05 - .28*(xx/W*.6+yy/H*.4))[..., None]
    f += np.random.randn(H, W, 1)*4
    Image.fromarray(np.clip(f, 0, 255).astype("uint8")).filter(ImageFilter.GaussianBlur(.6)).save(os.path.join(SAIDA, nome), quality=84)

def cupom():
    w, h = 620, 1010
    im = Image.new("RGB", (w, h), (246, 244, 238)); d = ImageDraw.Draw(im)
    f = lambda t: ImageFont.truetype(os.path.join(FONTES, "sharetm.ttf"), t)
    cor = (52, 50, 58); y = 40
    def centro(t, tam=25):
        nonlocal y; d.text((w/2, y), t, font=f(tam), fill=cor, anchor="ma"); y += tam+9
    def par(a, b, tam=25):
        nonlocal y; d.text((38, y), a, font=f(tam), fill=cor); d.text((w-38, y), b, font=f(tam), fill=cor, anchor="ra"); y += tam+10
    centro("CP COMERCIO DE FERRAGENS LTDA", 29); centro("CNPJ 00.000.000/0000-00"); centro("RUA DO EXEMPLO, 100"); y += 8
    centro("-"*42, 22); centro("CUPOM DE VENDA  No 003218"); centro("12/11/2026  16:42:07"); centro("-"*42, 22)
    par("001 RESISTENCIA FORNO 220V", ""); par("    1 UN x 129,90", "129,90")
    par("002 FITA ISOLANTE 20M", ""); par("    2 UN x 11,50", "23,00")
    par("003 DISJUNTOR 32A", ""); par("    1 UN x 34,50", "34,50")
    centro("-"*42, 22); par("TOTAL R$", "187,40", 36); par("CARTAO DEBITO FINAL 4412", "187,40"); y += 14
    centro("CLIENTE: PADARIA TRIGO BOM LTDA", 23); centro("OBRIGADO PELA PREFERENCIA"); y += 10; centro("DOCUMENTO FICTICIO PARA DEMONSTRACAO", 19)
    a = np.asarray(im).astype(float)      # impressão térmica desbotada numa faixa
    falha = np.zeros((h, w)); falha[:, 395:440] = .45
    a = a+(246-a)*falha[..., None]
    foto(Image.fromarray(a.astype("uint8")), "cupom-ferragens.jpg", -3.2, (118, 84, 58))

def recibo():
    w, h = 1180, 640
    im = Image.new("RGB", (w, h), (250, 247, 232)); d = ImageDraw.Draw(im)
    imp = lambda t, b=False: ImageFont.truetype(f"/usr/share/fonts/truetype/liberation/LiberationSans-{'Bold' if b else 'Regular'}.ttf", t)
    mao = ImageFont.truetype(os.path.join(FONTES, "caveat.ttf"), 54); mao.set_variation_by_axes([600])
    az, preto = (28, 48, 140), (40, 60, 50)
    d.rectangle((26, 26, w-26, h-26), outline=preto, width=4)
    d.text((60, 52), "RECIBO", font=imp(54, True), fill=preto)
    d.rectangle((w-420, 48, w-60, 122), outline=preto, width=3); d.text((w-405, 68), "R$", font=imp(34, True), fill=preto)
    d.text((w-330, 48), "350,00", font=ImageFont.truetype(os.path.join(FONTES, "caveat.ttf"), 66), fill=az)
    def campo(y, rot, txt, dx):
        d.text((60, y), rot, font=imp(26), fill=preto); d.line((dx, y+34, w-60, y+34), fill=preto, width=2)
        d.text((dx+16, y-26+random.randint(-3, 3)), txt, font=mao, fill=az)
    campo(178, "Recebi de", "Padaria Trigo Bom", 200)
    campo(254, "a quantia de", "trezentos e cinquenta reais", 230)
    campo(330, "referente a", "conserto do forno, mão de obra", 215)
    campo(406, "Data", "14 / 11 / 2026", 140)
    d.text((60, 482), "Forma de pagamento", font=imp(26), fill=preto); d.text((330, 454), "dinheiro", font=mao, fill=az)
    d.line((560, 560, w-80, 560), fill=preto, width=2); d.text((650, 498), "José C. Almeida", font=mao, fill=az)
    d.text((740, 568), "Assinatura", font=imp(22), fill=preto)
    d.text((60, 580), "Documento fictício para demonstração", font=imp(17), fill=(110, 120, 110))
    foto(im, "recibo-forno.jpg", 2.1, (92, 98, 104))

if __name__ == "__main__":
    os.makedirs(SAIDA, exist_ok=True)
    linhas, saldo = extrato(); cupom(); recibo()
    foto_ = "Lido de foto."
    dados = {"documentos": [
        {"arquivo": "extrato-novembro.pdf", "tipo": "extrato",
         "meta": {"emissor": "Banco Modelo", "titular": "Padaria Trigo Bom Ltda", "agencia": "0001", "conta": "12345-6", "inicio": "2026-11-01",
                  "fim": "2026-11-30", "saldoInicial": SALDO_INICIAL, "saldoFinal": saldo}, "lancamentos": linhas},
        {"arquivo": "cupom-ferragens.jpg", "tipo": "recibo", "meta": {"emissor": "CP Comércio de Ferragens Ltda"},
         "lancamentos": [dict(pagina=1, data="2026-11-12", valor=18740, sentido="D", historico="Resistência de forno, fita isolante e disjuntor",
                              contraparte="CP Comércio de Ferragens", conta="4.2.05", duvida="")]},
        {"arquivo": "recibo-forno.jpg", "tipo": "recibo", "meta": {"emissor": "José C. Almeida"},
         "lancamentos": [dict(pagina=1, data="2026-11-14", valor=35000, sentido="D", historico="Conserto do forno, mão de obra",
                              contraparte="José C. Almeida", conta="4.2.05", duvida="Pagamento em dinheiro a pessoa física. Veja se cabe retenção.")]},
    ]}
    with open(os.path.join(SAIDA, "leitura-preparada.json"), "w") as f: json.dump(dados, f, ensure_ascii=False, indent=1)
    print("saldo final", brl(saldo), "lançamentos", len(linhas))
