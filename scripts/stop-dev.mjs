import { execSync, spawnSync } from "node:child_process";
import dotenv from "dotenv";

dotenv.config();

const API_PORT = Number(
  process.env.PORT || process.env.EXPO_PUBLIC_API_PORT || 3001,
);
const EXPO_PORTS = [8081, 8082];
const DEV_PORTS = [...new Set([API_PORT, ...EXPO_PORTS])];

const toListeningPidsByPort = (netstatOutput, ports) => {
  const wanted = new Set(ports.map(String));
  const pids = new Set();

  for (const rawLine of netstatOutput.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || !line.includes("LISTENING")) {
      continue;
    }

    const cols = line.split(/\s+/);
    if (cols.length < 5) {
      continue;
    }

    const localAddress = cols[1] || "";
    const pid = cols[cols.length - 1];
    const localPort = localAddress.split(":").pop();

    if (wanted.has(localPort)) {
      pids.add(pid);
    }
  }

  return [...pids];
};

const killPidWindows = (pid) =>
  spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], {
    stdio: "ignore",
    shell: false,
  });

const killPidUnix = (pid) =>
  spawnSync("kill", ["-9", String(pid)], {
    stdio: "ignore",
    shell: false,
  });

const stopDevProcesses = () => {
  let output = "";
  try {
    output = execSync("netstat -ano -p tcp", { encoding: "utf8" });
  } catch (_error) {
    console.error("[dev:stop] No se pudo leer netstat.");
    process.exit(1);
  }

  const pids = toListeningPidsByPort(output, DEV_PORTS);
  if (!pids.length) {
    console.log("[dev:stop] No habia procesos escuchando en puertos de dev.");
    return;
  }

  for (const pid of pids) {
    if (process.platform === "win32") {
      killPidWindows(pid);
    } else {
      killPidUnix(pid);
    }
  }

  console.log(
    `[dev:stop] Procesos detenidos en puertos ${DEV_PORTS.join(", ")}.`,
  );
};

stopDevProcesses();
