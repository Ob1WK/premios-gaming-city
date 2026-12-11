import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { readGala } from "../lib/agenda.mjs";

const cookieName = "gala_admin";
const sessionSeconds = 12 * 60 * 60;
const stateKey = "gaming-city:gala-2026:" + (process.env.VERCEL_ENV || "development");
let agendaLength;

const writeStep = `
local state = redis.call("GET", KEYS[1]) or "0:0"
local revision, step = string.match(state, "^(%d+):(%d+)$")
revision, step = tonumber(revision), tonumber(step)
if revision ~= tonumber(ARGV[1]) then return {revision, step, 0} end
local target = tonumber(ARGV[2])
if step ~= target then
  revision, step = revision + 1, target
  redis.call("SET", KEYS[1], revision .. ":" .. step)
end
return {revision, step, 1}
`;

const loginLimit = `
local attempts = redis.call("INCR", KEYS[1])
if attempts == 1 then redis.call("EXPIRE", KEYS[1], 600) end
return attempts
`;

const hash = value => createHash("sha256").update(value).digest();

function configuration() {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  const password = process.env.GALA_ADMIN_PASSWORD;
  if (!url || !token || !password || password.length < 16 || password.length > 512) return null;
  return { url, token, password };
}

async function redis(config, ...command) {
  const response = await fetch(config.url, {
    method: "POST",
    headers: {
      "Authorization": "Bearer " + config.token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(command),
    signal: AbortSignal.timeout(4000),
  });
  const result = await response.json();
  if (!response.ok || result.error) throw new Error("Redis no respondió al comando");
  return result.result;
}

function signature(config, expires) {
  return createHmac("sha256", config.password).update("gala-admin:" + expires).digest("base64url");
}

function hasSession(request, config) {
  const raw = request.headers.cookie?.split(";").map(part => part.trim())
    .find(part => part.startsWith(cookieName + "="))?.slice(cookieName.length + 1);
  const match = raw?.match(/^(\d{10})\.([A-Za-z0-9_-]{43})$/);
  return Boolean(match && Number(match[1]) > Date.now() / 1000
    && timingSafeEqual(Buffer.from(match[2]), Buffer.from(signature(config, match[1]))));
}

function sessionCookie(value, age) {
  const secure = process.env.VERCEL ? "; Secure" : "";
  return cookieName + "=" + value + "; Max-Age=" + age + "; Path=/; HttpOnly; SameSite=Strict" + secure;
}

function reply(response, code, value) {
  response.statusCode = code;
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.end(JSON.stringify(value));
}

function acceptsCommand(request) {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers["content-type"] ?? "")
    || Number(request.headers["content-length"]) > 2048
    || request.headers["sec-fetch-site"] === "cross-site") return false;
  const scheme = process.env.VERCEL ? "https://" : "http://";
  return request.headers.origin === scheme + request.headers.host;
}

async function readState(config) {
  const raw = await redis(config, "GET", stateKey) ?? "0:0";
  const [revision, step] = raw.split(":").map(Number);
  if (!Number.isSafeInteger(revision) || !Number.isInteger(step)) throw new Error("Estado inválido");
  return { revision, step };
}

export default async function handler(request, response) {
  response.setHeader("Cache-Control", "private, no-store, max-age=0");
  response.setHeader("X-Content-Type-Options", "nosniff");
  const config = configuration();
  if (!config) return reply(response, 503, { error: "Control remoto sin configurar." });
  if (request.method !== "GET" && request.method !== "POST") {
    response.setHeader("Allow", "GET, POST");
    return reply(response, 405, { error: "Método no disponible." });
  }

  try {
    const admin = hasSession(request, config);
    if (request.method === "GET") return reply(response, 200, { ...await readState(config), admin });
    if (!acceptsCommand(request)) return reply(response, 403, { error: "Solicitud rechazada." });
    let body;
    try {
      body = request.body;
    } catch {
      return reply(response, 400, { error: "Solicitud inválida." });
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return reply(response, 400, { error: "Solicitud inválida." });
    }

    if (body.action === "login") {
      if (typeof body.password !== "string" || body.password.length > 512) {
        return reply(response, 400, { error: "Ingresá la contraseña." });
      }
      const ip = process.env.VERCEL ? request.headers["x-vercel-forwarded-for"] : request.socket.remoteAddress;
      const rateKey = stateKey + ":login:" + hash(String(ip ?? "unknown")).toString("hex");
      if (await redis(config, "EVAL", loginLimit, 1, rateKey) > 10) {
        response.setHeader("Retry-After", "600");
        return reply(response, 429, { error: "Demasiados intentos. Volvé a intentar en 10 minutos." });
      }
      if (!timingSafeEqual(hash(body.password), hash(config.password))) {
        return reply(response, 401, { error: "Contraseña incorrecta." });
      }
      const state = await readState(config);
      const expires = Math.floor(Date.now() / 1000) + sessionSeconds;
      response.setHeader("Set-Cookie", sessionCookie(expires + "." + signature(config, expires), sessionSeconds));
      return reply(response, 200, { ...state, admin: true });
    }

    if (body.action === "logout") {
      response.setHeader("Set-Cookie", sessionCookie("", 0));
      return reply(response, 200, { admin: false });
    }

    if (!admin) return reply(response, 401, { error: "Volvé a iniciar sesión." });
    if (body.action !== "step" || !Number.isSafeInteger(body.revision) || body.revision < 0
      || !Number.isInteger(body.step) || body.step < 0) {
      return reply(response, 400, { error: "Acción inválida." });
    }
    agendaLength ??= (await readGala()).agenda.length;
    if (body.step >= agendaLength) return reply(response, 400, { error: "Placa inválida." });
    const [revision, step, accepted] = await redis(config, "EVAL", writeStep, 1, stateKey, body.revision, body.step);
    return reply(response, accepted ? 200 : 409, { revision, step, admin: true });
  } catch {
    return reply(response, 503, { error: "El control remoto está temporalmente fuera de servicio." });
  }
}
