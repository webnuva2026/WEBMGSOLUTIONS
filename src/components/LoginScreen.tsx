import React, { useState, useEffect } from 'react';
import {
  FileText,
  Mail,
  Lock,
  Eye,
  EyeOff,
  ShieldAlert,
  CheckCircle2,
  ArrowLeft,
  ShieldCheck,
  Smartphone,
  RefreshCw,
} from 'lucide-react';

import { Usuario } from '../types';
import { authService } from '../services/auth.service';
import { PasswordRecoveryModal } from './PasswordRecoveryModal';

interface LoginScreenProps {
  usuarios: Usuario[];
  onLoginSuccess: (user: Usuario) => void;
  onBackToClient: () => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  usuarios,
  onLoginSuccess,
  onBackToClient,
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [isRecoveryOpen, setIsRecoveryOpen] = useState(false);

  // Estado cuando la vigencia del usuario expiró
  const [expiredInfo, setExpiredInfo] = useState<{
    email: string;
    nombreCompleto?: string;
    fechaVigencia?: string;
    solicitudEnviada: boolean;
  } | null>(null);
  const [renewalNote, setRenewalNote] = useState('');
  const [sendingRenewal, setSendingRenewal] = useState(false);


  // Estado de Autenticación de Doble Factor (2FA)
  const [twoFactorState, setTwoFactorState] = useState<{
    challengeToken: string;
    method: 'EMAIL' | 'TOTP';
    maskedEmail: string;
    infoMessage?: string;
  } | null>(null);
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [verifying2FA, setVerifying2FA] = useState(false);
  const [resending2FA, setResending2FA] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setExpiredInfo(null);

    const cleanEmail = email.trim().toLowerCase();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(cleanEmail)) {
      setErrorMsg('Por favor ingrese un correo electrónico válido.');
      return;
    }

    setLoading(true);

    try {
      const res = await authService.login(cleanEmail, password);
      if (res.success && res.requires2FA && res.challengeToken) {
        setTwoFactorState({
          challengeToken: res.challengeToken,
          method: res.method || 'EMAIL',
          maskedEmail: res.maskedEmail || cleanEmail,
          infoMessage: res.message,
        });
        setTwoFactorCode('');
        setResendCooldown(res.method === 'EMAIL' ? 45 : 0);
      } else if (res.success && res.user) {
        onLoginSuccess(res.user as Usuario);
      } else if (res.code === 'VIGENCIA_EXPIRADA') {
        setExpiredInfo({
          email: res.email || cleanEmail,
          nombreCompleto: res.nombreCompleto,
          fechaVigencia: res.fechaVigencia,
          solicitudEnviada: Boolean(res.solicitudRenovacion),
        });
      } else {
        setErrorMsg(res.message || 'Correo o contraseña incorrectos. Verifique sus credenciales.');
      }
    } catch (err: any) {
      setErrorMsg('Error de conexión con el servidor. Verifique que el backend esté activo.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerify2FA = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!twoFactorState) return;
    const cleanCode = twoFactorCode.replace(/\D/g, '');
    if (cleanCode.length !== 6) {
      setErrorMsg('Ingresa los 6 dígitos del código de verificación.');
      return;
    }

    setErrorMsg(null);
    setVerifying2FA(true);
    try {
      const res = await authService.verificarTwoFactor(twoFactorState.challengeToken, cleanCode);
      if (res.success && res.user) {
        onLoginSuccess(res.user as Usuario);
      } else {
        setErrorMsg(res.message || 'Código de verificación incorrecto o expirado.');
      }
    } catch {
      setErrorMsg('Error de conexión al verificar el código.');
    } finally {
      setVerifying2FA(false);
    }
  };

  const handleResend2FAEmail = async () => {
    if (!twoFactorState || resendCooldown > 0) return;
    setErrorMsg(null);
    setResending2FA(true);
    try {
      const res = await authService.reenviarTwoFactor(twoFactorState.challengeToken);
      if (res.success) {
        setTwoFactorState((prev) =>
          prev
            ? {
                ...prev,
                method: 'EMAIL',
                maskedEmail: res.maskedEmail || prev.maskedEmail,
                infoMessage: res.message || `Nuevo código enviado a ${prev.maskedEmail}`,
              }
            : null
        );
        setTwoFactorCode('');
        setResendCooldown(60);
      } else {
        setErrorMsg(res.message || 'No se pudo reenviar el código.');
      }
    } finally {
      setResending2FA(false);
    }
  };

  const handleRequestRenewal = async () => {
    if (!expiredInfo) return;
    setSendingRenewal(true);
    try {
      const res = await authService.solicitarRenovacion(expiredInfo.email, renewalNote);
      if (res.success) {
        setExpiredInfo((prev) => (prev ? { ...prev, solicitudEnviada: true } : null));
        setRenewalNote('');
      } else {
        setErrorMsg(res.message || 'No se pudo enviar la solicitud de renovación.');
      }
    } finally {
      setSendingRenewal(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F1F5F9] flex flex-col justify-between p-4 sm:p-6 lg:p-10">
      {/* Top Bar with Back Button */}
      <div className="max-w-6xl w-full mx-auto flex items-center justify-between py-2">
        <button
          type="button"
          onClick={onBackToClient}
          className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-[#00346F] shadow-xs border border-slate-200 hover:bg-[#EFF4FF] transition-all cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Volver a consulta de clientes
        </button>
        <span className="text-xs font-semibold text-slate-500 uppercase tracking-widest hidden sm:inline-block">
          Portal Seguro • MG Solutions
        </span>
      </div>

      {/* Main Split Container */}
      <div className="my-auto max-w-6xl w-full mx-auto bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden grid lg:grid-cols-12 min-h-[580px]">
        {/* Left Column: Brand Hero */}
        <div className="lg:col-span-5 bg-[#00346F] p-8 sm:p-12 text-white flex flex-col justify-between relative overflow-hidden">
          <div className="relative z-10">
            <div className="w-16 h-16 bg-white/10 rounded-2xl border border-white/20 flex items-center justify-center mb-6 shadow-inner">
              <FileText className="w-9 h-9 text-blue-200" />
            </div>
            <h1 className="text-3xl sm:text-4xl font-black tracking-tight leading-tight">
              MG SOLUTIONS GROUP
            </h1>
            <p className="text-xs sm:text-sm font-bold uppercase tracking-[0.2em] text-blue-200 mt-2">
              Portal Interno de Colaboradores
            </p>

            <div className="mt-10 space-y-3.5 text-sm text-blue-100/90">
              <div className="bg-white/10 p-5 rounded-2xl border border-white/15 space-y-2">
                <div className="flex items-center gap-2.5 font-bold text-white">
                  <Lock className="w-5 h-5 text-amber-300 shrink-0" />
                  <span>Acceso Restringido al Personal</span>
                </div>
                <p className="text-xs text-blue-100/80 leading-relaxed">
                  Plataforma de uso exclusivo para trabajadores autorizados de MG Solutions Group.
                  Si eres cliente y deseas consultar tu equipo, utiliza el botón superior de consulta pública.
                </p>
              </div>
              <div className="flex items-center gap-3 bg-white/5 px-4 py-3 rounded-xl border border-white/10 text-xs text-blue-200/90">
                <ShieldCheck className="w-4 h-4 text-emerald-300 shrink-0" />
                <span>Sesión protegida y auditada por seguridad</span>
              </div>
            </div>
          </div>

          <div className="mt-8 pt-6 border-t border-white/15 text-xs text-blue-200 relative z-10 flex items-center justify-between">
            <span>Sede Principal Chiclayo</span>
            <span>Versión 2.0 (2026)</span>
          </div>

          {/* Decorative ambient background blur */}
          <div className="absolute -bottom-20 -right-20 w-64 h-64 bg-blue-600/30 rounded-full blur-3xl pointer-events-none" />
          <div className="absolute -top-20 -left-20 w-64 h-64 bg-cyan-600/20 rounded-full blur-3xl pointer-events-none" />
        </div>

        {/* Right Column: Form Area */}
        <div className="lg:col-span-7 p-8 sm:p-12 lg:p-14 flex flex-col justify-between bg-white">
          <div>
            <div className="mb-6">
              <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0B1C30] tracking-tight">
                Iniciar Sesión
              </h2>
              <p className="text-sm text-slate-500 mt-1">
                Ingresa con tu cuenta de trabajador autorizada para acceder al sistema.
              </p>
            </div>

            {expiredInfo && (
              <div className="mb-6 p-4 rounded-2xl bg-amber-50 border-2 border-amber-300 text-amber-950 text-sm space-y-3 animate-in fade-in">
                <div className="flex items-start gap-3">
                  <ShieldAlert className="w-6 h-6 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-black text-amber-900 block">
                      Usuario con Vigencia Finalizada
                    </span>
                    <p className="text-xs text-amber-800 mt-0.5 leading-relaxed">
                      {expiredInfo.nombreCompleto ? `${expiredInfo.nombreCompleto}, tu ` : 'Tu '}
                      vigencia laboral / contrato finalizó
                      {expiredInfo.fechaVigencia ? ` el ${expiredInfo.fechaVigencia.split('-').reverse().join('/')}` : ''}.
                      Tu cuenta ha sido bloqueada automáticamente hasta que el Administrador autorice una renovación.
                    </p>
                  </div>
                </div>

                {expiredInfo.solicitudEnviada ? (
                  <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 flex items-center gap-2.5 text-emerald-800 text-xs font-bold">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>
                      Solicitud de renovación enviada al Administrador. Espera su aprobación para volver a ingresar.
                    </span>
                  </div>
                ) : (
                  <div className="space-y-2 pt-1">
                    <input
                      type="text"
                      value={renewalNote}
                      onChange={(e) => setRenewalNote(e.target.value)}
                      placeholder="Mensaje opcional para el Administrador (ej: Solicito renovación de contrato)..."
                      className="w-full px-3 py-2 rounded-xl border border-amber-300 bg-white text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:border-amber-600"
                    />
                    <button
                      type="button"
                      disabled={sendingRenewal}
                      onClick={handleRequestRenewal}
                      className="w-full py-2.5 px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-black shadow-sm transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                    >
                      {sendingRenewal ? (
                        <>
                          <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                          <span>Enviando solicitud...</span>
                        </>
                      ) : (
                        <span>Solicitar Renovación al Administrador</span>
                      )}
                    </button>
                  </div>
                )}
              </div>
            )}

            {errorMsg && (
              <div className="mb-6 p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-3 animate-in fade-in">
                <ShieldAlert className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold block">Control de Seguridad:</span>
                  <span>{errorMsg}</span>
                </div>
              </div>
            )}

            {twoFactorState ? (
              <div className="space-y-5">
                <div className="rounded-2xl border-2 border-blue-200 bg-[#EFF4FF]/70 p-4 flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#00346F] text-white flex items-center justify-center shrink-0">
                    {twoFactorState.method === 'TOTP' ? (
                      <Smartphone className="w-5 h-5" />
                    ) : (
                      <ShieldCheck className="w-5 h-5" />
                    )}
                  </div>
                  <div>
                    <p className="text-sm font-black text-[#00346F]">
                      {twoFactorState.method === 'TOTP'
                        ? 'Verificación con App Autenticadora (2FA)'
                        : 'Verificación de Doble Factor por Correo (2FA)'}
                    </p>
                    <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                      {twoFactorState.infoMessage ||
                        (twoFactorState.method === 'TOTP'
                          ? 'Abre Google Authenticator o Microsoft Authenticator e ingresa el código de 6 dígitos.'
                          : `Hemos enviado un código de 6 dígitos a ${twoFactorState.maskedEmail}.`)}
                    </p>
                  </div>
                </div>

                <form onSubmit={handleVerify2FA} className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                      Código de Verificación (6 dígitos) *
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      autoFocus
                      value={twoFactorCode}
                      onChange={(e) => setTwoFactorCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="000000"
                      className="w-full py-4 px-4 text-center font-mono text-3xl font-black tracking-[0.5em] bg-slate-50 border-2 border-slate-300 rounded-xl text-[#00346F] placeholder-slate-300 focus:bg-white focus:outline-none focus:border-[#00346F] transition-all"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={verifying2FA || twoFactorCode.length !== 6}
                    className="w-full py-4 px-6 rounded-xl shadow-lg font-bold text-base text-white bg-[#00346F] hover:bg-[#004A99] disabled:opacity-50 transition-all flex items-center justify-center gap-2.5 cursor-pointer"
                  >
                    {verifying2FA ? (
                      <>
                        <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        <span>Verificando código...</span>
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="w-5 h-5" />
                        <span>Verificar e Ingresar</span>
                      </>
                    )}
                  </button>
                </form>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setTwoFactorState(null);
                      setTwoFactorCode('');
                      setErrorMsg(null);
                    }}
                    className="inline-flex items-center gap-1.5 font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Volver al inicio de sesión
                  </button>

                  <button
                    type="button"
                    disabled={resending2FA || resendCooldown > 0}
                    onClick={handleResend2FAEmail}
                    className="inline-flex items-center gap-1.5 font-bold text-[#004A99] hover:underline disabled:text-slate-400 disabled:no-underline cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${resending2FA ? 'animate-spin' : ''}`} />
                    {resendCooldown > 0
                      ? `Reenviar correo en ${resendCooldown}s`
                      : twoFactorState.method === 'TOTP'
                      ? '¿Sin acceso a tu app? Enviar código al correo'
                      : 'Reenviar código al correo'}
                  </button>
                </div>
              </div>
            ) : (
            <form onSubmit={handleLogin} className="space-y-5">
              {/* Email Field */}
              <div>
                <label
                  className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2"
                  htmlFor="email"
                >
                  Correo Electrónico Corporativo *
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-slate-400">
                    <Mail className="w-5 h-5" />
                  </div>
                  <input
                    id="email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Ingresa tu correo corporativo"
                    required
                    autoComplete="email"
                    className="w-full pl-12 pr-4 py-3.5 bg-slate-50 border border-slate-300 rounded-xl text-base font-semibold text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00346F] focus:border-[#00346F] transition-all"
                  />
                </div>
              </div>

              {/* Password Field */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label
                    className="block text-xs font-bold text-slate-700 uppercase tracking-wider"
                    htmlFor="password"
                  >
                    Contraseña
                  </label>
                  <button
                    type="button"
                    onClick={() => setIsRecoveryOpen(true)}
                    className="text-xs font-semibold text-[#004A99] hover:underline cursor-pointer"
                  >
                    ¿Olvidé mi contraseña?
                  </button>
                </div>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-slate-400">
                    <Lock className="w-5 h-5" />
                  </div>
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    required
                    autoComplete="current-password"
                    className="w-full pl-12 pr-12 py-3.5 bg-slate-50 border border-slate-300 rounded-xl text-base font-semibold text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00346F] focus:border-[#00346F] transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute inset-y-0 right-0 pr-4 flex items-center text-slate-400 hover:text-slate-600 focus:outline-none cursor-pointer transition-colors"
                    tabIndex={-1}
                    title={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                    aria-label={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                  >
                    {showPassword ? (
                      <EyeOff className="w-5 h-5" />
                    ) : (
                      <Eye className="w-5 h-5" />
                    )}
                  </button>
                </div>
              </div>


              {/* Submit Button */}
              <div className="pt-2">
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-4 px-6 rounded-xl shadow-lg font-bold text-base text-white bg-[#00346F] hover:bg-[#004A99] active:scale-[0.99] transition-all flex items-center justify-center gap-2.5 cursor-pointer"
                >
                  {loading ? (
                    <>
                      <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                      <span>Verificando credenciales...</span>
                    </>
                  ) : (
                    <span>Ingresar al Sistema</span>
                  )}
                </button>
              </div>
            </form>
            )}
          </div>
        </div>
      </div>

      {/* Page Footer */}
      <footer className="max-w-6xl w-full mx-auto text-center py-3 text-xs text-slate-500">
        © 2026 MG SOLUTIONS GROUP S.A.C. • Todos los derechos reservados.
      </footer>

      {/* Password Recovery Modal */}
      <PasswordRecoveryModal
        isOpen={isRecoveryOpen}
        onClose={() => setIsRecoveryOpen(false)}
        onSuccessReset={(userOrEmail) => {
          setEmail(userOrEmail);
          setPassword('');
          setErrorMsg(null);
        }}
      />
    </div>
  );
};
