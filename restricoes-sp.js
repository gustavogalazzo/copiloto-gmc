// Ficha técnica fixa do caminhão do seu avô
const CAMINHAO_GMC = {
  modelo: "GMC 6-150",
  placa: "XXX-XX70",
  placaFinal: 0,
  carroceria: "aberta",
  pesoToneladas: 6.0,
  alturaMetros: 3.00,      // Padrão inicial: Carga Média (ajustável na engrenagem: 2,40m / 3,00m / 3,60m)
  larguraMetros: 2.20,
  comprimentoMetros: 6.50
};

// Polígono do Minianel Viário / Centro Expandido de SP (ZMRC e Rodízio)
const POLIGONO_CENTRO_EXPANDIDO_SP = {
  type: "Feature",
  properties: { nome: "Centro Expandido / ZMRC São Paulo" },
  geometry: {
    type: "Polygon",
    coordinates: [[
      [-46.7335, -23.5165], // Cebolão (Tietê / Pinheiros)
      [-46.6300, -23.5155], // Marginal Tietê (Ponte das Bandeiras)
      [-46.5785, -23.5245], // Marginal Tietê / Salim Farah Maluf
      [-46.5760, -23.5750], // Av. Salim Farah Maluf / Anhaia Melo
      [-46.6080, -23.6180], // Complexo Maria Maluf / Tancredo Neves
      [-46.6650, -23.6150], // Av. dos Bandeirantes
      [-46.6995, -23.6060], // Ponte Eng. Ary Torres / Marginal Pinheiros
      [-46.7320, -23.5550], // Marginal Pinheiros (Jaguaré)
      [-46.7335, -23.5165]  // Fecha perímetro
    ]]
  }
};

// Principais Vias Estruturais Restritas (VER) fora do Centro Expandido de SP
const VIAS_ESTRUTURAIS_RESTRITAS_SP = {
  type: "FeatureCollection",
  features: [
    {
      type: "Feature",
      properties: { id: "ver-francisco-morato", nome: "Av. Prof. Francisco Morato", horario: "Seg-Sex 05h–21h | Sáb 10h–14h" },
      geometry: { type: "LineString", coordinates: [[-46.7085, -23.5735], [-46.7235, -23.5880], [-46.7395, -23.6030]] }
    },
    {
      type: "Feature",
      properties: { id: "ver-giovanni-gronchi", nome: "Av. Giovanni Gronchi", horario: "Seg-Sex 05h–21h | Sáb 10h–14h" },
      geometry: { type: "LineString", coordinates: [[-46.7210, -23.5975], [-46.7325, -23.6150], [-46.7385, -23.6310]] }
    },
    {
      type: "Feature",
      properties: { id: "ver-roberto-marinho", nome: "Av. Jornalista Roberto Marinho", horario: "Seg-Sex 05h–21h | Sáb 10h–14h" },
      geometry: { type: "LineString", coordinates: [[-46.6955, -23.6115], [-46.6780, -23.6215], [-46.6635, -23.6295]] }
    },
    {
      type: "Feature",
      properties: { id: "ver-roque-petroni", nome: "Av. Roque Petroni Júnior", horario: "Seg-Sex 05h–21h | Sáb 10h–14h" },
      geometry: { type: "LineString", coordinates: [[-46.6995, -23.6215], [-46.6930, -23.6255], [-46.6855, -23.6295]] }
    },
    {
      type: "Feature",
      properties: { id: "ver-washington-luis", nome: "Av. Washington Luís (Aeroporto)", horario: "Seg-Sex 05h–21h | Sáb 10h–14h" },
      geometry: { type: "LineString", coordinates: [[-46.6635, -23.6155], [-46.6630, -23.6360], [-46.6685, -23.6560]] }
    },
    {
      type: "Feature",
      properties: { id: "ver-abraao-morais", nome: "Av. Prof. Abraão de Morais", horario: "Seg-Sex 05h–21h | Sáb 10h–14h" },
      geometry: { type: "LineString", coordinates: [[-46.6255, -23.6165], [-46.6215, -23.6345], [-46.6185, -23.6490]] }
    },
    {
      type: "Feature",
      properties: { id: "ver-anhaia-mello", nome: "Av. Prof. Luiz Ignácio de Anhaia Mello", horario: "Seg-Sex 05h–21h | Sáb 10h–14h" },
      geometry: { type: "LineString", coordinates: [[-46.5780, -23.5780], [-46.5585, -23.5875], [-46.5350, -23.5965]] }
    },
    {
      type: "Feature",
      properties: { id: "ver-radial-leste", nome: "Av. Radial Leste (Alcântara Machado / Melo Freire)", horario: "Seg-Sex 05h–21h | Sáb 10h–14h" },
      geometry: { type: "LineString", coordinates: [[-46.6050, -23.5480], [-46.5750, -23.5415], [-46.5400, -23.5390], [-46.5050, -23.5410]] }
    },
    {
      type: "Feature",
      properties: { id: "ver-cruzeiro-sul", nome: "Av. Cruzeiro do Sul (Santana / Canindé)", horario: "Seg-Sex 05h–21h | Sáb 10h–14h" },
      geometry: { type: "LineString", coordinates: [[-46.6255, -23.5240], [-46.6248, -23.5040], [-46.6242, -23.4850]] }
    },
    {
      type: "Feature",
      properties: { id: "ver-inajar-souza", nome: "Av. Inajar de Souza", horario: "Seg-Sex 05h–21h | Sáb 10h–14h" },
      geometry: { type: "LineString", coordinates: [[-46.6855, -23.5055], [-46.6895, -23.4855], [-46.6930, -23.4680]] }
    },
    {
      type: "Feature",
      properties: { id: "ver-raimundo-magalhaes", nome: "Av. Raimundo Pereira de Magalhães (Pirituba)", horario: "Seg-Sex 05h–21h | Sáb 10h–14h" },
      geometry: { type: "LineString", coordinates: [[-46.7055, -23.5110], [-46.7195, -23.4955], [-46.7325, -23.4795]] }
    },
    {
      type: "Feature",
      properties: { id: "ver-morumbi", nome: "Av. Morumbi", horario: "Seg-Sex 05h–21h | Sáb 10h–14h" },
      geometry: { type: "LineString", coordinates: [[-46.7025, -23.6195], [-46.7130, -23.6065], [-46.7185, -23.5930]] }
    }
  ]
};

// Base offline embutida de pontes, viadutos, pontilhões ferroviários e túneis baixos de SP
const PONTES_VIADUTOS_BAIXOS_SP_BASE = [
  { lat: -23.5208, lng: -46.7032, alturaMax: 2.70, via: "Pontilhão da Lapa (Rua Guaicurus / CPTM)" },
  { lat: -23.5172, lng: -46.6815, alturaMax: 3.10, via: "Passagem Inferior Água Branca (Rua Francisco Matarazzo)" },
  { lat: -23.5238, lng: -46.6665, alturaMax: 3.20, via: "Passagem Subterrânea Barra Funda / Pacaembu" },
  { lat: -23.5015, lng: -46.7245, alturaMax: 3.40, via: "Pontilhão Ferroviário de Pirituba (Av. Mutinga)" },
  { lat: -23.4820, lng: -46.7425, alturaMax: 3.30, via: "Pontilhão de Perus / Jaraguá (CPTM Linha 7)" },
  { lat: -23.5535, lng: -46.6310, alturaMax: 3.50, via: "Viaduto do Glicério / Baixada do Glicério" },
  { lat: -23.5465, lng: -46.6385, alturaMax: 3.60, via: "Túnel Anhangabaú / Prestes Maia" },
  { lat: -23.5565, lng: -46.6625, alturaMax: 3.50, via: "Passagem Subterrânea Av. Paulista / Consolação" },
  { lat: -23.5885, lng: -46.6550, alturaMax: 3.80, via: "Túnel Ayrton Senna (Ibirapuera)" },
  { lat: -23.5935, lng: -46.6895, alturaMax: 3.80, via: "Túnel Jânio Quadros / Presidente Juscelino" },
  { lat: -23.5865, lng: -46.6965, alturaMax: 3.80, via: "Túnel Max Feffer / Ponte Cidade Jardim" },
  { lat: -23.5565, lng: -46.6015, alturaMax: 3.10, via: "Pontilhão da Mooca (Rua da Mooca / CPTM)" },
  { lat: -23.5405, lng: -46.5755, alturaMax: 3.30, via: "Pontilhão do Tatuapé (Rua Melo Freire / CPTM)" },
  { lat: -23.5865, lng: -46.6095, alturaMax: 3.20, via: "Pontilhão do Ipiranga (Rua dos Patriotas / CPTM)" },
  { lat: -23.6215, lng: -46.6785, alturaMax: 3.50, via: "Viaduto Santo Amaro / Av. dos Bandeirantes" },
  { lat: -23.5325, lng: -46.7420, alturaMax: 3.60, via: "Passagem Inferior Ceagesp / Av. Gastão Vidigal" },
  { lat: -23.5245, lng: -46.6155, alturaMax: 3.40, via: "Pontilhão do Pari / Av. do Estado (CPTM)" },
  { lat: -23.6530, lng: -46.7055, alturaMax: 3.40, via: "Passagem Inferior Largo Treze / Santo Amaro" }
];

// Base offline embutida dos principais radares fixos de SP (garante alerta mesmo sem internet)
const RADARES_FIXOS_SP_BASE = [
  { lat: -23.5152, lng: -46.7268, limite: 70, via: "Marginal Tietê (Ponte dos Remédios)" },
  { lat: -23.5122, lng: -46.7045, limite: 70, via: "Marginal Tietê (Ponte do Piqueri)" },
  { lat: -23.5105, lng: -46.6870, limite: 70, via: "Marginal Tietê (Ponte da Freguesia do Ó)" },
  { lat: -23.5145, lng: -46.6615, limite: 70, via: "Marginal Tietê (Ponte da Casa Verde)" },
  { lat: -23.5155, lng: -46.6305, limite: 70, via: "Marginal Tietê (Ponte das Bandeiras)" },
  { lat: -23.5188, lng: -46.6062, limite: 70, via: "Marginal Tietê (Ponte Vila Guilherme)" },
  { lat: -23.5225, lng: -46.5835, limite: 70, via: "Marginal Tietê (Ponte Tatuapé)" },
  { lat: -23.5295, lng: -46.7312, limite: 70, via: "Marginal Pinheiros (Ponte do Jaguaré)" },
  { lat: -23.5555, lng: -46.7165, limite: 70, via: "Marginal Pinheiros (Ponte Cidade Universitária)" },
  { lat: -23.5785, lng: -46.7052, limite: 70, via: "Marginal Pinheiros (Ponte Eusébio Matoso)" },
  { lat: -23.6015, lng: -46.6975, limite: 70, via: "Marginal Pinheiros (Ponte Cidade Jardim)" },
  { lat: -23.6195, lng: -46.7010, limite: 70, via: "Marginal Pinheiros (Ponte Morumbi)" },
  { lat: -23.6435, lng: -46.7120, limite: 70, via: "Marginal Pinheiros (Ponte João Dias)" },
  { lat: -23.4955, lng: -46.7195, limite: 50, via: "Av. Raimundo Pereira de Magalhães (Pirituba)" },
  { lat: -23.4795, lng: -46.7325, limite: 50, via: "Av. Raimundo Pereira de Magalhães (Jaraguá)" },
  { lat: -23.4855, lng: -46.6895, limite: 50, via: "Av. Inajar de Souza" },
  { lat: -23.4985, lng: -46.6780, limite: 50, via: "Av. Eng. Caetano Álvares" },
  { lat: -23.5415, lng: -46.5765, limite: 50, via: "Av. Salim Farah Maluf" },
  { lat: -23.5780, lng: -46.5655, limite: 50, via: "Av. Prof. Luiz Ignácio Anhaia Mello" },
  { lat: -23.5390, lng: -46.5280, limite: 60, via: "Av. Radial Leste (Penha)" },
  { lat: -23.5415, lng: -46.4715, limite: 60, via: "Av. Radial Leste (Itaquera)" },
  { lat: -23.5245, lng: -46.4455, limite: 60, via: "Av. Jacu-Pêssego" },
  { lat: -23.5685, lng: -46.6410, limite: 60, via: "Av. 23 de Maio" },
  { lat: -23.6125, lng: -46.6685, limite: 60, via: "Av. dos Bandeirantes" },
  { lat: -23.6350, lng: -46.6635, limite: 60, via: "Av. Washington Luís" },
  { lat: -23.6685, lng: -46.6520, limite: 50, via: "Av. Cupecê" },
  { lat: -23.5880, lng: -46.7310, limite: 50, via: "Av. Eliseu de Almeida" },
  { lat: -23.5290, lng: -46.7395, limite: 50, via: "Av. Queiroz Filho / Ceagesp" }
];

// Avalia as regras de SP em tempo real para placa final 0
function verificarRestricoesSP(dataAgora = new Date()) {
  const sp = new Date(dataAgora.toLocaleString("en-US", { timeZone: "America/Sao_Paulo" }));
  const diaSemana = sp.getDay(); // 0=Dom, 1=Seg, 2=Ter, 3=Qua, 4=Qui, 5=Sex, 6=Sáb
  const horaDecimal = sp.getHours() + sp.getMinutes() / 60;

  // 1. ZMRC + Vias Estruturais Restritas (VER): Seg-Sex 05h às 21h | Sáb 10h às 14h
  const zmrcAtiva =
    (diaSemana >= 1 && diaSemana <= 5 && horaDecimal >= 5 && horaDecimal < 21) ||
    (diaSemana === 6 && horaDecimal >= 10 && horaDecimal < 14);

  // 2. Rodízio Placa Final 0: Sexta-feira (dia 5), 07h-10h e 17h-20h
  const rodizioAtivo =
    diaSemana === 5 &&
    ((horaDecimal >= 7 && horaDecimal < 10) || (horaDecimal >= 17 && horaDecimal < 20));

  let motivo = "LIBERADO PARA CIRCULAR EM SP";
  if (rodizioAtivo) {
    motivo = "PROIBIDO: RODÍZIO PLACA 0 + ZMRC / VER";
  } else if (zmrcAtiva) {
    motivo = diaSemana === 6
      ? "PROIBIDO: ZMRC E VIAS RESTRITAS ATÉ 14H"
      : "PROIBIDO: ZMRC E VIAS RESTRITAS ATÉ 21H";
  }

  return {
    restrito: zmrcAtiva || rodizioAtivo,
    zmrcAtiva,
    rodizioAtivo,
    motivo
  };
}