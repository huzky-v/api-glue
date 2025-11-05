import express from "express";
import dotenv from "dotenv";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { loadConfig } from "./lib/loader.js";
import { executeApi } from "./lib/executor.js";

dotenv.config();
const app = express();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, "package.json"), "utf-8"));
const VERSION = pkg.version || "unknown";

let config = null;
let router = express.Router(); // dynamic router

// Apache-style logger
function apacheLogger(req, res, next) {
  const start = Date.now();
  res.on("finish", () => {
    const duration = Date.now() - start;
    const ip = req.headers["x-forwarded-for"] || req.socket.remoteAddress || "-";
    const time = new Date().toISOString().replace("T", ":").split(".")[0];
    const log = `${ip} - - [${time}] "${req.method} ${req.originalUrl} HTTP/${req.httpVersion}" ${res.statusCode} - "${req.get("referer") || "-"}" "${req.get("user-agent") || "-"}" ${duration}ms`;
    console.log(log);
  });
  next();
}

// Remove all previous routes from app
function clearRoutes() {
  app._router.stack = app._router.stack.filter(
    (layer) => !(layer && layer.name === "router" && layer.handle === router)
  );
  router = express.Router();
}

// Register routes dynamically based on config
function registerRoutes(currentConfig) {
  clearRoutes();

  const apis = currentConfig.apis || [];
  for (const api of apis) {
    const routePath = api.path || `/api/${api.name}`;

    router.all(routePath, async (req, res) => {
      try {
        const { finalOutput, requestStatus, allSuccess } = await executeApi(api);
        const responseBody = {
          success: allSuccess,
          ...finalOutput,
        };

        if (api.show_request_status !== false) {
          responseBody.request_status = requestStatus;
        }

        if (allSuccess) res.json(responseBody);
        else res.status(500).json(responseBody);
      } catch (err) {
        res.status(500).json({ error: err.message });
      }
    });

    console.log(`✅ Registered endpoint: ${routePath}`);
  }

  app.use(router);
  console.log(`🔁 Routes registered (${apis.length})`);
}

// Watch for config file changes and reload routes
function watchConfig(configPath) {
  fs.watchFile(configPath, { interval: 1000 }, async (curr, prev) => {
    if (curr.mtime !== prev.mtime) {
      try {
        const newConfig = await loadConfig();
        config = newConfig;
        registerRoutes(config);
        console.log(`[${new Date().toISOString()}] 🔁 Config reloaded`);
      } catch (err) {
        console.error(`[${new Date().toISOString()}] ⚠️ Failed to reload config: ${err.message}`);
      }
    }
  });
}

(async () => {
  const configPath = path.resolve("./config.yaml");
  config = await loadConfig();
  const PORT = process.env.PORT || config.port || 3000;

  app.use(apacheLogger);

  // Initial route registration
  registerRoutes(config);

  // Watch config file for live reloads
  watchConfig(configPath);

  app.listen(PORT, () => {
    console.log(`📡 Glue API running on port ${PORT}`);
    console.log(`📁 Watching config file: ${configPath}`);
  });
})();