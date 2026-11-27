let map, marcadorCaminhao, marcadorDestino, camadaRota, camadaZmrc, camadaViasRestritas, camadaRadares, camadaViadutos;
let marcadorCasa = null;
let marcadorTrabalho = null;
let camadaMapaDia, camadaMapaNoite;
let modoMapaAtual = "dia"; // 'dia' | 'noite'
let posicaoAtual = [-23.5050, -46.7100]; // Posição inicial padrão (Pirituba / Zona Oeste SP)
let ultimoAvisoFalado = "Sistema iniciado. Pronto para navegar.";
let seguirCaminhao = true; // Permite arrastar o mapa livremente quando false

// Estado de Alarme Sonoro e Zona Restrita (ZMRC / Rodízio / VER)
let audioCtx = null;
let alertaAreaJaEmitido = false;
let alertaAproximacaoEmitido = false;
let ultimoAlertaInvasaoTimestamp = 0;
let ultimoAlertaViaId = null;
let ultimoAlertaViaTimestamp = 0;

// Estado de Navegação Curva a Curva e Recálculo Automático
let passosRota = [];
let indicePassoAtual = 0;
let coordenadasRotaAtual = [];
let linhaRotaTurf = null;
let destinoAtual = null; // { lng, lat, nome }
let recalculandoRota = false;
let ultimoRecalculoTimestamp = 0;
let leiturasForaDaRota = 0;

// Estado de Radares Fixos e Pontes/Viadutos Baixos
let listaRadares = [...RADARES_FIXOS_SP_BASE];
let ultimoRadarAlertadoIdx = -1;
let listaViadutos = [...PONTES_VIADUTOS_BAIXOS_SP_BASE];
let ultimoViadutoAlertadoIdx = -1;

// Estado de Marcação Manual no Mapa e Simulação
let modoMarcacao = null; // 'casa' | 'trabalho' | null
let intervaloSimulacao = null;

window.addEventListener("DOMContentLoaded", () => {
  carregarAlturaSalva();
  iniciarMapa();
  carregarRadaresSP();
  carregarViadutosBaixosSP();
  atualizarStatusRestricao();
  setInterval(atualizarStatusRestricao, 30000);
  iniciarRastreamentoGPS();
  manterTelaAcesa();
  registrarServiceWorker();

  // Desbloqueia o áudio do navegador assim que qualquer botão for tocado
  document.addEventListener("click", desbloquearAudio, { passive: true });
  document.addEventListener("touchstart", desbloquearAudio, { passive: true });

  // Redimensiona o mapa corretamente sempre que girar o celular ou entrar em tela cheia
  window.addEventListener("resize", () => ajustarTamanhoMapa());
  window.addEventListener("orientationchange", () => setTimeout(ajustarTamanhoMapa, 250));
  if (screen.orientation && screen.orientation.addEventListener) {
    screen.orientation.addEventListener("change", () => setTimeout(ajustarTamanhoMapa, 250));
  }
  document.addEventListener("fullscreenchange", atualizarBotaoTelaCheia);
  document.addEventListener("webkitfullscreenchange", atualizarBotaoTelaCheia);
});

function ajustarTamanhoMapa() {
  if (!map) return;
  map.invalidateSize({ animate: false });
  if (seguirCaminhao && !modoMarcacao) {
    map.panTo(posicaoAtual, { animate: false });
  }
}

// =========================================================================
// SELETOR RÁPIDO DE ALTURA DA CARGA (2,40m / 3,00m / 3,60m)
// =========================================================================

function obterNomePerfilAltura(altura) {
  if (altura <= 2.45) return "Vazio";
  if (altura >= 3.55) return "Carga Alta";
  return "Carga Média";
}

function carregarAlturaSalva() {
  const salva = parseFloat(localStorage.getItem("altura_caminhao_m"));
  if (!isNaN(salva) && salva >= 2.20 && salva <= 4.20) {
    CAMINHAO_GMC.alturaMetros = salva;
  } else {
    CAMINHAO_GMC.alturaMetros = 3.00;
  }
  atualizarInterfaceAltura();
}

function selecionarAlturaCarga(novaAltura) {
  CAMINHAO_GMC.alturaMetros = Number(novaAltura);
  localStorage.setItem("altura_caminhao_m", String(CAMINHAO_GMC.alturaMetros));
  ultimoViadutoAlertadoIdx = -1;

  atualizarInterfaceAltura();
  desenharViadutosNoMapa();

  const altStr = CAMINHAO_GMC.alturaMetros.toFixed(2).replace(".", ",");
  const perfil = obterNomePerfilAltura(CAMINHAO_GMC.alturaMetros);
  const statusCfg = document.getElementById("status-config");
  if (statusCfg) {
    statusCfg.innerText = `📏 Altura ajustada: ${perfil} (${altStr}m)`;
  }
  falar(`Altura ajustada para ${perfil}, ${altStr} metros.`);
}

function atualizarInterfaceAltura() {
  const alt = CAMINHAO_GMC.alturaMetros;
  const altStr = alt.toFixed(2).replace(".", ",");
  const perfil = obterNomePerfilAltura(alt);

  const sub = document.getElementById("status-subtitulo");
  if (sub) {
    sub.innerText = `GMC 6-150 • Placa Final 0 • Altura: ${altStr}m (${perfil})`;
  }

  const mapaBotoes = {
    "btn-alt-240": 2.40,
    "btn-alt-300": 3.00,
    "btn-alt-360": 3.60
  };

  Object.entries(mapaBotoes).forEach(([id, valor]) => {
    const btn = document.getElementById(id);
    if (!btn) return;
    if (Math.abs(alt - valor) < 0.05) {
      btn.classList.add("ativo");
    } else {
      btn.classList.remove("ativo");
    }
  });
}

// =========================================================================
// MARCADORES VISUAIS PERMANENTES DE CASA E DEPÓSITO NO MAPA
// =========================================================================

function atualizarMarcadoresAtalhosNoMapa() {
  if (!map || typeof L === "undefined") return;

  if (marcadorCasa) {
    map.removeLayer(marcadorCasa);
    marcadorCasa = null;
  }
  const casaCoord = JSON.parse(localStorage.getItem("atalho_casa_coord") || "null");
  if (casaCoord && typeof casaCoord.lat === "number" && typeof casaCoord.lng === "number") {
    const iconeCasa = L.divIcon({
      className: "pino-atalho-wrapper",
      html: `<div class="pino-atalho pino-casa">🏠 CASA</div>`,
      iconSize: [90, 32],
      iconAnchor: [45, 16]
    });

    marcadorCasa = L.marker([casaCoord.lat, casaCoord.lng], { icon: iconeCasa })
      .addTo(map)
      .bindPopup(
        `<strong>🏠 Casa / Garagem</strong><br>${casaCoord.nome || ""}<br>` +
        `<button type="button" class="btn-popup-rota" onclick="irParaAtalho('casa')">TRAÇAR ROTA PARA CASA</button>`
      );
  }

  if (marcadorTrabalho) {
    map.removeLayer(marcadorTrabalho);
    marcadorTrabalho = null;
  }
  const trabCoord = JSON.parse(localStorage.getItem("atalho_trabalho_coord") || "null");
  if (trabCoord && typeof trabCoord.lat === "number" && typeof trabCoord.lng === "number") {
    const iconeTrab = L.divIcon({
      className: "pino-atalho-wrapper",
      html: `<div class="pino-atalho pino-deposito">📦 DEPÓSITO</div>`,
      iconSize: [110, 32],
      iconAnchor: [55, 16]
    });

    marcadorTrabalho = L.marker([trabCoord.lat, trabCoord.lng], { icon: iconeTrab })
      .addTo(map)
      .bindPopup(
        `<strong>📦 Depósito / Carga</strong><br>${trabCoord.nome || ""}<br>` +
        `<button type="button" class="btn-popup-rota" onclick="irParaAtalho('trabalho')">TRAÇAR ROTA PARA DEPÓSITO</button>`
      );
  }
}

// =========================================================================
// MODO DIA E MODO NOITE NO MAPA (AUTOMÁTICO POR HORÁRIO + BOTÃO MANUAL)
// =========================================================================

function obterModoInicialMapa() {
  const salvo = localStorage.getItem("modo_mapa");
  if (salvo === "dia" || salvo === "noite") return salvo;

  const sp = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Sao_Paulo" }));
  const hora = sp.getHours();
  return (hora >= 18 || hora < 6) ? "noite" : "dia";
}

function aplicarModoMapa(modo, anunciar = false) {
  modoMapaAtual = modo === "noite" ? "noite" : "dia";
  localStorage.setItem("modo_mapa", modoMapaAtual);

  if (map && camadaMapaDia && camadaMapaNoite) {
    if (modoMapaAtual === "noite") {
      if (map.hasLayer(camadaMapaDia)) map.removeLayer(camadaMapaDia);
      if (!map.hasLayer(camadaMapaNoite)) camadaMapaNoite.addTo(map);
    } else {
      if (map.hasLayer(camadaMapaNoite)) map.removeLayer(camadaMapaNoite);
      if (!map.hasLayer(camadaMapaDia)) camadaMapaDia.addTo(map);
    }
  }

  if (camadaRota) {
    camadaRota.setStyle({
      color: modoMapaAtual === "noite" ? "#38bdf8" : "#1d4ed8",
      weight: 8,
      opacity: 0.95
    });
  }

  const btnTema = document.getElementById("btn-tema-mapa");
  if (btnTema) {
    if (modoMapaAtual === "noite") {
      btnTema.innerText = "☀️ MODO DIA";
      btnTema.style.color = "#fde047";
    } else {
      btnTema.innerText = "🌙 MODO NOITE";
      btnTema.style.color = "#93c5fd";
    }
  }

  if (anunciar) {
    const label = modoMapaAtual === "noite" ? "MODO NOITE ATIVADO" : "MODO DIA ATIVADO";
    mostrarAviso(`🗺️ ${label}`, "neutro");
    falar(modoMapaAtual === "noite" ? "Mapa em modo noite." : "Mapa em modo dia.");
  }
}

function alternarModoDiaNoite() {
  const proximoModo = modoMapaAtual === "dia" ? "noite" : "dia";
  aplicarModoMapa(proximoModo, true);
}

// =========================================================================
// TELA CHEIA (FULLSCREEN) + CONTROLE DE CÂMERA DO MAPA
// =========================================================================

async function alternarTelaCheia() {
  const docEl = document.documentElement;
  const emTelaCheia = document.fullscreenElement || document.webkitFullscreenElement;

  try {
    if (!emTelaCheia) {
      if (docEl.requestFullscreen) {
        await docEl.requestFullscreen();
      } else if (docEl.webkitRequestFullscreen) {
        await docEl.webkitRequestFullscreen();
      } else {
        mostrarAviso("DICA: USE 'ADICIONAR À TELA INICIAL' NO CHROME PARA TELA CHEIA", "buscando");
      }
    } else {
      if (document.exitFullscreen) {
        await document.exitFullscreen();
      } else if (document.webkitExitFullscreen) {
        await document.webkitExitFullscreen();
      }
    }
  } catch (e) {
    mostrarAviso("TOQUE NOS 3 PONTINHOS DO CHROME > ADICIONAR À TELA INICIAL", "buscando");
  }

  setTimeout(ajustarTamanhoMapa, 200);
}

function atualizarBotaoTelaCheia() {
  const btn = document.getElementById("btn-fullscreen");
  if (!btn) return;
  const emTelaCheia = document.fullscreenElement || document.webkitFullscreenElement;
  btn.innerText = emTelaCheia ? "🡽 SAIR TELA CHEIA" : "⛶ TELA CHEIA";
  setTimeout(ajustarTamanhoMapa, 200);
}

function pausarSeguimentoMapa() {
  if (!seguirCaminhao) return;
  seguirCaminhao = false;
  const btn = document.getElementById("btn-recentralizar");
  if (btn) btn.classList.remove("oculto");
}

function centralizarNoCaminhao() {
  seguirCaminhao = true;
  const btn = document.getElementById("btn-recentralizar");
  if (btn) btn.classList.add("oculto");
  if (map) {
    map.invalidateSize({ animate: false });
    map.setView(posicaoAtual, 15);
  }
}

// =========================================================================
// CANCELAR ROTA ATUAL E LIMPAR O MAPA
// =========================================================================

function cancelarRotaAtual() {
  pararSimulacao();

  if (camadaRota && map) {
    map.removeLayer(camadaRota);
    camadaRota = null;
  }
  if (marcadorDestino && map) {
    map.removeLayer(marcadorDestino);
    marcadorDestino = null;
  }

  passosRota = [];
  indicePassoAtual = 0;
  coordenadasRotaAtual = [];
  linhaRotaTurf = null;
  destinoAtual = null;
  recalculandoRota = false;
  leiturasForaDaRota = 0;

  const painelManobra = document.getElementById("painel-manobra");
  if (painelManobra) painelManobra.classList.add("oculto");

  const btnCancelar = document.getElementById("btn-cancelar-rota");
  if (btnCancelar) btnCancelar.classList.add("oculto");

  centralizarNoCaminhao();
  mostrarAviso("ROTA CANCELADA • MAPA LIMPO", "neutro");
  falar("Rota cancelada.");
}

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
      const tons = [
        { freq: 620, inicio: 0.0, duracao: 0.22 },
        { freq: 520, inicio: 0.30, duracao: 0.28 }
      ];
      tons.forEach((t) => emitirBipe(agora + t.inicio, t.freq, t.duracao, "triangle", 0.7));
    } else {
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

  map = L.map("map", {
    zoomControl: true,
    dragging: true,
    touchZoom: true
  }).setView(posicaoAtual, 13);

  camadaMapaDia = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "© OpenStreetMap"
  });

  camadaMapaNoite = L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png", {
    attribution: "© OpenStreetMap © CARTO",
    subdomains: "abcd",
    maxZoom: 20
  });

  aplicarModoMapa(obterModoInicialMapa(), false);

  if (typeof POLIGONO_CENTRO_EXPANDIDO_SP !== "undefined") {
    camadaZmrc = L.geoJSON(POLIGONO_CENTRO_EXPANDIDO_SP, {
      style: { color: "#dc2626", weight: 3, fillColor: "#ef4444", fillOpacity: 0.16 }
    }).addTo(map);
  }

  if (typeof VIAS_ESTRUTURAIS_RESTRITAS_SP !== "undefined") {
    camadaViasRestritas = L.geoJSON(VIAS_ESTRUTURAIS_RESTRITAS_SP, {
      style: { color: "#f97316", weight: 5, opacity: 0.85, dashArray: "10, 8" },
      onEachFeature: (feature, layer) => {
        if (feature.properties) {
          layer.bindPopup(
            `<strong>⚠️ Via Estrutural Restrita (VER)</strong><br>${feature.properties.nome}<br><small>${feature.properties.horario}</small>`
          );
        }
      }
    }).addTo(map);
  }

  camadaRadares = L.layerGroup().addTo(map);
  desenharRadaresNoMapa();

  camadaViadutos = L.layerGroup().addTo(map);
  desenharViadutosNoMapa();

  atualizarMarcadoresAtalhosNoMapa();

  marcadorCaminhao = L.circleMarker(posicaoAtual, {
    radius: 12,
    fillColor: "#2563eb",
    color: "#ffffff",
    weight: 4,
    fillOpacity: 1
  }).addTo(map).bindPopup("Caminhão GMC 6-150");

  map.on("dragstart", () => {
    pausarSeguimentoMapa();
  });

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
    if (camadaViasRestritas) camadaViasRestritas.setStyle({ color: "#f97316", opacity: 0.88 });
  } else {
    bar.className = "status-livre";
    if (camadaZmrc) camadaZmrc.setStyle({ fillOpacity: 0.05, color: "#16a34a" });
    if (camadaViasRestritas) camadaViasRestritas.setStyle({ color: "#22c55e", opacity: 0.45 });
  }
}

// =========================================================================
// PONTES, VIADUTOS E TÚNEIS BAIXOS DE SP (CALIBRADOS PELA ALTURA SELECIONADA)
// =========================================================================

function parseMaxHeightMetros(valor) {
  if (!valor) return null;
  const limpo = String(valor).replace(",", ".").replace(/m/gi, "").trim();
  const num = parseFloat(limpo);
  if (isNaN(num) || num <= 1.5 || num > 4.2) return null;
  return Math.round(num * 100) / 100;
}

async function carregarViadutosBaixosSP() {
  const cacheStr = localStorage.getItem("viadutos_sp_cache");
  const cacheData = localStorage.getItem("viadutos_sp_timestamp");
  const seteDiasMs = 7 * 24 * 60 * 60 * 1000;

  if (cacheStr && cacheData && (Date.now() - Number(cacheData) < seteDiasMs)) {
    try {
      const salvos = JSON.parse(cacheStr);
      if (Array.isArray(salvos) && salvos.length > 0) {
        listaViadutos = salvos;
        desenharViadutosNoMapa();
        return;
      }
    } catch (e) {}
  }

  try {
    const queryOverpass = `[out:json][timeout:15];(node["maxheight"](-23.75,-46.85,-23.38,-46.36);way["maxheight"](-23.75,-46.85,-23.38,-46.36););out center;`;
    const resp = await fetch("https://overpass-api.de/api/interpreter", {
      method: "POST",
      body: queryOverpass
    });
    const data = await resp.json();

    if (data && data.elements && data.elements.length > 0) {
      const viadutosOsm = [];
      data.elements.forEach((el) => {
        const altura = parseMaxHeightMetros(el.tags && el.tags.maxheight);
        const lat = el.lat || (el.center && el.center.lat);
        const lng = el.lon || (el.center && el.center.lon);
        if (altura && typeof lat === "number" && typeof lng === "number") {
          viadutosOsm.push({
            lat,
            lng,
            alturaMax: altura,
            via: (el.tags && (el.tags.name || el.tags.ref || el.tags.description)) || "Passagem / Viaduto com limite de altura"
          });
        }
      });

      if (viadutosOsm.length > 0) {
        listaViadutos = [...PONTES_VIADUTOS_BAIXOS_SP_BASE, ...viadutosOsm];
        localStorage.setItem("viadutos_sp_cache", JSON.stringify(listaViadutos));
        localStorage.setItem("viadutos_sp_timestamp", String(Date.now()));
        desenharViadutosNoMapa();
      }
    }
  } catch (e) {}
}

function desenharViadutosNoMapa() {
  if (!camadaViadutos) return;
  camadaViadutos.clearLayers();

  const altAtual = CAMINHAO_GMC.alturaMetros;
  const altAtualStr = altAtual.toFixed(2).replace(".", ",");
  const perfil = obterNomePerfilAltura(altAtual);

  listaViadutos.forEach((v) => {
    const alturaStr = v.alturaMax.toFixed(2).replace(".", ",");
    // Risco crítico se a estrutura tiver até 0,20m de folga acima da altura configurada
    const critico = v.alturaMax <= (altAtual + 0.20);

    L.circleMarker([v.lat, v.lng], {
      radius: 7,
      fillColor: critico ? "#e11d48" : "#9333ea",
      color: "#fde047",
      weight: 2.5,
      fillOpacity: 0.95
    })
      .addTo(camadaViadutos)
      .bindPopup(
        `<strong>🌉 Limite de Altura: ${alturaStr}m</strong><br>${v.via}<br>` +
        `<small>GMC 6-150 (${perfil}): ${altAtualStr}m ${critico ? "• 🚨 NÃO PASSA / RISCO CRÍTICO" : "• Folga segura"}</small>`
      );
  });
}

function verificarProximidadeAltura(lng, lat) {
  if (typeof turf === "undefined" || listaViadutos.length === 0) return;

  const pontoCaminhao = turf.point([lng, lat]);
  let viadutoProximoIdx = -1;
  let menorDist = 99999;

  for (let i = 0; i < listaViadutos.length; i++) {
    const v = listaViadutos[i];
    if (Math.abs(v.lat - lat) > 0.006 || Math.abs(v.lng - lng) > 0.006) continue;

    const distMetros = turf.distance(pontoCaminhao, turf.point([v.lng, v.lat]), { units: "kilometers" }) * 1000;
    if (distMetros < 350 && distMetros < menorDist) {
      menorDist = Math.round(distMetros);
      viadutoProximoIdx = i;
    }
  }

  const boxAltura = document.getElementById("alerta-altura");
  if (viadutoProximoIdx !== -1) {
    const viaduto = listaViadutos[viadutoProximoIdx];
    const alturaStr = viaduto.alturaMax.toFixed(2).replace(".", ",");
    const altCaminhao = CAMINHAO_GMC.alturaMetros;
    const altCaminhaoStr = altCaminhao.toFixed(2).replace(".", ",");
    const critico = viaduto.alturaMax <= (altCaminhao + 0.20);

    document.getElementById("altura-valor").innerText = alturaStr;
    document.getElementById("altura-dist").innerText = menorDist;
    boxAltura.classList.remove("oculto");

    if (ultimoViadutoAlertadoIdx !== viadutoProximoIdx) {
      ultimoViadutoAlertadoIdx = viadutoProximoIdx;

      if (critico) {
        tocarAlarmeSonoro("invasao");
        setTimeout(() => {
          falar(`Perigo! Viaduto baixo à frente: ${viaduto.via}. Altura máxima de ${alturaStr} metros e o caminhão está com ${altCaminhaoStr} metros. Pare e desvie!`);
        }, 700);
      } else {
        tocarAlarmeSonoro("aproximacao");
        setTimeout(() => {
          falar(`Atenção! Viaduto ou túnel à frente com limite de ${alturaStr} metros.`);
        }, 650);
      }
    }
  } else {
    boxAltura.classList.add("oculto");
    if (menorDist > 480) {
      ultimoViadutoAlertadoIdx = -1;
    }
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
// GPS CONTÍNUO + DETECÇÃO DE SAÍDA DA ROTA, ZMRC, VIAS RESTRITAS E ALTURA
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

  if (map && seguirCaminhao && !modoMarcacao) {
    map.panTo(posicaoAtual);
  }

  document.getElementById("velocidade-valor").innerText = kmh;

  verificarProximidadeAltura(lng, lat);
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

function verificarInvasaoAreaProibida(lng, lat, forcarRestricaoTeste = false) {
  if (typeof turf === "undefined" || typeof verificarRestricoesSP !== "function") return;
  const statusSP = verificarRestricoesSP();
  const restrito = forcarRestricaoTeste ? true : statusSP.restrito;
  const rodizioAtivo = statusSP.rodizioAtivo;

  if (!restrito) {
    alertaAreaJaEmitido = false;
    alertaAproximacaoEmitido = false;
    ultimoAlertaViaId = null;
    return;
  }

  const ponto = turf.point([lng, lat]);
  const dentroDaArea = turf.booleanPointInPolygon(ponto, POLIGONO_CENTRO_EXPANDIDO_SP);
  const agora = Date.now();

  if (dentroDaArea) {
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
    return;
  }

  alertaAreaJaEmitido = false;

  const bordaZmrc = turf.lineString(POLIGONO_CENTRO_EXPANDIDO_SP.geometry.coordinates[0]);
  const distBordaMetros = turf.pointToLineDistance(ponto, bordaZmrc, { units: "meters" });

  if (distBordaMetros <= 400 && !alertaAproximacaoEmitido) {
    alertaAproximacaoEmitido = true;
    mostrarAviso(`⚠️ ATENÇÃO: ÁREA RESTRITA A ${Math.round(distBordaMetros)} METROS!`, "alerta");
    tocarAlarmeSonoro("aproximacao");
    setTimeout(() => {
      falar("Atenção! Área restrita para caminhões a 400 metros. Não entre no Centro Expandido.");
    }, 650);
    return;
  } else if (distBordaMetros > 550) {
    alertaAproximacaoEmitido = false;
  }

  if (typeof VIAS_ESTRUTURAIS_RESTRITAS_SP !== "undefined") {
    let viaMaisProxima = null;
    let menorDistVia = 99999;

    for (const feat of VIAS_ESTRUTURAIS_RESTRITAS_SP.features) {
      const distVia = turf.pointToLineDistance(ponto, feat, { units: "meters" });
      if (distVia < menorDistVia) {
        menorDistVia = distVia;
        viaMaisProxima = feat;
      }
    }

    if (viaMaisProxima && menorDistVia <= 45) {
      const viaId = viaMaisProxima.properties.id;
      const nomeVia = viaMaisProxima.properties.nome;

      if (ultimoAlertaViaId !== viaId || (agora - ultimoAlertaViaTimestamp > 55000)) {
        ultimoAlertaViaId = viaId;
        ultimoAlertaViaTimestamp = agora;

        mostrarAviso(`🚨 ALARME: VIA RESTRITA (${nomeVia.toUpperCase()})!`, "erro");
        tocarAlarmeSonoro("invasao");
        setTimeout(() => {
          falar(`Atenção! Você entrou na ${nomeVia}, via restrita para caminhões neste horário.`);
        }, 900);
      }
    } else if (viaMaisProxima && menorDistVia <= 250) {
      const viaAproxId = viaMaisProxima.properties.id + "_aprox";
      const nomeVia = viaMaisProxima.properties.nome;

      if (ultimoAlertaViaId !== viaAproxId && ultimoAlertaViaId !== viaMaisProxima.properties.id) {
        ultimoAlertaViaId = viaAproxId;
        mostrarAviso(`⚠️ VIA RESTRITA A ${Math.round(menorDistVia)}M: ${nomeVia.toUpperCase()}`, "alerta");
        tocarAlarmeSonoro("aproximacao");
        setTimeout(() => {
          falar(`Atenção! Via restrita para caminhões à frente: ${nomeVia}.`);
        }, 650);
      }
    } else if (menorDistVia > 380) {
      ultimoAlertaViaId = null;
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
      const btnCancelar = document.getElementById("btn-cancelar-rota");
      if (btnCancelar) btnCancelar.classList.add("oculto");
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
  pausarSeguimentoMapa();
  fecharConfiguracoes();

  const nomeAlvo = tipo === "casa" ? "CASA / GARAGEM" : "DEPÓSITO / CARGA";
  document.getElementById("texto-marcacao").innerText = `TOQUE NO MAPA ONDE FICA: ${nomeAlvo}`;
  document.getElementById("banner-marcacao").classList.remove("oculto");
  document.getElementById("map").classList.add("cursor-marcacao");

  mostrarAviso(`📍 ARRASTE O MAPA E TOQUE NO LOCAL DE ${nomeAlvo}`, "buscando");
  falar(`Arraste o mapa e toque onde fica o ponto de ${tipo === "casa" ? "casa" : "depósito"}.`);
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
  atualizarMarcadoresAtalhosNoMapa();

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

  if (camadaRota && map) {
    map.removeLayer(camadaRota);
    camadaRota = null;
  }
  if (marcadorDestino && map) {
    map.removeLayer(marcadorDestino);
    marcadorDestino = null;
  }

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

  const btnCancelar = document.getElementById("btn-cancelar-rota");
  if (btnCancelar) btnCancelar.classList.remove("oculto");

  if (map) {
    camadaRota = L.geoJSON(geojsonRota, {
      style: {
        color: modoMapaAtual === "noite" ? "#38bdf8" : "#1d4ed8",
        weight: 8,
        opacity: 0.95
      }
    }).addTo(map);

    marcadorDestino = L.circleMarker([destinoLngLat[1], destinoLngLat[0]], {
      radius: 13,
      fillColor: "#22c55e",
      color: "#ffffff",
      weight: 4,
      fillOpacity: 1
    }).addTo(map).bindPopup("Destino: " + nomeDestino);

    if (!isRecalculo) {
      pausarSeguimentoMapa();
      marcadorDestino.openPopup();
      map.invalidateSize({ animate: false });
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
  atualizarMarcadoresAtalhosNoMapa();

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
  atualizarInterfaceAltura();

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

  atualizarMarcadoresAtalhosNoMapa();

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
  centralizarNoCaminhao();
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

function testarAlertaViaRestrita() {
  pararSimulacao();
  fecharConfiguracoes();
  ultimoAlertaViaId = null;
  ultimoAlertaViaTimestamp = 0;

  const latRadial = -23.5390;
  const lngRadial = -46.5400;
  posicaoAtual = [latRadial, lngRadial];

  if (marcadorCaminhao) marcadorCaminhao.setLatLng(posicaoAtual);
  if (map) map.setView(posicaoAtual, 14);

  verificarInvasaoAreaProibida(lngRadial, latRadial, true);
}

function testarAlertaViadutoBaixo() {
  pararSimulacao();
  fecharConfiguracoes();
  ultimoViadutoAlertadoIdx = -1;

  const latLapa = -23.5198;
  const lngLapa = -46.7032;
  posicaoAtual = [latLapa, lngLapa];

  if (marcadorCaminhao) marcadorCaminhao.setLatLng(posicaoAtual);
  if (map) map.setView(posicaoAtual, 15);

  verificarProximidadeAltura(lngLapa, latLapa);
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