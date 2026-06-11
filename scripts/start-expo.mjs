import { spawn } from "node:child_process";
import dotenv from "dotenv";

dotenv.config();

const apiPort = process.env.EXPO_PUBLIC_API_PORT || process.env.PORT || "3001";

process.env.EXPO_PUBLIC_API_PORT = apiPort;
process.env.EXPO_PUBLIC_API_TIMEOUT_MS =
  process.env.EXPO_PUBLIC_API_TIMEOUT_MS || "10000";

const expoProcess = spawn("npm", ["--prefix", "expo-client", "run", "start"], {
  stdio: "inherit",
  shell: process.platform === "win32",
  env: process.env,
});

expoProcess.on("exit", (code) => {
  process.exit(code ?? 0);
});
