import { readdirSync, readFileSync } from "node:fs";

const expected = readFileSync(".nvmrc", "utf8").trim();
const expectedMajor = Number(expected.split(".")[0]);
const problems = [];

for (const file of ["apps/api/Dockerfile", "apps/web/Dockerfile"]) {
  const tags = [...readFileSync(file, "utf8").matchAll(/^FROM node:(\S+)/gm)].map((m) => m[1]);
  if (tags.length === 0) problems.push(`${file}: no "FROM node:" line`);
  for (const tag of tags) {
    if (tag !== `${expected}-alpine`) {
      problems.push(`${file}: node:${tag}, expected node:${expected}-alpine`);
    }
  }
}

for (const file of readdirSync(".github/workflows")) {
  const workflow = readFileSync(`.github/workflows/${file}`, "utf8");
  if (/node-version:/.test(workflow)) {
    problems.push(
      `.github/workflows/${file}: use node-version-file: ".nvmrc" instead of node-version`,
    );
  }
}

const engines = JSON.parse(readFileSync("package.json", "utf8")).engines?.node ?? "";
const range = engines.match(/^>=(\d+)\.\d+\.\d+ <(\d+)$/);
if (!range || Number(range[1]) !== expectedMajor || Number(range[2]) !== expectedMajor + 1) {
  problems.push(
    `package.json engines.node is "${engines}", expected ">=${expectedMajor}.x.y <${expectedMajor + 1}"`,
  );
}

if (process.version !== `v${expected}`) {
  problems.push(`running ${process.version}, .nvmrc pins v${expected}`);
}

if (problems.length > 0) {
  for (const problem of problems) console.error(`::error::${problem}`);
  process.exit(1);
}
console.log(`Node ${expected} everywhere`);
