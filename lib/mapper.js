function getPath(obj, path) {
  return path.split(".").reduce((acc, key) => (acc ? acc[key] : undefined), obj);
}

function setPath(obj, path, value) {
  const keys = path.split(".");
  let current = obj;
  keys.forEach((key, index) => {
    if (index === keys.length - 1) {
      current[key] = value;
    } else {
      if (!current[key] || typeof current[key] !== "object") current[key] = {};
      current = current[key];
    }
  });
}

export function applyMappings(source, mappings, target = {}) {
  for (const m of mappings || []) {
    const val = getPath(source, m.from);
    if (val !== undefined) setPath(target, m.to, val);
  }
  return target;
}

export { setPath, getPath };
