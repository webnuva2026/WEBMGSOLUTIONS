import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  Mail,
  Smartphone,
  X,
  Copy,
  CheckCircle2,
  AlertCircle,
  Loader2,
  QrCode,
} from 'lucide-react';
import { authService } from '../services/auth.service';

interface TwoFactorSetupModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const TwoFactorSetupModal: React.FC<TwoFactorSetupModalProps> = ({ isOpen, onClose }) => {
  const [loading, setLoading] = useState(false);
  const [currentMethod, setCurrentMethod] = useState<'EMAIL' | 'TOTP'>('EMAIL');
  const [maskedEmail, setMaskedEmail] = useState('');
  const [setupSecret, setSetupSecret] = useState('');
  const [otpauthUri, setOtpauthUri] = useState('');
  const [verifyCode, setVerifyCode] = useState('');
  const [copied, setCopied] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setStatusMsg(null);
    setSetupSecret('');
    setOtpauthUri('');
    setVerifyCode('');
    setLoading(true);
    authService
      .getTwoFactorStatus()
      .then((res) => {
        if (res.success) {
          setCurrentMethod(res.twoFactorMethod === 'TOTP' ? 'TOTP' : 'EMAIL');
          setMaskedEmail(res.maskedEmail || '');
        }
      })
      .finally(() => setLoading(false));
  }, [isOpen]);

  if (!isOpen) return null;

  const handleStartTotp = async () => {
    setStatusMsg(null);
    setSubmitting(true);
    try {
      const res = await authService.iniciarConfiguracionTotp();
      if (res.success && res.secret && res.otpauthUri) {
        setSetupSecret(res.secret);
        setOtpauthUri(res.otpauthUri);
        setVerifyCode('');
      } else {
        setStatusMsg({ type: 'error', text: res.message || 'No se pudo generar el código QR.' });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmTotp = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = verifyCode.replace(/\D/g, '');
    if (clean.length !== 6) {
      setStatusMsg({ type: 'error', text: 'Ingresa los 6 dígitos generados por tu App Autenticadora.' });
      return;
    }
    setStatusMsg(null);
    setSubmitting(true);
    try {
      const res = await authService.confirmarConfiguracionTotp(setupSecret, clean);
      if (res.success) {
        setCurrentMethod('TOTP');
        setSetupSecret('');
        setOtpauthUri('');
        setVerifyCode('');
        setStatusMsg({
          type: 'success',
          text: res.message || 'App Autenticadora activada correctamente.',
        });
      } else {
        setStatusMsg({ type: 'error', text: res.message || 'Código incorrecto.' });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSwitchToEmail = async () => {
    setStatusMsg(null);
    setSubmitting(true);
    try {
      const res = await authService.cambiarTwoFactorAEmail();
      if (res.success) {
        setCurrentMethod('EMAIL');
        setSetupSecret('');
        setOtpauthUri('');
        setStatusMsg({
          type: 'success',
          text: res.message || 'Ahora recibirás el código de 6 dígitos en tu correo.',
        });
      } else {
        setStatusMsg({ type: 'error', text: res.message || 'No se pudo cambiar el método.' });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const qrImageUrl = otpauthUri
    ? `https://api.qrserver.com/v1/create-qr-code/?size=210x210&data=${encodeURIComponent(otpauthUri)}`
    : '';

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden">
        {/* Header */}
        <div className="bg-[#00346F] px-5 py-4 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5 text-emerald-300" />
            </div>
            <div>
              <h3 className="text-sm font-black">Seguridad • Doble Factor (2FA)</h3>
              <p className="text-[11px] text-blue-200">
                Obligatorio en cada inicio de sesión • Elige Correo OTP o App Autenticadora
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-blue-200 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 text-xs">
          {loading ? (
            <div className="py-10 text-center text-slate-500">
              <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-[#00346F]" />
              Consultando configuración 2FA...
            </div>
          ) : (
            <>
              {statusMsg && (
                <div
                  className={`p-3 rounded-xl border flex items-start gap-2 text-xs font-semibold ${
                    statusMsg.type === 'success'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-rose-50 border-rose-200 text-rose-700'
                  }`}
                >
                  {statusMsg.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                  )}
                  <span>{statusMsg.text}</span>
                </div>
              )}

              {/* Método Actual */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div
                  className={`p-3.5 rounded-xl border-2 space-y-1.5 ${
                    currentMethod === 'EMAIL'
                      ? 'border-emerald-400 bg-emerald-50/50'
                      : 'border-slate-200 bg-slate-50/70'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-black text-slate-800 flex items-center gap-1.5">
                      <Mail className="w-4 h-4 text-[#00346F]" />
                      Correo OTP
                    </span>
                    {currentMethod === 'EMAIL' && (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[9px] font-black">
                        ACTIVO
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-600">
                    Código de 6 dígitos enviado a <strong>{maskedEmail || 'tu correo'}</strong>.
                  </p>
                  {currentMethod === 'TOTP' && (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handleSwitchToEmail}
                      className="mt-1 w-full py-1.5 px-2.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold text-[11px] cursor-pointer"
                    >
                      Cambiar a Correo OTP
                    </button>
                  )}
                </div>

                <div
                  className={`p-3.5 rounded-xl border-2 space-y-1.5 ${
                    currentMethod === 'TOTP'
                      ? 'border-emerald-400 bg-emerald-50/50'
                      : 'border-slate-200 bg-slate-50/70'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-black text-slate-800 flex items-center gap-1.5">
                      <Smartphone className="w-4 h-4 text-indigo-600" />
                      App Autenticadora
                    </span>
                    {currentMethod === 'TOTP' && (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[9px] font-black">
                        ACTIVO
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-600">
                    Google / Microsoft Authenticator (funciona sin internet).
                  </p>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleStartTotp}
                    className="mt-1 w-full py-1.5 px-2.5 rounded-lg bg-[#00346F] hover:bg-[#004A99] text-white font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    {currentMethod === 'TOTP' ? 'Reconfigurar QR' : 'Vincular con QR'}
                  </button>
                </div>
              </div>

              {/* Paso de vinculación QR */}
              {setupSecret && otpauthUri && (
                <form
                  onSubmit={handleConfirmTotp}
                  className="rounded-2xl border-2 border-indigo-200 bg-indigo-50/40 p-4 space-y-3"
                >
                  <p className="font-black text-indigo-950 text-xs">
                    1. Escanea este código QR con Google Authenticator o Microsoft Authenticator:
                  </p>
                  <div className="flex flex-col sm:flex-row items-center gap-4">
                    <div className="p-2 bg-white rounded-xl border border-slate-200 shadow-xs shrink-0">
                      <img src={qrImageUrl} alt="QR 2FA" className="w-40 h-40 object-contain" />
                    </div>
                    <div className="space-y-2 flex-1 w-full">
                      <p className="text-[11px] text-slate-600">
                        Si no puedes escanear el QR, ingresa esta clave manual en tu app:
                      </p>
                      <div className="flex items-center gap-1.5 bg-white border border-slate-300 rounded-lg px-2.5 py-1.5">
                        <code className="font-mono text-[11px] font-bold text-[#00346F] break-all flex-1">
                          {setupSecret}
                        </code>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(setupSecret);
                            setCopied(true);
                            setTimeout(() => setCopied(false), 2000);
                          }}
                          className="p-1 text-slate-500 hover:text-[#00346F] cursor-pointer"
                          title="Copiar clave"
                        >
                          {copied ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                        </button>
                      </div>

                      <div className="pt-1">
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          2. Ingresa el código de 6 dígitos que muestra la app:
                        </label>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={6}
                            value={verifyCode}
                            onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                            placeholder="000000"
                            className="flex-1 py-2 px-3 bg-white border border-slate-300 rounded-lg text-center font-mono font-black text-base tracking-[0.3em] text-[#00346F] focus:outline-none focus:border-[#00346F]"
                          />
                          <button
                            type="submit"
                            disabled={submitting || verifyCode.length !== 6}
                            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold text-xs disabled:opacity-50 cursor-pointer"
                          >
                            Confirmar
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </form>
              )}
            </>
          )}

          <div className="flex justify-end pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs cursor-pointer"
            >
              Cerrar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

