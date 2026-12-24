import crypto from "node:crypto";

export type StaffRole = "officer" | "staff" | "admin";

export interface StaffClaims {
  staff_id: string;
  role: StaffRole;
  jti: string;
  exp: number;
}

const ALLOWED_ROLES = new Set<StaffRole>(["officer", "staff", "admin"]);
const JWT_ISSUER = "signbridge-ai";
const JWT_AUDIENCE = "signbridge-staff";
const DEFAULT_TTL_MINUTES = 480;

interface AuthGlobalState {
  __signbridgeJwtSecret?: string;
  __signbridgeClaimedAdmin?: {
    staff_id: string;
    role: StaffRole;
    password_hash: string;
  };
  __signbridgeRevokedJtis?: Map<string, number>;
  __signbridgeRateBuckets?: Map<string, number[]>;
}

const g = globalThis as unknown as AuthGlobalState;

function getJwtSecret(): string {
  const envSecret = process.env.JWT_SECRET_KEY?.trim();
  if (envSecret && envSecret.length >= 16) return envSecret;
  if (!g.__signbridgeJwtSecret) {
    g.__signbridgeJwtSecret = crypto.randomBytes(32).toString("hex");
  }
  return g.__signbridgeJwtSecret;
}

function getRevokedJtis(): Map<string, number> {
  if (!g.__signbridgeRevokedJtis) g.__signbridgeRevokedJtis = new Map();
  return g.__signbridgeRevokedJtis;
}

function getRateBuckets(): Map<string, number[]> {
  if (!g.__signbridgeRateBuckets) g.__signbridgeRateBuckets = new Map();
  return g.__signbridgeRateBuckets;
}

function cleanupRevoked(nowSec: number): void {
  const map = getRevokedJtis();
  for (const [jti, exp] of map.entries()) {
    if (exp <= nowSec) map.delete(jti);
  }
}

function b64urlEncode(input: Buffer | string): string {
  return Buffer.from(input).toString("base64url");
}

function b64urlDecode(input: string): Buffer {
  return Buffer.from(input, "base64url");
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim().slice(0, 64);
  return request.headers.get("x-real-ip")?.trim().slice(0, 64) || "local";
}

export function checkRateLimit(bucket: string, maxRequests: number, windowMs = 60_000): boolean {
  const now = Date.now();
  const buckets = getRateBuckets();
  const recent = (buckets.get(bucket) ?? []).filter((ts) => now - ts < windowMs);
  if (recent.length >= maxRequests) {
    buckets.set(bucket, recent);
    return false;
  }
  recent.push(now);
  buckets.set(bucket, recent);
  return true;
}

export function hashPassword(password: string): string {
  if (password.length < 8) {
    throw new Error("Password must be at least 8 characters long.");
  }
  const salt = crypto.randomBytes(16);
  const derived = crypto.scryptSync(password, salt, 32, { N: 16384, r: 8, p: 1 });
  return `scrypt$16384$8$1$${salt.toString("base64url")}$${derived.toString("base64url")}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  try {
    const parts = storedHash.split("$");
    if (parts.length !== 6 || parts[0] !== "scrypt") return false;
    const salt = Buffer.from(parts[4], "base64url");
    const expected = Buffer.from(parts[5], "base64url");
    const derived = crypto.scryptSync(password, salt, expected.length, {
      N: Number(parts[1]),
      r: Number(parts[2]),
      p: Number(parts[3]),
    });
    return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function timingSafeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function getAuthStatus(): {
  configured: boolean;
  setup_required: boolean;
  source: "env" | "memory" | "unconfigured";
  default_admin_id: string;
} {
  const defaultAdminId = process.env.STAFF_ADMIN_ID?.trim() || "OFF-ADMIN";
  if (process.env.STAFF_ADMIN_PASSWORD?.trim()) {
    return {
      configured: true,
      setup_required: false,
      source: "env",
      default_admin_id: defaultAdminId,
    };
  }
  if (g.__signbridgeClaimedAdmin) {
    return {
      configured: true,
      setup_required: false,
      source: "memory",
      default_admin_id: g.__signbridgeClaimedAdmin.staff_id,
    };
  }
  return {
    configured: false,
    setup_required: true,
    source: "unconfigured",
    default_admin_id: defaultAdminId,
  };
}

export function claimFirstAdmin(
  staffId: string,
  password: string
): { token?: string; claims?: StaffClaims; error?: string; status?: number } {
  if (process.env.STAFF_ADMIN_PASSWORD?.trim()) {
    return {
      error: "Staff authentication is already configured by server environment.",
      status: 409,
    };
  }
  if (g.__signbridgeClaimedAdmin) {
    return {
      error: "Initial staff admin account has already been claimed.",
      status: 409,
    };
  }
  const cleanId = staffId.trim();
  if (!/^[A-Za-z0-9._-]{2,64}$/.test(cleanId)) {
    return { error: "Staff ID must be 2–64 alphanumeric characters (._- allowed).", status: 422 };
  }
  if (password.length < 8 || password.length > 128) {
    return { error: "Password must be between 8 and 128 characters.", status: 422 };
  }
  g.__signbridgeClaimedAdmin = {
    staff_id: cleanId,
    role: "admin",
    password_hash: hashPassword(password),
  };
  const { token, claims } = signStaffJwt(cleanId, "admin");
  return { token, claims };
}

export function loginStaff(
  staffId: string,
  role: StaffRole,
  password: string
): { token?: string; claims?: StaffClaims; error?: string; status?: number } {
  const cleanId = staffId.trim();
  if (!/^[A-Za-z0-9._-]{2,64}$/.test(cleanId)) {
    return { error: "Invalid staff ID format.", status: 422 };
  }
  if (!ALLOWED_ROLES.has(role)) {
    return { error: "Unsupported staff role.", status: 403 };
  }

  const envPass = process.env.STAFF_ADMIN_PASSWORD?.trim();
  let effectiveRole: StaffRole | null = null;

  // Server environment passcode ALWAYS overrides any claimed fallback hash.
  if (envPass) {
    if (timingSafeEqualStrings(password, envPass)) {
      effectiveRole = role;
    }
  } else if (g.__signbridgeClaimedAdmin) {
    if (
      cleanId === g.__signbridgeClaimedAdmin.staff_id &&
      verifyPassword(password, g.__signbridgeClaimedAdmin.password_hash)
    ) {
      effectiveRole = g.__signbridgeClaimedAdmin.role;
    }
  } else {
    return {
      error: "Staff authentication is not configured yet. Complete first-run setup.",
      status: 503,
    };
  }

  if (!effectiveRole) {
    return { error: "Invalid staff ID or passcode.", status: 401 };
  }
  const { token, claims } = signStaffJwt(cleanId, effectiveRole);
  return { token, claims };
}

export function signStaffJwt(staffId: string, role: StaffRole): { token: string; claims: StaffClaims } {
  const ttlRaw = Number(process.env.JWT_TTL_MINUTES ?? DEFAULT_TTL_MINUTES);
  const ttlMinutes = Number.isFinite(ttlRaw) ? Math.min(Math.max(ttlRaw, 5), 1440) : DEFAULT_TTL_MINUTES;
  const now = Math.floor(Date.now() / 1000);
  const exp = now + ttlMinutes * 60;
  const jti = crypto.randomBytes(16).toString("hex");

  const header = b64urlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = b64urlEncode(
    JSON.stringify({
      sub: staffId,
      role,
      iss: JWT_ISSUER,
      aud: JWT_AUDIENCE,
      iat: now,
      exp,
      jti,
    })
  );
  const signingInput = `${header}.${payload}`;
  const sig = crypto
    .createHmac("sha256", getJwtSecret())
    .update(signingInput)
    .digest("base64url");

  return {
    token: `${signingInput}.${sig}`,
    claims: { staff_id: staffId, role, jti, exp },
  };
}

export function verifyStaffBearer(headers: Headers): StaffClaims | { error: string; status: number } {
  const auth = headers.get("authorization");
  if (!auth || !auth.toLowerCase().startsWith("bearer ")) {
    return { error: "Bearer staff authentication token required.", status: 401 };
  }
  const token = auth.slice(7).trim();
  const parts = token.split(".");
  if (parts.length !== 3) {
    return { error: "Malformed authentication token.", status: 401 };
  }
  const [headerB64, payloadB64, sigB64] = parts;
  const signingInput = `${headerB64}.${payloadB64}`;
  const expectedSig = crypto
    .createHmac("sha256", getJwtSecret())
    .update(signingInput)
    .digest();

  let providedSig: Buffer;
  try {
    providedSig = b64urlDecode(sigB64);
  } catch {
    return { error: "Invalid token signature encoding.", status: 401 };
  }
  if (
    providedSig.length !== expectedSig.length ||
    !crypto.timingSafeEqual(providedSig, expectedSig)
  ) {
    return { error: "Invalid authentication token signature.", status: 401 };
  }

  let header: { alg?: string };
  let payload: { sub?: string; role?: string; iss?: string; aud?: string; exp?: number; jti?: string };
  try {
    header = JSON.parse(b64urlDecode(headerB64).toString("utf8"));
    payload = JSON.parse(b64urlDecode(payloadB64).toString("utf8"));
  } catch {
    return { error: "Invalid token payload.", status: 401 };
  }
  if (header.alg !== "HS256") {
    return { error: "Unsupported token algorithm.", status: 401 };
  }
  const now = Math.floor(Date.now() / 1000);
  cleanupRevoked(now);
  if (typeof payload.exp !== "number" || payload.exp <= now) {
    return { error: "Authentication token has expired.", status: 401 };
  }
  if (payload.iss !== JWT_ISSUER || payload.aud !== JWT_AUDIENCE) {
    return { error: "Authentication token issuer or audience mismatch.", status: 401 };
  }
  if (!payload.jti || getRevokedJtis().has(payload.jti)) {
    return { error: "Authentication token has been revoked.", status: 401 };
  }
  const role = String(payload.role ?? "").toLowerCase() as StaffRole;
  const staffId = String(payload.sub ?? "").trim();
  if (!staffId || !ALLOWED_ROLES.has(role)) {
    return { error: "Insufficient staff role for this action.", status: 403 };
  }
  return { staff_id: staffId, role, jti: payload.jti, exp: payload.exp };
}

export function revokeStaffToken(jti: string, exp: number): void {
  const now = Math.floor(Date.now() / 1000);
  cleanupRevoked(now);
  if (exp > now) {
    getRevokedJtis().set(jti, exp);
  }
}
