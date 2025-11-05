import fs from "fs-extra";
import yaml from "js-yaml";

export async function loadConfig(path = "./config.yaml") {
  const content = await fs.readFile(path, "utf-8");
  const parsed = yaml.load(content);
  return parsed;
}
