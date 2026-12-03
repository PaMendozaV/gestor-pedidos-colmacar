// Detalle del pedido: progreso, QR de entrega y actividad del pedido.
import { api, iniciarMarco, toast, el, chip, fecha, icono, estadoVacio, mensajeError, ETIQUETAS, ROLES } from "./comun.js";

const PASOS = [
  { texto: "Pedido", icono: "carrito" },
  { texto: "Pago", icono: "pago" },
  { texto: "Preparación", icono: "caja" },
  { texto: "En tránsito", icono: "camion" },
  { texto: "Entregado", icono: "check" },
];

/** Indice del paso actual por estado del AFD (los anteriores quedan hechos). */
const PASO_ACTUAL = { CARRITO: 0, PAGO_PENDIENTE: 1, PAGO_RECHAZADO: 1, PREPARANDO_INVENTARIO: 2, EN_TRANSITO: 3, ENTREGADO: 5 };

const QUIEN = {
  CARRITO: "El cliente debe confirmar el pedido para pasar al pago.",
  PAGO_PENDIENTE: "La pasarela de pagos confirma el resultado automáticamente.",
  PAGO_RECHAZADO: "El pago fue rechazado. El cliente puede reintentarlo.",
  PREPARANDO_INVENTARIO: "La bodega prepara el pedido; avanza al escanear el despacho.",
  EN_TRANSITO: "El repartidor confirma la entrega escaneando el QR del cliente.",
  ENTREGADO: "Pedido entregado. El ciclo terminó.",
};

const EVENTOS_TEXTO = {
  CONFIRMAR_PEDIDO: "Pedido confirmado",
  PAGO_APROBADO: "Pago aprobado",
  PAGO_RECHAZADO: "Pago rechazado",
  REINTENTAR_PAGO: "Nuevo intento de pago",
  DESPACHO_ESCANEADO: "Pedido despachado",
  ENTREGA_CONFIRMADA: "Entrega confirmada",
};

const ACCIONES = {
  CONFIRMAR_PEDIDO: "Confirmar y pagar",
  REINTENTAR_PAGO: "Reintentar pago",
  ENTREGA_CONFIRMADA: "Confirmar entrega",
};

const $ = (id) => document.getElementById(id);
let sesion = null;
const rolPorEvento = { CONFIRMAR_PEDIDO: "CLIENTE", REINTENTAR_PAGO: "CLIENTE", ENTREGA_CONFIRMADA: "REPARTIDOR", PAGO_APROBADO: "SISTEMA", PAGO_RECHAZADO: "SISTEMA", DESPACHO_ESCANEADO: "SISTEMA" };
let actual = null;      // codigo consultado
let firma = "";
let temporizador = null;

function dibujarStepper(estado) {
  const idx = PASO_ACTUAL[estado] ?? 0;
  const rechazado = estado === "PAGO_RECHAZADO";
  $("stepper").replaceChildren(...PASOS.map((p, i) => {
    let clase = i < idx ? "hecho" : i === idx ? "actual" : "pendiente";
    if (rechazado && i === 1) clase = "error";
    const li = el("li", null, "paso " + clase);
    if (clase === "actual" || clase === "error") li.setAttribute("aria-current", "step");
    const ic = el("span", null, "icono");
    ic.appendChild(icono(clase === "error" ? "equis" : p.icono));
    const etiqueta = { hecho: "Completado", actual: "En curso", error: "Rechazado", pendiente: "Pendiente" }[clase];
    li.append(ic, el("span", p.texto, "texto"), el("span", etiqueta, "estado-paso"));
    return li;
  }));
}

function dibujarSiguiente(p) {
  $("quien").textContent = QUIEN[p.estado] || "";
  const cont = $("acciones");
  cont.replaceChildren();
  const mias = p.eventosPermitidos.filter((ev) => rolPorEvento[ev] === sesion.rol);

  mias.forEach((ev) => {
    if (ev === "CONFIRMAR_PEDIDO") {   // se confirma en /checkout (lineas y datos de entrega)
      const a = el("a", "Ir a pagar", "btn btn-primario");
      a.href = "/checkout";
      cont.appendChild(a);
      return;
    }
    if (ev === "ENTREGA_CONFIRMADA") {
      const form = el("form", null, "acciones");
      form.style.marginTop = "0";
      const campo = el("div", null, "campo");
      const lbl = el("label", "Escanea el QR del cliente o pega el token");
      lbl.htmlFor = "token-entrega";
      const input = document.createElement("input");
      Object.assign(input, { id: "token-entrega", required: true, autocomplete: "off", placeholder: "Token leído del QR" });
      input.maxLength = 64;
      campo.append(lbl, input);
      const camara = el("button", "Escanear QR con cámara", "btn btn-fantasma");
      camara.type = "button";
      const video = document.createElement("video");
      video.className = "lector-qr-video"; video.hidden = true; video.setAttribute("playsinline", "");
      const b = el("button", ACCIONES[ev], "btn btn-primario");
      b.type = "submit";
      form.append(campo, camara, video, b);
      let stream = null, activo = false;
      const detener = () => { activo = false; if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; video.hidden = true; };
      camara.addEventListener("click", async () => {
        if (!("BarcodeDetector" in window)) { toast("Tu navegador no permite escanear QR con cámara. Usa un lector QR externo y pega el contenido.", "info"); return; }
        try {
          const detector = new BarcodeDetector({ formats: ["qr_code"] });
          stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } } });
          video.srcObject = stream; video.hidden = false; await video.play(); activo = true;
          const leer = async () => {
            if (!activo) return;
            try {
              const codigos = await detector.detect(video);
              if (codigos.length && codigos[0].rawValue) { input.value = codigos[0].rawValue; detener(); toast("QR leído correctamente.", "ok"); return; }
            } catch (_) { /* continúa leyendo */ }
            if (activo) requestAnimationFrame(leer);
          };
          leer();
        } catch (_) { detener(); toast("No se pudo acceder a la cámara. Revisa los permisos del navegador.", "error"); }
      });
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        const token = input.value.trim();
        if (!token || token.length > 64) { toast("Escanea un QR válido para confirmar la entrega.", "error"); input.focus(); return; }
        detener(); enviar(ev, token, b);
      });
      cont.appendChild(form);
    } else {
      const b = el("button", ACCIONES[ev] || ev, "btn btn-primario");
      b.type = "button";
      b.addEventListener("click", () => enviar(ev, null, b));
      cont.appendChild(b);
    }
  });

  if (p.urlPago && p.estado === "PAGO_PENDIENTE") {
    const a = el("a", "Ir a pagar", "btn btn-primario");
    a.href = p.urlPago;
    cont.appendChild(a);
  }
  if (!mias.length && !p.estadoFinal && !(p.urlPago && p.estado === "PAGO_PENDIENTE")) {
    const resp = ROLES[p.responsable] || (p.responsable === "SISTEMA" ? "el sistema" : p.responsable);
    cont.appendChild(el("p", `No requiere acción de tu parte. Responsable: ${resp}.`, "ayuda"));
  }

  const ce = $("codigo-entrega");
  ce.replaceChildren();
  ce.className = "";
  if (p.codigoEntrega && p.estado === "EN_TRANSITO" && !p.estadoFinal) {
    ce.className = "codigo-entrega codigo-entrega--qr";
    ce.append(el("strong", "Tu QR de entrega"));
    const img = document.createElement("img");
    img.src = `/api/pedidos/${encodeURIComponent(p.codigo)}/qr`;
    img.alt = "Código QR privado para confirmar la entrega";
    img.width = 220; img.height = 220;
    ce.append(img, el("span", "Muéstralo al repartidor cuando recibas tu pedido. No compartas este QR antes de la entrega.", "ayuda"));
  }
}

async function dibujarHistorial(codigo) {
  const r = await api(`/pedidos/${encodeURIComponent(codigo)}/historial`);
  const tbody = $("historial");
  if (!r.ok) { tbody.replaceChildren(); $("h-contador").textContent = "(no disponible)"; return; }
  $("h-contador").textContent = `(${r.datos.length})`;
  tbody.replaceChildren(...r.datos.slice().reverse().map((h) => {
    const tr = document.createElement("tr");
    tr.title = h.detalle || "";
    tr.append(el("td", fecha(h.fecha), "tenue"), el("td", ETIQUETAS[h.estadoOrigen]), el("td", EVENTOS_TEXTO[h.evento] || h.evento),
      el("td", ROLES[h.rol] || "Sistema"), el("td", ETIQUETAS[h.estadoDestino]),
      el("td", h.aceptado ? "Aceptado" : "Rechazado", h.aceptado ? "si" : "no"));
    return tr;
  }));
}

async function consultar(codigo, silencioso = false) {
  const r = await api(`/pedidos/${encodeURIComponent(codigo)}`);
  if (!r.ok) {
    if (silencioso) return;
    $("detalle").hidden = true;
    const titulo = r.status === 404 ? "Pedido no encontrado" : "No se pudo consultar";
    const detalle = r.status === 404 ? `No hay un pedido ${codigo} visible para tu usuario.` : mensajeError(r);
    estadoVacio($("sin-pedido"), titulo, detalle, true);
    return;
  }
  const p = r.datos;
  actual = p.codigo;
  const nueva = [p.codigo, p.estado, p.actualizadoEn, p.urlPago].join("|");
  if (silencioso && nueva === firma) return;
  firma = nueva;

  $("sin-pedido").hidden = true;
  $("detalle").hidden = false;
  $("d-codigo").textContent = p.codigo;
  $("d-meta").textContent = `${p.moneda} ${Number(p.total).toFixed(2)} · ${p.cliente} · actualizado ${fecha(p.actualizadoEn)}`;
  $("d-chip").replaceChildren(chip(p.estado));
  dibujarStepper(p.estado);
  dibujarSiguiente(p);
  dibujarHistorial(p.codigo);

  clearInterval(temporizador);
  if (!p.estadoFinal) temporizador = setInterval(() => consultar(actual, true), 4000);
}

async function enviar(evento, codigoEntrega, boton) {
  boton.disabled = true;
  const body = codigoEntrega ? { evento, codigoEntrega } : { evento };
  const r = await api(`/pedidos/${encodeURIComponent(actual)}/eventos`, { method: "POST", body });
  boton.disabled = false;
  if (r.ok) {
    if (r.datos.pedido.urlPago) { location.href = r.datos.pedido.urlPago; return; }
    toast(`${ACCIONES[evento] || evento}: listo. Nuevo estado ${ETIQUETAS[r.datos.pedido.estado]}.`, "ok");
  } else if (r.status === 422) {
    toast("El QR no corresponde a este pedido o ya no es válido.", "error");
  } else {
    toast(mensajeError(r), "error");
  }
  firma = "";
  consultar(actual, true);
}

async function iniciar() {
  sesion = await iniciarMarco();
  if (!sesion) return;

  const campo = $("codigo");
  $("form-consulta").addEventListener("submit", (e) => {
    e.preventDefault();
    const c = campo.value.trim().toUpperCase().replace(":", "-");
    if (!c) { toast("Escribe el código del pedido.", "error"); campo.focus(); return; }
    history.replaceState(null, "", "?codigo=" + encodeURIComponent(c));
    firma = "";
    consultar(c);
  });

  const inicial = new URLSearchParams(location.search).get("codigo");
  if (inicial) { campo.value = inicial; consultar(inicial); }
  else estadoVacio($("sin-pedido"), "Consulta un pedido", "Escribe su código o ábrelo desde el listado de pedidos.");
}

iniciar();
