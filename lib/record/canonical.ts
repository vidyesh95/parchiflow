/**
 * Canonical JSON for hashing: object keys sorted (by UTF-16 code unit, the
 * default JS sort) recursively, arrays in order, no whitespace. Keys whose
 * value is `undefined` are omitted; NaN / Infinity / functions / symbols /
 * bigint / Date / non-plain objects throw, because JSON would silently turn
 * them into something that no longer round-trips to the same bytes.
 */
export function canonicalJson(value: unknown): string {
  return write(value, "$");
}

function write(v: unknown, path: string): string {
  if (v === null) return "null";
  switch (typeof v) {
    case "string":
      return JSON.stringify(v);
    case "boolean":
      return v ? "true" : "false";
    case "number":
      if (!Number.isFinite(v)) throw new TypeError(`canonicalJson: non-finite number at ${path}`);
      return JSON.stringify(v); // -0 -> "0", same as a JSON round trip
    case "undefined":
      throw new TypeError(`canonicalJson: undefined at ${path}`);
    case "object":
      break;
    default:
      throw new TypeError(`canonicalJson: unsupported ${typeof v} at ${path}`);
  }

  if (Array.isArray(v)) {
    return `[${v.map((item, i) => write(item, `${path}[${i}]`)).join(",")}]`;
  }
  const proto = Object.getPrototypeOf(v);
  if (proto !== Object.prototype && proto !== null) {
    throw new TypeError(`canonicalJson: non-plain object at ${path}`);
  }
  const obj = v as Record<string, unknown>;
  const parts: string[] = [];
  for (const key of Object.keys(obj).toSorted()) {
    if (obj[key] === undefined) continue;
    parts.push(`${JSON.stringify(key)}:${write(obj[key], `${path}.${key}`)}`);
  }
  return `{${parts.join(",")}}`;
}
