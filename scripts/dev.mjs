import { spawn } from "node:child_process";
import dotenv from "dotenv";

dotenv.config();

const apiPort = process.env.PORT || process.env.EXPO_PUBLIC_API_PORT || "3001";

process.env.PORT = process.env.PORT || apiPort;
process.env.EXPO_PUBLIC_API_PORT = process.env.EXPO_PUBLIC_API_PORT || apiPort;
process.env.EXPO_PUBLIC_API_TIMEOUT_MS =
  process.env.EXPO_PUBLIC_API_TIMEOUT_MS || "10000";

const run = (scriptName) =>
  spawn(`npm run ${scriptName}`, {
    stdio: "inherit",
    shell: true,
    env: process.env,
  });

const apiProcess = run("dev:api");
const expoProcess = run("dev:expo");

const children = [apiProcess, expoProcess];
let shuttingDown = false;

const killTree = (child) => {
  if (!child || child.killed) return;

  if (process.platform === "win32") {
    spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], {
      stdio: "ignore",
      shell: false,
    });
    return;
  }

  child.kill("SIGTERM");
};

const shutdown = (code = 0) => {
  if (shuttingDown) return;
  shuttingDown = true;

  for (const child of children) {
    killTree(child);
  }

  process.exit(code);
};

apiProcess.on("exit", (code) => {
  if (!shuttingDown) {
    console.error(`\n[dev] API finalizo con codigo ${code ?? 0}.`);
    shutdown(code ?? 0);
  }
});

expoProcess.on("exit", (code) => {
  if (!shuttingDown) {
    console.error(`\n[dev] Expo finalizo con codigo ${code ?? 0}.`);
    shutdown(code ?? 0);
  }
});

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));
