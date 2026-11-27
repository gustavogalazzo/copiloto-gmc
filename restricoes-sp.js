// Ficha técnica fixa do caminhão do seu avô
const CAMINHAO_GMC = {
  modelo: "GMC 6-150",
  placa: "XXX-XX70",
  placaFinal: 0,
  carroceria: "aberta",
  pesoToneladas: 6.0,
  alturaMetros: 2.80,      // Cabine (~2,30m) + margem segura para carga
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

  // 1. ZMRC (Caminhões sem VUC): Seg-Sex 05h às 21h | Sáb 10h às 14h
  const zmrcAtiva =
    (diaSemana >= 1 && diaSemana <= 5 && horaDecimal >= 5 && horaDecimal < 21) ||
    (diaSemana === 6 && horaDecimal >= 10 && horaDecimal < 14);

  // 2. Rodízio Placa Final 0: Sexta-feira (dia 5), 07h-10h e 17h-20h
  const rodizioAtivo =
    diaSemana === 5 &&
    ((horaDecimal >= 7 && horaDecimal < 10) || (horaDecimal >= 17 && horaDecimal < 20));

  let motivo = "LIBERADO PARA CIRCULAR EM SP";
  if (rodizioAtivo) {
    motivo = "PROIBIDO: RODÍZIO PLACA 0 + ZMRC ATIVA";
  } else if (zmrcAtiva) {
    motivo = diaSemana === 6
      ? "PROIBIDO: ZMRC ATIVA ATÉ 14H"
      : "PROIBIDO: ZMRC ATIVA ATÉ 21H";
  }

  return {
    restrito: zmrcAtiva || rodizioAtivo,
    zmrcAtiva,
    rodizioAtivo,
    motivo
  };
}