import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { checkAiModels, readComposeDefault, readEnvValue } from "./check-ai-models.mjs";

const WEBHOOK = "https://discord.invalid/hook-test-only";
const NOW = new Date("2026-12-30T12:00:00Z");
const COMPOSE = [
  "GROQ_CHAT_MODEL: ${GROQ_CHAT_MODEL:-openai/gpt-oss-120b}",
  "OPENROUTER_CHAT_MODEL: ${OPENROUTER_CHAT_MODEL:-google/gemma-4-31b-it:free}",
].join("\n");

const icon = "![OpenAI](https://console.groq.com/openailogo.svg)";
const modelRow = (path, label = path) =>
  `| [${icon}Name](/docs/model/${path})${label}   | 500 | $0.1 input$0.2 output |`;

const MODELS_PAGE = [
  "| MODEL ID | SPEED (T/SEC) | PRICE |",
  "| -------- | ------------- | ----- |",
  modelRow("openai/gpt-oss-120b"),
  modelRow("openai/gpt-oss-safeguard-20b"),
  modelRow("llama-3.1-8b-instant", "Enterprisellama-3.1-8b-instant"),
].join("\n");

const DEPRECATIONS_PAGE = [
  "| Deprecated Model | Shutdown Date | Recommended Replacement Model ID |",
  "| ---------------- | ------------- | -------------------------------- |",
  "| `llama-3.1-8b-instant` | 08/16/26 | openai/gpt-oss-120b |",
  "",
  "| Model ID | Shutdown Date | Recommended Replacement Model ID |",
  "| -------- | ------------- | -------------------------------- |",
  "| gemma-7b-it | 12/18/24 | gemma2-9b-it |",
].join("\n");

const gemma = (overrides = {}) => ({
  id: "google/gemma-4-31b-it:free",
  pricing: { prompt: "0", completion: "0" },
  supported_parameters: ["max_tokens", "response_format"],
  expiration_date: null,
  ...overrides,
});

const reply = (body, status = 200) =>
  new Response(typeof body === "string" ? body : JSON.stringify(body), { status });

async function run({
  envProduction,
  models = MODELS_PAGE,
  deprecations = DEPRECATIONS_PAGE,
  openRouter = { data: [gemma()] },
  webhook = () => new Response(null, { status: 204 }),
  readCompose = () => COMPOSE,
} = {}) {
  const logs = [];
  const posts = [];
  const respond = (source) => (typeof source === "function" ? source() : reply(source));
  const fetchImpl = async (url, options) => {
    if (url === WEBHOOK) {
      posts.push(JSON.parse(options.body));
      return webhook();
    }
    if (url.endsWith("/models.md")) return respond(models);
    if (url.endsWith("/deprecations.md")) return respond(deprecations);
    if (url === "https://openrouter.ai/api/v1/models") return respond(openRouter);
    throw new Error("unexpected request");
  };
  await checkAiModels({
    env: { ENV_PRODUCTION: envProduction },
    fetchImpl,
    now: NOW,
    log: (line) => logs.push(line),
    readCompose,
  });
  return { logs, posts, output: logs.join("\n") };
}

const withWebhook = (...lines) => [...lines, `DISCORD_WEBHOOK_URL=${WEBHOOK}`].join("\n");

test("reads env values with quotes, CRLF, export, comments and last occurrence", () => {
  const content = [
    "GROQ_CHAT_MODEL=first",
    'export GROQ_CHAT_MODEL="second"',
    "OPENROUTER_CHAT_MODEL='a/b:free' # note",
    "EMPTY=",
    "PLAIN=value # note",
    "RESET=value",
    'RESET=""',
  ].join("\r\n");
  assert.equal(readEnvValue("GROQ_CHAT_MODEL=last\r", "GROQ_CHAT_MODEL"), "last");
  assert.equal(readEnvValue(content, "GROQ_CHAT_MODEL"), "second");
  assert.equal(readEnvValue(content, "OPENROUTER_CHAT_MODEL"), "a/b:free");
  assert.equal(readEnvValue(content, "PLAIN"), "value");
  assert.equal(readEnvValue(content, "EMPTY"), undefined);
  assert.equal(readEnvValue(content, "RESET"), undefined);
  assert.equal(readEnvValue(content, "MISSING"), undefined);
});

test("finds both defaults in the production compose file", () => {
  const compose = readFileSync(
    new URL("../infra/docker-compose.prod.yml", import.meta.url),
    "utf8",
  );
  assert.ok(readComposeDefault(compose, "GROQ_CHAT_MODEL"));
  assert.ok(readComposeDefault(compose, "OPENROUTER_CHAT_MODEL"));
});

test("passes with the compose defaults and stays quiet on Discord", async () => {
  const { logs, posts } = await run({ envProduction: withWebhook("GROQ_CHAT_MODEL=") });
  assert.deepEqual(logs, [
    "Groq ok: openai/gpt-oss-120b",
    "OpenRouter ok: google/gemma-4-31b-it:free",
  ]);
  assert.equal(posts.length, 0);
});

test("uses the ids from ENV_PRODUCTION over the defaults", async () => {
  const { logs } = await run({
    envProduction:
      "GROQ_CHAT_MODEL=openai/gpt-oss-safeguard-20b\nOPENROUTER_CHAT_MODEL=vendor/other:free",
    openRouter: { data: [gemma({ id: "vendor/other:free" })] },
  });
  assert.deepEqual(logs, [
    "Groq ok: openai/gpt-oss-safeguard-20b",
    "OpenRouter ok: vendor/other:free",
  ]);
});

const openRouterCases = [
  ["a missing model", { data: [gemma({ id: "vendor/else:free" })] }, /não existe mais/],
  [
    "a paid prompt",
    { data: [gemma({ pricing: { prompt: "0.001", completion: "0" } })] },
    /deixou de ser gratuito/,
  ],
  [
    "a paid completion",
    { data: [gemma({ pricing: { prompt: "0", completion: "0.001" } })] },
    /deixou de ser gratuito/,
  ],
  [
    "no response_format",
    { data: [gemma({ supported_parameters: ["max_tokens"] })] },
    /não aceita response_format/,
  ],
  ["a past expiration", { data: [gemma({ expiration_date: "2026-12-01" })] }, /expira em/],
  ["a near expiration", { data: [gemma({ expiration_date: "2027-01-29" })] }, /expira em/],
];

for (const [name, openRouter, expected] of openRouterCases) {
  test(`warns about ${name} on OpenRouter`, async () => {
    const { output, posts } = await run({ envProduction: withWebhook(), openRouter });
    assert.match(output, expected);
    assert.doesNotMatch(output, /Não consegui/);
    assert.equal(posts.length, 1);
  });
}

test("accepts an expiration further than 30 days away", async () => {
  const { output } = await run({
    openRouter: { data: [gemma({ expiration_date: "2027-03-01" })] },
  });
  assert.match(output, /OpenRouter ok/);
});

test("warns about a Groq model that left the models page", async () => {
  const { output } = await run({ envProduction: "GROQ_CHAT_MODEL=vendor/gone" });
  assert.match(output, /::warning::Groq: o modelo vendor\/gone não está na página de modelos/);
});

test("warns about a deprecated Groq model with date and replacement", async () => {
  const { output } = await run({ envProduction: "GROQ_CHAT_MODEL=llama-3.1-8b-instant" });
  assert.match(output, /descontinuados \(data: 08\/16\/26, substituto: openai\/gpt-oss-120b\)/);
  assert.doesNotMatch(output, /não está na página/);
});

test("does not treat a replacement as deprecated", async () => {
  const { output } = await run();
  assert.match(output, /Groq ok: openai\/gpt-oss-120b/);
});

test("does not match a similar id", async () => {
  const { output } = await run({ envProduction: "GROQ_CHAT_MODEL=openai/gpt-oss-20b" });
  assert.match(output, /openai\/gpt-oss-20b não está na página de modelos/);
});

const failureCases = [
  [
    "network error",
    () => {
      throw new TypeError("fetch failed");
    },
    "erro de rede",
  ],
  [
    "timeout",
    () => {
      throw new DOMException("aborted", "TimeoutError");
    },
    "sem resposta no prazo",
  ],
  ["HTTP error", () => reply("down", 503), "HTTP 503"],
  ["unknown format", () => reply("<html>maintenance</html>"), "formato irreconhecível"],
];

for (const [name, source, reason] of failureCases) {
  for (const provider of ["models", "deprecations", "openRouter"]) {
    test(`reports a ${name} on ${provider} as not checked`, async () => {
      const { output, posts } = await run({ envProduction: withWebhook(), [provider]: source });
      assert.match(output, new RegExp(`::warning::Não consegui conferir .*: ${reason}`));
      assert.doesNotMatch(output, /não existe mais|não está na página|descontinuados \(/);
      const healthy = provider === "openRouter" ? "Groq ok" : "OpenRouter ok";
      const broken = provider === "openRouter" ? "OpenRouter ok" : "Groq ok";
      assert.ok(output.includes(healthy));
      assert.ok(!output.includes(broken));
      assert.equal(posts.length, 1);
    });
  }
}

test("reports an unreadable compose file as not checked", async () => {
  const { output } = await run({
    readCompose: () => {
      throw new Error("ENOENT");
    },
  });
  assert.match(output, /Não consegui conferir o Groq/);
  assert.match(output, /Não consegui conferir o OpenRouter/);
});

test("sends a single Discord message without mentions", async () => {
  const { posts } = await run({
    envProduction: withWebhook("GROQ_CHAT_MODEL=vendor/gone"),
    openRouter: { data: [gemma({ id: "vendor/else:free" })] },
  });
  assert.equal(posts.length, 1);
  assert.deepEqual(posts[0].allowed_mentions, { parse: [] });
  assert.match(posts[0].content, /vendor\/gone/);
  assert.match(posts[0].content, /google\/gemma-4-31b-it:free/);
});

test("escapes workflow command data", async () => {
  const { output } = await run({ envProduction: "GROQ_CHAT_MODEL=bad%0Aid" });
  assert.match(output, /bad%250Aid/);
});

const brokenWebhooks = [
  [
    "throws",
    () => {
      throw new Error(`failed to reach ${WEBHOOK}`);
    },
  ],
  ["answers with an error", () => reply("no", 500)],
];

for (const [name, webhook] of brokenWebhooks) {
  test(`survives a webhook that ${name} without leaking it`, async () => {
    const { output } = await run({
      envProduction: withWebhook("GROQ_CHAT_MODEL=vendor/gone", "SECRET=top-secret-value"),
      webhook,
    });
    assert.match(output, /Não consegui avisar no Discord/);
    assert.ok(!output.includes(WEBHOOK));
    assert.ok(!output.includes("top-secret-value"));
  });
}

const deprecationTable = (header, ...rows) =>
  [header, header.replace(/[^|]/g, "-"), ...rows].join("\n");

const HOSTILE_EXPIRATION =
  "2026-12-31 (\n\n**Deploy bloqueado** [Entrar no GitHub]<https://evil.example>\n::error::x)";
const HOSTILE_REPLACEMENT = "[[Painel Groq](x)](https://evil.example/login) https://evil.example/a";
const HOSTILE_TEXT = /evil|bloqueado|GitHub\]|Painel|::error|https:/;

const badExpirations = [
  HOSTILE_EXPIRATION,
  "2027-02-30",
  "2027-03-01T99:00",
  "March 1, 2027",
  "2027-03-01 extra",
  20270301,
];

for (const expiration of badExpirations) {
  test(`does not check or echo the expiration ${JSON.stringify(expiration)}`, async () => {
    const { output, posts } = await run({
      envProduction: withWebhook(),
      openRouter: { data: [gemma({ expiration_date: expiration })] },
    });
    assert.match(output, /Não consegui conferir .*OpenRouter: formato irreconhecível/);
    assert.doesNotMatch(output + posts[0].content, HOSTILE_TEXT);
    assert.ok(!(output + posts[0].content).includes(String(expiration)));
  });
}

test("prints a timestamp expiration as a plain date", async () => {
  const { output } = await run({
    openRouter: { data: [gemma({ expiration_date: "2027-01-10T12:30:00.000Z" })] },
  });
  assert.match(output, /expira em 2027-01-10$/m);
});

const groqRow = async (row) =>
  run({
    envProduction: withWebhook("GROQ_CHAT_MODEL=openai/gpt-oss-120b"),
    deprecations: deprecationTable(
      "| Deprecated Model | Shutdown Date | Recommended Replacement Model ID |",
      row,
    ),
  });

test("does not echo a hostile replacement or date", async () => {
  const { output, posts } = await groqRow(
    `| openai/gpt-oss-120b | ${HOSTILE_REPLACEMENT} | ${HOSTILE_REPLACEMENT} |`,
  );
  assert.match(output, /data: não informada, substituto: ver página do Groq/);
  assert.doesNotMatch(output + posts[0].content, HOSTILE_TEXT);
});

test("keeps only the valid replacement ids", async () => {
  const { output } = await groqRow(
    "| openai/gpt-oss-120b | 1/6/2027 | `vendor/a-1` or vendor/b, https://evil.example/c (text-only) |",
  );
  assert.match(output, /data: 1\/6\/2027, substituto: vendor\/a-1 ou vendor\/b\)/);
  assert.doesNotMatch(output, HOSTILE_TEXT);
});

test("finds the date and replacement columns by header in any position", async () => {
  const { output } = await run({
    deprecations: deprecationTable(
      "| Model | Replacement | Shutdown Date |",
      "| openai/gpt-oss-120b | vendor/next-1 | 2027-02-01 |",
    ),
  });
  assert.match(output, /data: 2027-02-01, substituto: vendor\/next-1\)/);
});

const unknownTables = [
  "| Model | Replacement | Retirement |",
  "| Shutdown Date | Model |",
  "| Replacement | Model | Shutdown Date |",
];

for (const header of unknownTables) {
  test(`reports the unknown deprecation table ${header} as not checked`, async () => {
    const extra = deprecationTable(header, "| openai/gpt-oss-120b | a-b | 2027-02-01 |");
    const { output } = await run({ deprecations: `${DEPRECATIONS_PAGE}\n\ntext\n\n${extra}` });
    assert.match(output, /Não consegui conferir .*descontinuados do Groq: formato irreconhecível/);
    assert.ok(!output.includes("Groq ok"));
  });
}

test("accepts a model by its link path when a badge follows the id", async () => {
  const { output } = await run({
    models: modelRow("openai/gpt-oss-120b", "openai/gpt-oss-120bPreview"),
  });
  assert.match(output, /Groq ok/);
});

for (const price of ["", "  ", "free", "Infinity", null]) {
  test(`does not treat the price ${JSON.stringify(price)} as free`, async () => {
    const { output } = await run({
      openRouter: { data: [gemma({ pricing: { prompt: price, completion: "0" } })] },
    });
    assert.match(output, /Não consegui conferir .*OpenRouter: formato irreconhecível/);
    assert.ok(!output.includes("OpenRouter ok"));
  });
}

for (const provider of ["models", "deprecations", "openRouter"]) {
  test(`aborts an endless ${provider} body`, async () => {
    let cancelled = false;
    const endless = () =>
      new Response(
        new ReadableStream({
          pull: (controller) => controller.enqueue(new Uint8Array(1024 * 1024)),
          cancel: () => {
            cancelled = true;
          },
        }),
      );
    const { output } = await run({ [provider]: endless });
    assert.match(output, /Não consegui conferir .*: resposta grande demais/);
    assert.ok(cancelled);
  });
}

const hugeText = "[".repeat(160 * 1024);

for (const provider of ["models", "deprecations"]) {
  const page = provider === "models" ? MODELS_PAGE : DEPRECATIONS_PAGE;

  test(`quickly refuses a huge table line on ${provider}`, { timeout: 2000 }, async () => {
    const started = performance.now();
    const { output } = await run({ [provider]: `${page}\n| ${hugeText} |` });
    assert.ok(performance.now() - started < 1000);
    assert.match(output, /Não consegui conferir .*: linha de tabela longa demais/);
    assert.doesNotMatch(output, /Groq ok|não está na página|descontinuados \(/);
  });

  test(`ignores huge text outside tables on ${provider}`, { timeout: 2000 }, async () => {
    const { output } = await run({ [provider]: `${hugeText}\n\n${page}` });
    assert.match(output, /Groq ok/);
  });
}

test("cuts the Discord message at 2000 characters", async () => {
  const rows = Array(40).fill("| openai/gpt-oss-120b | 08/16/26 | vendor/next-1 |");
  const { posts } = await groqRow(rows.join("\n"));
  assert.equal(posts[0].content.length, 2000);
});

test("runs when called through a symlink", () => {
  const directory = mkdtempSync(join(tmpdir(), "model-check-"));
  const link = join(directory, "link.mjs");
  try {
    symlinkSync(fileURLToPath(new URL("./check-ai-models.mjs", import.meta.url)), link);
    const stub = "globalThis.fetch = async () => new Response('', { status: 500 });";
    const result = spawnSync(
      process.execPath,
      ["--import", `data:text/javascript,${encodeURIComponent(stub)}`, link],
      { env: {}, encoding: "utf8" },
    );
    assert.equal(result.status, 0);
    assert.match(result.stdout, /Não consegui conferir .*: HTTP 500/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("exits with 0 and leaks nothing when everything fails", () => {
  const stub =
    "globalThis.fetch = async (url) => { throw new Error(`boom ${url} top-secret-value`); };";
  const result = spawnSync(
    process.execPath,
    [
      "--import",
      `data:text/javascript,${encodeURIComponent(stub)}`,
      fileURLToPath(new URL("./check-ai-models.mjs", import.meta.url)),
    ],
    {
      env: { ENV_PRODUCTION: withWebhook("SECRET=top-secret-value") },
      encoding: "utf8",
    },
  );
  const output = result.stdout + result.stderr;
  assert.equal(result.status, 0);
  assert.match(output, /Não consegui conferir/);
  assert.ok(!output.includes(WEBHOOK));
  assert.ok(!output.includes("top-secret-value"));
});
