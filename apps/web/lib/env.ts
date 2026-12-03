/**
 * Type-safe server-side environment variable accessor.
 *
 * Variables without the NEXT_PUBLIC_ prefix are SERVER-ONLY.
 * They are never inlined into the client bundle.
 * (Engineering Rules §4 — keep secrets out of browser bundles)
 */

function requireEnv(key: string, fallback?: string): string {
  const value = process.env[key] ?? fallback;
  if (!value) {
    // Fail fast at startup rather than failing silently at runtime
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
}

function optionalEnv(key: string, fallback: string): string {
  return process.env[key] ?? fallback;
}

/**
 * Server-side internal URL for Server Component → Backend fetches.
 * Never exposed to the browser bundle.
 */
export const API_INTERNAL_URL = optionalEnv(
  "API_INTERNAL_URL",
  optionalEnv("NEXT_PUBLIC_API_URL", "http://localhost:8000")
);

/**
 * Public-facing API URL exposed to client-side code only where
 * explicitly required (e.g. for browser-initiated auth redirects).
 */
export const API_PUBLIC_URL = optionalEnv(
  "NEXT_PUBLIC_API_URL",
  "http://localhost:8000"
);
