import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  CreditCard,
  FileSpreadsheet,
  Loader2,
  Package,
  Printer,
  Receipt,
  Search,
  TrendingUp,
  Truck,
  ArrowLeftRight,
  XCircle,
  Wrench,
  UserCheck,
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
type ReportTab = 'resumen' | 'ventas' | 'prestamos' | 'pedidos' | 'repuestos';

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

const formatHourMinute = (date: Date) =>
  date.toLocaleTimeString('es-PE', {
    timeZone: 'America/Lima',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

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
  const [isExportingExcel, setIsExportingExcel] = useState<boolean>(false);
  const [lastUpdatedLabel, setLastUpdatedLabel] = useState<string>(() => formatHourMinute(new Date()));
  const [data, setData] = useState<ReporteResumenResponse | null>(null);

  // Filtros locales por pestaña
  const [ventasSearch, setVentasSearch] = useState('');
  const [movTipoFilter, setMovTipoFilter] = useState<'TODOS' | 'PRESTAMO' | 'TRASLADO'>('TODOS');
  const [movSearch, setMovSearch] = useState('');
  const [pedidoEstadoFilter, setPedidoEstadoFilter] = useState<'TODOS' | 'LLEGO' | 'PENDIENTE' | 'ANULADO'>('TODOS');
  const [pedidoSearch, setPedidoSearch] = useState('');
  const [expandedPedidoId, setExpandedPedidoId] = useState<number | null>(null);
  const [repTecnicoFilter, setRepTecnicoFilter] = useState<string>('TODOS');
  const [repStockFilter, setRepStockFilter] = useState<'TODOS' | 'DESCONTADO' | 'RESERVADO'>('TODOS');
  const [repSearch, setRepSearch] = useState('');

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

  const fetchReporte = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const res = await reportService.getResumen({
          fechaInicio,
          fechaFin,
          sucursalId: isSuperAdmin ? sedeFilter : currentUser.sucursalId || 1,
        });
        if (res.success) {
          setData(res);
          setLastUpdatedLabel(formatHourMinute(new Date()));
        } else if (!silent) {
          onShowToast?.('Error en reportes', res.message || 'No se pudo cargar el reporte.', 'error');
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [fechaInicio, fechaFin, sedeFilter, isSuperAdmin, currentUser.sucursalId]
  );

  // Carga inicial y al cambiar filtros
  useEffect(() => {
    fetchReporte(false);
  }, [fetchReporte]);

  // Actualización automática silenciosa cada 25 segundos + al regresar a la pestaña
  useEffect(() => {
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchReporte(true);
      }
    }, 25000);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        fetchReporte(true);
      }
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [fetchReporte]);

  const kpis = data?.kpis;
  const comparativaSedes = data?.comparativaSedes || [];
  const ventasDetalle = data?.ventas?.detalle || [];
  const ventasPorMetodo = data?.ventas?.porMetodoPago || [];
  const movimientosDetalle = data?.movimientos?.detalle || [];
  const pedidosDetalle = data?.pedidos?.detalle || [];
  const repuestosPorTecnico = data?.repuestosTecnicos?.porTecnico || [];
  const repuestosDetalle = data?.repuestosTecnicos?.detalle || [];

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
        v.metodoPago.toLowerCase().includes(q) ||
        (v.codigoOperacion || '').toLowerCase().includes(q)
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

  const repuestosFiltrados = useMemo(() => {
    const q = repSearch.trim().toLowerCase();
    return repuestosDetalle.filter((r) => {
      if (repTecnicoFilter !== 'TODOS' && r.tecnicoNombre !== repTecnicoFilter) return false;
      if (repStockFilter === 'DESCONTADO' && !r.descontadoStock) return false;
      if (repStockFilter === 'RESERVADO' && r.descontadoStock) return false;
      if (!q) return true;
      return (
        r.tecnicoNombre.toLowerCase().includes(q) ||
        r.descripcion.toLowerCase().includes(q) ||
        r.productoCodigo.toLowerCase().includes(q) ||
        r.ordenCodigo.toLowerCase().includes(q) ||
        r.equipoNombre.toLowerCase().includes(q) ||
        r.sucursalNombre.toLowerCase().includes(q)
      );
    });
  }, [repuestosDetalle, repTecnicoFilter, repStockFilter, repSearch]);

  // Descargar Excel profesional (.xlsx) con 5 hojas estilizadas
  const handleExportExcel = async () => {
    setIsExportingExcel(true);
    try {
      const res = await reportService.descargarExcel({
        fechaInicio,
        fechaFin,
        sucursalId: isSuperAdmin ? sedeFilter : currentUser.sucursalId || 1,
      });
      if (res.success) {
        onShowToast?.(
          'Excel Profesional Generado',
          `Se descargó ${res.filename} con formato corporativo y 5 hojas.`,
          'success'
        );
      } else {
        onShowToast?.('Error al exportar', res.message || 'No se pudo descargar el Excel.', 'error');
      }
    } finally {
      setIsExportingExcel(false);
    }
  };

  // Generar vista PDF corporativa limpia mediante iframe dedicado (evita bloqueo de popups y CSS global)
  const handlePrintPdf = () => {
    if (!data) return;

    const esc = (v: unknown) =>
      String(v ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    const money = (n: number) =>
      `S/ ${(Number(n) || 0).toLocaleString('es-PE', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`;

    const generadoEn = formatDateTime(new Date().toISOString());

    const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>Reporte Gerencial MG Solutions (${esc(fechaInicio)} al ${esc(fechaFin)})</title>
  <style>
    @page { size: A4 landscape; margin: 10mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 0; padding: 0; font-size: 10px; background: #fff; }
    .header { background: #00346F; color: #fff; padding: 14px 18px; border-radius: 8px; display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; }
    .header h1 { margin: 0; font-size: 16px; letter-spacing: 0.3px; }
    .header p { margin: 3px 0 0; font-size: 10px; color: #dbeafe; }
    .header-right { text-align: right; font-size: 10px; line-height: 1.45; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 14px; }
    .kpi { border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px 12px; background: #f8fafc; }
    .kpi-label { font-size: 9px; text-transform: uppercase; font-weight: 700; color: #64748b; letter-spacing: 0.5px; }
    .kpi-val { font-size: 16px; font-weight: 800; color: #00346F; margin: 4px 0 2px; font-family: Consolas, monospace; }
    .kpi-sub { font-size: 9px; color: #475569; }
    .section { margin-bottom: 14px; page-break-inside: avoid; }
    .section-title { font-size: 11px; font-weight: 800; color: #00346F; text-transform: uppercase; border-left: 4px solid #00346F; padding-left: 8px; margin: 0 0 6px; }
    table { width: 100%; border-collapse: collapse; font-size: 9.5px; }
    th { background: #0d469b; color: #fff; font-weight: 700; text-align: left; padding: 6px 7px; border: 1px solid #00346F; }
    td { padding: 5px 7px; border: 1px solid #e2e8f0; vertical-align: top; }
    tbody tr:nth-child(even) { background: #f8fafc; }
    .num { text-align: right; font-family: Consolas, monospace; font-weight: 700; }
    .ctr { text-align: center; }
    .badge-ok { display: inline-block; padding: 2px 6px; border-radius: 99px; background: #dcfce7; color: #166534; font-weight: 700; font-size: 8.5px; }
    .badge-warn { display: inline-block; padding: 2px 6px; border-radius: 99px; background: #fef3c7; color: #92400e; font-weight: 700; font-size: 8.5px; }
    .badge-err { display: inline-block; padding: 2px 6px; border-radius: 99px; background: #fee2e2; color: #991b1b; font-weight: 700; font-size: 8.5px; }
    .empty { padding: 8px 10px; border: 1px dashed #cbd5e1; border-radius: 6px; color: #64748b; font-style: italic; }
    .footer { margin-top: 14px; border-top: 1px solid #cbd5e1; padding-top: 6px; display: flex; justify-content: space-between; font-size: 8.5px; color: #64748b; }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1>MG SOLUTIONS GROUP S.A.C. — REPORTE GERENCIAL</h1>
      <p>Sede: ${esc(sedeNombreActual)} • Consolidado de Ventas, Préstamos, Proveedores y Repuestos Técnicos</p>
    </div>
    <div class="header-right">
      <div><strong>Período:</strong> ${esc(fechaInicio)} al ${esc(fechaFin)}</div>
      <div><strong>Generado por:</strong> ${esc(currentUser.nombreCompleto)}</div>
      <div><strong>Fecha de emisión:</strong> ${esc(generadoEn)}</div>
    </div>
  </div>

  <div class="kpis">
    <div class="kpi">
      <div class="kpi-label">Ventas del Período</div>
      <div class="kpi-val">${esc(money(kpis?.totalVendido || 0))}</div>
      <div class="kpi-sub">${kpis?.cantidadVentas || 0} comprobantes • Prom: ${esc(money(kpis?.ticketPromedio || 0))}</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Préstamos & Traslados</div>
      <div class="kpi-val">${kpis?.totalMovimientos || 0}</div>
      <div class="kpi-sub">${kpis?.totalPrestamos || 0} préstamos • ${kpis?.totalTraslados || 0} traslados (${kpis?.movimientosPendientes || 0} activos)</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Pedidos a Proveedores</div>
      <div class="kpi-val">${esc(money(kpis?.totalPedidosMonto || 0))}</div>
      <div class="kpi-sub">${kpis?.pedidosLlegados || 0}/${kpis?.totalPedidos || 0} llegaron • ${kpis?.pedidosPendientes || 0} pendientes</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Repuestos por Técnicos</div>
      <div class="kpi-val">${kpis?.unidadesRepuestosDescontadas || 0} und.</div>
      <div class="kpi-sub">${kpis?.totalRepuestosTecnicos || 0} retiros • Valor: ${esc(money(kpis?.montoRepuestosTecnicos || 0))}</div>
    </div>
  </div>

  <div class="section">
    <h2 class="section-title">1. Resumen Comparativo por Sede</h2>
    ${
      comparativaSedes.length === 0
        ? '<div class="empty">Sin datos de sedes para este período.</div>'
        : `<table>
            <thead>
              <tr>
                <th>Sede</th>
                <th class="num">Ventas (#)</th>
                <th class="num">Total Vendido</th>
                <th class="ctr">Préstamos (Env/Rec)</th>
                <th class="ctr">Pedidos Llegaron</th>
                <th class="ctr">Pedidos Pend.</th>
                <th class="num">Monto Pedidos</th>
                <th class="ctr">Repuestos Téc.</th>
              </tr>
            </thead>
            <tbody>
              ${comparativaSedes
                .map(
                  (s) => `<tr>
                    <td><strong>${esc(s.sucursalNombre)}</strong></td>
                    <td class="num">${s.ventasCantidad}</td>
                    <td class="num">${esc(money(s.ventasTotal))}</td>
                    <td class="ctr">${s.prestamosEnviados} ↑ / ${s.prestamosRecibidos} ↓</td>
                    <td class="ctr">${s.pedidosLlegadosCantidad}</td>
                    <td class="ctr">${s.pedidosPendientesCantidad}</td>
                    <td class="num">${esc(money(s.pedidosMontoTotal))}</td>
                    <td class="ctr">${s.repuestosRetiradosUnidades || 0} und.</td>
                  </tr>`
                )
                .join('')}
            </tbody>
          </table>`
    }
  </div>

  <div class="section">
    <h2 class="section-title">2. Ventas Emitidas (${ventasDetalle.length})</h2>
    ${
      ventasDetalle.length === 0
        ? '<div class="empty">No se registraron ventas en este período.</div>'
        : `<table>
            <thead>
              <tr>
                <th>Comprobante</th>
                <th>Fecha/Hora</th>
                <th>Sede</th>
                <th>Cliente</th>
                <th>Vendedor</th>
                <th>Método Pago</th>
                <th class="num">Total</th>
                <th class="ctr">Estado</th>
              </tr>
            </thead>
            <tbody>
              ${ventasDetalle
                .map(
                  (v) => `<tr>
                    <td><strong>${esc(v.codigoComprobante)}</strong></td>
                    <td>${esc(formatDateTime(v.fechaVenta))}</td>
                    <td>${esc(v.sucursalNombre)}</td>
                    <td>${esc(v.clienteNombre)}</td>
                    <td>${esc(v.vendedorNombre)}</td>
                    <td>${esc(v.metodoPago)}${v.codigoOperacion ? `<br/><span style="font-family:Consolas,monospace;font-size:8.5px;color:#5b21b6;font-weight:700;">Op: ${esc(v.codigoOperacion)}</span>` : ''}</td>
                    <td class="num">${esc(money(v.total))}</td>
                    <td class="ctr"><span class="${v.estado === 'ANULADO' ? 'badge-err' : 'badge-ok'}">${esc(v.estado)}</span></td>
                  </tr>`
                )
                .join('')}
            </tbody>
          </table>`
    }
  </div>

  <div class="section">
    <h2 class="section-title">3. Préstamos y Traslados entre Sedes (${movimientosDetalle.length})</h2>
    ${
      movimientosDetalle.length === 0
        ? '<div class="empty">No se registraron préstamos ni traslados en este período.</div>'
        : `<table>
            <thead>
              <tr>
                <th>Código / Tipo</th>
                <th>Fecha</th>
                <th>Producto</th>
                <th class="ctr">Cant.</th>
                <th>Origen → Destino</th>
                <th>Solicitó / Aprobó</th>
                <th class="ctr">Estado</th>
              </tr>
            </thead>
            <tbody>
              ${movimientosDetalle
                .map(
                  (m) => `<tr>
                    <td><strong>${esc(m.codigo)}</strong> (${esc(m.tipo)})</td>
                    <td>${esc(formatDateTime(m.fechaSolicitud))}</td>
                    <td>${esc(m.productoNombre)}</td>
                    <td class="ctr"><strong>${m.cantidad}</strong></td>
                    <td>${esc(m.sedeOrigenNombre)} → <strong>${esc(m.sedeDestinoNombre)}</strong></td>
                    <td>${esc(m.solicitadoPor)}${m.aprobadoPor !== '-' ? ` / ${esc(m.aprobadoPor)}` : ''}</td>
                    <td class="ctr"><span class="badge-ok">${esc(m.estadoNombre)}</span></td>
                  </tr>`
                )
                .join('')}
            </tbody>
          </table>`
    }
  </div>

  <div class="section">
    <h2 class="section-title">4. Pedidos a Proveedores — Solicitados vs Llegados (${pedidosDetalle.length})</h2>
    ${
      pedidosDetalle.length === 0
        ? '<div class="empty">No se registraron pedidos a proveedores en este período.</div>'
        : `<table>
            <thead>
              <tr>
                <th>Orden</th>
                <th>Fecha</th>
                <th>Sede Destino</th>
                <th>Proveedor</th>
                <th>Guía / Factura</th>
                <th>Productos Pedidos</th>
                <th class="num">Total</th>
                <th class="ctr">Llegada</th>
              </tr>
            </thead>
            <tbody>
              ${pedidosDetalle
                .map(
                  (p) => `<tr>
                    <td><strong>${esc(p.codigo)}</strong></td>
                    <td>${esc(formatDateTime(p.fechaCompra))}</td>
                    <td>${esc(p.sucursalNombre)}</td>
                    <td>${esc(p.proveedorRazonSocial)}</td>
                    <td>${esc(p.guiaRemision || '-')} / ${esc(p.facturaProveedor || '-')}</td>
                    <td>${esc(p.items.map((it) => `${it.cantidad}x ${it.nombre}`).join(', '))}</td>
                    <td class="num">${esc(money(p.total))}</td>
                    <td class="ctr"><span class="${p.estadoFlujo === 'ANULADO' ? 'badge-err' : p.llego ? 'badge-ok' : 'badge-warn'}">${esc(p.estadoEtiqueta)}</span></td>
                  </tr>`
                )
                .join('')}
            </tbody>
          </table>`
    }
  </div>

  <div class="section">
    <h2 class="section-title">5. Control de Repuestos Retirados por Técnicos (${repuestosDetalle.length})</h2>
    ${
      repuestosDetalle.length === 0
        ? '<div class="empty">No se registraron retiros de repuestos por técnicos en este período.</div>'
        : `<table>
            <thead>
              <tr>
                <th>Fecha/Hora</th>
                <th>Técnico Responsable</th>
                <th>Sede</th>
                <th>Orden (OT)</th>
                <th>Equipo / Cliente</th>
                <th>Repuesto</th>
                <th class="ctr">Cant.</th>
                <th class="num">Total</th>
                <th class="ctr">Estado Stock</th>
              </tr>
            </thead>
            <tbody>
              ${repuestosDetalle
                .map(
                  (r) => `<tr>
                    <td>${esc(formatDateTime(r.fechaRegistro))}</td>
                    <td><strong>${esc(r.tecnicoNombre)}</strong></td>
                    <td>${esc(r.sucursalNombre)}</td>
                    <td><strong>${esc(r.ordenCodigo)}</strong></td>
                    <td>${esc(r.equipoNombre)} (${esc(r.clienteNombre)})</td>
                    <td>${esc(r.descripcion)}</td>
                    <td class="ctr"><strong>${r.cantidad}</strong></td>
                    <td class="num">${esc(money(r.total))}</td>
                    <td class="ctr"><span class="${r.descontadoStock ? 'badge-ok' : 'badge-warn'}">${r.descontadoStock ? 'Descontado' : 'En Presupuesto'}</span></td>
                  </tr>`
                )
                .join('')}
            </tbody>
          </table>`
    }
  </div>

  <div class="footer">
    <span>MG Solutions ERP — Documento gerencial generado automáticamente</span>
    <span>${esc(sedeNombreActual)} • ${esc(fechaInicio)} al ${esc(fechaFin)}</span>
  </div>
</body>
</html>`;

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (!doc) {
      document.body.removeChild(iframe);
      return;
    }
    doc.open();
    doc.write(html);
    doc.close();

    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => {
        if (document.body.contains(iframe)) {
          document.body.removeChild(iframe);
        }
      }, 1500);
    }, 250);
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
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 border border-blue-200 px-3 py-1 text-[11px] font-bold text-[#00346F]">
                <BarChart3 className="w-3.5 h-3.5" />
                Inteligencia Operativa & Control Multi-Sede
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-[10px] font-bold text-emerald-700">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Sincronización automática • {lastUpdatedLabel}
              </span>
            </div>
            <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight text-[#0B1C30]">
              Reportes Gerenciales
            </h1>
            <p className="text-xs md:text-sm text-slate-500 mt-1">
              Ventas por sede, préstamos entre sucursales, pedidos a proveedores y control de repuestos retirados por técnicos.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={loading || isExportingExcel || !data}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer transition-colors"
            >
              {isExportingExcel ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileSpreadsheet className="w-3.5 h-3.5" />
              )}
              {isExportingExcel ? 'Generando Excel...' : 'Exportar Excel (.xlsx)'}
            </button>
            <button
              type="button"
              onClick={handlePrintPdf}
              disabled={loading || !data}
              className="px-4 py-2 rounded-xl bg-[#00346F] hover:bg-[#004A99] disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer transition-colors"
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
              <span><strong>{kpis?.cantidadVentas || 0}</strong> comprobantes</span>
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
              <span><strong>{kpis?.totalPrestamos || 0}</strong> prést. • <strong>{kpis?.totalTraslados || 0}</strong> trasl.</span>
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
              <span><strong>{kpis?.pedidosLlegados || 0}/{kpis?.totalPedidos || 0}</strong> llegaron</span>
              <span className="text-amber-700 font-bold">
                {kpis?.pedidosPendientes || 0} pend.
              </span>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Repuestos por Técnicos
              </span>
              <div className="p-2 rounded-xl bg-amber-50 text-amber-600">
                <Wrench className="w-4 h-4" />
              </div>
            </div>
            <p className="mt-2 text-2xl font-black font-mono text-[#0B1C30]">
              {kpis?.unidadesRepuestosDescontadas || 0}{' '}
              <span className="text-xs font-sans font-bold text-slate-400">und. desc.</span>
            </p>
            <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500">
              <span><strong>{kpis?.totalRepuestosTecnicos || 0}</strong> retiros registrados</span>
              <span className="font-mono font-bold text-slate-700">
                {formatCurrency(kpis?.montoRepuestosTecnicos || 0)}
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
                { id: 'repuestos', label: 'Repuestos por Técnico', icon: Wrench, count: repuestosDetalle.length },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const isAct = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3.5 py-2.5 rounded-t-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer border-b-2 ${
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
                    <div>
                      <h2 className="text-sm font-extrabold text-slate-800">
                        Comparativa Operativa por Sede ({fechaInicio} al {fechaFin})
                      </h2>
                      <p className="text-xs text-slate-500">
                        Desempeño consolidado de ventas, préstamos entre sucursales, pedidos a proveedores y repuestos retirados por técnicos.
                      </p>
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
                                <th className="px-4 py-3 text-center">Pedidos Proveedor</th>
                                <th className="px-4 py-3 text-right">Monto Pedidos</th>
                                <th className="px-4 py-3 text-center">Repuestos Téc.</th>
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
                                  <td className="px-4 py-3 text-center font-mono font-bold text-amber-800">
                                    {s.repuestosRetiradosUnidades || 0} und.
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
                                  <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 font-semibold text-[11px] inline-block">
                                    {v.metodoPago}
                                  </span>
                                  {v.codigoOperacion && (
                                    <span className="block mt-1 font-mono text-[10px] font-bold text-purple-800">
                                      Op: {v.codigoOperacion}
                                    </span>
                                  )}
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

                {/* TAB 5: REPUESTOS RETIRADOS / SOLICITADOS POR TÉCNICOS */}
                {activeTab === 'repuestos' && (
                  <div className="space-y-5">
                    <div>
                      <h2 className="text-sm font-extrabold text-slate-800">
                        Control de Repuestos Retirados por Técnicos
                      </h2>
                      <p className="text-xs text-slate-500">
                        Auditoría de qué técnico solicitó o descontó cada repuesto del almacén, para qué orden y en qué sede.
                      </p>
                    </div>

                    {/* Tarjetas resumen por técnico */}
                    {repuestosPorTecnico.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        {repuestosPorTecnico.map((t) => {
                          const isSelected = repTecnicoFilter === t.tecnicoNombre;
                          return (
                            <button
                              key={`${t.tecnicoId}-${t.tecnicoNombre}`}
                              type="button"
                              onClick={() =>
                                setRepTecnicoFilter(isSelected ? 'TODOS' : t.tecnicoNombre)
                              }
                              className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                                isSelected
                                  ? 'bg-blue-50 border-[#00346F] ring-2 ring-[#00346F]/20'
                                  : 'bg-slate-50/70 border-slate-200 hover:bg-white hover:border-blue-300'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  <div className="p-1.5 rounded-lg bg-[#00346F] text-white shrink-0">
                                    <UserCheck className="w-3.5 h-3.5" />
                                  </div>
                                  <span className="font-bold text-xs text-slate-800 truncate">
                                    {t.tecnicoNombre}
                                  </span>
                                </div>
                                <span className="font-mono text-xs font-black text-[#00346F] shrink-0">
                                  {formatCurrency(t.montoTotal)}
                                </span>
                              </div>
                              <div className="mt-2 flex items-center justify-between text-[11px]">
                                <span className="text-emerald-700 font-bold">
                                  {t.unidadesDescontadas} und. descontadas
                                </span>
                                <span className="text-slate-500">
                                  {t.totalSolicitudes} retiro{t.totalSolicitudes === 1 ? '' : 's'}
                                  {t.unidadesReservadas > 0 ? ` • ${t.unidadesReservadas} en pres.` : ''}
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {/* Filtros de Repuestos */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 print:hidden">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(
                          [
                            { id: 'TODOS', label: 'Todos' },
                            { id: 'DESCONTADO', label: 'Descontados del Almacén' },
                            { id: 'RESERVADO', label: 'En Presupuesto / Reservado' },
                          ] as const
                        ).map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => setRepStockFilter(f.id)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                              repStockFilter === f.id
                                ? 'bg-[#00346F] text-white'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                          >
                            {f.label}
                          </button>
                        ))}
                        {repTecnicoFilter !== 'TODOS' && (
                          <button
                            type="button"
                            onClick={() => setRepTecnicoFilter('TODOS')}
                            className="px-2.5 py-1.5 rounded-lg bg-blue-100 text-[#00346F] text-xs font-bold cursor-pointer"
                          >
                            Técnico: {repTecnicoFilter} ✕
                          </button>
                        )}
                      </div>

                      <div className="relative w-full sm:w-72">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                        <input
                          type="text"
                          value={repSearch}
                          onChange={(e) => setRepSearch(e.target.value)}
                          placeholder="Buscar técnico, repuesto, OT, sede..."
                          className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs focus:bg-white focus:border-[#00346F] focus:outline-none"
                        />
                      </div>
                    </div>

                    {/* Tabla detallada de Repuestos por Técnico */}
                    <div className="overflow-x-auto rounded-xl border border-slate-200">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-100/90 text-[11px] font-bold uppercase text-slate-600 border-b border-slate-200">
                          <tr>
                            <th className="px-4 py-3">Fecha / Hora</th>
                            <th className="px-4 py-3">Técnico Responsable</th>
                            <th className="px-4 py-3">Sede</th>
                            <th className="px-4 py-3">Orden / Equipo</th>
                            <th className="px-4 py-3">Repuesto Solicitado</th>
                            <th className="px-4 py-3 text-center">Cant.</th>
                            <th className="px-4 py-3 text-right">Total</th>
                            <th className="px-4 py-3 text-center">Estado Stock</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 bg-white">
                          {repuestosFiltrados.length === 0 ? (
                            <tr>
                              <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                                No hay retiros de repuestos registrados para este período o filtro.
                              </td>
                            </tr>
                          ) : (
                            repuestosFiltrados.map((r) => (
                              <tr key={r.id} className="hover:bg-blue-50/30">
                                <td className="px-4 py-3 font-mono text-[11px] text-slate-600">
                                  {formatDateTime(r.fechaRegistro)}
                                </td>
                                <td className="px-4 py-3 font-bold text-slate-800">
                                  {r.tecnicoNombre}
                                </td>
                                <td className="px-4 py-3 text-slate-600 font-semibold">
                                  {r.sucursalNombre}
                                </td>
                                <td className="px-4 py-3">
                                  <span className="font-mono font-bold text-[#00346F] block">
                                    {r.ordenCodigo}
                                  </span>
                                  <span className="text-[10px] text-slate-500">
                                    {r.equipoNombre} • {r.clienteNombre}
                                  </span>
                                </td>
                                <td className="px-4 py-3">
                                  <span className="font-bold text-slate-800 block">{r.descripcion}</span>
                                  <span className="font-mono text-[10px] text-slate-400">
                                    {r.productoCodigo}
                                  </span>
                                </td>
                                <td className="px-4 py-3 text-center font-mono font-black text-slate-900">
                                  {r.cantidad}
                                </td>
                                <td className="px-4 py-3 text-right font-mono font-black text-slate-900">
                                  {formatCurrency(r.total)}
                                </td>
                                <td className="px-4 py-3 text-center">
                                  <span
                                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                                      r.descontadoStock
                                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                        : 'bg-amber-50 border-amber-200 text-amber-800'
                                    }`}
                                  >
                                    {r.descontadoStock ? (
                                      <>
                                        <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                        Descontado del Almacén
                                      </>
                                    ) : (
                                      <>
                                        <Clock className="w-3 h-3 text-amber-600" />
                                        En Presupuesto
                                      </>
                                    )}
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
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
