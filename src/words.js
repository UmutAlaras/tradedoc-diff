// TradeDoc Diff — words found in documents, in the languages we can read.
// This is about the documents, not the interface (that is src/i18n.js).
// Everything here is written folded: lower case, no accents ("stück" -> "stuck", "código" -> "codigo", "ß" -> "ss").
// To teach the reader a new language, add its words to the lists below.
(function (root) {
  'use strict';

  // Column headings. English lives in src/core.js; these are matched as whole words only.
  const HEADERS = {
    sku: [
      'artikelnummer', 'artikelnr', 'artikel nr', 'artikel no', 'artikel', 'art nr', 'artnr', 'materialnummer', 'material nr', 'teilenummer', 'produktnummer', 'sachnummer',
      'codigo', 'codigo de articulo', 'codigo articulo', 'codigo del articulo', 'codigo de producto', 'codigo producto', 'cod', 'articulo', 'referencia', 'no de articulo', 'n de articulo', 'numero de articulo',
      'code article', 'reference article', 'n article', 'no article', 'numero article', 'code produit', 'reference produit',
      'urun kodu', 'stok kodu', 'malzeme kodu', 'urun no', 'stok no', 'parca no', 'model no', 'kod',
      '货号', '貨號', '产品编号', '產品編號', '商品编号', '商品編號', '产品代码', '物料编码', '物料号', '料号', '料號', '型号', '型號', '款号', '款號', '品号', '编号', '編號'
    ],
    description: [
      'bezeichnung', 'artikelbezeichnung', 'warenbezeichnung', 'produktbezeichnung', 'beschreibung', 'artikelbeschreibung', 'warenbeschreibung', 'produkt', 'ware',
      'descripcion', 'descripcion de la mercancia', 'descripcion de mercancias', 'descripcion del producto', 'descripcion del articulo', 'denominacion', 'producto', 'mercancia', 'concepto',
      'designation', 'designation des marchandises', 'designation de la marchandise', 'libelle', 'produit', 'marchandise', 'description des marchandises',
      'aciklama', 'urun aciklamasi', 'urun adi', 'urun', 'mal tanimi', 'malin tanimi', 'esya tanimi', 'malin cinsi', 'cinsi', 'malzeme', 'malzeme adi', 'malzeme aciklamasi',
      '品名', '产品名称', '產品名稱', '商品名称', '商品名稱', '货物名称', '貨物名稱', '货名', '名称', '名稱', '描述', '产品描述', '货物描述', '品名及规格', '品名规格', '商品描述'
    ],
    hs_code: [
      'zolltarifnummer', 'zolltarifnr', 'zolltarif nr', 'warennummer', 'warentarifnummer', 'warentarifnr', 'statistische warennummer', 'taric code', 'hs nummer',
      'partida arancelaria', 'codigo arancelario', 'posicion arancelaria', 'fraccion arancelaria', 'codigo hs', 'codigo sa', 'codigo taric', 'ncm',
      'code sh', 'code hs', 'code douanier', 'position tarifaire', 'nomenclature douaniere', 'tarif douanier', 'numero tarifaire',
      'gtip no', 'gtip kodu', 'gtip numarasi', 'hs kodu', 'gumruk tarife no',
      'hs编码', 'hs編碼', '海关编码', '海關編碼', '商品编码', '商品編碼', '税则号', '稅則號', '税号', '税则号列'
    ],
    quantity: [
      'menge', 'gesamtmenge', 'liefermenge', 'rechnungsmenge', 'anzahl', 'stuckzahl', 'stueckzahl', 'stuck', 'stueck', 'stk',
      'cantidad', 'cantidad total', 'cant', 'ctd', 'unidades', 'uds', 'piezas',
      'quantite', 'quantite totale', 'qte', 'nombre de pieces', 'nb de pieces',
      'miktar', 'miktari', 'toplam miktar', 'adet', 'toplam adet', 'adedi',
      '数量', '數量', '总数量', '總數量', '总数', '數目', '件数量'
    ],
    unit: [
      'einheit', 'mengeneinheit', 'masseinheit', 'me',
      'unidad', 'unidad de medida', 'um', 'ud',
      'unite', 'unite de mesure',
      'birim', 'birimi', 'olcu birimi',
      '单位', '單位', '计量单位', '計量單位', '数量单位'
    ],
    cartons: [
      'no of cartons', 'no of ctns', 'number of cartons', 'total cartons',
      'kartons', 'karton', 'anzahl kartons', 'packstucke', 'packstuecke', 'anzahl packstucke', 'kolli', 'colli', 'anzahl kolli', 'kisten',
      'bultos', 'cajas', 'no de bultos', 'n de bultos', 'numero de bultos', 'no de cajas', 'numero de cajas', 'cartones',
      'colis', 'nb de colis', 'nombre de colis', 'nb colis', 'caisses',
      'koli', 'koli adedi', 'koli sayisi', 'kap', 'kap adedi', 'kap sayisi', 'kutu', 'kutu sayisi',
      '箱数', '箱數', '件数', '件數', '包装件数', '总箱数'
    ],
    carton_no: [
      'karton nr', 'kartonnummer', 'kartonnr', 'kolli nr', 'kollo nr', 'packstuck nr', 'packstucknummer',
      'no de caja', 'n de caja', 'numero de caja', 'no de bulto', 'n de bulto', 'numero de bulto',
      'n de colis', 'no de colis', 'numero de colis', 'n colis',
      'koli no', 'koli numarasi', 'kap no', 'kap numarasi', 'kutu no',
      '箱号', '箱號', '件号', '箱唛', '纸箱号'
    ],
    pcs_per_carton: [
      'stuck pro karton', 'stueck pro karton', 'stk pro karton', 'menge pro karton', 'stuck karton', 'stk karton',
      'piezas por caja', 'unidades por caja', 'cant por caja', 'uds por caja', 'piezas caja', 'uds caja',
      'pieces par colis', 'unites par colis', 'qte par colis', 'pieces par carton', 'pcs par carton',
      'koli ici adet', 'koli ici', 'koli ici miktar', 'koli basina adet', 'adet koli', 'kutu ici adet',
      '每箱数量', '每箱數量', '每箱件数', '箱装数', '装箱数', '每箱'
    ],
    net_weight: [
      'nettogewicht', 'netto gewicht', 'gewicht netto', 'netto', 'netto kg', 'gesamtnettogewicht',
      'peso neto', 'neto', 'peso neto kg', 'peso neto total',
      'poids net', 'poids net kg', 'poids net total',
      'net agirlik', 'net agirlik kg', 'toplam net agirlik', 'net kilo',
      '净重', '淨重', '总净重', '總淨重'
    ],
    gross_weight: [
      'bruttogewicht', 'brutto gewicht', 'gewicht brutto', 'brutto', 'brutto kg', 'gesamtbruttogewicht',
      'peso bruto', 'bruto', 'peso bruto kg', 'peso bruto total',
      'poids brut', 'brut', 'poids brut kg', 'poids brut total',
      'brut agirlik', 'brut agirlik kg', 'toplam brut agirlik', 'brut kilo', 'brut kg',
      '毛重', '总毛重', '總毛重'
    ],
    unit_price: [
      'einzelpreis', 'stuckpreis', 'stueckpreis', 'einheitspreis', 'preis', 'preis je einheit', 'e preis', 'ep',
      'precio unitario', 'precio', 'precio unidad', 'precio por unidad', 'p unitario', 'valor unitario',
      'prix unitaire', 'prix', 'prix unitaire ht', 'pu', 'p u', 'pu ht', 'valeur unitaire',
      'birim fiyat', 'birim fiyati', 'fiyat', 'fiyati',
      '单价', '單價', '价格'
    ],
    amount: [
      'gesamtpreis', 'gesamtbetrag', 'betrag', 'gesamt', 'gesamtwert', 'warenwert', 'wert', 'summe', 'g preis', 'positionswert',
      'importe', 'importe total', 'precio total', 'valor', 'valor total', 'monto', 'monto total',
      'montant', 'montant ht', 'montant total', 'prix total', 'total ht', 'valeur', 'valeur totale',
      'tutar', 'tutari', 'toplam tutar', 'toplam fiyat', 'toplam bedel', 'toplam', 'bedel',
      '金额', '金額', '总金额', '總金額', '总价', '總價', '总值', '總值', '合计金额'
    ],
    origin: [
      'ursprungsland', 'herkunftsland', 'ursprung', 'herkunft',
      'origen', 'pais de origen',
      'pays d origine', 'origine',
      'mense', 'mensei', 'mense ulke', 'mense ulkesi', 'mensei ulke',
      '原产国', '原產國', '原产地', '原產地', '产地', '產地'
    ]
  };

  // First words of a row under the table. Latin words must be whole words; Chinese has no word breaks.
  const TOTAL_WORDS = ['gesamt', 'gesamtsumme', 'gesamtbetrag', 'summe', 'endsumme', 'suma', 'suma total', 'importe total', 'montant total', 'totaux', 'genel toplam', 'toplam', '合计', '合計', '总计', '總計', '共计', '共計', '总额'];
  const SUBTOTAL_WORDS = ['zwischensumme', 'ubertrag', 'uebertrag', 'sous total', 'sous-total', 'suma parcial', 'suma y sigue', 'a reporter', '小计', '小計'];

  // Labels of totals written outside the table ("Gesamtmenge: 500").
  const DECLARED = {
    cartons: ['gesamtzahl der packstucke', 'anzahl packstucke', 'anzahl kartons', 'kartons gesamt', 'total de bultos', 'total bultos', 'numero de bultos', 'total cajas', 'total colis', 'nombre total de colis', 'nombre de colis', 'toplam koli', 'toplam kap', 'koli adedi', 'kap adedi', '总箱数', '總箱數', '总件数', '總件數', '合计箱数'],
    net_weight: ['gesamtnettogewicht', 'nettogewicht gesamt', 'netto gesamt', 'peso neto total', 'total peso neto', 'poids net total', 'total poids net', 'toplam net agirlik', 'toplam net', '总净重', '總淨重', '净重合计'],
    gross_weight: ['gesamtbruttogewicht', 'bruttogewicht gesamt', 'brutto gesamt', 'peso bruto total', 'total peso bruto', 'poids brut total', 'total poids brut', 'toplam brut agirlik', 'toplam brut', '总毛重', '總毛重', '毛重合计'],
    quantity: ['gesamtmenge', 'cantidad total', 'quantite totale', 'toplam miktar', 'toplam adet', '总数量', '總數量'],
    subtotal: ['zwischensumme', 'sous total', 'sous-total', 'ara toplam', '小计', '小計'],
    total_amount: ['rechnungsbetrag', 'gesamtbetrag', 'importe total', 'montant total', 'genel toplam', 'fatura toplami', '总金额', '總金額'],
    freight: ['fracht', 'frachtkosten', 'flete', 'fret', 'navlun ve sigorta', 'navlun & sigorta', 'navlun', '运费', '運費'],
    insurance: ['versicherung', 'seguro', 'assurance', 'sigorta', '保险费', '保險費']
  };

  // Charge lines inside the table. The whole first word must match.
  const CHARGES = ['fracht', 'frachtkosten', 'versandkosten', 'versand', 'verpackungskosten', 'versicherung', 'rabatt', 'skonto', 'flete', 'gastos de envio', 'descuento', 'fret', 'frais de port', 'frais de transport', 'frais d emballage', 'remise', '运费', '運費', '保险费', '保險費', '折扣', '手续费'];

  // Document details. Labels are looked for at the start of a cell.
  const DETAILS = {
    buyer: ['buyer', 'sold to', 'bill to', 'invoice to', 'customer', 'importer', 'messrs', 'purchaser', 'kaufer', 'kunde', 'rechnungsempfanger', 'rechnung an', 'comprador', 'cliente', 'facturar a', 'acheteur', 'client', 'facture a', 'alici', 'musteri', 'ithalatci', '买方', '買方', '买家', '客户', '客戶', '购货方'],
    consignee: ['consignee', 'consigned to', 'ship to', 'deliver to', 'empfanger', 'warenempfanger', 'consignatario', 'destinatario', 'enviar a', 'destinataire', 'livrer a', 'gonderilen', '收货人', '收貨人'],
    seller: ['seller', 'vendor', 'supplier', 'verkaufer', 'lieferant', 'vendedor', 'proveedor', 'vendeur', 'fournisseur', 'satici', 'tedarikci', '卖方', '賣方', '供货方'],
    shipper: ['shipper', 'consignor', 'sender', 'absender', 'versender', 'remitente', 'expedidor', 'expediteur', 'gonderici', 'gonderen', 'yukleyici', '发货人', '發貨人', '托运人'],
    exporter: ['exporter', 'ausfuhrer', 'exporteur', 'exportador', 'ihracatci', '出口商', '出口人'],
    delivery_term: ['terms of delivery', 'delivery terms', 'delivery term', 'terms of trade', 'trade terms', 'price terms', 'shipping terms', 'incoterms', 'incoterm', 'incoterms 2020', 'incoterms 2010', 'delivery', 'lieferbedingung', 'lieferbedingungen', 'condiciones de entrega', 'condicion de entrega', 'conditions de livraison', 'teslim sekli', 'teslim sarti', '贸易条款', '貿易條款', '贸易术语', '价格条款', '成交方式', '交货条件'],
    port_of_loading: ['port of loading', 'loading port', 'port of shipment', 'port of departure', 'airport of departure', 'yukleme limani', 'cikis limani', 'verladehafen', 'abgangshafen', 'puerto de carga', 'puerto de embarque', 'port de chargement', 'port d embarquement', '装运港', '裝運港', '装货港', '起运港'],
    port_of_discharge: ['port of discharge', 'discharge port', 'port of destination', 'destination port', 'final destination', 'airport of destination', 'tahliye limani', 'varis limani', 'bosaltma limani', 'varis yeri', 'loschhafen', 'loeschhafen', 'bestimmungshafen', 'zielhafen', 'puerto de descarga', 'puerto de destino', 'port de dechargement', 'port de destination', '卸货港', '卸貨港', '目的港'],
    origin: ['country of origin', 'origin of goods', 'origin country', 'origin', 'ursprungsland', 'herkunftsland', 'ursprung', 'pais de origen', 'origen', 'pays d origine', 'origine', 'mense ulke', 'mense ulkesi', 'mensei ulke', 'mensei', 'mense', '原产国', '原產國', '原产地', '原產地'],
    currency: ['currency', 'invoice currency', 'wahrung', 'moneda', 'divisa', 'devise', 'monnaie', 'para birimi', 'doviz', 'doviz cinsi', '币种', '幣種', '币别', '币制', '货币', '貨幣']
  };

  // Extra labels for the invoice, order and transport numbers. Matched on the original text, so accents stay.
  const REFERENCES = {
    invoice_number: ['ref invoice', 'rechnungsnummer', 'rechnungs-nr', 'rechnung nr', 'número de factura', 'numero de factura', 'factura nº', 'factura no', 'nº de factura', 'numéro de facture', 'numero de facture', 'n° de facture', 'facture n°', 'facture no', 'fatura numarası', 'fatura no', '发票号码', '發票號碼', '发票编号', '发票号', '發票號'],
    purchase_order: ['bestellnummer', 'bestell-nr', 'número de pedido', 'nº de pedido', 'pedido nº', 'pedido no', 'n° de commande', 'commande n°', 'sipariş no', '订单号码', '订单编号', '订单号', '訂單號'],
    transport_reference: ['konşimento no', '提单号', '提單號'],
    lc_number: ['akreditif no', 'akreditif numarası', 'akkreditivnummer', 'akkreditiv-nr', 'akkreditiv nr', 'crédito documentario nº', 'carta de crédito nº', 'crédit documentaire n°', '信用证号', '信用證號'],
    contract_number: ['sözleşme no', 'sözleşme numarası', 'kontrat no', 'vertragsnummer', 'vertrags-nr', 'vertrag nr', 'número de contrato', 'contrato nº', 'contrato no', 'numéro de contrat', 'contrat n°', 'contrat no', '合同号', '合同编号', '合同號']
  };

  const UNITS = {
    PCS: 'stueck stuecke unidad unidades ud uds pieza piezas pza pzas unite unites tane 件 个 個 只 支 台 条 張 张 pce',
    SETS: 'satz satze juego juegos jeu jeux 套 组',
    PAIRS: 'paar par pares paire paires 双 雙 对',
    DOZ: 'dutzend docena docenas douzaine 打',
    KG: 'kilogramm kilogramo kilogramos kilogramme kilogrammes 千克 公斤',
    M: 'metro metros 米',
    CTNS: 'karton kartons kiste kisten caja cajas bulto bultos carton cartons colis 箱'
  };

  const COUNTRIES = {
    TR: ['turkei', 'turquia', 'turquie', '土耳其'], CN: ['chine', '中国', '中國'], DE: ['alemania', 'allemagne', '德国', '德國'],
    US: ['estados unidos', 'etats unis', 'vereinigte staaten', '美国', '美國'], GB: ['reino unido', 'royaume uni', 'vereinigtes konigreich', 'grossbritannien', '英国', '英國'],
    IT: ['italien', 'italia', 'italie', '意大利'], FR: ['frankreich', 'francia', '法国', '法國'], ES: ['spanien', 'espana', 'espagne', '西班牙'],
    NL: ['niederlande', 'paises bajos', 'pays bas', '荷兰'], IN: ['indien', 'inde', '印度'], BD: ['bangladesch', '孟加拉国'], VN: ['越南'], PL: ['polen', 'polonia', 'pologne', '波兰']
  };

  // Currency names and signs that mean exactly one currency. "$" and "¥" alone do not.
  const CURRENCY_CODES = ['USD', 'EUR', 'GBP', 'TRY', 'CNY', 'JPY', 'CHF', 'CAD', 'AUD', 'NZD', 'HKD', 'SGD', 'SEK', 'NOK', 'DKK', 'PLN', 'CZK', 'HUF', 'RON', 'BGN', 'RUB', 'UAH', 'AED', 'SAR', 'QAR', 'KWD', 'EGP', 'MAD', 'ZAR', 'INR', 'PKR', 'BDT', 'VND', 'THB', 'IDR', 'MYR', 'PHP', 'KRW', 'TWD', 'MXN', 'BRL', 'CLP', 'COP', 'PEN', 'ARS', 'ILS'];
  const CURRENCY_NAMES = [
    [/us\s?\$|\bus dollars?\b|美元|美金/i, 'USD'], [/€|\beuros?\b|欧元|歐元/i, 'EUR'], [/£|\bpounds? sterling\b/i, 'GBP'],
    [/₺|(?:^|[^A-Za-z])TL(?![A-Za-z])/, 'TRY'], [/\brmb\b|人民币|人民幣|(?:^|[\d\s(])元/i, 'CNY'], [/日元/, 'JPY']
  ];

  // Document titles above the table, used to warn when the invoice and packing list are in the wrong boxes.
  const DOC_TITLES = {
    invoice: [
      'commercial invoice', 'proforma invoice', 'pro forma invoice', 'export invoice', 'tax invoice', 'customs invoice', 'invoice',
      'handelsrechnung', 'proformarechnung', 'ausfuhrrechnung', 'rechnung',
      'factura comercial', 'factura proforma', 'factura de exportacion', 'factura',
      'facture commerciale', 'facture proforma', 'facture d exportation', 'facture',
      'ticari fatura', 'proforma fatura', 'ihracat faturasi', 'fatura',
      '商业发票', '商業發票', '形式发票', '形式發票', '出口发票', '发票', '發票'
    ],
    packing: [
      'packing list', 'packing slip', 'packing note', 'weight list', 'weight and packing list',
      'packliste', 'lieferschein', 'verpackungsliste', 'gewichtsliste',
      'lista de empaque', 'lista de embalaje', 'nota de empaque', 'relacion de bultos',
      'liste de colisage', 'bordereau de colisage', 'bon de livraison',
      'ceki listesi', 'paketleme listesi', 'ambalaj listesi',
      '装箱单', '裝箱單', '包装单', '包裝單', '重量单'
    ]
  };

  root.TradeDocWords = { HEADERS, TOTAL_WORDS, SUBTOTAL_WORDS, DECLARED, CHARGES, DETAILS, REFERENCES, UNITS, COUNTRIES, CURRENCY_CODES, CURRENCY_NAMES, DOC_TITLES };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.TradeDocWords;
})(typeof globalThis !== 'undefined' ? globalThis : this);
