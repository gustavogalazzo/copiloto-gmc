let map, marcadorCaminhao, marcadorDestino, camadaRota, camadaZmrc, camadaRadares;
let posicaoAtual = [-23.5050, -46.7100]; // Posição inicial padrão (Pirituba / Zona Oeste SP)
let ultimoAvisoFalado = "Sistema iniciado. Pronto para navegar.";

// Estado de Alarme Sonoro e Zona Restrita (ZMRC / Rodízio)
let audioCtx = null;
let alertaAreaJaEmitido = false;
let alertaAproximacaoEmitido = false;
let ultimoAlertaInvasaoTimestamp = 0;

// Estado de Navegação Curva a Curva e Recálculo Automático
let passosRota = [];
let indicePassoAtual = 0;
let coordenadasRotaAtual = [];
let linhaRotaTurf = null;
let destinoAtual = null; // { lng, lat, nome }
let recalculandoRota = false;
let ultimoRecalculoTimestamp = 0;
let leiturasForaDaRota = 0;

// Estado de Radares Fixos
let listaRadares = [...RADARES_FIXOS_SP_BASE];
let ultimoRadarAlertadoIdx = -1;

// Estado de Marcação Manual no Mapa e Simulação
let modoMarcacao = null; // 'casa' | 'trabalho' | null
let intervaloSimulacao = null;

window.addEventListener("DOMContentLoaded", () => {
  iniciarMapa();
  carregarRadaresSP();
  atualizarStatusRestricao();
  setInterval(atualizarStatusRestricao, 30000);
  iniciarRastreamentoGPS();
  manterTelaAcesa();
  registrarServiceWorker();

  // Desbloqueia o áudio do navegador assim que qualquer botão for tocado
  document.addEventListener("click", desbloquearAudio, { passive: true });
  document.addEventListener("touchstart", desbloquearAudio, { passive: true });
});

function desbloquearAudio() {
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    if (!audioCtx) {
      audioCtx = new AudioContextClass();
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume();
    }
  } catch (e) {}
}

// =========================================================================
// GERADOR DE ALARME SONORO NATIVO (100% OFFLINE VIA WEB AUDIO API)
// =========================================================================

function tocarAlarmeSonoro(tipo = "invasao") {
  try {
    desbloquearAudio();
    if (!audioCtx) return;

    const agora = audioCtx.currentTime;

    if (tipo === "aproximacao") {
      // 2 bipes graves de pré-aviso (400m antes da ZMRC)
      const tons = [
        { freq: 620, inicio: 0.0, duracao: 0.22 },
        { freq: 520, inicio: 0.30, duracao: 0.28 }
      ];
      tons.forEach((t) => emitirBipe(agora + t.inicio, t.freq, t.duracao, "triangle", 0.7));
    } else {
      // Sirene urgente de 3 pulsos agudos (invasão da zona restrita)
      const tons = [
        { freq: 880, inicio: 0.0, duracao: 0.22 },
        { freq: 1175, inicio: 0.26, duracao: 0.22 },
        { freq: 880, inicio: 0.52, duracao: 0.32 }
      ];
      tons.forEach((t) => emitirBipe(agora + t.inicio, t.freq, t.duracao, "sawtooth", 0.85));
    }
  } catch (e) {}
}

function emitirBipe(tempoInicio, frequencia, duracao, onda = "triangle", volume = 0.8) {
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();

  osc.type = onda;
  osc.frequency.setValueAtTime(frequencia, tempoInicio);

  gain.gain.setValueAtTime(0.001, tempoInicio);
  gain.gain.exponentialRampToValueAtTime(volume, tempoInicio + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.001, tempoInicio + duracao);

  osc.connect(gain);
  gain.connect(audioCtx.destination);

  osc.start(tempoInicio);
  osc.stop(tempoInicio + duracao + 0.02);
}

function iniciarMapa() {
  if (typeof L === "undefined") {
    mostrarAviso("ERRO: SEM INTERNET PARA CARREGAR O MAPA", "erro");
    return;
  }

  map = L.map("map", { zoomControl: false }).setView(posicaoAtual, 13);

  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "© OpenStreetMap"
  }).addTo(map);

  if (typeof POLIGONO_CENTRO_EXPANDIDO_SP !== "undefined") {
    camadaZmrc = L.geoJSON(POLIGONO_CENTRO_EXPANDIDO_SP, {
      style: { color: "#dc2626", weight: 3, fillColor: "#ef4444", fillOpacity: 0.16 }
    }).addTo(map);
  }

  camadaRadares = L.layerGroup().addTo(map);
  desenharRadaresNoMapa();

  marcadorCaminhao = L.circleMarker(posicaoAtual, {
    radius: 12,
    fillColor: "#2563eb",
    color: "#ffffff",
    weight: 4,
    fillOpacity: 1
  }).addTo(map).bindPopup("Caminhão GMC 6-150");

  map.on("click", (e) => {
    if (!modoMarcacao) return;
    concluirMarcacaoNoMapa(e.latlng.lat, e.latlng.lng);
  });
}

function mostrarAviso(texto, tipo = "neutro") {
  const el = document.getElementById("aviso-tela");
  if (!el) return;
  el.innerText = texto;
  el.className = `aviso-${tipo}`;
}

function atualizarStatusRestricao() {
  if (typeof verificarRestricoesSP !== "function") return;
  const status = verificarRestricoesSP();
  const bar = document.getElementById("status-bar");
  const titulo = document.getElementById("status-titulo");

  titulo.innerText = status.motivo;
  if (status.restrito) {
    bar.className = "status-restrito";
    if (camadaZmrc) camadaZmrc.setStyle({ fillOpacity: 0.22, color: "#dc2626" });
  } else {
    bar.className = "status-livre";
    if (camadaZmrc) camadaZmrc.setStyle({ fillOpacity: 0.05, color: "#16a34a" });
  }
}

// =========================================================================
// RADARES FIXOS DE SÃO PAULO (CACHE OFFLINE + OVERPASS API GRATUITA)
// =========================================================================

async function carregarRadaresSP() {
  const cacheStr = localStorage.getItem("radares_sp_cache");
  const cacheData = localStorage.getItem("radares_sp_timestamp");
  const seteDiasMs = 7 * 24 * 60 * 60 * 1000;

  if (cacheStr && cacheData && (Date.now() - Number(cacheData) < seteDiasMs)) {
    try {
      const salvos = JSON.parse(cacheStr);
      if (Array.isArray(salvos) && salvos.length > 0) {
        listaRadares = salvos;
        desenharRadaresNoMapa();
        return;
      }
    } catch (e) {}
  }

  try {
    const queryOverpass = `[out:json][timeout:15];node["highway"="speed_camera"](-23.75,-46.85,-23.38,-46.36);out body;`;
    const resp = await fetch("https://overpass-api.de/api/interpreter", {
      method: "POST",
      body: queryOverpass
    });
    const data = await resp.json();

    if (data && data.elements && data.elements.length > 0) {
      const radaresOsm = data.elements.map((el) => ({
        lat: el.lat,
        lng: el.lon,
        limite: el.tags && el.tags.maxspeed ? parseInt(el.tags.maxspeed, 10) || 60 : 60,
        via: (el.tags && (el.tags.name || el.tags.ref)) || "Via monitorada SP"
      }));

      listaRadares = [...RADARES_FIXOS_SP_BASE, ...radaresOsm];
      localStorage.setItem("radares_sp_cache", JSON.stringify(listaRadares));
      localStorage.setItem("radares_sp_timestamp", String(Date.now()));
      desenharRadaresNoMapa();
    }
  } catch (e) {}
}

function desenharRadaresNoMapa() {
  if (!camadaRadares) return;
  camadaRadares.clearLayers();

  listaRadares.forEach((r) => {
    L.circleMarker([r.lat, r.lng], {
      radius: 5,
      fillColor: "#f59e0b",
      color: "#000000",
      weight: 1.5,
      fillOpacity: 0.9
    }).addTo(camadaRadares);
  });
}

function verificarProximidadeRadar(lng, lat) {
  if (typeof turf === "undefined" || listaRadares.length === 0) return;

  const pontoCaminhao = turf.point([lng, lat]);
  let radarProximoIdx = -1;
  let menorDist = 99999;

  for (let i = 0; i < listaRadares.length; i++) {
    const r = listaRadares[i];
    if (Math.abs(r.lat - lat) > 0.005 || Math.abs(r.lng - lng) > 0.005) continue;

    const distMetros = turf.distance(pontoCaminhao, turf.point([r.lng, r.lat]), { units: "kilometers" }) * 1000;
    if (distMetros < 320 && distMetros < menorDist) {
      menorDist = Math.round(distMetros);
      radarProximoIdx = i;
    }
  }

  const boxRadar = document.getElementById("alerta-radar");
  if (radarProximoIdx !== -1) {
    const radar = listaRadares[radarProximoIdx];
    document.getElementById("radar-limite").innerText = radar.limite;
    document.getElementById("radar-dist").innerText = menorDist;
    boxRadar.classList.remove("oculto");

    if (ultimoRadarAlertadoIdx !== radarProximoIdx) {
      ultimoRadarAlertadoIdx = radarProximoIdx;
      falar(`Atenção! Radar fixo à frente. Limite de ${radar.limite} quilômetros por hora.`);
    }
  } else {
    boxRadar.classList.add("oculto");
    if (menorDist > 450) {
      ultimoRadarAlertadoIdx = -1;
    }
  }
}

// =========================================================================
// GPS CONTÍNUO + DETECÇÃO DE SAÍDA DA ROTA E ZONA DE RESTRIÇÃO
// =========================================================================

function iniciarRastreamentoGPS() {
  if (!("geolocation" in navigator)) return;

  navigator.geolocation.watchPosition(
    (pos) => {
      if (intervaloSimulacao) return;
      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;
      const kmh = pos.coords.speed ? Math.round(pos.coords.speed * 3.6) : 0;
      atualizarPosicaoCaminhao(lat, lng, kmh);
    },
    (err) => console.warn("Aguardando sinal de GPS:", err.message),
    { enableHighAccuracy: true, maximumAge: 2000, timeout: 10000 }
  );
}

function atualizarPosicaoCaminhao(lat, lng, kmh = 0) {
  posicaoAtual = [lat, lng];

  if (marcadorCaminhao) marcadorCaminhao.setLatLng(posicaoAtual);
  if (map && !modoMarcacao) {
    map.panTo(posicaoAtual);
  }

  document.getElementById("velocidade-valor").innerText = kmh;

  verificarInvasaoAreaProibida(lng, lat);
  verificarProximidadeRadar(lng, lat);
  verificarSaidaDaRota(lng, lat);
  atualizarNavegacaoCurvaACurva(lng, lat);
}

async function verificarSaidaDaRota(lng, lat) {
  if (typeof turf === "undefined" || !linhaRotaTurf || !destinoAtual || recalculandoRota) {
    return;
  }

  const agora = Date.now();
  if (agora - ultimoRecalculoTimestamp < 12000) return;

  const pontoAtual = turf.point([lng, lat]);
  const distanciaDaLinhaMetros = turf.pointToLineDistance(pontoAtual, linhaRotaTurf, { units: "meters" });

  if (distanciaDaLinhaMetros > 75) {
    leiturasForaDaRota++;

    if (leiturasForaDaRota >= 2 || distanciaDaLinhaMetros > 130) {
      recalculandoRota = true;
      ultimoRecalculoTimestamp = agora;
      leiturasForaDaRota = 0;

      mostrarAviso("🔄 VOCÊ SAIU DA ROTA • RECALCULANDO NOVO CAMINHO...", "buscando");
      falar("Você saiu da rota. Recalculando novo caminho.");

      try {
        await calcularRotaCaminhao(
          [lng, lat],
          [destinoAtual.lng, destinoAtual.lat],
          destinoAtual.nome,
          true
        );
      } finally {
        recalculandoRota = false;
      }
    }
  } else {
    leiturasForaDaRota = 0;
  }
}

// Alarme sonoro + voz ao se aproximar (400m) ou entrar na ZMRC / Rodízio
function verificarInvasaoAreaProibida(lng, lat, forcarRestricaoTeste = false) {
  if (typeof turf === "undefined" || typeof verificarRestricoesSP !== "function") return;
  const statusSP = verificarRestricoesSP();
  const restrito = forcarRestricaoTeste ? true : statusSP.restrito;
  const rodizioAtivo = statusSP.rodizioAtivo;

  if (!restrito) {
    alertaAreaJaEmitido = false;
    alertaAproximacaoEmitido = false;
    return;
  }

  const ponto = turf.point([lng, lat]);
  const dentroDaArea = turf.booleanPointInPolygon(ponto, POLIGONO_CENTRO_EXPANDIDO_SP);
  const agora = Date.now();

  if (dentroDaArea) {
    // Dispara imediatamente na entrada e repete a cada 45s se continuar lá dentro
    if (!alertaAreaJaEmitido || (agora - ultimoAlertaInvasaoTimestamp > 45000)) {
      alertaAreaJaEmitido = true;
      ultimoAlertaInvasaoTimestamp = agora;

      const msg = rodizioAtivo
        ? "Atenção! Hoje é sexta-feira, horário de rodízio da placa zero e área restrita para caminhão. Saia do Centro Expandido."
        : "Atenção! Você entrou na área restrita para caminhões em São Paulo. Busque uma saída pela Marginal.";

      mostrarAviso("🚨 ALARME: VOCÊ ENTROU NA ÁREA RESTRITA DE SP!", "erro");
      tocarAlarmeSonoro("invasao");
      setTimeout(() => falar(msg), 900);
    }
  } else {
    alertaAreaJaEmitido = false;

    // Verifica proximidade de 400 metros da borda da área proibida
    const bordaZmrc = turf.lineString(POLIGONO_CENTRO_EXPANDIDO_SP.geometry.coordinates[0]);
    const distBordaMetros = turf.pointToLineDistance(ponto, bordaZmrc, { units: "meters" });

    if (distBordaMetros <= 400 && !alertaAproximacaoEmitido) {
      alertaAproximacaoEmitido = true;
      mostrarAviso(`⚠️ ATENÇÃO: ÁREA RESTRITA A ${Math.round(distBordaMetros)} METROS!`, "alerta");
      tocarAlarmeSonoro("aproximacao");
      setTimeout(() => {
        falar("Atenção! Área restrita para caminhões a 400 metros. Não entre no Centro Expandido.");
      }, 650);
    } else if (distBordaMetros > 550) {
      alertaAproximacaoEmitido = false;
    }
  }
}

// =========================================================================
// NAVEGAÇÃO CURVA A CURVA POR VOZ E VISUAL
// =========================================================================

function atualizarNavegacaoCurvaACurva(lng, lat) {
  const painel = document.getElementById("painel-manobra");
  if (!passosRota || passosRota.length === 0 || indicePassoAtual >= passosRota.length) {
    painel.classList.add("oculto");
    return;
  }

  painel.classList.remove("oculto");
  const passo = passosRota[indicePassoAtual];
  const distMetros = Math.round(
    turf.distance(turf.point([lng, lat]), turf.point([passo.lng, passo.lat]), { units: "kilometers" }) * 1000
  );

  document.getElementById("manobra-icone").innerText = passo.icone;
  document.getElementById("manobra-distancia").innerText =
    distMetros > 1000 ? `Em ${(distMetros / 1000).toFixed(1)} km` : `Em ${distMetros} metros`;
  document.getElementById("manobra-instrucao").innerText = passo.instrucao;

  if (distMetros <= 220 && distMetros > 65 && !passo.falado200m) {
    passo.falado200m = true;
    falar(`Em 200 metros, ${passo.instrucao}`);
  }

  if (distMetros <= 65 && !passo.faladoAgora) {
    passo.faladoAgora = true;
    falar(`Agora, ${passo.instrucao}`);
    indicePassoAtual++;

    if (indicePassoAtual >= passosRota.length) {
      linhaRotaTurf = null;
      destinoAtual = null;
      mostrarAviso("🏁 VOCÊ CHEGOU AO DESTINO!", "sucesso");
      setTimeout(() => painel.classList.add("oculto"), 4000);
    }
  }
}

function traduzirManobraOSRM(step) {
  const tipo = step.maneuver ? step.maneuver.type : "";
  const mod = step.maneuver ? step.maneuver.modifier : "";
  const rua = step.name ? ` na ${step.name}` : "";

  if (tipo === "arrive") return { icone: "🏁", instrucao: "Chegada ao destino" };
  if (tipo === "depart") return { icone: "⬆️", instrucao: `Siga${rua}` };
  if (tipo === "roundabout" || tipo === "rotary") return { icone: "🔄", instrucao: `Entre na rotatória${rua}` };

  if (mod && mod.includes("left")) {
    return { icone: "⬅️", instrucao: `Vire à esquerda${rua}` };
  }
  if (mod && mod.includes("right")) {
    return { icone: "➡️", instrucao: `Vire à direita${rua}` };
  }
  if (mod === "uturn") {
    return { icone: "↩️", instrucao: `Faça o retorno${rua}` };
  }
  return { icone: "⬆️", instrucao: `Siga em frente${rua}` };
}

function iconePorTextoPT(texto) {
  const t = texto.toLowerCase();
  if (t.includes("esquerda")) return "⬅️";
  if (t.includes("direita")) return "➡️";
  if (t.includes("rotatória")) return "🔄";
  if (t.includes("retorno")) return "↩️";
  if (t.includes("cheg") || t.includes("destino")) return "🏁";
  return "⬆️";
}

// =========================================================================
// VOZ E RECONHECIMENTO DE FALA
// =========================================================================

function falar(texto) {
  ultimoAvisoFalado = texto;
  if (!("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
    const fala = new SpeechSynthesisUtterance(texto);
    fala.lang = "pt-BR";
    fala.rate = 0.90;
    fala.volume = 1.0;
    window.speechSynthesis.speak(fala);
  } catch (e) {}
}

function repetirUltimoAviso() {
  mostrarAviso("🔊 " + ultimoAvisoFalado.toUpperCase(), "neutro");
  falar(ultimoAvisoFalado);
}

function iniciarComandoVoz() {
  const btnVoz = document.getElementById("btn-voz");
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;

  if (!SpeechRec) {
    const manual = prompt("Digite o CEP ou endereço de destino em São Paulo:");
    if (manual) buscarEnderecoETracarRota(manual);
    return;
  }

  const rec = new SpeechRec();
  rec.lang = "pt-BR";
  rec.interimResults = false;

  btnVoz.innerText = "🎙️ OUVINDO... FALE AGORA";
  btnVoz.classList.remove("btn-azul");
  btnVoz.classList.add("btn-ouvindo");
  mostrarAviso("🎙️ PODE FALAR O ENDEREÇO OU CEP DE DESTINO...", "buscando");
  falar("Pode falar o endereço ou CEP de destino.");

  rec.onresult = (event) => {
    restaurarBotaoVoz();
    const textoFalado = event.results[0][0].transcript;
    buscarEnderecoETracarRota(textoFalado);
  };

  rec.onerror = () => {
    restaurarBotaoVoz();
    const manual = prompt("Não captei o microfone. Digite o CEP ou endereço:");
    if (manual) buscarEnderecoETracarRota(manual);
  };

  rec.onend = () => {
    restaurarBotaoVoz();
  };

  rec.start();
}

function restaurarBotaoVoz() {
  const btnVoz = document.getElementById("btn-voz");
  btnVoz.innerText = "🎤 FALAR DESTINO";
  btnVoz.classList.remove("btn-ouvindo");
  btnVoz.classList.add("btn-azul");
}

// =========================================================================
// VIACEP + MARCAÇÃO MANUAL NO MAPA + GEOCODIFICAÇÃO
// =========================================================================

function ativarModoMarcacao(tipo) {
  modoMarcacao = tipo;
  fecharConfiguracoes();

  const nomeAlvo = tipo === "casa" ? "CASA / GARAGEM" : "DEPÓSITO / CARGA";
  document.getElementById("texto-marcacao").innerText = `TOQUE NO MAPA ONDE FICA: ${nomeAlvo}`;
  document.getElementById("banner-marcacao").classList.remove("oculto");
  document.getElementById("map").classList.add("cursor-marcacao");

  mostrarAviso(`📍 CLIQUE NO MAPA PARA FIXAR O PINO DE ${nomeAlvo}`, "buscando");
  falar(`Toque no mapa onde fica o ponto de ${tipo === "casa" ? "casa" : "depósito"}.`);
}

function cancelarModoMarcacao() {
  modoMarcacao = null;
  document.getElementById("banner-marcacao").classList.add("oculto");
  document.getElementById("map").classList.remove("cursor-marcacao");
  mostrarAviso("MARCAÇÃO CANCELADA", "neutro");
}

function concluirMarcacaoNoMapa(lat, lng) {
  const tipo = modoMarcacao;
  const nomeLabel = tipo === "casa" ? "Casa / Garagem (Pino no Mapa)" : "Depósito / Carga (Pino no Mapa)";

  localStorage.setItem(`atalho_${tipo}_coord`, JSON.stringify({ lat, lng, nome: nomeLabel }));

  if (marcadorDestino && map) map.removeLayer(marcadorDestino);
  if (map) {
    marcadorDestino = L.circleMarker([lat, lng], {
      radius: 13,
      fillColor: "#a855f7",
      color: "#ffffff",
      weight: 4,
      fillOpacity: 1
    }).addTo(map).bindPopup(nomeLabel).openPopup();
  }

  cancelarModoMarcacao();
  mostrarAviso(`✅ PINO SALVO: ${nomeLabel.toUpperCase()}`, "sucesso");
  falar("Localização exata salva no mapa.");
}

async function consultarViaCEP(cepBruto) {
  const cepLimpo = (cepBruto || "").replace(/\D/g, "");
  if (cepLimpo.length !== 8) return null;

  try {
    const resp = await fetch(`https://viacep.com.br/ws/${cepLimpo}/json/`);
    const dados = await resp.json();
    if (dados.erro) return null;
    return {
      cep: dados.cep,
      logradouro: dados.logradouro || "",
      bairro: dados.bairro || "",
      localidade: dados.localidade || "São Paulo",
      uf: dados.uf || "SP"
    };
  } catch (e) {
    return null;
  }
}

async function preencherPreviewViaCEP(tipo) {
  const inputCep = document.getElementById(`cfg-${tipo}-cep`);
  const preview = document.getElementById(`preview-${tipo}`);
  const digitos = inputCep.value.replace(/\D/g, "");

  if (digitos.length < 8) {
    preview.innerText = "Digite os 8 números do CEP ou clique em 📍 MAPA...";
    preview.style.color = "#cbd5e1";
    return;
  }

  inputCep.value = `${digitos.slice(0, 5)}-${digitos.slice(5)}`;
  preview.innerText = "Consultando ViaCEP...";

  const end = await consultarViaCEP(digitos);
  if (!end) {
    preview.innerText = "❌ CEP não encontrado no ViaCEP.";
    preview.style.color = "#f87171";
    return;
  }

  preview.innerText = `✅ ${end.logradouro} - ${end.bairro}, ${end.localidade}/${end.uf}`;
  preview.style.color = "#4ade80";
}

async function geocodificarPorCEP(cep, numero = "") {
  const via = await consultarViaCEP(cep);
  if (!via) return null;

  const numLimpo = (numero || "").trim();
  const nomeExibicao = `${via.logradouro}${numLimpo ? ", " + numLimpo : ""} - ${via.bairro}`;

  const tentativas = [
    `street=${encodeURIComponent((numLimpo ? numLimpo + " " : "") + via.logradouro)}&city=${encodeURIComponent(via.localidade)}&state=${encodeURIComponent(via.uf)}&postalcode=${encodeURIComponent(via.cep)}`,
    `street=${encodeURIComponent(via.logradouro)}&city=${encodeURIComponent(via.localidade)}&state=${encodeURIComponent(via.uf)}&postalcode=${encodeURIComponent(via.cep)}`,
    `q=${encodeURIComponent(`${via.logradouro}, ${via.bairro}, ${via.localidade}, ${via.uf}`)}`
  ];

  for (const params of tentativas) {
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&${params}&countrycodes=br&limit=1`;
      const resp = await fetch(url, { headers: { "Accept-Language": "pt-BR" } });
      const data = await resp.json();
      if (data && data.length > 0) {
        return {
          lat: parseFloat(data[0].lat),
          lng: parseFloat(data[0].lon),
          nome: nomeExibicao
        };
      }
    } catch (e) {}
  }

  try {
    const qPhoton = `${via.logradouro} ${numLimpo}, ${via.bairro}, ${via.localidade}, ${via.uf}`;
    const urlPho = `https://photon.komoot.io/api/?q=${encodeURIComponent(qPhoton)}&lat=-23.55&lon=-46.63&limit=1`;
    const r2 = await fetch(urlPho);
    const d2 = await r2.json();
    if (d2 && d2.features && d2.features.length > 0) {
      const [lng, lat] = d2.features[0].geometry.coordinates;
      return { lat, lng, nome: nomeExibicao };
    }
  } catch (e) {}

  return null;
}

async function geocodificarTextoLivre(query) {
  const matchCep = query.replace(/-/g, "").match(/\b\d{8}\b/);
  if (matchCep) {
    const restoSemCep = query.replace(/-/g, "").replace(matchCep[0], "").trim();
    const matchNum = restoSemCep.match(/\b\d+\b/);
    const viaRes = await geocodificarPorCEP(matchCep[0], matchNum ? matchNum[0] : "");
    if (viaRes) return viaRes;
  }

  const limpo = query
    .replace(/\bR\.\s*/gi, "Rua ")
    .replace(/\bAv\.\s*/gi, "Avenida ")
    .trim();

  const viewboxSP = "-46.85,-23.35,-46.35,-24.05";
  try {
    const urlNom = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(limpo + ", São Paulo, SP")}&viewbox=${viewboxSP}&bounded=1&countrycodes=br&limit=1`;
    const r1 = await fetch(urlNom, { headers: { "Accept-Language": "pt-BR" } });
    const d1 = await r1.json();
    if (d1 && d1.length > 0) {
      return {
        lat: parseFloat(d1[0].lat),
        lng: parseFloat(d1[0].lon),
        nome: d1[0].display_name.split(",").slice(0, 2).join(" - ")
      };
    }
  } catch (e) {}

  try {
    const urlPho = `https://photon.komoot.io/api/?q=${encodeURIComponent(limpo + ", São Paulo")}&lat=-23.55&lon=-46.63&limit=1`;
    const r2 = await fetch(urlPho);
    const d2 = await r2.json();
    if (d2 && d2.features && d2.features.length > 0) {
      const [lng, lat] = d2.features[0].geometry.coordinates;
      const nome = d2.features[0].properties.name || limpo;
      return { lat, lng, nome };
    }
  } catch (e) {}

  return null;
}

async function buscarEnderecoETracarRota(query) {
  mostrarAviso(`🔍 BUSCANDO: ${query.toUpperCase()}...`, "buscando");
  falar("Buscando endereço.");

  const destino = await geocodificarTextoLivre(query);

  if (!destino) {
    mostrarAviso(`❌ NÃO ENCONTREI: "${query.toUpperCase()}"`, "erro");
    falar("Não encontrei esse endereço. Tente falar o bairro ou marque na engrenagem.");
    return;
  }

  await calcularRotaCaminhao(
    [posicaoAtual[1], posicaoAtual[0]],
    [destino.lng, destino.lat],
    destino.nome,
    false
  );
}

// =========================================================================
// CÁLCULO DE ROTA + EXTRAÇÃO DOS PASSOS CURVA A CURVA
// =========================================================================

async function calcularRotaCaminhao(origemLngLat, destinoLngLat, nomeDestino, isRecalculo = false) {
  if (!isRecalculo) {
    pararSimulacao();
  }

  const orsKey = localStorage.getItem("ors_key");
  const { restrito } = verificarRestricoesSP();

  if (camadaRota && map) map.removeLayer(camadaRota);
  if (marcadorDestino && map) map.removeLayer(marcadorDestino);

  if (!isRecalculo) {
    mostrarAviso(`🛣️ TRAÇANDO ROTA PARA ${nomeDestino.toUpperCase()}...`, "buscando");
  }

  let geojsonRota = null;
  let distanciaKm = 0;
  let duracaoMin = 0;
  let novosPassos = [];
  let coordsRota = [];
  let destinoNaAreaRestrita = false;

  if (typeof turf !== "undefined") {
    destinoNaAreaRestrita = turf.booleanPointInPolygon(
      turf.point(destinoLngLat),
      POLIGONO_CENTRO_EXPANDIDO_SP
    );
  }

  // 1. OpenRouteService (perfil caminhão GMC 6-150 + instruções em PT-BR)
  if (orsKey) {
    try {
      const body = {
        coordinates: [origemLngLat, destinoLngLat],
        language: "pt",
        instructions: true,
        options: {
          vehicle_type: "hgv",
          profile_params: {
            restrictions: {
              height: CAMINHAO_GMC.alturaMetros,
              width: CAMINHAO_GMC.larguraMetros,
              length: CAMINHAO_GMC.comprimentoMetros,
              weight: CAMINHAO_GMC.pesoToneladas
            }
          }
        }
      };

      if (restrito && !destinoNaAreaRestrita) {
        body.options.avoid_polygons = POLIGONO_CENTRO_EXPANDIDO_SP.geometry;
      }

      const res = await fetch("https://api.openrouteservice.org/v2/directions/driving-hgv/geojson", {
        method: "POST",
        headers: { "Authorization": orsKey, "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });

      if (res.ok) {
        const data = await res.json();
        geojsonRota = data;
        const feat = data.features[0];
        coordsRota = feat.geometry.coordinates;
        const seg = feat.properties.segments[0];
        distanciaKm = (seg.distance / 1000).toFixed(1);
        duracaoMin = Math.round(seg.duration / 60);

        novosPassos = seg.steps.map((s) => {
          const coordManobra = coordsRota[s.way_points[0]] || destinoLngLat;
          return {
            lng: coordManobra[0],
            lat: coordManobra[1],
            icone: iconePorTextoPT(s.instruction),
            instrucao: s.instruction,
            falado200m: false,
            faladoAgora: false
          };
        });
      }
    } catch (e) {}
  }

  // 2. Fallback OSRM gratuito com steps=true
  if (!geojsonRota) {
    try {
      const urlOsrm = `https://router.project-osrm.org/route/v1/driving/${origemLngLat[0]},${origemLngLat[1]};${destinoLngLat[0]},${destinoLngLat[1]}?overview=full&geometries=geojson&steps=true`;
      const res = await fetch(urlOsrm);
      const data = await res.json();
      if (data.routes && data.routes.length > 0) {
        const rota = data.routes[0];
        geojsonRota = rota.geometry;
        coordsRota = rota.geometry.coordinates;
        distanciaKm = (rota.distance / 1000).toFixed(1);
        duracaoMin = Math.round(rota.duration / 60);

        const stepsBrutos = rota.legs[0].steps || [];
        novosPassos = stepsBrutos.map((st) => {
          const trad = traduzirManobraOSRM(st);
          return {
            lng: st.maneuver.location[0],
            lat: st.maneuver.location[1],
            icone: trad.icone,
            instrucao: trad.instrucao,
            falado200m: false,
            faladoAgora: false
          };
        });
      }
    } catch (e) {}
  }

  if (!geojsonRota) {
    mostrarAviso("❌ FALHA DE INTERNET AO CALCULAR ROTA", "erro");
    falar("Não foi possível calcular a rota. Verifique a conexão com a internet.");
    return;
  }

  passosRota = novosPassos;
  indicePassoAtual = 0;
  coordenadasRotaAtual = coordsRota;
  destinoAtual = { lng: destinoLngLat[0], lat: destinoLngLat[1], nome: nomeDestino };
  leiturasForaDaRota = 0;

  if (typeof turf !== "undefined" && coordsRota.length >= 2) {
    linhaRotaTurf = turf.lineString(coordsRota);
  }

  if (map) {
    camadaRota = L.geoJSON(geojsonRota, {
      style: { color: "#38bdf8", weight: 8, opacity: 0.95 }
    }).addTo(map);

    marcadorDestino = L.circleMarker([destinoLngLat[1], destinoLngLat[0]], {
      radius: 13,
      fillColor: "#22c55e",
      color: "#ffffff",
      weight: 4,
      fillOpacity: 1
    }).addTo(map).bindPopup("Destino: " + nomeDestino);

    if (!isRecalculo) {
      marcadorDestino.openPopup();
      map.fitBounds(camadaRota.getBounds(), { padding: [45, 45] });
    }
  }

  atualizarNavegacaoCurvaACurva(origemLngLat[0], origemLngLat[1]);

  if (isRecalculo) {
    mostrarAviso(`🔄 ROTA RECALCULADA • ${distanciaKm} KM (${duracaoMin} MIN)`, "sucesso");
    falar(`Nova rota calculada. Distância de ${distanciaKm} quilômetros.`);
    return;
  }

  if (restrito && destinoNaAreaRestrita) {
    mostrarAviso(`⚠️ DESTINO NA ÁREA RESTRITA: ${nomeDestino.toUpperCase()} (${distanciaKm} KM)`, "erro");
    tocarAlarmeSonoro("aproximacao");
    setTimeout(() => {
      falar(`Atenção! O destino ${nomeDestino} fica dentro da área proibida para caminhões neste horário.`);
    }, 650);
  } else if (restrito) {
    mostrarAviso(`✅ ${nomeDestino.toUpperCase()} • ${distanciaKm} KM (${duracaoMin} MIN)`, "sucesso");
    falar(`Rota traçada para ${nomeDestino}. Distância de ${distanciaKm} quilômetros. Atenção à área vermelha de São Paulo.`);
  } else {
    mostrarAviso(`✅ ${nomeDestino.toUpperCase()} • ${distanciaKm} KM (${duracaoMin} MIN) • LIBERADO`, "sucesso");
    falar(`Rota traçada para ${nomeDestino}. Distância de ${distanciaKm} quilômetros.`);
  }
}

// =========================================================================
// ATALHOS (PRIORIZA PINO EXATO DO MAPA -> DEPOIS VIACEP)
// =========================================================================

async function irParaAtalho(tipo) {
  const coordSalva = localStorage.getItem(`atalho_${tipo}_coord`);
  if (coordSalva) {
    const ponto = JSON.parse(coordSalva);
    await calcularRotaCaminhao(
      [posicaoAtual[1], posicaoAtual[0]],
      [ponto.lng, ponto.lat],
      ponto.nome,
      false
    );
    return;
  }

  const salvoCep = localStorage.getItem(`atalho_${tipo}_cep_obj`);
  if (!salvoCep) {
    mostrarAviso("⚠️ LOCAL NÃO CADASTRADO • ABRA A ENGRENAGEM", "erro");
    falar("Local ainda não cadastrado. Configure na engrenagem.");
    abrirConfiguracoes();
    return;
  }

  const dados = JSON.parse(salvoCep);
  mostrarAviso(`🔍 CONSULTANDO VIACEP (${dados.cep})...`, "buscando");

  const destino = await geocodificarPorCEP(dados.cep, dados.numero);
  if (!destino) {
    mostrarAviso(`❌ NÃO LOCALIZEI O CEP ${dados.cep} • USE O PINO NO MAPA`, "erro");
    falar("Não foi possível localizar esse CEP. Marque o ponto direto no mapa.");
    return;
  }

  localStorage.setItem(`atalho_${tipo}_coord`, JSON.stringify(destino));
  await calcularRotaCaminhao(
    [posicaoAtual[1], posicaoAtual[0]],
    [destino.lng, destino.lat],
    destino.nome,
    false
  );
}

function enviarAjudaWhatsApp() {
  const tel = localStorage.getItem("whats_familia") || "";
  const texto = `Oi! Preciso de ajuda no caminhão GMC 6-150. Minha localização agora: https://maps.google.com/?q=${posicaoAtual[0]},${posicaoAtual[1]}`;
  window.open(`https://wa.me/${tel}?text=${encodeURIComponent(texto)}`, "_blank");
}

// =========================================================================
// CONFIGURAÇÕES E SIMULADORES DE TESTE (PC)
// =========================================================================

function abrirConfiguracoes() {
  const casaObj = JSON.parse(localStorage.getItem("atalho_casa_cep_obj") || "{}");
  const trabObj = JSON.parse(localStorage.getItem("atalho_trabalho_cep_obj") || "{}");
  const casaCoord = JSON.parse(localStorage.getItem("atalho_casa_coord") || "null");
  const trabCoord = JSON.parse(localStorage.getItem("atalho_trabalho_coord") || "null");

  document.getElementById("cfg-casa-cep").value = casaObj.cep || "";
  document.getElementById("cfg-casa-num").value = casaObj.numero || "";
  document.getElementById("cfg-trabalho-cep").value = trabObj.cep || "";
  document.getElementById("cfg-trabalho-num").value = trabObj.numero || "";
  document.getElementById("cfg-whats").value = localStorage.getItem("whats_familia") || "";
  document.getElementById("cfg-ors-key").value = localStorage.getItem("ors_key") || "";
  document.getElementById("status-config").innerText = "";

  document.getElementById("preview-casa").innerText = casaCoord
    ? `📍 Salvo: ${casaCoord.nome}`
    : "Digite o CEP ou clique em 📍 MAPA para marcar.";

  document.getElementById("preview-trabalho").innerText = trabCoord
    ? `📍 Salvo: ${trabCoord.nome}`
    : "Digite o CEP ou clique em 📍 MAPA para marcar.";

  document.getElementById("modal-config").classList.remove("oculto");
}

function fecharConfiguracoes() {
  document.getElementById("modal-config").classList.add("oculto");
}

async function salvarConfiguracoes() {
  const casaCep = document.getElementById("cfg-casa-cep").value.trim();
  const casaNum = document.getElementById("cfg-casa-num").value.trim();
  const trabCep = document.getElementById("cfg-trabalho-cep").value.trim();
  const trabNum = document.getElementById("cfg-trabalho-num").value.trim();
  const whats = document.getElementById("cfg-whats").value.replace(/\D/g, "");
  const orsKey = document.getElementById("cfg-ors-key").value.trim();
  const statusCfg = document.getElementById("status-config");

  localStorage.setItem("whats_familia", whats);
  localStorage.setItem("ors_key", orsKey);
  statusCfg.innerText = "Validando endereços...";

  let msgs = [];

  if (casaCep) {
    localStorage.setItem("atalho_casa_cep_obj", JSON.stringify({ cep: casaCep, numero: casaNum }));
    const resCasa = await geocodificarPorCEP(casaCep, casaNum);
    if (resCasa) {
      localStorage.setItem("atalho_casa_coord", JSON.stringify(resCasa));
      msgs.push(`✅ Casa OK`);
    } else {
      msgs.push("❌ CEP Casa não achado (use 📍 MAPA)");
    }
  }

  if (trabCep) {
    localStorage.setItem("atalho_trabalho_cep_obj", JSON.stringify({ cep: trabCep, numero: trabNum }));
    const resTrab = await geocodificarPorCEP(trabCep, trabNum);
    if (resTrab) {
      localStorage.setItem("atalho_trabalho_coord", JSON.stringify(resTrab));
      msgs.push(`✅ Depósito OK`);
    } else {
      msgs.push("❌ CEP Depósito não achado (use 📍 MAPA)");
    }
  }

  statusCfg.innerText = msgs.length > 0 ? msgs.join(" | ") : "Configurações salvas!";
  falar("Configurações salvas.");

  setTimeout(() => {
    fecharConfiguracoes();
  }, 1600);
}

function alternarSimulacaoRota() {
  if (intervaloSimulacao) {
    pararSimulacao();
    fecharConfiguracoes();
    mostrarAviso("SIMULAÇÃO PARADA", "neutro");
    return;
  }

  if (!coordenadasRotaAtual || coordenadasRotaAtual.length < 2) {
    document.getElementById("status-config").innerText = "⚠️ Trace uma rota primeiro antes de simular!";
    return;
  }

  fecharConfiguracoes();
  document.getElementById("btn-simular").innerText = "⏹️ PARAR SIMULAÇÃO";
  mostrarAviso("🧪 SIMULANDO VIAGEM DO CAMINHÃO...", "buscando");

  let idx = 0;
  intervaloSimulacao = setInterval(() => {
    if (idx >= coordenadasRotaAtual.length) {
      pararSimulacao();
      return;
    }
    const [lng, lat] = coordenadasRotaAtual[idx];
    atualizarPosicaoCaminhao(lat, lng, 54);
    idx += 2;
  }, 700);
}

function simularErroDeCurva() {
  if (!destinoAtual || !linhaRotaTurf) {
    document.getElementById("status-config").innerText = "⚠️ Trace uma rota primeiro antes de simular o erro!";
    return;
  }

  pararSimulacao();
  fecharConfiguracoes();

  const latDesviada = posicaoAtual[0] + 0.0022;
  const lngDesviada = posicaoAtual[1] + 0.0022;
  ultimoRecalculoTimestamp = 0;
  atualizarPosicaoCaminhao(latDesviada, lngDesviada, 45);
}

// Simula a entrada do caminhão no Centro Expandido (ex: Av. 23 de Maio) para testar o alarme sonoro
function testarAlarmeZonaRestrita() {
  pararSimulacao();
  fecharConfiguracoes();
  alertaAreaJaEmitido = false;
  ultimoAlertaInvasaoTimestamp = 0;

  const latCentro = -23.5685;
  const lngCentro = -46.6410;
  posicaoAtual = [latCentro, lngCentro];

  if (marcadorCaminhao) marcadorCaminhao.setLatLng(posicaoAtual);
  if (map) map.setView(posicaoAtual, 14);

  verificarInvasaoAreaProibida(lngCentro, latCentro, true);
}

function pararSimulacao() {
  if (intervaloSimulacao) {
    clearInterval(intervaloSimulacao);
    intervaloSimulacao = null;
  }
  const btn = document.getElementById("btn-simular");
  if (btn) btn.innerText = "🧪 SIMULAR VIAGEM (PC)";
}

async function manterTelaAcesa() {
  try {
    if ("wakeLock" in navigator) {
      await navigator.wakeLock.request("screen");
    }
  } catch (e) {}
}

function registrarServiceWorker() {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
}