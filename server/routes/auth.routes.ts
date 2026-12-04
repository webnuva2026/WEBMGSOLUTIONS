import { Router } from 'express';
import {
  login,
  getProfile,
  logout,
  changePassword,
  solicitarRecuperacionPassword,
  verificarCodigoRecuperacion,
  restablecerPasswordConCodigo,
  solicitarRenovacionVigencia,
  verificarTwoFactor,
  reenviarTwoFactorEmail,
  getTwoFactorStatus,
  iniciarConfiguracionTotp,
  confirmarConfiguracionTotp,
  cambiarTwoFactorAEmail,
} from '../controllers/auth.controller';
import { authenticateToken } from '../middlewares/auth';
import { loginRateLimiter } from '../middlewares/rateLimiter';

const router = Router();

// ─── Rutas públicas de Autenticación ───
router.post('/login', loginRateLimiter, login);
router.post('/2fa/verificar', loginRateLimiter, verificarTwoFactor);
router.post('/2fa/reenviar', loginRateLimiter, reenviarTwoFactorEmail);
router.post('/solicitar-renovacion', loginRateLimiter, solicitarRenovacionVigencia);
router.post('/recuperar-password/solicitar', loginRateLimiter, solicitarRecuperacionPassword);
router.post('/recuperar-password/verificar-codigo', loginRateLimiter, verificarCodigoRecuperacion);
router.post('/recuperar-password/restablecer', loginRateLimiter, restablecerPasswordConCodigo);

// ─── Rutas protegidas (requieren JWT) ───
router.get('/me', authenticateToken, getProfile);
router.post('/logout', authenticateToken, logout);
router.patch('/cambiar-password', authenticateToken, changePassword);
router.get('/2fa/estado', authenticateToken, getTwoFactorStatus);
router.post('/2fa/totp/iniciar', authenticateToken, iniciarConfiguracionTotp);
router.post('/2fa/totp/confirmar', authenticateToken, confirmarConfiguracionTotp);
router.post('/2fa/usar-email', authenticateToken, cambiarTwoFactorAEmail);

export default router;


