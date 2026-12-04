import crypto from 'crypto';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/**
 * Codifica un Buffer a Base32 (RFC 4648, sin relleno '=') para Google/Microsoft Authenticator
 */
export function base32Encode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';

  for (let i = 0; i < buffer.length; i++) {
    value = (value << 8) | buffer[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

/**
 * Decodifica una cadena Base32 a Buffer
 */
export function base32Decode(input: string): Buffer {
  const cleaned = input.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];

  for (let i = 0; i < cleaned.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(cleaned[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

/**
 * Genera una clave secreta Base32 aleatoria de 160 bits (32 caracteres) compatible con TOTP
 */
export function generateTotpSecret(): string {
  return base32Encode(crypto.randomBytes(20));
}

/**
 * Genera el URI otpauth:// para escanear en Google Authenticator / Microsoft Authenticator / Authy
 */
export function buildTotpUri(secret: string, accountEmail: string, issuer: string = 'MG Solutions ERP'): string {
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(accountEmail)}`;
  return `otpauth://totp/${label}?secret=${encodeURIComponent(secret)}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

/**
 * Calcula un código TOTP de 6 dígitos (RFC 6238) para un paso de tiempo dado
 */
function computeTotpCode(secretBase32: string, counter: number): string {
  const key = base32Decode(secretBase32);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  counterBuf.writeUInt32BE(counter >>> 0, 4);

  const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  return String(binary % 1000000).padStart(6, '0');
}

/**
 * Verifica un código TOTP de 6 dígitos permitiendo una tolerancia de ±1 ventana (30s) por desfase de reloj
 */
export function verifyTotpCode(secretBase32: string, rawCode: string, windowSteps: number = 1): boolean {
  const cleanCode = String(rawCode || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(cleanCode)) return false;

  const currentStep = Math.floor(Date.now() / 1000 / 30);
  const targetBuf = Buffer.from(cleanCode, 'utf8');

  for (let delta = -windowSteps; delta <= windowSteps; delta++) {
    const candidate = computeTotpCode(secretBase32, currentStep + delta);
    const candBuf = Buffer.from(candidate, 'utf8');
    if (candBuf.length === targetBuf.length && crypto.timingSafeEqual(candBuf, targetBuf)) {
      return true;
    }
  }
  return false;
}

/**
 * Genera un código OTP numérico seguro de 6 dígitos para envío por correo
 */
export function generateEmailOtpCode(): string {
  return String(crypto.randomInt(100000, 1000000));
}

/**
 * Genera un challenge token criptográfico aleatorio (64 hex chars)
 */
export function generateChallengeToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

/**
 * Hash SHA-256 para guardar el código OTP sin texto plano en BD
 */
export function hashOtpCode(code: string): string {
  return crypto.createHash('sha256').update(String(code).trim()).digest('hex');
}

/**
 * Enmascara un correo electrónico para mostrarlo de forma segura en la pantalla de 2FA (ej: ma***@gmail.com)
 */
export function maskEmail(email: string): string {
  const parts = String(email || '').split('@');
  if (parts.length !== 2) return '***';
  const [local, domain] = parts;
  if (local.length <= 2) return `${local[0] || '*'}***@${domain}`;
  return `${local.slice(0, 2)}***${local.slice(-1)}@${domain}`;
}

