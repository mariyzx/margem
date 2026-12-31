import { readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

const COMPOSE_FILE = new URL("../infra/docker-compose.prod.yml", import.meta.url);
const OPENROUTER_MODELS_URL = "https://openrouter.ai/api/v1/models";
const GROQ_MODELS_URL = "https://console.groq.com/docs/models.md";
const GROQ_DEPRECATIONS_URL = "https://console.groq.com/docs/deprecations.md";
const REQUEST_TIMEOUT_MS = 10_000;
const EXPIRATION_WINDOW_DAYS = 30;
const DISCORD_CONTENT_LIMIT = 2000;
const MAX_RESPONSE_BYTES = 5 * 1024 * 1024;
const MAX_TABLE_LINE_LENGTH = 2000;
const UNRECOGNIZED_FORMAT = "formato irreconhecível";
const ISO_DATE_TIME =
  /^(\d{4}-\d{2}-\d{2})(?:[T ](?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;
const DEPRECATION_DATE = /^(?:\d{1,2}\/\d{1,2}\/(?:\d{2}|\d{4})|\d{4}-\d{2}-\d{2})$/;
const MODEL_ID = /^[\w.:/-]{1,100}$/;

class CheckFailure extends Error {}

export function readEnvValue(content, name) {
  const pattern = new RegExp(`^\\s*(?:export\\s+)?${name}\\s*=(.*)$`);
  let value = "";
  for (const line of content.split(/\r\n|\r|\n/)) {
    const match = line.match(pattern);
    if (!match) continue;
    const raw = match[1].trim();
    const quoted = raw.match(/^(["'])(.*?)\1/);
    value = quoted ? quoted[2].trim() : raw.replace(/(^|\s+)#.*$/, "");
  }
  return value || undefined;
}

export function readComposeDefault(compose, name) {
  return compose.match(new RegExp(`\\$\\{${name}:-([^}]+)\\}`))?.[1];
}

async function readBody(response) {
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  for await (const chunk of response.body ?? []) {
    size += chunk.byteLength;
    if (size > MAX_RESPONSE_BYTES) throw new CheckFailure("resposta grande demais");
    text += decoder.decode(chunk, { stream: true });
  }
  return text + decoder.decode();
}

async function request(fetchImpl, url) {
  let response;
  try {
    response = await fetchImpl(url, {
      headers: { "User-Agent": "model-check" },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (response.ok) return await readBody(response);
  } catch (error) {
    if (error instanceof CheckFailure) throw error;
    if (error?.name === "TimeoutError") throw new CheckFailure("sem resposta no prazo");
    throw new CheckFailure("erro de rede");
  }
  throw new CheckFailure(`HTTP ${response.status}`);
}

function tableCells(line) {
  return line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((cell) => cell.trim());
}

function readTables(markdown) {
  const tables = [];
  let table;
  for (const line of markdown.split("\n")) {
    if (!line.trimStart().startsWith("|")) {
      table = undefined;
      continue;
    }
    if (line.length > MAX_TABLE_LINE_LENGTH) throw new CheckFailure("linha de tabela longa demais");
    if (!table) tables.push((table = []));
    table.push(line);
  }
  return tables;
}

export function parseGroqModels(markdown) {
  const rows = [];
  for (const line of readTables(markdown).flat()) {
    const match = tableCells(line)[0].match(/\]\(\/docs\/model\/([^)\s]+)\)([^()]*)$/);
    if (match) rows.push({ path: match[1], label: match[2].replaceAll("`", "").trim() });
  }
  if (rows.length === 0) throw new CheckFailure(UNRECOGNIZED_FORMAT);
  return rows;
}

function isListed(rows, id) {
  return rows.some((row) => row.label === id || row.path === id);
}

function plainText(cell) {
  return cell
    .replace(/\[([^[\]]*)\]\([^()]*\)/g, "$1")
    .replace(/[`*]/g, "")
    .trim();
}

function deprecationDate(cell) {
  const text = plainText(cell);
  return DEPRECATION_DATE.test(text) ? text : "não informada";
}

function replacementIds(cell) {
  const ids = plainText(cell)
    .split(/[\s,]+/)
    .filter((item) => MODEL_ID.test(item) && !item.includes("://") && /[-/]/.test(item));
  return ids.join(" ou ") || "ver página do Groq";
}

export function parseGroqDeprecations(markdown) {
  const entries = [];
  for (const [header, ...rows] of readTables(markdown)) {
    const columns = tableCells(header);
    const dateColumn = columns.findIndex((column) => /shutdown date/i.test(column));
    const replacementColumn = columns.findIndex((column) => /replacement/i.test(column));
    if (dateColumn < 1 || replacementColumn === 0 || !/model/i.test(columns[0])) {
      throw new CheckFailure(UNRECOGNIZED_FORMAT);
    }
    for (const row of rows) {
      const cells = tableCells(row);
      if (/^:?-+:?$/.test(cells[0])) continue;
      entries.push({
        ids: plainText(cells[0]).split(/[\s,]+/),
        date: deprecationDate(cells[dateColumn] ?? ""),
        replacement: replacementIds(cells[replacementColumn] ?? ""),
      });
    }
  }
  if (entries.length === 0) throw new CheckFailure(UNRECOGNIZED_FORMAT);
  return entries;
}

function parsePrice(value) {
  const price = String(value).trim();
  if (price === "" || !Number.isFinite(Number(price))) {
    throw new CheckFailure(UNRECOGNIZED_FORMAT);
  }
  return Number(price);
}

function parseExpirationDay(value) {
  const day = typeof value === "string" ? value.match(ISO_DATE_TIME)?.[1] : undefined;
  const parsed = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== day) {
    throw new CheckFailure(UNRECOGNIZED_FORMAT);
  }
  return day;
}

export function findOpenRouterProblems(body, id, now) {
  const models = body?.data;
  if (!Array.isArray(models) || !models.some((model) => typeof model?.id === "string")) {
    throw new CheckFailure(UNRECOGNIZED_FORMAT);
  }
  const model = models.find((candidate) => candidate?.id === id);
  if (!model) return [`OpenRouter: o modelo ${id} não existe mais na lista`];

  const { pricing, supported_parameters: parameters, expiration_date: expiration } = model;
  if (!Array.isArray(parameters)) throw new CheckFailure(UNRECOGNIZED_FORMAT);
  const prices = [parsePrice(pricing?.prompt), parsePrice(pricing?.completion)];

  const problems = [];
  if (prices.some((price) => price !== 0)) {
    problems.push(`OpenRouter: o modelo ${id} deixou de ser gratuito`);
  }
  if (!parameters.includes("response_format")) {
    problems.push(`OpenRouter: o modelo ${id} não aceita response_format`);
  }
  if (expiration != null) {
    const day = parseExpirationDay(expiration);
    const expiresAt = Date.parse(`${day}T00:00:00Z`);
    if (expiresAt - now.getTime() <= EXPIRATION_WINDOW_DAYS * 24 * 60 * 60 * 1000) {
      problems.push(`OpenRouter: o modelo ${id} expira em ${day}`);
    }
  }
  return problems;
}

async function attempt(source, check) {
  try {
    return { problems: await check(), failures: [] };
  } catch (error) {
    const reason = error instanceof CheckFailure ? error.message : "erro inesperado";
    return { problems: [], failures: [`Não consegui conferir ${source}: ${reason}`] };
  }
}

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    throw new CheckFailure(UNRECOGNIZED_FORMAT);
  }
}

function checkOpenRouter(id, fetchImpl, now) {
  return [
    attempt(`o modelo ${id} no OpenRouter`, async () => {
      const text = await request(fetchImpl, OPENROUTER_MODELS_URL);
      return findOpenRouterProblems(parseJson(text), id, now);
    }),
  ];
}

function checkGroq(id, fetchImpl) {
  return [
    attempt(`o modelo ${id} na página de modelos do Groq`, async () => {
      const rows = parseGroqModels(await request(fetchImpl, GROQ_MODELS_URL));
      return isListed(rows, id) ? [] : [`Groq: o modelo ${id} não está na página de modelos`];
    }),
    attempt(`o modelo ${id} na página de descontinuados do Groq`, async () => {
      const markdown = await request(fetchImpl, GROQ_DEPRECATIONS_URL);
      return parseGroqDeprecations(markdown)
        .filter((entry) => entry.ids.includes(id))
        .map(
          ({ date, replacement }) =>
            `Groq: o modelo ${id} está na lista de descontinuados (data: ${date}, substituto: ${replacement})`,
        );
    }),
  ];
}

async function checkProvider({ label, variable, check }, envContent, compose) {
  const id = readEnvValue(envContent, variable) ?? readComposeDefault(compose, variable);
  if (!id) {
    return {
      problems: [],
      failures: [`Não consegui conferir o ${label}: ${variable} sem valor nem padrão no compose`],
    };
  }
  const results = await Promise.all(check(id));
  const problems = results.flatMap((result) => result.problems);
  const failures = results.flatMap((result) => result.failures);
  const ok = problems.length === 0 && failures.length === 0 ? `${label} ok: ${id}` : undefined;
  return { problems, failures, ok };
}

function escapeWorkflowData(text) {
  return text.replaceAll("%", "%25").replaceAll("\r", "%0D").replaceAll("\n", "%0A");
}

async function notifyDiscord(webhook, lines, sha, fetchImpl, log) {
  const release = sha ? ` ${sha.slice(0, 7)}` : "";
  const content = [
    `🟡 Modelos de IA no deploy${release}. O deploy segue normalmente.`,
    ...lines.map((line) => `- ${line}`),
  ].join("\n");
  try {
    const response = await fetchImpl(webhook, {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": "model-check" },
      body: JSON.stringify({
        content: content.slice(0, DISCORD_CONTENT_LIMIT),
        allowed_mentions: { parse: [] },
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (response.ok) return;
  } catch {}
  log("::warning::Não consegui avisar no Discord");
}

export async function checkAiModels({
  env = process.env,
  fetchImpl = fetch,
  now = new Date(),
  log = console.log,
  readCompose = () => readFileSync(COMPOSE_FILE, "utf8"),
} = {}) {
  const envContent = env.ENV_PRODUCTION ?? "";
  let compose = "";
  try {
    compose = readCompose();
  } catch {}

  const providers = [
    {
      label: "Groq",
      variable: "GROQ_CHAT_MODEL",
      check: (id) => checkGroq(id, fetchImpl),
    },
    {
      label: "OpenRouter",
      variable: "OPENROUTER_CHAT_MODEL",
      check: (id) => checkOpenRouter(id, fetchImpl, now),
    },
  ];
  const results = await Promise.all(
    providers.map((provider) => checkProvider(provider, envContent, compose)),
  );

  const lines = results.flatMap((result) => [...result.problems, ...result.failures]);
  for (const line of lines) log(`::warning::${escapeWorkflowData(line)}`);
  for (const { ok } of results) if (ok) log(ok);

  const webhook = readEnvValue(envContent, "DISCORD_WEBHOOK_URL");
  if (lines.length > 0 && webhook) {
    await notifyDiscord(webhook, lines, env.DEPLOY_SHA, fetchImpl, log);
  }
}

function runsDirectly() {
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (runsDirectly()) {
  try {
    await checkAiModels();
  } catch {
    console.log("::warning::Não consegui conferir os modelos de IA: erro inesperado");
  }
}
