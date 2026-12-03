import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { appendFileSync, existsSync, globSync, mkdirSync } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import pg from "pg";

const cwd = fileURLToPath(new URL("../", import.meta.url));
const project = `obsidian-test-${randomUUID().replaceAll("-", "")}`;
const loopback = "127.0.0.1";
const webPort = Number(process.env.OBSIDIAN_VERIFY_WEB_PORT ?? 8081);
const mailpitPort = Number(process.env.OBSIDIAN_VERIFY_MAILPIT_PORT ?? 8026);
const baseURL = `http://localhost:${webPort}`;
const databaseName = "obsidian_test";
const databaseURL = `postgres://obsidian:local-db-password@${loopback}:15433/${databaseName}`;
const expectedPorts = {
  postgres: [5432, 15433],
  nginx: [80, webPort],
  mailpit: [8025, mailpitPort],
  "api-a": [3000, 3101],
  "api-b": [3000, 3102],
};
const useImages = process.argv.includes("--images");
const apiOnly = process.argv.includes("--api-only");
const keepEnvironment = process.argv.includes("--keep");
const reportDir = join(cwd, "test-results", "verification", project);
const reportPath = join(reportDir, "suites.log");
const backendServices = ["init", "api-a", "api-b", "worker", "realtime"];
const applicationImages = {
  ...Object.fromEntries(backendServices.map((service) => [service, process.env.OBSIDIAN_BACKEND_IMAGE])),
  frontend: process.env.OBSIDIAN_FRONTEND_IMAGE,
};
const compose = [
  "compose",
  "-p",
  project,
  "-f",
  "docker-compose.yml",
  "-f",
  "compose.test.yaml",
  ...(useImages ? ["-f", "compose.images.yaml"] : []),
];
const dockerEnv = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => !/^COMPOSE_/i.test(key)),
);
dockerEnv.COMPOSE_DISABLE_ENV_FILE = "1";
dockerEnv.JWT_SECRET = randomUUID() + randomUUID();
const testEnv = {
  ...process.env,
  DATABASE_URL: databaseURL,
  TEST_BASE_URL: baseURL,
  TEST_MAILPIT_URL: `http://localhost:${mailpitPort}`,
  OBSIDIAN_VERIFY_PROJECT: project,
};

function run(command, args, { capture = false, report = false, env = dockerEnv } = {}) {
  const result = spawnSync(command, args, {
    cwd,
    env,
    encoding: "utf8",
    ...(report && { maxBuffer: 32 * 1024 * 1024 }),
    stdio: report ? ["ignore", "pipe", "pipe"] :
      capture ? ["ignore", "pipe", "inherit"] : "inherit",
  });
  if (report) {
    appendFileSync(reportPath, `\n> ${command} ${args.join(" ")}\n`);
    appendFileSync(reportPath, result.stdout ?? "");
    appendFileSync(reportPath, result.stderr ?? "");
    process.stdout.write(result.stdout ?? "");
    process.stderr.write(result.stderr ?? "");
  }
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(
      `${command} ${args[0]} failed (${result.status ?? result.signal}).`,
    );
  }
  return result.stdout?.trim();
}

function docker(...args) {
  return run("docker", args, { capture: true });
}

function requireCondition(condition, message) {
  if (!condition) throw new Error(message);
}

function checkDockerEndpoint() {
  const local = (endpoint) =>
    endpoint.startsWith("unix:///") || endpoint.startsWith("npipe:////./pipe/");
  const configured = dockerEnv.DOCKER_HOST;
  const contextHost = JSON.parse(
    docker("context", "inspect", "--format", "{{json .Endpoints.docker.Host}}"),
  );
  requireCondition(
    (!configured || local(configured)) &&
      typeof contextHost === "string" &&
      local(contextHost),
    "Verification requires a local Docker Engine with loopback port publishing.",
  );
}

function checkComposeConfig() {
  const config = JSON.parse(docker(...compose, "config", "--format", "json"));
  const localImageTags = [];
  let danglingImageIds = new Set();
  requireCondition(config.name === project, "Unexpected Compose project name.");
  for (const service of Object.values(config.services)) {
    requireCondition(!service.volumes_from?.length &&
      (service.volumes ?? []).every(({ type, source }) =>
        type !== "volume" || !source || Object.hasOwn(config.volumes, source)),
      "Verification cannot share Docker volumes with other projects.");
  }
  if (useImages) {
    for (const [service, expected] of Object.entries(applicationImages)) {
      requireCondition(
        expected && config.services[service].image === expected &&
          !config.services[service].build,
        `Expected the specified prebuilt image and no build for ${service}.`,
      );
    }
  } else {
    const records = docker("image", "ls", "--all", "--no-trunc", "--format", "{{.ID}} {{.Repository}}:{{.Tag}}")
      .split(/\r?\n/).map((line) => line.split(" "));
    const tags = new Set(records.map(([, tag]) => tag));
    danglingImageIds = new Set(records.filter(([, tag]) => tag === "<none>:<none>").map(([id]) => id));
    for (const [service, { image, build }] of Object.entries(config.services)) {
      const tag = `${project}-${service}:latest`;
      requireCondition(
        build ? !image && !tags.has(tag) : Boolean(image),
        `Unexpected image ownership for ${service}.`,
      );
      if (build) localImageTags.push(tag);
    }
  }
  const realtime = config.services.realtime.environment;
  requireCondition(
    realtime.APP_BASE_URL === baseURL &&
      realtime.REDIS_URL === "redis://redis:6379" &&
      realtime.CORE_INTERNAL_URL === "http://nginx:8082" &&
      Object.keys(realtime).length === 3,
    "Unexpected Realtime Gateway environment.",
  );
  for (const [service, { ports = [] }] of Object.entries(config.services)) {
    const expected = expectedPorts[service];
    const [binding] = ports;
    requireCondition(
      expected
        ? ports.length === 1 &&
            binding.host_ip === loopback &&
            binding.protocol === "tcp" &&
            Number(binding.target) === expected[0] &&
            Number(binding.published) === expected[1]
        : ports.length === 0,
      `Unexpected Compose port mapping for ${service}.`,
    );
  }
  const search = config.services.elasticsearch;
  const searchPeers = Object.entries(config.services)
    .filter(([, service]) => Object.hasOwn(service.networks ?? {}, "search"))
    .map(([name]) => name)
    .sort();
  requireCondition(
    /^docker\.elastic\.co\/elasticsearch\/elasticsearch:\d+\.\d+\.\d+$/.test(
      search?.image,
    ) &&
      config.networks.search?.internal === true &&
      searchPeers.join(",") === "api-a,api-b,elasticsearch" &&
      Object.keys(search.networks).join(",") === "search" &&
      search.volumes?.some(
        ({ type, source, target }) =>
          type === "volume" &&
          source === "search-data" &&
          target === "/usr/share/elasticsearch/data",
      ) &&
      ["api-a", "api-b"].every(
        (service) =>
          config.services[service].environment.ELASTICSEARCH_URL ===
          "http://elasticsearch:9200",
      ),
    "Verification requires the isolated internal Elasticsearch service and persistent project volume.",
  );
  testEnv.OBSIDIAN_VERIFY_SEARCH_VERSION = search.image.split(":").at(-1);
  requireCondition(
    config.services.postgres.environment.POSTGRES_DB === databaseName,
    "Unexpected Compose PostgreSQL database.",
  );
  for (const service of ["init", "api-a", "api-b", "worker"]) {
    const env = config.services[service].environment;
    const url = new URL(env.DATABASE_URL);
    requireCondition(
      url.protocol === "postgres:" &&
        url.hostname === "postgres" &&
        url.port === "5432" &&
        url.pathname === `/${databaseName}` &&
        env.REDIS_URL === "redis://redis:6379" &&
        env.APP_BASE_URL === baseURL &&
        !env.GOOGLE_CLIENT_ID &&
        !env.GOOGLE_CLIENT_SECRET &&
        !env.GOOGLE_CALLBACK_URL,
      `Unexpected isolated database, Redis, origin or OAuth configuration for ${service}.`,
    );
  }
  const smtp = config.services.worker.environment;
  requireCondition(
    smtp.SMTP_HOST === "mailpit" &&
      smtp.SMTP_PORT === "1025" &&
      smtp.SMTP_SECURE === "false" &&
      !smtp.SMTP_USER &&
      !smtp.SMTP_PASSWORD,
    "Verification must deliver email to the isolated Mailpit service.",
  );
  const volumes = docker("volume", "ls", "--format", "{{.Name}}").split(
    /\r?\n/,
  );
  const networks = docker("network", "ls", "--format", "{{.Name}}").split(
    /\r?\n/,
  );
  for (const [kind, resources, existing] of [
    ["volume", config.volumes, volumes],
    ["network", config.networks, networks],
  ]) {
    for (const [key, resource] of Object.entries(resources)) {
      requireCondition(
        !resource.external &&
          resource.name === `${project}_${key}` &&
          !existing.includes(resource.name),
        `Unexpected or retained ${kind} for ${key}.`,
      );
    }
  }
  requireCondition(
    !docker(
      "ps",
      "-aq",
      "--filter",
      `label=com.docker.compose.project=${project}`,
    ),
    "The generated Compose project already has containers.",
  );
  return { config, existingVolumes: new Set(volumes), localImageTags, danglingImageIds };
}

function verifyProjectVolumes(volumes, existingVolumes) {
  const ownedVolumes = new Set();
  for (const [key, { name }] of Object.entries(volumes)) {
    const { Labels } = JSON.parse(docker("volume", "inspect", name))[0];
    requireCondition(
      Labels?.["com.docker.compose.project"] === project &&
        Labels?.["com.docker.compose.volume"] === key,
      `Refusing volume teardown for ${name}: unexpected ownership labels.`,
    );
    ownedVolumes.add(name);
  }
  const containers = docker(...compose, "ps", "--all", "--quiet").split(/\r?\n/).filter(Boolean);
  for (const { Mounts } of JSON.parse(docker("container", "inspect", ...containers))) {
    for (const mount of Mounts) {
      if (mount.Type !== "volume") continue;
      requireCondition(
        !existingVolumes.has(mount.Name),
        `Refusing volume teardown for pre-existing volume ${mount.Name}.`,
      );
      ownedVolumes.add(mount.Name);
    }
  }
  return ownedVolumes;
}

function verifyProjectRemoved(ownedVolumes) {
  const filter = ["--filter", `label=com.docker.compose.project=${project}`];
  const volumes = docker("volume", "ls", "--format", "{{.Name}}").split(/\r?\n/);
  requireCondition(
    !docker("ps", "--all", "--quiet", ...filter) &&
      !docker("network", "ls", "--quiet", ...filter) &&
      !volumes.some((name) => ownedVolumes.has(name)),
    "Containers, networks or test volumes still exist after Compose down.",
  );
}

function resolveApplicationImages() {
  const images = new Map();
  for (const [component, image] of [
    ["BACKEND", applicationImages.init],
    ["FRONTEND", applicationImages.frontend],
  ]) {
    const id = docker("image", "inspect", "--format", "{{.Id}}", image);
    const expected = process.env[`OBSIDIAN_EXPECTED_${component}_ID`];
    requireCondition(!expected || id === expected, `Unexpected ${component} image ID for ${image}.`);
    images.set(image, id);
    console.log(`Using ${component} ${image} (${id}).`);
  }
  return images;
}

function pullMissingInfrastructure(config) {
  const missing = Object.entries(config.services)
    .filter(([service, { image }]) => !Object.hasOwn(applicationImages, service) &&
      spawnSync("docker", ["image", "inspect", image], { cwd, env: dockerEnv, stdio: "ignore" }).status !== 0)
    .map(([service]) => service);
  if (missing.length) run("docker", [...compose, "pull", ...missing]);
}

function checkFreePort(host, port) {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", (error) => {
      if (
        host === "::1" &&
        ["EADDRNOTAVAIL", "EAFNOSUPPORT"].includes(error.code)
      ) {
        resolve();
      } else {
        reject(
          new Error(
            `Cannot reserve test port ${host}:${port} (${error.code}).`,
          ),
        );
      }
    });
    server.listen({ host, port, exclusive: true }, () => server.close(resolve));
  });
}

async function verifyRunningProject(imageIds) {
  if (useImages) {
    for (const [service, image] of Object.entries(applicationImages)) {
      const container = docker(...compose, "ps", "--all", "--quiet", service);
      requireCondition(
        container && docker("container", "inspect", "--format", "{{.Image}}", container) === imageIds.get(image),
        `Unexpected running image ID for ${service}.`,
      );
    }
    console.log("Verified all six application container image IDs.");
  }
  for (const [service, [containerPort, hostPort]] of Object.entries(
    expectedPorts,
  )) {
    requireCondition(
      docker(...compose, "port", service, String(containerPort)) ===
        `${loopback}:${hostPort}`,
      `Unexpected published port for ${service}.`,
    );
  }
  const sql =
    "select current_database(), system_identifier::text from pg_control_system()";
  const actual = docker(
    ...compose,
    "exec",
    "-T",
    "postgres",
    "psql",
    "-U",
    "obsidian",
    "-d",
    databaseName,
    "-Atc",
    sql,
  );
  const client = new pg.Client({
    connectionString: databaseURL,
    connectionTimeoutMillis: 5000,
  });
  try {
    await client.connect();
    const {
      rows: [identity],
    } = await client.query(sql);
    requireCondition(
      identity.current_database === databaseName &&
        actual === `${databaseName}|${identity.system_identifier}`,
      "The loopback PostgreSQL connection does not match the isolated Compose database.",
    );
  } finally {
    await client.end();
  }
  for (const service of ["nginx", "api-a", "api-b"]) {
    await verifyHealth(service);
  }
  const gateway = docker(...compose, "ps", "--quiet", "realtime");
  requireCondition(gateway, "Realtime Gateway did not start.");
  for (let attempt = 0; ; attempt++) {
    if (docker("container", "inspect", "--format", "{{.State.Health.Status}}", gateway) === "healthy") break;
    requireCondition(attempt < 20, "Realtime Gateway is not subscribed to Redis.");
    await delay(500);
  }
  console.log(
    `Verified ${project} and PostgreSQL ${loopback}:15433/${databaseName}.`,
  );
}

async function verifyHealth(service) {
  const url = `http://${loopback}:${expectedPorts[service][1]}/api/v1/health`;
  const deadline = Date.now() + 10_000;
  do {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(1000),
    }).catch(() => null);
    if (response) {
      const instance = response.headers.get("x-instance-id");
      await response.body?.cancel();
      if (response.ok) {
        requireCondition(
          service === "nginx"
            ? ["api-a", "api-b"].includes(instance)
            : instance === service,
          `Unexpected instance on the port for ${service}.`,
        );
        return;
      }
    }
    await delay(250);
  } while (Date.now() < deadline);
  throw new Error(`No healthy response for ${service}.`);
}

function resetTestRateLimits() {
  const redis = [...compose, "exec", "-T", "redis", "redis-cli", "--raw"];
  const keys = docker(...redis, "--scan", "--pattern", "rate:*")
    .split(/\r?\n/)
    .filter(Boolean);
  if (keys.length) {
    docker(...redis, "UNLINK", ...keys);
    console.log(
      `Reset ${keys.length} ephemeral rate-limit keys in ${project} between suites.`,
    );
  }
}

let startAttempted = false;
let passed = false;
let preflight;
try {
  requireCondition(
    new Set(Object.values(expectedPorts).map(([, port]) => port)).size === Object.keys(expectedPorts).length &&
      [webPort, mailpitPort].every((port) => Number.isInteger(port) && port > 0 && port < 65536),
    "Verification ports must be distinct valid TCP ports.",
  );
  checkDockerEndpoint();
  preflight = checkComposeConfig();
  const imageIds = useImages ? resolveApplicationImages() : null;
  await Promise.all(
    Object.values(expectedPorts).flatMap(([, port]) => [
      checkFreePort(loopback, port),
      checkFreePort("::1", port),
    ]),
  );
  const tests = globSync("backend/tests/**/*.test.js", { cwd }).sort();
  const oauth = tests.find(
    (file) => file.split(/[\\/]/).at(-1) === "google-oauth.test.js",
  );
  const search = tests.find(
    (file) => file.split(/[\\/]/).at(-1) === "product-search.test.js",
  );
  const localTests = [
    search,
    ...tests.filter((file) => file !== search && file !== oauth),
  ];
  requireCondition(
    oauth && search && localTests.length > 1,
    "Expected backend test suites were not found.",
  );

  mkdirSync(reportDir, { recursive: true });
  appendFileSync(reportPath, `Verification project ${project}\n`);
  if (useImages) pullMissingInfrastructure(preflight.config);
  console.log(`Starting a fresh verification project ${project}. Reports are in ${reportDir}.`);
  startAttempted = true;
  run("docker", [...compose, "up", "-d",
    ...(useImages ? ["--no-build", "--pull", "never"] : ["--build"])], { report: true });
  await verifyRunningProject(imageIds);

  for (const [index, file] of localTests.entries()) {
    if (index > 0) resetTestRateLimits();
    run(process.execPath, ["--test", "--test-concurrency=1", file], {
      env: testEnv,
      report: true,
    });
  }
  run("docker", [
    ...compose,
    "exec",
    "-T",
    "-e",
    "TEST_GOOGLE_OAUTH=1",
    "api-a",
    "node",
    "--test",
    oauth.replaceAll("\\", "/"),
  ], { report: true });
  if (!apiOnly) {
    resetTestRateLimits();
    run(process.execPath, ["node_modules/playwright/cli.js", "test"], {
      env: testEnv,
      report: true,
    });
    requireCondition(existsSync(join(cwd, "playwright-report", project, "index.html")),
      "Playwright did not write its HTML report.");
  }
  appendFileSync(reportPath, "\nVerification passed.\n");
  passed = true;
  console.log("Verification passed.");
} catch (error) {
  process.exitCode = 1;
  console.error(`Verification failed for ${project}: ${error.message}`);
} finally {
  if (startAttempted) {
    try {
      if (passed && !keepEnvironment) {
        const { config, existingVolumes, localImageTags, danglingImageIds } = preflight;
        const ownedVolumes = verifyProjectVolumes(config.volumes, existingVolumes);
        run("docker", [...compose, "down", "--volumes"], { report: true });
        verifyProjectRemoved(ownedVolumes);
        for (const tag of localImageTags) {
          const id = docker("image", "inspect", "--format", "{{.Id}}", tag);
          if (!danglingImageIds.has(id)) {
            run("docker", ["image", "rm", "--no-prune", tag], { report: true });
          } else {
            console.log(`Retained ${tag} to preserve the pre-existing untagged image ${id}.`);
          }
        }
        console.log(`Removed ${project}; host reports are in ${reportDir}.`);
      } else {
        run("docker", [...compose, "stop"], { report: true });
        console.log(`Stopped and retained ${project}; host reports are in ${reportDir}.`);
      }
    } catch (error) {
      process.exitCode = 1;
      console.error(`Could not complete teardown of ${project}: ${error.message}`);
    }
  }
}
