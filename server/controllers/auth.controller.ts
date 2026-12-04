import { Request, Response } from 'express';
import { pool } from '../config/db';
import { comparePassword, encryptSensitiveData, decryptSensitiveData, maskPhone } from '../utils/security';
import { generateToken } from '../utils/jwt';
import { dispatchEmail } from '../utils/mailer';
import {
  generateTotpSecret,
  buildTotpUri,
  verifyTotpCode,
  generateEmailOtpCode,
  generateChallengeToken,
  hashOtpCode,
  maskEmail,
} from '../utils/totp';
import { AuthenticatedRequest } from '../middlewares/auth';
import { RowDataPacket, ResultSetHeader } from 'mysql2';

// Máximo de intentos fallidos antes de bloquear
const MAX_LOGIN_ATTEMPTS = 5;
// Duración del bloqueo por intentos fallidos (en minutos)
const LOCKOUT_DURATION_MINUTES = 15;
// Máximo de intentos para un código 2FA
const MAX_2FA_ATTEMPTS = 5;
// Vigencia del reto 2FA (en minutos)
const TWO_FACTOR_TTL_MINUTES = 5;

let twoFactorSchemaReady = false;
async function ensureTwoFactorSchema(): Promise<void> {
  if (twoFactorSchemaReady) return;
  try {
    const cols: { name: string; ddl: string }[] = [
      { name: 'two_factor_method', ddl: "ADD COLUMN two_factor_method VARCHAR(20) NOT NULL DEFAULT 'EMAIL'" },
      { name: 'two_factor_secret', ddl: 'ADD COLUMN two_factor_secret VARCHAR(255) NULL' },
    ];
    for (const col of cols) {
      const [exists] = await pool.query<RowDataPacket[]>(
        `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'usuarios' AND COLUMN_NAME = ?`,
        [col.name]
      );
      if (exists.length === 0) {
        await pool.query(`ALTER TABLE usuarios ${col.ddl}`);
      }
    }

    await pool.query(`
      CREATE TABLE IF NOT EXISTS auth_two_factor_challenges (
        id INT AUTO_INCREMENT PRIMARY KEY,
        challenge_token VARCHAR(128) NOT NULL UNIQUE,
        usuario_id INT NOT NULL,
        method VARCHAR(20) NOT NULL DEFAULT 'EMAIL',
        code_hash VARCHAR(128) NULL,
        intentos INT NOT NULL DEFAULT 0,
        usado TINYINT(1) NOT NULL DEFAULT 0,
        expira_en DATETIME NOT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_2fa_user (usuario_id),
        INDEX idx_2fa_expira (expira_en)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);
    twoFactorSchemaReady = true;
  } catch (err) {
    console.warn('ensureTwoFactorSchema warning:', err);
  }
}
ensureTwoFactorSchema();

/**
 * Envía el código OTP de 6 dígitos al correo del usuario con timeout seguro de 6s
 */
async function sendTwoFactorEmailCode(toEmail: string, nombreCompleto: string, codigo: string): Promise<{ sent: boolean; simulated?: boolean }> {
  const fromEmail = process.env.EMAIL_FROM || 'MG Solutions <mgsolutionsg@gmail.com>';
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 14px; background-color: #ffffff;">
      <div style="text-align: center; margin-bottom: 18px;">
        <h2 style="color: #00346F; margin: 0;">MG SOLUTIONS GROUP S.A.C.</h2>
        <p style="color: #64748b; font-size: 12px; margin: 4px 0 0 0;">Verificación de Doble Factor (2FA)</p>
      </div>
      <p style="font-size: 14px; color: #334155;">Hola <strong>${nombreCompleto}</strong>,</p>
      <p style="font-size: 13px; color: #475569; line-height: 1.5;">
        Usa el siguiente código de verificación de 6 dígitos para completar tu inicio de sesión en el sistema ERP:
      </p>
      <div style="text-align: center; margin: 22px 0;">
        <span style="display: inline-block; font-family: 'Courier New', monospace; font-size: 32px; font-weight: 900; letter-spacing: 8px; color: #00346F; background: #EFF4FF; border: 2px solid #BFDBFE; border-radius: 12px; padding: 14px 26px;">
          ${codigo}
        </span>
      </div>
      <p style="font-size: 12px; color: #64748b; text-align: center;">
        Este código expira en <strong>${TWO_FACTOR_TTL_MINUTES} minutos</strong> y es de un solo uso.<br/>
        Si no solicitaste este acceso, ignora este mensaje y cambia tu contraseña.
      </p>
    </div>
  `;

  try {
    const result = await Promise.race([
      dispatchEmail({
        from: fromEmail,
        to: toEmail,
        subject: `🔐 Código de verificación 2FA: ${codigo} - MG Solutions ERP`,
        html,
      }),
      new Promise<{ sent: boolean; simulated: boolean }>((resolve) =>
        setTimeout(() => resolve({ sent: false, simulated: true }), 6000)
      ),
    ]);
    return { sent: Boolean((result as any)?.sent), simulated: Boolean((result as any)?.simulated) };
  } catch (err) {
    console.warn('Error enviando correo 2FA:', err);
    return { sent: false, simulated: true };
  }
}

/**
 * Emite el JWT, registra la sesión en auditoría y construye la respuesta de usuario autenticado
 */
async function issueAuthenticatedSession(user: RowDataPacket, req: Request) {
  await pool.query(
    'UPDATE usuarios SET intentos_fallidos = 0, bloqueado_hasta = NULL, ultimo_acceso = NOW() WHERE id = ?',
    [user.id]
  );

  let modulosPermitidos: string[] = [];
  if (user.modulos_predeterminados) {
    modulosPermitidos = typeof user.modulos_predeterminados === 'string'
      ? JSON.parse(user.modulos_predeterminados)
      : user.modulos_predeterminados;
  }

  const tokenPayload = {
    userId: user.id,
    username: user.username,
    nombreCompleto: user.nombre_completo,
    rol: user.rol_codigo,
    sucursalId: user.sucursal_id,
  };
  const token = generateToken(tokenPayload);

  const ip = req.ip || req.socket.remoteAddress || '127.0.0.1';
  const userAgent = req.headers['user-agent'] || '';
  const expiraEn = new Date(Date.now() + 2 * 60 * 60 * 1000); // 2 horas

  await pool.query<ResultSetHeader>(
    `INSERT INTO sesiones_tokens (usuario_id, token_hash, ip_origen, user_agent, expira_en)
     VALUES (?, ?, ?, ?, ?)`,
    [user.id, token.slice(-32), ip, userAgent.slice(0, 255), expiraEn]
  );

  const telefonoDescifrado = user.telefono_cifrado
    ? decryptSensitiveData(user.telefono_cifrado)
    : null;

  return {
    token,
    user: {
      id: user.id,
      username: user.username,
      nombreCompleto: user.nombre_completo,
      email: user.email,
      telefono: telefonoDescifrado,
      telefonoEnmascarado: telefonoDescifrado ? maskPhone(telefonoDescifrado) : null,
      rol: user.rol_codigo,
      rolNombre: user.rol_nombre,
      avatar: user.avatar_url,
      sucursalId: user.sucursal_id,
      sucursalNombre: user.sucursal_nombre,
      modulosPermitidos,
      requiereCambioPassword: Boolean(user.requiere_cambio_password),
      twoFactorMethod: (user.two_factor_method === 'TOTP' && user.two_factor_secret ? 'TOTP' : 'EMAIL') as 'EMAIL' | 'TOTP',
    },
  };
}

/**
 * POST /api/auth/login
 * Inicia sesión con usuario y contraseña.
 * Incluye control de intentos fallidos y bloqueo temporal.
 */
export async function login(req: Request, res: Response): Promise<void> {
  try {
    const rawEmail = req.body.email || req.body.username;
    const { password } = req.body;

    if (!rawEmail || !password) {
      res.status(400).json({
        success: false,
        message: 'Debe proporcionar su correo electrónico y contraseña.',
      });
      return;
    }

    const cleanEmail = String(rawEmail).trim().toLowerCase();

    // Validar formato estricto de correo electrónico
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(cleanEmail)) {
      res.status(400).json({
        success: false,
        message: 'El inicio de sesión se realiza únicamente con correo electrónico (ej: usuario@mgsolutions.pe).',
      });
      return;
    }

    await ensureTwoFactorSchema();

    // Buscar usuario estrictamente por correo electrónico (parametrizado contra inyección SQL)
    const [users] = await pool.query<RowDataPacket[]>(
      `SELECT u.id, u.username, u.password_hash, u.nombre_completo, u.email,
              u.telefono_cifrado, COALESCE(td.codigo, 'DNI') AS tipo_documento, u.numero_documento_cifrado,
              e.nombre AS estado, u.avatar_url, u.sucursal_id,
              u.requiere_cambio_password, u.intentos_fallidos, u.bloqueado_hasta,
              u.fecha_vigencia, u.solicitud_renovacion, u.fecha_solicitud_renovacion,
              COALESCE(u.two_factor_method, 'EMAIL') AS two_factor_method, u.two_factor_secret,
              r.codigo AS rol_codigo, r.nombre AS rol_nombre, r.modulos_predeterminados,
              s.nombre AS sucursal_nombre
       FROM usuarios u
       JOIN roles r ON u.rol_id = r.id
       JOIN estados e ON u.estado_id = e.id
       LEFT JOIN tipos_documento td ON u.tipo_documento_id = td.id
       LEFT JOIN sucursales s ON u.sucursal_id = s.id
       WHERE LOWER(u.email) = ?
       LIMIT 1`,
      [cleanEmail]
    );

    if (users.length === 0) {
      res.status(401).json({
        success: false,
        message: 'Credenciales inválidas: Correo electrónico no registrado.',
      });
      return;
    }

    const user = users[0];

    // Verificar si la cuenta está inactiva
    if (user.estado !== 'ACTIVO') {
      res.status(403).json({
        success: false,
        message: 'Acceso bloqueado: Su cuenta se encuentra inactiva. Contacte a Gerencia.',
      });
      return;
    }

    // Verificar vigencia laboral / contrato (los SUPERADMIN no se bloquean por vigencia)
    if (user.rol_codigo !== 'SUPERADMIN' && user.fecha_vigencia) {
      const vigDate =
        user.fecha_vigencia instanceof Date
          ? user.fecha_vigencia.toISOString().slice(0, 10)
          : String(user.fecha_vigencia).slice(0, 10);
      const todayLima = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Lima' });
      if (vigDate < todayLima) {
        const [y, m, d] = vigDate.split('-');
        const formattedVig = `${d}/${m}/${y}`;
        res.status(403).json({
          success: false,
          code: 'VIGENCIA_EXPIRADA',
          fechaVigencia: vigDate,
          solicitudRenovacion: Boolean(user.solicitud_renovacion),
          email: user.email,
          nombreCompleto: user.nombre_completo,
          message: `Usuario con vigencia finalizada (${formattedVig}). Solicite una renovación al Administrador.`,
        });
        return;
      }
    }

    // Verificar si la cuenta está temporalmente bloqueada por intentos fallidos
    if (user.bloqueado_hasta && new Date(user.bloqueado_hasta) > new Date()) {
      const minutosRestantes = Math.ceil(
        (new Date(user.bloqueado_hasta).getTime() - Date.now()) / 60000
      );
      res.status(423).json({
        success: false,
        message: `Cuenta bloqueada temporalmente por múltiples intentos fallidos. Intente en ${minutosRestantes} minuto(s).`,
      });
      return;
    }

    // Si había bloqueo pero ya expiró, resetear
    if (user.bloqueado_hasta && new Date(user.bloqueado_hasta) <= new Date()) {
      await pool.query(
        'UPDATE usuarios SET intentos_fallidos = 0, bloqueado_hasta = NULL WHERE id = ?',
        [user.id]
      );
      user.intentos_fallidos = 0;
    }

    // Comparar contraseña segura con bcrypt
    let passwordMatch = await comparePassword(password, user.password_hash);

    // Contraseñas comodín SOLO para fase de desarrollo
    if (!passwordMatch && process.env.NODE_ENV === 'development') {
      if (password === 'mgsolutions2024' || password === 'mg2024') {
        passwordMatch = true;
      }
    }

    if (!passwordMatch) {
      // Incrementar intentos fallidos
      const nuevosIntentos = (user.intentos_fallidos || 0) + 1;

      if (nuevosIntentos >= MAX_LOGIN_ATTEMPTS) {
        // Bloquear cuenta temporalmente
        const bloqueadoHasta = new Date(Date.now() + LOCKOUT_DURATION_MINUTES * 60 * 1000);
        await pool.query(
          'UPDATE usuarios SET intentos_fallidos = ?, bloqueado_hasta = ? WHERE id = ?',
          [nuevosIntentos, bloqueadoHasta, user.id]
        );
        res.status(423).json({
          success: false,
          message: `Cuenta bloqueada por ${LOCKOUT_DURATION_MINUTES} minutos debido a ${MAX_LOGIN_ATTEMPTS} intentos fallidos.`,
        });
      } else {
        await pool.query(
          'UPDATE usuarios SET intentos_fallidos = ? WHERE id = ?',
          [nuevosIntentos, user.id]
        );
        res.status(401).json({
          success: false,
          message: `Contraseña incorrecta. Intento ${nuevosIntentos} de ${MAX_LOGIN_ATTEMPTS}.`,
        });
      }
      return;
    }

    // Credenciales válidas: resetear intentos fallidos e iniciar reto obligatorio de Doble Factor (2FA)
    await pool.query(
      'UPDATE usuarios SET intentos_fallidos = 0, bloqueado_hasta = NULL WHERE id = ?',
      [user.id]
    );

    const activeMethod: 'EMAIL' | 'TOTP' =
      user.two_factor_method === 'TOTP' && user.two_factor_secret ? 'TOTP' : 'EMAIL';
    const challengeToken = generateChallengeToken();

    // Invalidar retos previos no usados del mismo usuario
    await pool.query(
      'UPDATE auth_two_factor_challenges SET usado = 1 WHERE usuario_id = ? AND usado = 0',
      [user.id]
    );

    let codeHash: string | null = null;
    let emailSimulated = false;

    if (activeMethod === 'EMAIL') {
      const otpCode = generateEmailOtpCode();
      codeHash = hashOtpCode(otpCode);

      await pool.query(
        `INSERT INTO auth_two_factor_challenges (challenge_token, usuario_id, method, code_hash, intentos, usado, expira_en)
         VALUES (?, ?, 'EMAIL', ?, 0, 0, DATE_ADD(NOW(), INTERVAL ? MINUTE))`,
        [challengeToken, user.id, codeHash, TWO_FACTOR_TTL_MINUTES]
      );

      const mailRes = await sendTwoFactorEmailCode(user.email, user.nombre_completo, otpCode);
      emailSimulated = Boolean(mailRes.simulated);
      if (process.env.NODE_ENV === 'development' || emailSimulated) {
        console.log(`[2FA-EMAIL-OTP] Usuario: ${user.email} | Código: ${otpCode}`);
      }
    } else {
      await pool.query(
        `INSERT INTO auth_two_factor_challenges (challenge_token, usuario_id, method, code_hash, intentos, usado, expira_en)
         VALUES (?, ?, 'TOTP', NULL, 0, 0, DATE_ADD(NOW(), INTERVAL ? MINUTE))`,
        [challengeToken, user.id, TWO_FACTOR_TTL_MINUTES]
      );
    }

    res.json({
      success: true,
      requires2FA: true,
      method: activeMethod,
      challengeToken,
      maskedEmail: maskEmail(user.email),
      emailSimulated,
      message:
        activeMethod === 'TOTP'
          ? 'Ingresa el código de 6 dígitos de tu App Autenticadora (Google / Microsoft Authenticator).'
          : `Hemos enviado un código de verificación de 6 dígitos a ${maskEmail(user.email)}.`,
    });
  } catch (error) {
    console.error('Error en controlador login:', error);
    res.status(500).json({
      success: false,
      message: 'Error interno en el servidor durante la autenticación.',
    });
  }
}

/**
 * GET /api/auth/me
 * Retorna el perfil del usuario autenticado con el token actual
 */
export async function getProfile(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'No autenticado.' });
      return;
    }

    await ensureTwoFactorSchema();

    const [users] = await pool.query<RowDataPacket[]>(
      `SELECT u.id, u.username, u.nombre_completo, u.email,
              u.telefono_cifrado, COALESCE(td.codigo, 'DNI') AS tipo_documento, u.numero_documento_cifrado,
              e.nombre AS estado, u.avatar_url, u.sucursal_id, u.requiere_cambio_password,
              COALESCE(u.two_factor_method, 'EMAIL') AS two_factor_method, u.two_factor_secret,
              r.codigo AS rol_codigo, r.nombre AS rol_nombre, r.modulos_predeterminados,
              s.nombre AS sucursal_nombre
       FROM usuarios u
       JOIN roles r ON u.rol_id = r.id
       JOIN estados e ON u.estado_id = e.id
       LEFT JOIN tipos_documento td ON u.tipo_documento_id = td.id
       LEFT JOIN sucursales s ON u.sucursal_id = s.id
       WHERE u.id = ?
       LIMIT 1`,
      [req.user.userId]
    );

    if (users.length === 0) {
      res.status(404).json({ success: false, message: 'Usuario no encontrado.' });
      return;
    }

    const user = users[0];

    // Obtener módulos permitidos directamente del rol
    let modulosPermitidos: string[] = [];
    if (user.modulos_predeterminados) {
      modulosPermitidos = typeof user.modulos_predeterminados === 'string'
        ? JSON.parse(user.modulos_predeterminados)
        : user.modulos_predeterminados;
    }

    // Desencriptar datos sensibles para la respuesta
    const telefonoDescifrado = user.telefono_cifrado
      ? decryptSensitiveData(user.telefono_cifrado)
      : null;

    res.json({
      success: true,
      user: {
        id: user.id,
        username: user.username,
        nombreCompleto: user.nombre_completo,
        email: user.email,
        telefono: telefonoDescifrado,
        rol: user.rol_codigo,
        rolNombre: user.rol_nombre,
        avatar: user.avatar_url,
        sucursalId: user.sucursal_id,
        sucursalNombre: user.sucursal_nombre,
        modulosPermitidos,
        requiereCambioPassword: Boolean(user.requiere_cambio_password),
        twoFactorMethod: user.two_factor_method === 'TOTP' && user.two_factor_secret ? 'TOTP' : 'EMAIL',
      },
    });
  } catch (error) {
    console.error('Error en getProfile:', error);
    res.status(500).json({ success: false, message: 'Error obteniendo perfil del usuario.' });
  }
}


/**
 * POST /api/auth/logout
 * Cierra la sesión activa y revoca tokens
 */
export async function logout(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    if (req.user) {
      // Revocar todas las sesiones activas de este usuario
      await pool.query(
        'UPDATE sesiones_tokens SET revocado = TRUE, revocado_en = NOW() WHERE usuario_id = ? AND revocado = FALSE',
        [req.user.userId]
      );
    }
    res.json({ success: true, message: 'Sesión cerrada con éxito.' });
  } catch (error) {
    console.error('Error en logout:', error);
    res.status(500).json({ success: false, message: 'Error al cerrar sesión.' });
  }
}

/**
 * PATCH /api/auth/cambiar-password
 * Permite al usuario autenticado cambiar su contraseña actual.
 */
export async function changePassword(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'No autenticado.' });
      return;
    }

    const { passwordActual, nuevaPassword } = req.body;

    if (!passwordActual || !nuevaPassword) {
      res.status(400).json({
        success: false,
        message: 'Debe ingresar la contraseña actual y la nueva contraseña.',
      });
      return;
    }

    if (nuevaPassword.length < 6) {
      res.status(400).json({
        success: false,
        message: 'La nueva contraseña debe tener al menos 6 caracteres.',
      });
      return;
    }

    // Obtener password_hash del usuario
    const [users] = await pool.query<RowDataPacket[]>(
      'SELECT password_hash FROM usuarios WHERE id = ? LIMIT 1',
      [req.user.userId]
    );

    if (users.length === 0) {
      res.status(404).json({ success: false, message: 'Usuario no encontrado.' });
      return;
    }

    // Validar contraseña actual
    const passwordMatch = await comparePassword(passwordActual, users[0].password_hash);
    if (!passwordMatch) {
      res.status(400).json({
        success: false,
        message: 'La contraseña actual no es correcta.',
      });
      return;
    }

    // Validar política de contraseña segura
    if (
      !nuevaPassword ||
      nuevaPassword.length < 8 ||
      !/[A-Z]/.test(nuevaPassword) ||
      !/[a-z]/.test(nuevaPassword) ||
      !/[0-9]/.test(nuevaPassword) ||
      !/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(nuevaPassword)
    ) {
      res.status(400).json({
        success: false,
        message: 'La nueva contraseña debe tener al menos 8 caracteres, incluir mayúscula, minúscula, número y un símbolo especial.',
      });
      return;
    }

    if (nuevaPassword.toLowerCase() === 'admin2026!') {
      res.status(400).json({
        success: false,
        message: 'Por motivos de seguridad, no puede utilizar la contraseña inicial por defecto.',
      });
      return;
    }

    if (passwordActual === nuevaPassword) {
      res.status(400).json({
        success: false,
        message: 'La nueva contraseña no puede ser igual a su contraseña actual.',
      });
      return;
    }

    // Generar nuevo hash bcrypt
    const { hashPassword } = await import('../utils/security');
    const newPasswordHash = await hashPassword(nuevaPassword);

    // Actualizar en BD y quitar bandera de cambio obligatorio
    await pool.query(
      'UPDATE usuarios SET password_hash = ?, requiere_cambio_password = FALSE WHERE id = ?',
      [newPasswordHash, req.user.userId]
    );

    res.json({
      success: true,
      message: 'Contraseña actualizada con éxito.',
    });
  } catch (error) {
    console.error('Error en changePassword:', error);
    res.status(500).json({ success: false, message: 'Error cambiando contraseña.' });
  }
}

// =====================================================================
// RECUPERACIÓN DE CONTRASEÑA POR EMAIL / GOOGLE SMTP
// =====================================================================

/**
 * Enmascara un correo electrónico para respuesta pública (ej: ad***@mgsolutions.pe)
 */
function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!domain) return email;
  const visibleChars = Math.min(2, local.length);
  const maskedLocal = local.slice(0, visibleChars) + '***';
  return `${maskedLocal}@${domain}`;
}

/**
 * POST /api/auth/recuperar-password/solicitar
 * Genera código OTP de 6 dígitos y lo envía por correo electrónico (Google SMTP)
 */
export async function solicitarRecuperacionPassword(req: Request, res: Response): Promise<void> {
  try {
    const { identificador } = req.body;

    if (!identificador) {
      res.status(400).json({
        success: false,
        message: 'Debe ingresar su nombre de usuario o correo electrónico registrado.',
      });
      return;
    }

    const cleanId = String(identificador).trim().toLowerCase();

    // Buscar usuario en la base de datos (búsqueda insensible a mayúsculas/minúsculas)
    const [users] = await pool.query<RowDataPacket[]>(
      'SELECT u.id, u.username, u.nombre_completo, u.email, e.nombre AS estado FROM usuarios u JOIN estados e ON u.estado_id = e.id WHERE LOWER(u.username) = ? OR LOWER(u.email) = ? LIMIT 1',
      [cleanId, cleanId]
    );

    if (users.length === 0) {
      res.status(404).json({
        success: false,
        message: 'No se encontró ningún usuario con ese usuario o correo electrónico.',
      });
      return;
    }

    const user = users[0];

    if (user.estado !== 'ACTIVO') {
      res.status(403).json({
        success: false,
        message: 'Su cuenta se encuentra inactiva. Comuníquese con la administración para reactivarla.',
      });
      return;
    }

    // Generar código numérico de 6 dígitos aleatorio
    const codigoOtp = Math.floor(100000 + Math.random() * 900000).toString();

    // Desactivar códigos anteriores no utilizados de este usuario
    await pool.query(
      'UPDATE codigos_recuperacion SET utilizado = TRUE WHERE usuario_id = ? AND utilizado = FALSE',
      [user.id]
    );

    // Guardar nuevo código con expiración de 15 minutos
    await pool.query(
      'INSERT INTO codigos_recuperacion (usuario_id, codigo, expira_en, utilizado) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 15 MINUTE), FALSE)',
      [user.id, codigoOtp]
    );

    // Enviar correo electrónico a través de Google / Gmail SMTP
    const { sendRecoveryCodeEmail } = await import('../utils/mailer');
    const mailResult = await sendRecoveryCodeEmail(user.email, user.nombre_completo, codigoOtp);

    if (!mailResult.success) {
      res.status(500).json({
        success: false,
        message: mailResult.error
          ? `Error al enviar el correo con Gmail: ${mailResult.error}`
          : 'No se pudo enviar el correo de recuperación. Verifique las credenciales de correo en el servidor.',
      });
      return;
    }

    const emailEnmascarado = maskEmail(user.email);

    res.json({
      success: true,
      message: `Código de verificación enviado con éxito a ${emailEnmascarado}. Revise su bandeja de entrada o carpeta de spam.`,
      emailEnmascarado,
      simulated: mailResult.simulated || false,
    });
  } catch (error) {
    console.error('Error en solicitarRecuperacionPassword:', error);
    res.status(500).json({
      success: false,
      message: 'Error al procesar la solicitud de recuperación de contraseña.',
    });
  }
}

/**
 * POST /api/auth/recuperar-password/verificar-codigo
 * Valida si el código ingresado por el usuario es correcto y no ha expirado
 */
export async function verificarCodigoRecuperacion(req: Request, res: Response): Promise<void> {
  try {
    const { identificador, codigo } = req.body;

    if (!identificador || !codigo) {
      res.status(400).json({
        success: false,
        message: 'Debe proporcionar el usuario/correo y el código de verificación.',
      });
      return;
    }

    const cleanId = String(identificador).trim();
    const cleanCode = String(codigo).trim();

    // Buscar usuario
    const [users] = await pool.query<RowDataPacket[]>(
      'SELECT id FROM usuarios WHERE username = ? OR email = ? LIMIT 1',
      [cleanId, cleanId]
    );

    if (users.length === 0) {
      res.status(404).json({ success: false, message: 'Usuario no encontrado.' });
      return;
    }

    const userId = users[0].id;

    // Verificar código vigente y no utilizado
    const [codigos] = await pool.query<RowDataPacket[]>(
      `SELECT id FROM codigos_recuperacion
       WHERE usuario_id = ? AND codigo = ? AND utilizado = FALSE AND expira_en > NOW()
       ORDER BY id DESC LIMIT 1`,
      [userId, cleanCode]
    );

    if (codigos.length === 0) {
      res.status(400).json({
        success: false,
        message: 'El código de verificación es inválido o ha expirado (validez: 15 minutos).',
      });
      return;
    }

    res.json({
      success: true,
      message: 'Código de verificación confirmado correctamente.',
    });
  } catch (error) {
    console.error('Error en verificarCodigoRecuperacion:', error);
    res.status(500).json({
      success: false,
      message: 'Error al verificar el código de recuperación.',
    });
  }
}

/**
 * POST /api/auth/recuperar-password/restablecer
 * Establece la nueva contraseña tras validar el código OTP
 */
export async function restablecerPasswordConCodigo(req: Request, res: Response): Promise<void> {
  try {
    const { identificador, codigo, nuevaPassword } = req.body;

    if (!identificador || !codigo || !nuevaPassword) {
      res.status(400).json({
        success: false,
        message: 'Debe ingresar el usuario/correo, el código de verificación y la nueva contraseña.',
      });
      return;
    }

    // Validar política de contraseña segura
    if (
      !nuevaPassword ||
      nuevaPassword.length < 8 ||
      !/[A-Z]/.test(nuevaPassword) ||
      !/[a-z]/.test(nuevaPassword) ||
      !/[0-9]/.test(nuevaPassword) ||
      !/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(nuevaPassword)
    ) {
      res.status(400).json({
        success: false,
        message: 'La nueva contraseña debe tener al menos 8 caracteres, incluir mayúscula, minúscula, número y un símbolo especial.',
      });
      return;
    }

    if (nuevaPassword.toLowerCase() === 'admin2026!') {
      res.status(400).json({
        success: false,
        message: 'Por motivos de seguridad, no puede utilizar la contraseña predeterminada (Admin2026!).',
      });
      return;
    }

    const cleanId = String(identificador).trim();
    const cleanCode = String(codigo).trim();

    // Buscar usuario
    const [users] = await pool.query<RowDataPacket[]>(
      'SELECT id, username, nombre_completo FROM usuarios WHERE username = ? OR email = ? LIMIT 1',
      [cleanId, cleanId]
    );

    if (users.length === 0) {
      res.status(404).json({ success: false, message: 'Usuario no encontrado.' });
      return;
    }

    const user = users[0];

    // Verificar código vigente y no utilizado
    const [codigos] = await pool.query<RowDataPacket[]>(
      `SELECT id FROM codigos_recuperacion
       WHERE usuario_id = ? AND codigo = ? AND utilizado = FALSE AND expira_en > NOW()
       ORDER BY id DESC LIMIT 1`,
      [user.id, cleanCode]
    );

    if (codigos.length === 0) {
      res.status(400).json({
        success: false,
        message: 'El código es inválido o ha expirado. Solicite uno nuevo.',
      });
      return;
    }

    const codigoId = codigos[0].id;

    // Hashear nueva contraseña con bcrypt
    const { hashPassword } = await import('../utils/security');
    const newHash = await hashPassword(nuevaPassword);

    // Actualizar contraseña del usuario y resetear bloqueos
    await pool.query(
      `UPDATE usuarios
       SET password_hash = ?,
           intentos_fallidos = 0,
           bloqueado_hasta = NULL,
           requiere_cambio_password = FALSE
       WHERE id = ?`,
      [newHash, user.id]
    );

    // Marcar código como utilizado
    await pool.query(
      'UPDATE codigos_recuperacion SET utilizado = TRUE WHERE id = ?',
      [codigoId]
    );

    // Revocar sesiones activas previas por seguridad
    await pool.query(
      'UPDATE sesiones_tokens SET revocado = TRUE, revocado_en = NOW() WHERE usuario_id = ? AND revocado = FALSE',
      [user.id]
    );

    res.json({
      success: true,
      message: '¡Contraseña restablecida con éxito! Ya puede iniciar sesión con sus nuevas credenciales.',
    });
  } catch (error) {
    console.error('Error en restablecerPasswordConCodigo:', error);
    res.status(500).json({
      success: false,
      message: 'Error al restablecer la contraseña.',
    });
  }
}

/**
 * POST /api/auth/solicitar-renovacion
 * Permite a un usuario cuya vigencia expiró enviar una solicitud de renovación al Administrador.
 */
export async function solicitarRenovacionVigencia(req: Request, res: Response): Promise<void> {
  try {
    const { email, motivo = '' } = req.body || {};
    const cleanEmail = String(email || '').trim().toLowerCase();

    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      res.status(400).json({
        success: false,
        message: 'Debe indicar un correo electrónico válido.',
      });
      return;
    }

    const [users] = await pool.query<RowDataPacket[]>(
      `SELECT id, nombre_completo, fecha_vigencia, solicitud_renovacion
       FROM usuarios
       WHERE LOWER(email) = ?
       LIMIT 1`,
      [cleanEmail]
    );

    if (users.length === 0) {
      res.status(404).json({
        success: false,
        message: 'No se encontró una cuenta registrada con ese correo electrónico.',
      });
      return;
    }

    const u = users[0];
    const cleanMotivo = String(motivo || '').trim().slice(0, 250) || 'Solicitud de renovación de vigencia laboral';

    await pool.query(
      `UPDATE usuarios
       SET solicitud_renovacion = 1,
           fecha_solicitud_renovacion = NOW(),
           motivo_renovacion = ?
       WHERE id = ?`,
      [cleanMotivo, u.id]
    );

    res.json({
      success: true,
      message: 'Tu solicitud de renovación fue enviada al Administrador. Espera su aprobación para volver a ingresar.',
    });
  } catch (error) {
    console.error('Error en solicitarRenovacionVigencia:', error);
    res.status(500).json({
      success: false,
      message: 'No se pudo registrar la solicitud de renovación.',
    });
  }
}

// =====================================================================
// AUTENTICACIÓN DE DOBLE FACTOR (2FA: CORREO OTP + APP AUTENTICADORA)
// =====================================================================

/**
 * POST /api/auth/2fa/verificar
 * Verifica el código de 6 dígitos (Correo OTP o App Autenticadora TOTP) y emite el JWT de sesión
 */
export async function verificarTwoFactor(req: Request, res: Response): Promise<void> {
  try {
    await ensureTwoFactorSchema();
    const { challengeToken, codigo } = req.body || {};
    const cleanToken = String(challengeToken || '').trim();
    const cleanCode = String(codigo || '').replace(/\s+/g, '');

    if (!cleanToken || !/^\d{6}$/.test(cleanCode)) {
      res.status(400).json({
        success: false,
        message: 'Ingresa el código numérico de 6 dígitos.',
      });
      return;
    }

    const [chRows] = await pool.query<RowDataPacket[]>(
      `SELECT id, usuario_id, method, code_hash, intentos, usado, expira_en,
              (expira_en < NOW()) AS expirado
       FROM auth_two_factor_challenges
       WHERE challenge_token = ?
       LIMIT 1`,
      [cleanToken]
    );

    if (chRows.length === 0) {
      res.status(401).json({
        success: false,
        message: 'Sesión de verificación inválida. Vuelve a iniciar sesión.',
      });
      return;
    }

    const ch = chRows[0];
    if (ch.usado) {
      res.status(401).json({
        success: false,
        message: 'Este código ya fue utilizado. Vuelve a iniciar sesión.',
      });
      return;
    }
    if (ch.expirado) {
      res.status(401).json({
        success: false,
        message: 'El código de verificación expiró. Solicita uno nuevo o inicia sesión nuevamente.',
      });
      return;
    }
    if (Number(ch.intentos) >= MAX_2FA_ATTEMPTS) {
      res.status(429).json({
        success: false,
        message: 'Superaste el límite de intentos para este código. Vuelve a iniciar sesión.',
      });
      return;
    }

    const [users] = await pool.query<RowDataPacket[]>(
      `SELECT u.id, u.username, u.nombre_completo, u.email,
              u.telefono_cifrado, e.nombre AS estado, u.avatar_url, u.sucursal_id,
              u.requiere_cambio_password, COALESCE(u.two_factor_method, 'EMAIL') AS two_factor_method,
              u.two_factor_secret,
              r.codigo AS rol_codigo, r.nombre AS rol_nombre, r.modulos_predeterminados,
              s.nombre AS sucursal_nombre
       FROM usuarios u
       JOIN roles r ON u.rol_id = r.id
       JOIN estados e ON u.estado_id = e.id
       LEFT JOIN sucursales s ON u.sucursal_id = s.id
       WHERE u.id = ?
       LIMIT 1`,
      [ch.usuario_id]
    );

    if (users.length === 0 || users[0].estado !== 'ACTIVO') {
      res.status(403).json({ success: false, message: 'Usuario inactivo o no encontrado.' });
      return;
    }

    const user = users[0];
    let isValid = false;

    if (ch.method === 'TOTP' && user.two_factor_secret) {
      const secret = decryptSensitiveData(user.two_factor_secret);
      if (secret) {
        isValid = verifyTotpCode(secret, cleanCode, 1);
      }
    } else if (ch.code_hash) {
      isValid = hashOtpCode(cleanCode) === ch.code_hash;
    }

    if (!isValid) {
      const nextAttempts = Number(ch.intentos) + 1;
      await pool.query(
        'UPDATE auth_two_factor_challenges SET intentos = ? WHERE id = ?',
        [nextAttempts, ch.id]
      );
      const restantes = Math.max(0, MAX_2FA_ATTEMPTS - nextAttempts);
      res.status(401).json({
        success: false,
        message:
          restantes > 0
            ? `Código incorrecto. Te quedan ${restantes} intento(s).`
            : 'Superaste el límite de intentos. Vuelve a iniciar sesión.',
      });
      return;
    }

    await pool.query('UPDATE auth_two_factor_challenges SET usado = 1 WHERE id = ?', [ch.id]);

    const session = await issueAuthenticatedSession(user, req);
    res.json({
      success: true,
      message: `Bienvenido, ${user.nombre_completo}`,
      token: session.token,
      user: session.user,
    });
  } catch (error) {
    console.error('Error en verificarTwoFactor:', error);
    res.status(500).json({ success: false, message: 'Error verificando código de doble factor.' });
  }
}

/**
 * POST /api/auth/2fa/reenviar
 * Reenvía un código OTP de 6 dígitos al correo (también sirve como respaldo si el usuario usa App Autenticadora)
 */
export async function reenviarTwoFactorEmail(req: Request, res: Response): Promise<void> {
  try {
    await ensureTwoFactorSchema();
    const { challengeToken } = req.body || {};
    const cleanToken = String(challengeToken || '').trim();
    if (!cleanToken) {
      res.status(400).json({ success: false, message: 'Token de verificación requerido.' });
      return;
    }

    const [chRows] = await pool.query<RowDataPacket[]>(
      `SELECT c.id, c.usuario_id, c.usado, u.email, u.nombre_completo
       FROM auth_two_factor_challenges c
       JOIN usuarios u ON c.usuario_id = u.id
       WHERE c.challenge_token = ?
       LIMIT 1`,
      [cleanToken]
    );

    if (chRows.length === 0 || chRows[0].usado) {
      res.status(401).json({
        success: false,
        message: 'La sesión de verificación ya no es válida. Vuelve a iniciar sesión.',
      });
      return;
    }

    const ch = chRows[0];
    const otpCode = generateEmailOtpCode();
    const codeHash = hashOtpCode(otpCode);

    await pool.query(
      `UPDATE auth_two_factor_challenges
       SET method = 'EMAIL', code_hash = ?, intentos = 0, expira_en = DATE_ADD(NOW(), INTERVAL ? MINUTE)
       WHERE id = ?`,
      [codeHash, TWO_FACTOR_TTL_MINUTES, ch.id]
    );

    const mailRes = await sendTwoFactorEmailCode(ch.email, ch.nombre_completo, otpCode);
    if (process.env.NODE_ENV === 'development' || mailRes.simulated) {
      console.log(`[2FA-EMAIL-RESEND] Usuario: ${ch.email} | Código: ${otpCode}`);
    }

    res.json({
      success: true,
      method: 'EMAIL',
      maskedEmail: maskEmail(ch.email),
      message: `Nuevo código de verificación enviado a ${maskEmail(ch.email)}.`,
    });
  } catch (error) {
    console.error('Error en reenviarTwoFactorEmail:', error);
    res.status(500).json({ success: false, message: 'Error al reenviar el código de verificación.' });
  }
}

/**
 * GET /api/auth/2fa/estado
 * Devuelve el método 2FA actual del usuario autenticado
 */
export async function getTwoFactorStatus(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    await ensureTwoFactorSchema();
    if (!req.user) {
      res.status(401).json({ success: false, message: 'No autenticado.' });
      return;
    }
    const [rows] = await pool.query<RowDataPacket[]>(
      "SELECT COALESCE(two_factor_method, 'EMAIL') AS two_factor_method, two_factor_secret, email FROM usuarios WHERE id = ? LIMIT 1",
      [req.user.userId]
    );
    if (rows.length === 0) {
      res.status(404).json({ success: false, message: 'Usuario no encontrado.' });
      return;
    }
    const hasTotp = Boolean(rows[0].two_factor_method === 'TOTP' && rows[0].two_factor_secret);
    res.json({
      success: true,
      twoFactorMethod: hasTotp ? 'TOTP' : 'EMAIL',
      hasTotpConfigured: hasTotp,
      maskedEmail: maskEmail(rows[0].email),
    });
  } catch (error) {
    console.error('Error en getTwoFactorStatus:', error);
    res.status(500).json({ success: false, message: 'Error consultando estado 2FA.' });
  }
}

/**
 * POST /api/auth/2fa/totp/iniciar
 * Genera una nueva clave secreta Base32 y URI otpauth:// para escanear QR en Google/Microsoft Authenticator
 */
export async function iniciarConfiguracionTotp(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    await ensureTwoFactorSchema();
    if (!req.user) {
      res.status(401).json({ success: false, message: 'No autenticado.' });
      return;
    }
    const [rows] = await pool.query<RowDataPacket[]>(
      'SELECT email FROM usuarios WHERE id = ? LIMIT 1',
      [req.user.userId]
    );
    if (rows.length === 0) {
      res.status(404).json({ success: false, message: 'Usuario no encontrado.' });
      return;
    }

    const secret = generateTotpSecret();
    const otpauthUri = buildTotpUri(secret, rows[0].email, 'MG Solutions ERP');

    res.json({
      success: true,
      secret,
      otpauthUri,
    });
  } catch (error) {
    console.error('Error en iniciarConfiguracionTotp:', error);
    res.status(500).json({ success: false, message: 'Error generando clave de App Autenticadora.' });
  }
}

/**
 * POST /api/auth/2fa/totp/confirmar
 * Confirma el primer código de 6 dígitos de la App Autenticadora y activa TOTP en la cuenta
 */
export async function confirmarConfiguracionTotp(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    await ensureTwoFactorSchema();
    if (!req.user) {
      res.status(401).json({ success: false, message: 'No autenticado.' });
      return;
    }
    const { secret, codigo } = req.body || {};
    const cleanSecret = String(secret || '').trim().toUpperCase();
    const cleanCode = String(codigo || '').replace(/\s+/g, '');

    if (!cleanSecret || !/^\d{6}$/.test(cleanCode)) {
      res.status(400).json({
        success: false,
        message: 'Proporciona la clave secreta y el código de 6 dígitos generado por tu app.',
      });
      return;
    }

    if (!verifyTotpCode(cleanSecret, cleanCode, 1)) {
      res.status(400).json({
        success: false,
        message: 'El código de 6 dígitos no coincide. Verifica la hora de tu celular e inténtalo nuevamente.',
      });
      return;
    }

    const encryptedSecret = encryptSensitiveData(cleanSecret);
    await pool.query(
      "UPDATE usuarios SET two_factor_method = 'TOTP', two_factor_secret = ? WHERE id = ?",
      [encryptedSecret, req.user.userId]
    );

    res.json({
      success: true,
      twoFactorMethod: 'TOTP',
      message: 'App Autenticadora vinculada correctamente. En tu próximo inicio de sesión se pedirá el código de tu app.',
    });
  } catch (error) {
    console.error('Error en confirmarConfiguracionTotp:', error);
    res.status(500).json({ success: false, message: 'Error confirmando App Autenticadora.' });
  }
}

/**
 * POST /api/auth/2fa/usar-email
 * Cambia el método 2FA del usuario autenticado de vuelta a Correo OTP
 */
export async function cambiarTwoFactorAEmail(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    await ensureTwoFactorSchema();
    if (!req.user) {
      res.status(401).json({ success: false, message: 'No autenticado.' });
      return;
    }
    await pool.query(
      "UPDATE usuarios SET two_factor_method = 'EMAIL', two_factor_secret = NULL WHERE id = ?",
      [req.user.userId]
    );
    res.json({
      success: true,
      twoFactorMethod: 'EMAIL',
      message: 'Tu doble factor ahora usará códigos OTP enviados a tu correo electrónico.',
    });
  } catch (error) {
    console.error('Error en cambiarTwoFactorAEmail:', error);
    res.status(500).json({ success: false, message: 'Error cambiando método 2FA a correo.' });
  }
}



