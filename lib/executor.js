import axios from "axios";
import { setPath } from "./mapper.js";
import { Parser } from "expr-eval";

/**
 * Resolve environment variables in strings like ${ENV_NAME}.
 */
function resolveEnvVars(str) {
  if (typeof str !== "string") return str;
  return str.replace(/\$\{([^}]+)\}/g, (_, name) => process.env[name] || "");
}

/**
 * Get nested value from an object via dot path.
 */
function getPath(obj, path) {
  return path.split(".").reduce((acc, key) => (acc ? acc[key] : undefined), obj);
}

/**
 * Safely resolve placeholders with expression support.
 * Supports:
 *  - ${req1.data.value}
 *  - ${req1.data.bytes / 1024}
 *  - ${req1.data.ratio | .2f}
 *  - ${output.previous | .1f}
 */
function resolvePlaceholders(template, context) {
  const parser = new Parser();

  return template.replace(/\$\{([^}]+)\}/g, (_, expr) => {
    try {
      const [expression, format] = expr.split("|").map(s => s.trim());
      const vars = { ...context.responses, output: context.output };

      // Try simple path lookup (reqName.data.value)
      const valFromPath =
        getPath(context.output, expression) ??
        Object.values(context.responses)
          .map((resp, i) => getPath(resp, expression))
          .find(v => v !== undefined);

      let value = valFromPath;
      if (value === undefined) {
        // Try evaluating expression safely
        value = parser.evaluate(expression, vars);
      }

      // Apply numeric formatting
      if (format && !isNaN(value)) {
        const decimals = parseInt(format.replace(/[^0-9]/g, ""), 10);
        if (!isNaN(decimals)) {
          value = Number(value).toFixed(decimals);
        }
      }

      if (value === undefined || value === null) return "";
      if (typeof value === "object") return JSON.stringify(value);
      return String(value);
    } catch (e) {
      console.warn(`⚠️ Template parse error for "${expr}":`, e.message);
      return "";
    }
  });
}

/**
 * Executes one API configuration, fetches its requests, and builds the final output.
 */
export async function executeApi(api) {
  const responses = {};
  const requestStatus = {};
  const finalOutput = {};
  let allSuccess = true;

  for (const req of api.requests || []) {
    const name = req.name || req.endpoint;
    const method = (req.method || "GET").toUpperCase();
    const endpoint = resolveEnvVars(req.endpoint);
    const headers = {};

    if (req.headers) {
      for (const [key, value] of Object.entries(req.headers)) {
        headers[key] = resolveEnvVars(value);
      }
    }

    try {
      const axiosConfig = { method, url: endpoint, headers, timeout: 8000 };
      if (method !== "GET" && req.body) axiosConfig.data = req.body;

      const res = await axios(axiosConfig);
      responses[name] = res.data;
      requestStatus[name] = true;
    } catch (err) {
      responses[name] = { error: err.message };
      requestStatus[name] = false;
      allSuccess = false;
    }
  }

  // ✅ Unified output post-processing (no "responses." prefix)
  if (api.output) {
    for (const [outPath, template] of Object.entries(api.output)) {
      const formatted = resolvePlaceholders(template, {
        output: finalOutput,
        responses,
      });
      setPath(finalOutput, outPath, formatted);
    }
  }

  return { finalOutput, responses, requestStatus, allSuccess };
}