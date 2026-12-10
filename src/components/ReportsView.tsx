import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  CreditCard,
  Download,
  FileSpreadsheet,
  Loader2,
  Package,
  Printer,
  Receipt,
  RefreshCw,
  Search,
  TrendingUp,
  Truck,
  ArrowLeftRight,
  AlertCircle,
  XCircle,
} from 'lucide-react';
import { Sucursal, Usuario } from '../types';
import {
  reportService,
  ReporteResumenResponse,
} from '../services/report.service';

interface ReportsViewProps {
  currentUser: Usuario;
  sucursales: Sucursal[];
  activeSucursalId?: number | null;
  onShowToast?: (title: string, message?: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
}

type DatePreset = 'HOY' | 'AYER' | '7DIAS' | 'MES' | 'CUSTOM';
type ReportTab = 'resumen' | 'ventas' | 'prestamos' | 'pedidos';

const formatLimaIso = (date: Date): string => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const y = parts.find((p) => p.type === 'year')?.value || '2026';
  const m = parts.find((p) => p.type === 'month')?.value || '01';
  const d = parts.find((p) => p.type === 'day')?.value || '01';
  return `${y}-${m}-${d}`;
};

const shiftDaysIso = (daysDelta: number): string => {
  const d = new Date();
  d.setDate(d.getDate() + daysDelta);
  return formatLimaIso(d);
};

const getFirstDayOfMonthIso = (): string => {
  const today = formatLimaIso(new Date());
  return `${today.slice(0, 8)}01`;
};

const formatCurrency = (amount: number) =>
  `S/ ${(Number(amount) || 0).toLocaleString('es-PE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const formatDateTime = (raw?: string | null) => {
  if (!raw) return '-';
  try {
    const dt = new Date(raw);
    if (isNaN(dt.getTime())) return raw;
    return dt.toLocaleString('es-PE', {
      timeZone: 'America/Lima',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  } catch {
    return raw;
  }
};

const escapeCsv = (val: unknown) => {
  const str = String(val ?? '').replace(/\r?\n/g, ' ');
  if (str.includes(',') || str.includes('"') || str.includes(';')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

export const ReportsView: React.FC<ReportsViewProps> = ({
  currentUser,
  sucursales,
  activeSucursalId = null,
  onShowToast,
}) => {
  const isSuperAdmin = currentUser.rol === 'SUPERADMIN';
  const todayIso = useMemo(() => formatLimaIso(new Date()), []);

  const [preset, setPreset] = useState<DatePreset>('HOY');
  const [fechaInicio, setFechaInicio] = useState<string>(todayIso);
  const [fechaFin, setFechaFin] = useState<string>(todayIso);
  const [sedeFilter, setSedeFilter] = useState<number | null>(() =>
    isSuperAdmin ? activeSucursalId : currentUser.sucursalId || 1
  );

  const [activeTab, setActiveTab] = useState<ReportTab>('resumen');
  const [loading, setLoading] = useState<boolean>(true);
  const [data, setData] = useState<ReporteResumenResponse | null>(null);

  // Filtros locales por pestaña
  const [ventasSearch, setVentasSearch] = useState('');
  const [movTipoFilter, setMovTipoFilter] = useState<'TODOS' | 'PRESTAMO' | 'TRASLADO'>('TODOS');
  const [movSearch, setMovSearch] = useState('');
  const [pedidoEstadoFilter, setPedidoEstadoFilter] = useState<'TODOS' | 'LLEGO' | 'PENDIENTE' | 'ANULADO'>('TODOS');
  const [pedidoSearch, setPedidoSearch] = useState('');
  const [expandedPedidoId, setExpandedPedidoId] = useState<number | null>(null);

  // Sincronizar con selector global de sede si cambia
  useEffect(() => {
    if (isSuperAdmin) {
      setSedeFilter(activeSucursalId ?? null);
    } else if (currentUser.sucursalId) {
      setSedeFilter(currentUser.sucursalId);
    }
  }, [activeSucursalId, isSuperAdmin, currentUser.sucursalId]);

  const applyPreset = (nextPreset: DatePreset) => {
    setPreset(nextPreset);
    if (nextPreset === 'HOY') {
      const t = formatLimaIso(new Date());
      setFechaInicio(t);
      setFechaFin(t);
    } else if (nextPreset === 'AYER') {
      const y = shiftDaysIso(-1);
      setFechaInicio(y);
      setFechaFin(y);
    } else if (nextPreset === '7DIAS') {
      setFechaInicio(shiftDaysIso(-6));
      setFechaFin(formatLimaIso(new Date()));
    } else if (nextPreset === 'MES') {
      setFechaInicio(getFirstDayOfMonthIso());
      setFechaFin(formatLimaIso(new Date()));
    }
  };

  const fetchReporte = async () => {
    setLoading(true);
    try {
      const res = await reportService.getResumen({
        fechaInicio,
        fechaFin,
        sucursalId: isSuperAdmin ? sedeFilter : currentUser.sucursalId || 1,
      });
      if (res.success) {
        setData(res);
      } else {
        onShowToast?.('Error en reportes', res.message || 'No se pudo cargar el reporte.', 'error');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReporte();
  }, [fechaInicio, fechaFin, sedeFilter]);

  const kpis = data?.kpis;
  const comparativaSedes = data?.comparativaSedes || [];
  const ventasDetalle = data?.ventas?.detalle || [];
  const ventasPorMetodo = data?.ventas?.porMetodoPago || [];
  const movimientosDetalle = data?.movimientos?.detalle || [];
  const pedidosDetalle = data?.pedidos?.detalle || [];

  const maxVentasSede = useMemo(
    () => Math.max(1, ...comparativaSedes.map((s) => s.ventasTotal)),
    [comparativaSedes]
  );

  const sedeNombreActual = useMemo(() => {
    if (!sedeFilter) return 'Todas las Sedes (Consolidado)';
    return sucursales.find((s) => s.id === sedeFilter)?.nombre || currentUser.sucursalNombre || `Sede #${sedeFilter}`;
  }, [sedeFilter, sucursales, currentUser.sucursalNombre]);

  // Filtrados locales
  const ventasFiltradas = useMemo(() => {
    const q = ventasSearch.trim().toLowerCase();
    if (!q) return ventasDetalle;
    return ventasDetalle.filter(
      (v) =>
        v.codigoComprobante.toLowerCase().includes(q) ||
        v.clienteNombre.toLowerCase().includes(q) ||
        v.clienteDocumento.toLowerCase().includes(q) ||
        v.sucursalNombre.toLowerCase().includes(q) ||
        v.vendedorNombre.toLowerCase().includes(q) ||
        v.metodoPago.toLowerCase().includes(q)
    );
  }, [ventasDetalle, ventasSearch]);

  const movimientosFiltrados = useMemo(() => {
    const q = movSearch.trim().toLowerCase();
    return movimientosDetalle.filter((m) => {
      if (movTipoFilter !== 'TODOS' && m.tipo !== movTipoFilter) return false;
      if (!q) return true;
      return (
        m.codigo.toLowerCase().includes(q) ||
        m.productoNombre.toLowerCase().includes(q) ||
        m.sedeOrigenNombre.toLowerCase().includes(q) ||
        m.sedeDestinoNombre.toLowerCase().includes(q) ||
        m.solicitadoPor.toLowerCase().includes(q) ||
        m.estadoNombre.toLowerCase().includes(q)
      );
    });
  }, [movimientosDetalle, movTipoFilter, movSearch]);

  const pedidosFiltrados = useMemo(() => {
    const q = pedidoSearch.trim().toLowerCase();
    return pedidosDetalle.filter((p) => {
      if (pedidoEstadoFilter === 'LLEGO' && !p.llego) return false;
      if (pedidoEstadoFilter === 'PENDIENTE' && (p.llego || p.estadoFlujo === 'ANULADO')) return false;
      if (pedidoEstadoFilter === 'ANULADO' && p.estadoFlujo !== 'ANULADO') return false;
      if (!q) return true;
      return (
        p.codigo.toLowerCase().includes(q) ||
        p.proveedorRazonSocial.toLowerCase().includes(q) ||
        p.proveedorRuc.toLowerCase().includes(q) ||
        p.sucursalNombre.toLowerCase().includes(q) ||
        p.guiaRemision.toLowerCase().includes(q) ||
        p.facturaProveedor.toLowerCase().includes(q) ||
        p.items.some((it) => it.nombre.toLowerCase().includes(q))
      );
    });
  }, [pedidosDetalle, pedidoEstadoFilter, pedidoSearch]);

  // Exportar CSV UTF-8 (Excel) de la pestaña activa
  const handleExportCsv = () => {
    let headers: string[] = [];
    let rows: Array<Array<string | number>> = [];
    let filename = `reporte_${activeTab}_${fechaInicio}_al_${fechaFin}.csv`;

    if (activeTab === 'resumen') {
      headers = [
        'Sede',
        'Ventas (#)',
        'Total Vendido (S/)',
        'Préstamos Enviados',
        'Préstamos Recibidos',
        'Traslados Enviados',
        'Traslados Recibidos',
        'Pedidos Realizados',
        'Pedidos Llegados',
        'Pedidos Pendientes',
        'Monto Pedidos (S/)',
      ];
      rows = comparativaSedes.map((s) => [
        s.sucursalNombre,
        s.ventasCantidad,
        s.ventasTotal.toFixed(2),
        s.prestamosEnviados,
        s.prestamosRecibidos,
        s.trasladosEnviados,
        s.trasladosRecibidos,
        s.pedidosTotalCantidad,
        s.pedidosLlegadosCantidad,
        s.pedidosPendientesCantidad,
        s.pedidosMontoTotal.toFixed(2),
      ]);
    } else if (activeTab === 'ventas') {
      headers = ['Comprobante', 'Tipo', 'Fecha/Hora', 'Sede', 'Cliente', 'Documento', 'Vendedor', 'Método Pago', 'Unidades', 'Total (S/)', 'Estado'];
      rows = ventasFiltradas.map((v) => [
        v.codigoComprobante,
        v.tipoComprobante,
        formatDateTime(v.fechaVenta),
        v.sucursalNombre,
        v.clienteNombre,
        v.clienteDocumento,
        v.vendedorNombre,
        v.metodoPago,
        v.totalUnidades,
        v.total.toFixed(2),
        v.estado,
      ]);
    } else if (activeTab === 'prestamos') {
      headers = ['Código', 'Tipo', 'Fecha', 'Producto', 'Cantidad', 'Sede Origen', 'Sede Destino', 'Solicitado Por', 'Aprobado Por', 'Estado', 'Motivo'];
      rows = movimientosFiltrados.map((m) => [
        m.codigo,
        m.tipo,
        formatDateTime(m.fechaSolicitud),
        m.productoNombre,
        m.cantidad,
        m.sedeOrigenNombre,
        m.sedeDestinoNombre,
        m.solicitadoPor,
        m.aprobadoPor,
        m.estadoNombre,
        m.motivo,
      ]);
    } else {
      headers = ['Orden', 'Fecha Pedido', 'Sede Destino', 'Proveedor', 'RUC', 'Estado Llegada', '¿Llegó?', 'Guía', 'Factura', 'Unidades', 'Productos', 'Total (S/)'];
      rows = pedidosFiltrados.map((p) => [
        p.codigo,
        formatDateTime(p.fechaCompra),
        p.sucursalNombre,
        p.proveedorRazonSocial,
        p.proveedorRuc,
        p.estadoEtiqueta,
        p.llego ? 'SÍ' : 'NO',
        p.guiaRemision || '-',
        p.facturaProveedor || '-',
        p.totalUnidades,
        p.items.map((it) => `${it.cantidad}x ${it.nombre}`).join(' | '),
        p.total.toFixed(2),
      ]);
    }

    const csvContent =
      '\uFEFF' +
      [headers.map(escapeCsv).join(','), ...rows.map((r) => r.map(escapeCsv).join(','))].join('\r\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onShowToast?.('Reporte Exportado', `Archivo ${filename} descargado para Excel.`, 'success');
  };

  const getPedidoBadge = (estado: string) => {
    switch (estado) {
      case 'INGRESADO_STOCK':
        return { bg: 'bg-emerald-50 border-emerald-200 text-emerald-800', icon: <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> };
      case 'LLEGO_EN_REVISION':
        return { bg: 'bg-blue-50 border-blue-200 text-blue-800', icon: <Package className="w-3.5 h-3.5 text-blue-600" /> };
      case 'APROBADO':
        return { bg: 'bg-indigo-50 border-indigo-200 text-indigo-800', icon: <Truck className="w-3.5 h-3.5 text-indigo-600" /> };
      case 'PENDIENTE':
        return { bg: 'bg-amber-50 border-amber-200 text-amber-800', icon: <Clock className="w-3.5 h-3.5 text-amber-600" /> };
      default:
        return { bg: 'bg-red-50 border-red-200 text-red-700', icon: <XCircle className="w-3.5 h-3.5 text-red-500" /> };
    }
  };

  const getMovBadge = (codigo: string) => {
    const c = codigo.toUpperCase();
    if (c === 'DEVUELTO' || c === 'COMPLETADO' || c === 'RECIBIDO') {
      return 'bg-emerald-50 border-emerald-200 text-emerald-800';
    }
    if (c === 'EN_TRANSITO' || c === 'APROBADO' || c === 'ENVIADO') {
      return 'bg-blue-50 border-blue-200 text-blue-800';
    }
    if (c === 'RECHAZADO' || c === 'CANCELADO') {
      return 'bg-red-50 border-red-200 text-red-700';
    }
    return 'bg-amber-50 border-amber-200 text-amber-800';
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[#F8F9FF] p-5 md:p-7">
      <div className="mx-auto w-full max-w-7xl space-y-6">
        {/* Encabezado solo visible al imprimir */}
        <div className="hidden print:block border-b-2 border-[#00346F] pb-3 mb-4">
          <div className="flex justify-between items-end">
            <div>
              <h1 className="text-xl font-black text-[#00346F]">MG SOLUTIONS GROUP S.A.C.</h1>
              <p className="text-xs text-slate-600">Reporte Gerencial Consolidado — {sedeNombreActual}</p>
            </div>
            <div className="text-right text-xs text-slate-600">
              <p><strong>Período:</strong> {fechaInicio} al {fechaFin}</p>
              <p><strong>Generado por:</strong> {currentUser.nombreCompleto}</p>
            </div>
          </div>
        </div>

        {/* Header Ejecutivo */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 print:hidden">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 border border-blue-200 px-3 py-1 text-[11px] font-bold text-[#00346F] mb-2">
              <BarChart3 className="w-3.5 h-3.5" />
              Inteligencia Operativa & Control Multi-Sede
            </div>
            <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight text-[#0B1C30]">
              Reportes Gerenciales
            </h1>
            <p className="text-xs md:text-sm text-slate-500 mt-1">
              Ventas por sede, préstamos entre sucursales y seguimiento de pedidos a proveedores (pedidos vs llegados).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={fetchReporte}
              disabled={loading}
              className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 shadow-2xs cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-[#00346F]' : ''}`} />
              Actualizar
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={loading || !data}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Exportar Excel (CSV)
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              disabled={loading || !data}
              className="px-3.5 py-2 rounded-xl bg-[#00346F] hover:bg-[#004A99] disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Imprimir / PDF
            </button>
          </div>
        </div>

        {/* Barra de Filtros: Período + Sede */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3 print:hidden">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            {/* Presets de fecha */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1 flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5" />
                Período:
              </span>
              {(
                [
                  { id: 'HOY', label: 'Hoy' },
                  { id: 'AYER', label: 'Ayer' },
                  { id: '7DIAS', label: 'Últimos 7 días' },
                  { id: 'MES', label: 'Este mes' },
                ] as const
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyPreset(p.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    preset === p.id
                      ? 'bg-[#00346F] text-white shadow-xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {/* Rango personalizado + Selector de Sede */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5">
                <span className="text-[11px] font-semibold text-slate-500">Desde</span>
                <input
                  type="date"
                  value={fechaInicio}
                  onChange={(e) => {
                    setPreset('CUSTOM');
                    setFechaInicio(e.target.value);
                  }}
                  className="bg-transparent text-xs font-bold text-slate-800 focus:outline-none"
                />
                <span className="text-slate-300">→</span>
                <span className="text-[11px] font-semibold text-slate-500">Hasta</span>
                <input
                  type="date"
                  value={fechaFin}
                  onChange={(e) => {
                    setPreset('CUSTOM');
                    setFechaFin(e.target.value);
                  }}
                  className="bg-transparent text-xs font-bold text-slate-800 focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-1.5 bg-blue-50/70 border border-blue-200 rounded-xl px-3 py-1.5">
                <Building2 className="w-3.5 h-3.5 text-[#00346F]" />
                {isSuperAdmin ? (
                  <select
                    value={sedeFilter ?? 'ALL'}
                    onChange={(e) =>
                      setSedeFilter(e.target.value === 'ALL' ? null : Number(e.target.value))
                    }
                    className="bg-transparent text-xs font-bold text-[#00346F] focus:outline-none cursor-pointer"
                  >
                    <option value="ALL">Todas las Sedes ({sucursales.length})</option>
                    {sucursales.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nombre}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="text-xs font-bold text-[#00346F]">{sedeNombreActual}</span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* KPIs Ejecutivos */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Ventas del Período
              </span>
              <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600">
                <TrendingUp className="w-4 h-4" />
              </div>
            </div>
            <p className="mt-2 text-2xl font-black font-mono text-[#0B1C30]">
              {formatCurrency(kpis?.totalVendido || 0)}
            </p>
            <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500">
              <span><strong>{kpis?.cantidadVentas || 0}</strong> comprobantes emitidos</span>
              <span className="font-mono text-emerald-700 font-semibold">
                Prom: {formatCurrency(kpis?.ticketPromedio || 0)}
              </span>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Préstamos & Traslados
              </span>
              <div className="p-2 rounded-xl bg-blue-50 text-[#00346F]">
                <ArrowLeftRight className="w-4 h-4" />
              </div>
            </div>
            <p className="mt-2 text-2xl font-black font-mono text-[#0B1C30]">
              {kpis?.totalMovimientos || 0}
            </p>
            <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500">
              <span><strong>{kpis?.totalPrestamos || 0}</strong> préstamos • <strong>{kpis?.totalTraslados || 0}</strong> traslados</span>
              <span className="text-amber-700 font-bold">
                {kpis?.movimientosPendientes || 0} activos
              </span>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Pedidos a Proveedores
              </span>
              <div className="p-2 rounded-xl bg-indigo-50 text-indigo-600">
                <Truck className="w-4 h-4" />
              </div>
            </div>
            <p className="mt-2 text-2xl font-black font-mono text-[#0B1C30]">
              {formatCurrency(kpis?.totalPedidosMonto || 0)}
            </p>
            <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500">
              <span><strong>{kpis?.totalPedidos || 0}</strong> órdenes solicitadas</span>
              <span className="text-amber-700 font-bold">
                {kpis?.pedidosPendientes || 0} por llegar
              </span>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Mercadería Llegada
              </span>
              <div className="p-2 rounded-xl bg-teal-50 text-teal-600">
                <CheckCircle2 className="w-4 h-4" />
              </div>
            </div>
            <p className="mt-2 text-2xl font-black font-mono text-emerald-700">
              {kpis?.pedidosLlegados || 0} / {kpis?.totalPedidos || 0}
            </p>
            <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500">
              <span>Recibidos en almacén</span>
              <span className="font-mono font-bold text-slate-700">
                {formatCurrency(kpis?.totalLlegadosMonto || 0)}
              </span>
            </div>
          </div>
        </div>

        {/* Pestañas de Navegación del Reporte */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="flex flex-wrap border-b border-slate-200 bg-[#EFF4FF]/70 px-3 pt-2 gap-1 print:hidden">
            {(
              [
                { id: 'resumen', label: 'Resumen por Sede', icon: Building2, count: comparativaSedes.length },
                { id: 'ventas', label: 'Ventas', icon: Receipt, count: ventasDetalle.length },
                { id: 'prestamos', label: 'Préstamos & Traslados', icon: ArrowLeftRight, count: movimientosDetalle.length },
                { id: 'pedidos', label: 'Pedidos a Proveedores', icon: Truck, count: pedidosDetalle.length },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const isAct = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-4 py-2.5 rounded-t-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer border-b-2 ${
                    isAct
                      ? 'bg-white text-[#00346F] border-[#00346F] shadow-2xs'
                      : 'text-slate-600 border-transparent hover:text-[#00346F] hover:bg-white/60'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{tab.label}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                      isAct ? 'bg-[#00346F] text-white' : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Cuerpo del Reporte */}
          <div className="p-5">
            {loading ? (
              <div className="py-16 flex flex-col items-center justify-center text-slate-400 gap-2">
                <Loader2 className="w-8 h-8 animate-spin text-[#00346F]" />
                <p className="text-xs font-semibold">Generando reporte en tiempo real desde MySQL...</p>
              </div>
            ) : (
              <>
                {/* TAB 1: RESUMEN COMPARATIVO POR SEDE */}
                {activeTab === 'resumen' && (
                  <div className="space-y-6">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <h2 className="text-sm font-extrabold text-slate-800">
                          Comparativa Operativa por Sede ({fechaInicio} al {fechaFin})
                        </h2>
                        <p className="text-xs text-slate-500">
                          Desempeño consolidado de ventas, préstamos entre sucursales y pedidos a proveedores en cada sede.
                        </p>
                      </div>
                    </div>

                    {comparativaSedes.length === 0 ? (
                      <div className="py-12 text-center text-xs text-slate-400">
                        No se encontraron sucursales activas para el filtro seleccionado.
                      </div>
                    ) : (
                      <>
                        {/* Barras visuales de Ventas por Sede */}
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                          <div className="lg:col-span-7 bg-slate-50/70 rounded-xl border border-slate-200 p-4 space-y-3">
                            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                              <BarChart3 className="w-4 h-4 text-[#00346F]" />
                              Participación de Ventas por Sede
                            </h3>
                            <div className="space-y-3">
                              {comparativaSedes.map((s) => {
                                const pctOfTotal =
                                  (kpis?.totalVendido || 0) > 0
                                    ? (s.ventasTotal / (kpis?.totalVendido || 1)) * 100
                                    : 0;
                                const barWidth = Math.max(
                                  s.ventasTotal > 0 ? 6 : 0,
                                  Math.round((s.ventasTotal / maxVentasSede) * 100)
                                );
                                return (
                                  <div key={s.sucursalId} className="space-y-1">
                                    <div className="flex items-center justify-between text-xs">
                                      <span className="font-bold text-slate-800">{s.sucursalNombre}</span>
                                      <div className="flex items-center gap-2 font-mono">
                                        <span className="text-[11px] text-slate-500">
                                          {s.ventasCantidad} venta{s.ventasCantidad === 1 ? '' : 's'} ({pctOfTotal.toFixed(1)}%)
                                        </span>
                                        <span className="font-black text-[#00346F]">
                                          {formatCurrency(s.ventasTotal)}
                                        </span>
                                      </div>
                                    </div>
                                    <div className="h-2.5 w-full rounded-full bg-slate-200/80 overflow-hidden">
                                      <div
                                        className="h-full rounded-full bg-gradient-to-r from-[#00346F] to-blue-500 transition-all duration-500"
                                        style={{ width: `${barWidth}%` }}
                                      />
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>

                          {/* Desglose por Método de Pago */}
                          <div className="lg:col-span-5 bg-slate-50/70 rounded-xl border border-slate-200 p-4 space-y-3">
                            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                              <CreditCard className="w-4 h-4 text-emerald-600" />
                              Ingresos por Método de Pago
                            </h3>
                            {ventasPorMetodo.length === 0 ? (
                              <p className="text-xs text-slate-400 py-6 text-center">
                                Sin ventas emitidas en este período.
                              </p>
                            ) : (
                              <div className="space-y-2">
                                {ventasPorMetodo.map((m) => (
                                  <div
                                    key={m.metodo}
                                    className="flex items-center justify-between bg-white rounded-lg border border-slate-200 px-3 py-2 text-xs"
                                  >
                                    <div>
                                      <span className="font-bold text-slate-800 block">{m.metodo}</span>
                                      <span className="text-[10px] text-slate-500">
                                        {m.cantidad} operación{m.cantidad === 1 ? '' : 'es'}
                                      </span>
                                    </div>
                                    <span className="font-mono font-black text-emerald-700">
                                      {formatCurrency(m.total)}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Tabla Matriz Completa por Sede */}
                        <div className="overflow-x-auto rounded-xl border border-slate-200">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-slate-100/90 text-[11px] font-bold uppercase text-slate-600 border-b border-slate-200">
                              <tr>
                                <th className="px-4 py-3">Sede</th>
                                <th className="px-4 py-3 text-right">Ventas (#)</th>
                                <th className="px-4 py-3 text-right">Total Vendido</th>
                                <th className="px-4 py-3 text-center">Préstamos (Env / Rec)</th>
                                <th className="px-4 py-3 text-center">Traslados (Env / Rec)</th>
                                <th className="px-4 py-3 text-center">Pedidos Proveedor</th>
                                <th className="px-4 py-3 text-right">Monto Pedidos</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 bg-white">
                              {comparativaSedes.map((s) => (
                                <tr key={s.sucursalId} className="hover:bg-blue-50/30 transition-colors">
                                  <td className="px-4 py-3 font-bold text-slate-800 flex items-center gap-2">
                                    <Building2 className="w-4 h-4 text-[#00346F] shrink-0" />
                                    {s.sucursalNombre}
                                  </td>
                                  <td className="px-4 py-3 text-right font-mono font-semibold text-slate-700">
                                    {s.ventasCantidad}
                                  </td>
                                  <td className="px-4 py-3 text-right font-mono font-black text-emerald-700">
                                    {formatCurrency(s.ventasTotal)}
                                  </td>
                                  <td className="px-4 py-3 text-center font-mono text-slate-700">
                                    <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-800 font-bold">
                                      {s.prestamosEnviados} ↑
                                    </span>{' '}
                                    <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 font-bold">
                                      {s.prestamosRecibidos} ↓
                                    </span>
                                  </td>
                                  <td className="px-4 py-3 text-center font-mono text-slate-700">
                                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-bold">
                                      {s.trasladosEnviados} ↑ / {s.trasladosRecibidos} ↓
                                    </span>
                                  </td>
                                  <td className="px-4 py-3 text-center">
                                    <div className="inline-flex items-center gap-1.5 text-[11px] font-bold">
                                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700">
                                        {s.pedidosLlegadosCantidad} llegaron
                                      </span>
                                      {s.pedidosPendientesCantidad > 0 && (
                                        <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800">
                                          {s.pedidosPendientesCantidad} pend.
                                        </span>
                                      )}
                                    </div>
                                  </td>
                                  <td className="px-4 py-3 text-right font-mono font-bold text-[#00346F]">
                                    {formatCurrency(s.pedidosMontoTotal)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </>
                    )}
                  </div>
                )}

                {/* TAB 2: VENTAS DETALLADAS */}
                {activeTab === 'ventas' && (
                  <div className="space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <h2 className="text-sm font-extrabold text-slate-800">
                          Detalle de Ventas Emitidas ({ventasFiltradas.length})
                        </h2>
                        <p className="text-xs text-slate-500">
                          Comprobantes registrados entre {fechaInicio} y {fechaFin} en {sedeNombreActual}.
                        </p>
                      </div>
                      <div className="relative w-full sm:w-72 print:hidden">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                        <input
                          type="text"
                          value={ventasSearch}
                          onChange={(e) => setVentasSearch(e.target.value)}
                          placeholder="Buscar comprobante, cliente, vendedor..."
                          className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs focus:bg-white focus:border-[#00346F] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="overflow-x-auto rounded-xl border border-slate-200">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-100/90 text-[11px] font-bold uppercase text-slate-600 border-b border-slate-200">
                          <tr>
                            <th className="px-4 py-3">Comprobante</th>
                            <th className="px-4 py-3">Fecha / Hora</th>
                            <th className="px-4 py-3">Sede</th>
                            <th className="px-4 py-3">Cliente</th>
                            <th className="px-4 py-3">Vendedor</th>
                            <th className="px-4 py-3">Método Pago</th>
                            <th className="px-4 py-3 text-right">Total</th>
                            <th className="px-4 py-3 text-center">Estado</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 bg-white">
                          {ventasFiltradas.length === 0 ? (
                            <tr>
                              <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                                No hay ventas registradas para este período o búsqueda.
                              </td>
                            </tr>
                          ) : (
                            ventasFiltradas.map((v) => (
                              <tr key={v.id} className="hover:bg-blue-50/30">
                                <td className="px-4 py-3">
                                  <span className="font-mono font-bold text-[#00346F] block">
                                    {v.codigoComprobante}
                                  </span>
                                  <span className="text-[10px] text-slate-400">{v.tipoComprobante}</span>
                                </td>
                                <td className="px-4 py-3 font-mono text-[11px] text-slate-600">
                                  {formatDateTime(v.fechaVenta)}
                                </td>
                                <td className="px-4 py-3 font-semibold text-slate-700">{v.sucursalNombre}</td>
                                <td className="px-4 py-3">
                                  <span className="font-semibold text-slate-800 block">{v.clienteNombre}</span>
                                  {v.clienteDocumento && (
                                    <span className="text-[10px] font-mono text-slate-400">{v.clienteDocumento}</span>
                                  )}
                                </td>
                                <td className="px-4 py-3 text-slate-600">{v.vendedorNombre}</td>
                                <td className="px-4 py-3">
                                  <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 font-semibold text-[11px]">
                                    {v.metodoPago}
                                  </span>
                                </td>
                                <td className="px-4 py-3 text-right font-mono font-black text-slate-900">
                                  {formatCurrency(v.total)}
                                </td>
                                <td className="px-4 py-3 text-center">
                                  <span
                                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                      v.estado === 'ANULADO'
                                        ? 'bg-red-50 border-red-200 text-red-700'
                                        : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                    }`}
                                  >
                                    {v.estado}
                                  </span>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* TAB 3: PRÉSTAMOS & TRASLADOS ENTRE SEDES */}
                {activeTab === 'prestamos' && (
                  <div className="space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-1.5 print:hidden">
                        {(['TODOS', 'PRESTAMO', 'TRASLADO'] as const).map((t) => (
                          <button
                            key={t}
                            type="button"
                            onClick={() => setMovTipoFilter(t)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                              movTipoFilter === t
                                ? 'bg-[#00346F] text-white'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                          >
                            {t === 'TODOS' ? 'Todos' : t === 'PRESTAMO' ? 'Solo Préstamos' : 'Solo Traslados'}
                          </button>
                        ))}
                      </div>
                      <div className="relative w-full sm:w-72 print:hidden">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                        <input
                          type="text"
                          value={movSearch}
                          onChange={(e) => setMovSearch(e.target.value)}
                          placeholder="Buscar código, producto, sede..."
                          className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs focus:bg-white focus:border-[#00346F] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="overflow-x-auto rounded-xl border border-slate-200">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-100/90 text-[11px] font-bold uppercase text-slate-600 border-b border-slate-200">
                          <tr>
                            <th className="px-4 py-3">Código / Tipo</th>
                            <th className="px-4 py-3">Fecha</th>
                            <th className="px-4 py-3">Producto</th>
                            <th className="px-4 py-3 text-center">Cant.</th>
                            <th className="px-4 py-3">Origen → Destino</th>
                            <th className="px-4 py-3">Responsables</th>
                            <th className="px-4 py-3 text-center">Estado</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 bg-white">
                          {movimientosFiltrados.length === 0 ? (
                            <tr>
                              <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                                No se registraron préstamos ni traslados entre sedes en este período.
                              </td>
                            </tr>
                          ) : (
                            movimientosFiltrados.map((m) => (
                              <tr key={m.id} className="hover:bg-blue-50/30">
                                <td className="px-4 py-3">
                                  <span className="font-mono font-bold text-[#00346F] block">{m.codigo}</span>
                                  <span
                                    className={`inline-block mt-0.5 px-1.5 py-0.5 rounded text-[9px] font-extrabold ${
                                      m.tipo === 'PRESTAMO'
                                        ? 'bg-purple-100 text-purple-800'
                                        : 'bg-blue-100 text-blue-800'
                                    }`}
                                  >
                                    {m.tipo}
                                  </span>
                                </td>
                                <td className="px-4 py-3 font-mono text-[11px] text-slate-600">
                                  {formatDateTime(m.fechaSolicitud)}
                                </td>
                                <td className="px-4 py-3">
                                  <span className="font-bold text-slate-800 block">{m.productoNombre}</span>
                                  {m.motivo && (
                                    <span className="text-[10px] text-slate-500">Motivo: {m.motivo}</span>
                                  )}
                                </td>
                                <td className="px-4 py-3 text-center font-mono font-black text-slate-900">
                                  {m.cantidad}
                                </td>
                                <td className="px-4 py-3">
                                  <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                                    <span className="font-bold text-slate-700">{m.sedeOrigenNombre}</span>
                                    <span className="text-[#00346F] font-black">→</span>
                                    <span className="font-bold text-[#00346F]">{m.sedeDestinoNombre}</span>
                                  </div>
                                </td>
                                <td className="px-4 py-3 text-[11px] text-slate-600 space-y-0.5">
                                  <div><strong>Solicitó:</strong> {m.solicitadoPor}</div>
                                  {m.aprobadoPor !== '-' && <div><strong>Aprobó:</strong> {m.aprobadoPor}</div>}
                                  {m.recibidoPor !== '-' && <div><strong>Recibió:</strong> {m.recibidoPor}</div>}
                                </td>
                                <td className="px-4 py-3 text-center">
                                  <span
                                    className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${getMovBadge(
                                      m.estadoCodigo
                                    )}`}
                                  >
                                    {m.estadoNombre}
                                  </span>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* TAB 4: PEDIDOS A PROVEEDORES (QUÉ SE PIDIÓ Y QUÉ LLEGÓ) */}
                {activeTab === 'pedidos' && (
                  <div className="space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-1.5 print:hidden">
                        {(
                          [
                            { id: 'TODOS', label: 'Todos los pedidos' },
                            { id: 'LLEGO', label: 'Llegaron a Almacén' },
                            { id: 'PENDIENTE', label: 'Pendientes de Llegada' },
                            { id: 'ANULADO', label: 'Anulados' },
                          ] as const
                        ).map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => setPedidoEstadoFilter(f.id)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                              pedidoEstadoFilter === f.id
                                ? 'bg-[#00346F] text-white'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                          >
                            {f.label}
                          </button>
                        ))}
                      </div>
                      <div className="relative w-full sm:w-72 print:hidden">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                        <input
                          type="text"
                          value={pedidoSearch}
                          onChange={(e) => setPedidoSearch(e.target.value)}
                          placeholder="Buscar orden, proveedor, producto, guía..."
                          className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs focus:bg-white focus:border-[#00346F] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      {pedidosFiltrados.length === 0 ? (
                        <div className="rounded-xl border border-slate-200 bg-white py-10 text-center text-xs text-slate-400">
                          No hay pedidos a proveedores para los filtros seleccionados.
                        </div>
                      ) : (
                        pedidosFiltrados.map((p) => {
                          const badge = getPedidoBadge(p.estadoFlujo);
                          const isExpanded = expandedPedidoId === p.id;
                          return (
                            <div
                              key={p.id}
                              className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-2xs"
                            >
                              <div
                                onClick={() => setExpandedPedidoId(isExpanded ? null : p.id)}
                                className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:bg-slate-50/70 cursor-pointer transition-colors"
                              >
                                <div className="space-y-1 min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="font-mono text-xs font-black text-[#00346F]">
                                      {p.codigo}
                                    </span>
                                    <span
                                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${badge.bg}`}
                                    >
                                      {badge.icon}
                                      {p.estadoEtiqueta}
                                    </span>
                                    <span className="px-2 py-0.5 rounded bg-blue-50 text-[#00346F] text-[10px] font-bold">
                                      Sede: {p.sucursalNombre}
                                    </span>
                                  </div>
                                  <div className="text-xs font-bold text-slate-800">
                                    Proveedor: {p.proveedorRazonSocial}{' '}
                                    {p.proveedorRuc && (
                                      <span className="font-mono text-[11px] font-normal text-slate-500">
                                        (RUC {p.proveedorRuc})
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5 text-[11px] text-slate-500">
                                    <span>Pedido el: <strong className="font-mono">{formatDateTime(p.fechaCompra)}</strong></span>
                                    <span>Por: <strong>{p.compradorNombre}</strong></span>
                                    {p.guiaRemision && (
                                      <span>Guía: <strong className="font-mono text-slate-700">{p.guiaRemision}</strong></span>
                                    )}
                                    {p.facturaProveedor && (
                                      <span>Factura: <strong className="font-mono text-slate-700">{p.facturaProveedor}</strong></span>
                                    )}
                                  </div>
                                </div>

                                <div className="flex items-center justify-between md:justify-end gap-4 shrink-0">
                                  <div className="text-right">
                                    <span className="block font-mono text-sm font-black text-slate-900">
                                      {formatCurrency(p.total)}
                                    </span>
                                    <span className="text-[11px] text-slate-500">
                                      {p.items.length} ítem{p.items.length === 1 ? '' : 's'} ({p.totalUnidades} unid.)
                                    </span>
                                  </div>
                                  <button
                                    type="button"
                                    className="p-1.5 rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200 print:hidden"
                                    title="Ver productos pedidos"
                                  >
                                    {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                                  </button>
                                </div>
                              </div>

                              {/* Detalle expandible de qué productos se pidieron */}
                              {isExpanded && (
                                <div className="border-t border-slate-200 bg-slate-50/70 p-4 space-y-2.5">
                                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                    <span className="font-extrabold uppercase tracking-wider text-slate-600">
                                      Detalle de Productos Pedidos ({p.llego ? 'Recibido en almacén' : 'Aún no llega'})
                                    </span>
                                    {p.llegadaInfo && (
                                      <span className="text-blue-800 font-semibold">
                                        Llegada registrada: {p.llegadaInfo}
                                      </span>
                                    )}
                                    {p.recepcionInfo && (
                                      <span className="text-emerald-800 font-semibold">
                                        Recepcionado por: {p.recepcionInfo}
                                      </span>
                                    )}
                                  </div>

                                  <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                                    <table className="w-full text-left text-[11px]">
                                      <thead className="bg-slate-100 text-[10px] font-bold uppercase text-slate-600">
                                        <tr>
                                          <th className="px-3 py-2">Producto</th>
                                          <th className="px-3 py-2">Categoría / Marca</th>
                                          <th className="px-3 py-2 text-center">Destino</th>
                                          <th className="px-3 py-2 text-center">Cant.</th>
                                          <th className="px-3 py-2 text-right">P. Unit</th>
                                          <th className="px-3 py-2 text-right">Subtotal</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-slate-100">
                                        {p.items.map((it, idx) => (
                                          <tr key={`${p.id}-${idx}`}>
                                            <td className="px-3 py-2">
                                              <span className="font-bold text-slate-800 block">{it.nombre}</span>
                                              <span className="font-mono text-[10px] text-slate-400">{it.codigo}</span>
                                            </td>
                                            <td className="px-3 py-2 text-slate-600">
                                              {it.categoria} • {it.marca}
                                            </td>
                                            <td className="px-3 py-2 text-center">
                                              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-bold text-[10px]">
                                                {it.tipoDestino}
                                              </span>
                                            </td>
                                            <td className="px-3 py-2 text-center font-mono font-bold text-slate-800">
                                              {it.cantidad}
                                            </td>
                                            <td className="px-3 py-2 text-right font-mono text-slate-600">
                                              {formatCurrency(it.precioUnitario)}
                                            </td>
                                            <td className="px-3 py-2 text-right font-mono font-bold text-slate-900">
                                              {formatCurrency(it.subtotal)}
                                            </td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
