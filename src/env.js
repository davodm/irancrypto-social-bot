/** Environment variable, or the fallback. Throws when required and missing. */
export function env(name, fallback) {
  const value = process.env[name] || fallback;
  if (value === undefined) throw new Error(`Environment variable ${name} not found`);
  return value;
}
