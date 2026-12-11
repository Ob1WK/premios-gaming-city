const login = document.querySelector("#login");
const password = document.querySelector("#password");
const controls = document.querySelector("#controls");
const connection = document.querySelector("#connection");
const phase = document.querySelector("#phase");
const current = document.querySelector("#current");
const back = document.querySelector("#back");
const next = document.querySelector("#next");
const jump = document.querySelector("#jump");
const logout = document.querySelector("#logout");
const feedback = document.querySelector("#feedback");
const retry = document.querySelector("#retry");
let agenda;
let state;
let online = false;
let busy = false;
let refreshing = false;
let generation = 0;

function showText(element, value) {
  if (element.textContent !== value) element.textContent = value;
}

function announce(message = "") {
  feedback.hidden = !message;
  showText(feedback, message);
}

function render() {
  login.hidden = !agenda || Boolean(state?.admin);
  controls.hidden = !agenda || !state?.admin;
  retry.hidden = online;
  connection.dataset.online = String(online);
  showText(connection, online ? "Control remoto conectado" : "Control remoto sin conexión");

  password.disabled = busy;
  login.querySelector("button").disabled = busy || !online;
  logout.disabled = busy;
  if (controls.hidden) return;

  const entry = agenda[state.step];
  const following = agenda[state.step + 1];
  showText(phase, entry.phase === "category" ? "POR REVELAR"
    : entry.phase === "winner" ? "GANADOR EN PANTALLA" : "EN PANTALLA");
  showText(current, entry.title);
  showText(next, entry.phase === "category" ? "Revelar ganador"
    : following?.title === "Cierre" ? "Ir al cierre" : "Avanzar");
  back.disabled = busy || !online || state.step === 0;
  next.disabled = busy || !online || !following;
  jump.disabled = busy || !online;
}

async function request(payload) {
  const options = { cache: "no-store", signal: AbortSignal.timeout(5500) };
  if (payload) {
    options.method = "POST";
    options.headers = { "Content-Type": "application/json" };
    options.body = JSON.stringify(payload);
  }
  const response = await fetch("/api/gala", options);
  const data = await response.json();
  return { status: response.status, ok: response.ok, data };
}

async function refresh() {
  if (document.hidden || refreshing || busy) return;
  refreshing = true;
  const started = generation;
  try {
    if (!agenda) {
      const result = await fetch("/agenda.json", { signal: AbortSignal.timeout(5500) });
      if (!result.ok) throw new Error("Agenda no disponible");
      agenda = await result.json();
      agenda.forEach((entry, index) => {
        if (entry.phase !== "winner") jump.add(new Option(entry.title, String(index)));
      });
    }
    const { ok, data } = await request();
    if (started !== generation) return;
    if (!ok || !agenda[data.step]) throw new Error(data.error || "Estado inválido");
    if (state?.admin && !data.admin) announce("La sesión terminó. Volvé a ingresar.");
    state = state && data.revision < state.revision ? { ...state, admin: data.admin } : data;
    online = true;
  } catch {
    if (started === generation) online = false;
  } finally {
    refreshing = false;
    render();
  }
}

async function command(payload) {
  if (busy) return;
  busy = true;
  generation++;
  announce();
  render();
  try {
    const { ok, status, data } = await request(payload);
    online = status < 500;
    if (payload.action === "logout" && ok) state = { ...state, admin: false };
    else if ((ok || status === 409) && agenda[data.step]) state = data;
    if (status === 409) announce("Se actualizó la placa desde otro control. Revisá dónde quedó la gala.");
    else if (!ok) {
      if (status === 401 && payload.action !== "login") state = { ...state, admin: false };
      announce(data.error || "No se pudo completar la acción.");
    }
  } catch {
    online = false;
    announce("Se perdió la conexión. La placa se sincroniza al reconectar.");
  } finally {
    busy = false;
    render();
  }
}

function changeStep(step) {
  if (!online || !state?.admin || !agenda[step]) return;
  command({ action: "step", step, revision: state.revision });
}

login.addEventListener("submit", event => {
  event.preventDefault();
  const secret = password.value;
  password.value = "";
  command({ action: "login", password: secret });
});
back.addEventListener("click", () => changeStep(state.step - 1));
next.addEventListener("click", () => changeStep(state.step + 1));
jump.addEventListener("change", () => {
  if (jump.value !== "") changeStep(Number(jump.value));
  jump.value = "";
});
logout.addEventListener("click", () => command({ action: "logout" }));
retry.addEventListener("click", refresh);
window.addEventListener("online", refresh);
document.addEventListener("visibilitychange", refresh);
refresh();
window.setInterval(refresh, 2000);
