/** Validate Cloudflare Access JWT for doctor-only API. */

function b64urlDecode(s: string): Uint8Array {
  s = s.replace(/-/g, "+").replace(/_/g, "/")
  while (s.length % 4) s += "="
  const bin = atob(s)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}
const buf = (b: Uint8Array): BufferSource => b as unknown as BufferSource
const bytes = (s: string): BufferSource =>
  buf(new TextEncoder().encode(s))
const decStr = (s: string) => new TextDecoder().decode(b64urlDecode(s))

function getCookie(req: Request, name: string): string | null {
  const header = req.headers.get("Cookie") ?? ""
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=")
    if (k === name) return decodeURIComponent(v.join("="))
  }
  return null
}

export function isAllowedEmail(allowList: string, email: string): boolean {
  const list = allowList
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
  return list.includes(email.toLowerCase())
}

export async function resolveDoctor(
  env: {
    ACCESS_TEAM_DOMAIN?: string
    ACCESS_AUD?: string
    ALLOWED_EMAIL: string
  },
  request: Request,
): Promise<{ email: string } | null> {
  const token =
    request.headers.get("Cf-Access-Jwt-Assertion") ||
    getCookie(request, "CF_Authorization")
  if (!token || !env.ACCESS_TEAM_DOMAIN?.trim() || !env.ACCESS_AUD?.trim()) {
    // Local dev without Access
    if (!env.ACCESS_AUD?.trim()) {
      return { email: "dev@local" }
    }
    return null
  }

  try {
    const team = env.ACCESS_TEAM_DOMAIN.replace(/^https?:\/\//, "").replace(
      /\/$/,
      "",
    )
    const [h, p, s] = token.split(".")
    if (!h || !p || !s) return null
    const header = JSON.parse(decStr(h)) as { kid?: string }
    const payload = JSON.parse(decStr(p)) as {
      email?: string
      aud?: string | string[]
      exp?: number
    }

    const certs = (await (
      await fetch(`https://${team}/cdn-cgi/access/certs`)
    ).json()) as { keys: Array<JsonWebKey & { kid?: string }> }
    const jwk = certs.keys.find((k) => k.kid === header.kid) ?? certs.keys[0]
    if (!jwk) return null

    const key = await crypto.subtle.importKey(
      "jwk",
      jwk as JsonWebKey,
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"],
    )
    const ok = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      key,
      buf(b64urlDecode(s)),
      bytes(`${h}.${p}`),
    )
    if (!ok) return null
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) return null
    const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud || ""]
    if (!aud.includes(env.ACCESS_AUD)) return null
    if (!payload.email || !isAllowedEmail(env.ALLOWED_EMAIL, payload.email))
      return null
    return { email: payload.email }
  } catch {
    return null
  }
}
