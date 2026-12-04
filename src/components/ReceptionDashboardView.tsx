import React, { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Clock3,
  Laptop,
  Monitor,
  Package,
  Phone,
  Plus,
  Printer as PrinterIcon,
  Truck,
  UserPlus,
  Users,
  Wrench,
  ShieldCheck,
  XCircle,
  MessageSquare,
} from 'lucide-react';
import { Cliente, Equipo, OrdenServicio, Usuario, Categoria, Proveedor, EstadoOrdenServicio } from '../types';
import { WarrantyIntakeModal } from './WarrantyIntakeModal';
import { TicketIntakeModal } from './TicketIntakeModal';
import { workshopService } from '../services/workshop.service';

interface ReceptionDashboardViewProps {
  currentUser: Usuario;
  ordenes: OrdenServicio[];
  equipos: Equipo[];
  clientes: Cliente[];
  usuarios?: Usuario[];
  categorias?: Categoria[];
  proveedores?: Proveedor[];
  setActiveView: (view: string) => void;
  onOpenServices?: (clientId?: number) => void;
  onSaveOrden?: (orden: OrdenServicio) => void;
  onSaveCliente?: (cliente: Cliente) => void;
  onShowToast?: (title: string, message?: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
  readOnly?: boolean;
  activeSucursalId?: number | null;
}

const ESTADO_LABELS: Record<string, { label: string; bg: string; text: string }> = {
  RECEPCIONADO: { label: 'Recepcionado', bg: 'bg-blue-50', text: 'text-blue-700' },
  EN_DIAGNOSTICO: { label: 'Diagnóstico', bg: 'bg-purple-50', text: 'text-purple-700' },
  PRESUPUESTADO: { label: 'Presupuestado', bg: 'bg-amber-50', text: 'text-amber-800' },
  APROBADO_EN_REPARACION: { label: 'En reparación', bg: 'bg-indigo-50', text: 'text-indigo-700' },
  ESPERA_REPUESTOS: { label: 'Espera repuestos', bg: 'bg-orange-50', text: 'text-orange-700' },
  REPARADO_PROBADO: { label: 'Reparado', bg: 'bg-teal-50', text: 'text-teal-700' },
  LISTO_ENTREGA: { label: 'Listo para entrega', bg: 'bg-emerald-50', text: 'text-emerald-700' },
  ENTREGADO_COBRADO: { label: 'Entregado', bg: 'bg-slate-100', text: 'text-slate-700' },
  RECHAZADO_DEVUELTO: { label: 'Rechazado', bg: 'bg-red-50', text: 'text-red-700' },
};

const EQUIPO_ICONS: Record<string, React.ElementType> = {
  LAPTOP: Laptop,
  PC_ESCRITORIO: Monitor,
  IMPRESORA: PrinterIcon,
  MONITOR: Monitor,
};

export const ReceptionDashboardView: React.FC<ReceptionDashboardViewProps> = ({
  currentUser,
  ordenes,
  equipos,
  clientes,
  usuarios = [],
  categorias = [],
  proveedores = [],
  setActiveView,
  onOpenServices,
  onSaveOrden,
  onSaveCliente,
  onShowToast,
  readOnly = false,
  activeSucursalId = null,
}) => {

  const [isTicketModalOpen, setIsTicketModalOpen] = useState(false);
  const [isWarrantyModalOpen, setIsWarrantyModalOpen] = useState(false);
  const [orderToDeliver, setOrderToDeliver] = useState<OrdenServicio | null>(null);
  const [deliveryConfirmedCheck, setDeliveryConfirmedCheck] = useState(false);
  const [deliveryNote, setDeliveryNote] = useState('');
  const [isConfirmingDelivery, setIsConfirmingDelivery] = useState(false);

  // --- Computed data ---
  const ticketsPendientes = ordenes.filter(
    (o) => o.estado === 'RECEPCIONADO' || o.estado === 'PRESUPUESTADO'
  );
  const serviciosListos = ordenes.filter(
    (o) => o.estado === 'LISTO_ENTREGA' || o.estado === 'REPARADO_PROBADO'
  );
  const serviciosEntregados = ordenes
    .filter((o) => o.estado === 'ENTREGADO_COBRADO')
    .slice(0, 6);
  const equiposRecientes = [...equipos]
    .filter((e) => e.estado === 'EN_SERVICIO' || e.estado === 'REGISTRADO')
    .slice(0, 6);
  const clientesActivos = clientes.filter((c) => c.estado === 'ACTIVO').length;
  const enTaller = ordenes.filter((o) =>
    ['RECEPCIONADO', 'EN_DIAGNOSTICO', 'PRESUPUESTADO', 'APROBADO_EN_REPARACION', 'ESPERA_REPUESTOS'].includes(o.estado)
  ).length;

  const getClientName = (clienteId: number) =>
    clientes.find((c) => c.id === clienteId)?.razonSocial || 'Cliente no encontrado';

  const getEquipoIcon = (tipo: string) => EQUIPO_ICONS[tipo] || Package;

  const getWhatsAppCotizacionUrl = (order: OrdenServicio) => {
    if (!order.clienteTelefono) return '';
    const tel = order.clienteTelefono.replace(/\D/g, '');
    const repTxt =
      order.repuestos && order.repuestos.length > 0
        ? order.repuestos.map((r) => `• ${r.descripcion} x${r.cantidad}: S/ ${r.total.toFixed(2)}`).join('\n')
        : '• Sin repuestos adicionales';
    const servTxt =
      order.serviciosManoObra && order.serviciosManoObra.length > 0
        ? order.serviciosManoObra.map((s) => `• ${s.descripcion}: S/ ${s.precio.toFixed(2)}`).join('\n')
        : '• Mano de obra técnica';
    const msg = `*MG SOLUTIONS GROUP - COTIZACIÓN DE SERVICIO*\nHola *${order.clienteNombre}*, le compartimos el presupuesto técnico de su equipo *${order.marca} ${order.modelo}* (Orden *${order.codigo}*):\n\n*Repuestos:*\n${repTxt}\n\n*Mano de Obra:*\n${servTxt}\n\n*TOTAL APROXIMADO: S/ ${order.costoTotal.toFixed(2)}*\n\nPor favor confírmenos si autoriza proceder con la reparación.`;
    return `https://wa.me/51${tel}?text=${encodeURIComponent(msg)}`;
  };

  const handleDecisionClienteRecepcion = async (
    order: OrdenServicio,
    decision: 'APROBAR' | 'ESPERA_REPUESTOS' | 'RECHAZAR'
  ) => {
    const nuevoEstado: EstadoOrdenServicio =
      decision === 'APROBAR'
        ? 'APROBADO_EN_REPARACION'
        : decision === 'ESPERA_REPUESTOS'
          ? 'ESPERA_REPUESTOS'
          : 'RECHAZADO_DEVUELTO';

    const tituloBitacora =
      decision === 'RECHAZAR'
        ? '❌ Presupuesto Rechazado por Cliente (Recepción)'
        : '✅ Cliente Autorizó la Reparación (Recepción)';

    const descripcionBitacora =
      decision === 'APROBAR'
        ? `Recepción confirmó que el cliente aceptó el presupuesto de S/ ${order.costoTotal.toFixed(2)}. Orden desbloqueada para que el técnico inicie la reparación.`
        : decision === 'ESPERA_REPUESTOS'
          ? `Recepción confirmó que el cliente aceptó el presupuesto de S/ ${order.costoTotal.toFixed(2)}. Orden en espera de repuestos.`
          : `Recepción registró que el cliente rechazó el presupuesto de S/ ${order.costoTotal.toFixed(2)}. Equipo pasa a devolución sin reparación.`;

    const newBitacoraItem = {
      id: `bit-${Date.now()}`,
      fecha: new Date().toLocaleString('es-PE'),
      autorNombre: currentUser.nombreCompleto,
      autorRol: currentUser.rol,
      titulo: tituloBitacora,
      descripcion: descripcionBitacora,
      estadoNuevo: nuevoEstado,
    };

    const updatedOrder: OrdenServicio = {
      ...order,
      estado: nuevoEstado,
      bitacora: [newBitacoraItem, ...(order.bitacora || [])],
    };

    onSaveOrden?.(updatedOrder);

    try {
      await workshopService.updateEstado(order.id, {
        nuevoEstado,
        costoServicio: order.costoTotal,
        observaciones: `${tituloBitacora}: ${descripcionBitacora}`,
      });
      onShowToast?.(
        decision === 'RECHAZAR' ? 'Presupuesto Rechazado' : 'Presupuesto Aprobado por Recepción',
        decision === 'RECHAZAR'
          ? `La orden ${order.codigo} pasó a Rechazado / Devolución.`
          : `La orden ${order.codigo} fue desbloqueada para el técnico.`,
        decision === 'RECHAZAR' ? 'info' : 'success'
      );
    } catch (err) {
      console.warn('Error actualizando decisión de recepción:', err);
    }
  };

  const handleConfirmarEntregaCliente = async () => {
    if (!orderToDeliver || !deliveryConfirmedCheck) return;
    setIsConfirmingDelivery(true);
    const isGarantia =
      orderToDeliver.codigo?.startsWith('GAR-') || orderToDeliver.tipoEquipo === 'GARANTIA_OFICIAL';
    const saldo = Math.max(0, orderToDeliver.costoTotal - orderToDeliver.adelantoPagado);
    const notaExtra = deliveryNote.trim() ? ` Nota: ${deliveryNote.trim()}.` : '';
    const resumenPago = isGarantia
      ? 'Garantía Oficial (S/ 0.00).'
      : saldo > 0
      ? `Saldo cancelado al recoger: S/ ${saldo.toFixed(2)}.`
      : 'Sin saldo pendiente.';
    const tituloBitacora = '✅ Entrega confirmada en recepción';
    const descripcionBitacora = `Equipo entregado conforme al cliente ${orderToDeliver.clienteNombre} por ${currentUser.nombreCompleto}. ${resumenPago}${notaExtra}`;

    const newBitacoraItem = {
      id: `bit-${Date.now()}`,
      fecha: new Date().toLocaleString('es-PE'),
      autorNombre: currentUser.nombreCompleto,
      autorRol: currentUser.rol,
      titulo: tituloBitacora,
      descripcion: descripcionBitacora,
      estadoNuevo: 'ENTREGADO_COBRADO' as EstadoOrdenServicio,
    };

    const updatedOrder: OrdenServicio = {
      ...orderToDeliver,
      estado: 'ENTREGADO_COBRADO',
      saldoPendiente: 0,
      bitacora: [newBitacoraItem, ...(orderToDeliver.bitacora || [])],
    };

    try {
      await workshopService.updateEstado(orderToDeliver.id, {
        nuevoEstado: 'ENTREGADO_COBRADO',
        titulo: tituloBitacora,
        descripcion: descripcionBitacora,
        costoServicio: orderToDeliver.costoTotal,
        observaciones: `${tituloBitacora}: ${descripcionBitacora}`,
      });
      onSaveOrden?.(updatedOrder);
      onShowToast?.(
        'Entrega Confirmada',
        `La orden ${orderToDeliver.codigo} pasó a "Entregado" y quedó cerrada.`,
        'success'
      );
      setOrderToDeliver(null);
      setDeliveryConfirmedCheck(false);
      setDeliveryNote('');
    } catch (err) {
      console.warn('Error confirmando entrega en recepción:', err);
      onSaveOrden?.(updatedOrder);
      onShowToast?.(
        'Entrega Registrada',
        `La orden ${orderToDeliver.codigo} fue marcada como entregada.`,
        'success'
      );
      setOrderToDeliver(null);
      setDeliveryConfirmedCheck(false);
      setDeliveryNote('');
    } finally {
      setIsConfirmingDelivery(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[#F8F9FF] p-6 md:p-8">
      <div className="mx-auto w-full max-w-7xl">
        {/* Header */}
        <div className="mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="mb-1 text-[11px] font-bold uppercase tracking-[0.18em] text-[#00346F]">
              Panel de recepción
            </p>
            <h1 className="text-2xl font-bold tracking-tight text-[#0B1C30] md:text-3xl">
              Hola, {currentUser.nombreCompleto.split(' ')[0]}
            </h1>
            <p className="mt-1 text-xs text-slate-500">
              Gestiona los ingresos de equipos, tickets y entregas pendientes desde aquí.
            </p>
          </div>
          <div className="flex gap-2">
            {!readOnly && (
              <button
                type="button"
                onClick={() => setActiveView('clientes')}
                className="flex items-center justify-center gap-2 rounded-lg border border-[#00346F] bg-white px-4 py-2.5 text-xs font-bold text-[#00346F] shadow-sm transition-colors hover:bg-[#EFF4FF]"
              >
                <UserPlus className="h-4 w-4" />
                Nuevo cliente
              </button>
            )}
            {!readOnly && (
              <button
                type="button"
                onClick={() => setIsTicketModalOpen(true)}
                className="flex items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition-colors hover:bg-emerald-800 cursor-pointer"
                title="Verificar y recepcionar equipo vendido bajo cobertura de garantía"
              >
                <ShieldCheck className="h-4 w-4" />
                Validar Garantía
              </button>
            )}
            {!readOnly && (
              <button
                type="button"
                onClick={() => setIsTicketModalOpen(true)}
                className="flex items-center justify-center gap-2 rounded-lg bg-[#00346F] px-4 py-2.5 text-xs font-bold text-white shadow-sm transition-colors hover:bg-[#004A99] cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                Nuevo ticket
              </button>
            )}
          </div>
        </div>

        {/* Metric Cards */}
        <div className="mb-7 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard
            icon={<ClipboardList className="h-5 w-5" />}
            label="Tickets pendientes"
            value={ticketsPendientes.length}
            tone="amber"
            subtitle="Requieren acción de recepción"
          />
          <MetricCard
            icon={<Wrench className="h-5 w-5" />}
            label="En taller"
            value={enTaller}
            tone="blue"
            subtitle="Servicios activos en reparación"
          />
          <MetricCard
            icon={<CheckCircle2 className="h-5 w-5" />}
            label="Listos para entrega"
            value={serviciosListos.length}
            tone="emerald"
            subtitle="Coordinar retiro con cliente"
          />
          <MetricCard
            icon={<Users className="h-5 w-5" />}
            label="Clientes activos"
            value={clientesActivos}
            tone="blue"
            subtitle="En el directorio"
          />
        </div>

        {/* Main Content Grid */}
        <div className="mb-7 grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Tickets pendientes de atención */}
          <section className="lg:col-span-7 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
            <div className="flex items-center justify-between border-b border-slate-200 bg-[#EFF4FF] px-5 py-4">
              <div className="flex items-center gap-2">
                <ClipboardList className="h-4 w-4 text-[#00346F]" />
                <div>
                  <h2 className="text-sm font-bold text-[#00346F]">
                    Tickets pendientes de atención
                  </h2>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Órdenes que requieren seguimiento de recepción
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveView('taller')}
                className="flex items-center gap-1 text-[11px] font-bold text-[#00346F] hover:text-[#004A99]"
              >
                Ver todos <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {ticketsPendientes.length === 0 ? (
                <div className="flex flex-col items-center justify-center px-5 py-10 text-center">
                  <div className="mb-3 rounded-full bg-emerald-50 p-3">
                    <CheckCircle2 className="h-6 w-6 text-emerald-500" />
                  </div>
                  <p className="text-xs font-semibold text-slate-700">¡Todo al día!</p>
                  <p className="mt-1 text-[11px] text-slate-400">
                    No hay tickets pendientes de atención en este momento.
                  </p>
                </div>
              ) : (
                ticketsPendientes.map((order) => {
                  const estadoStyle = ESTADO_LABELS[order.estado] || ESTADO_LABELS.RECEPCIONADO;
                  return (
                    <div
                      key={order.id}
                      className="px-5 py-4 transition-colors hover:bg-blue-50/40"
                    >
                      <div
                        onClick={() => setActiveView('taller')}
                        className="flex w-full items-center justify-between gap-4 text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="rounded-lg bg-blue-50 p-2 text-[#00346F]">
                            {React.createElement(getEquipoIcon(order.tipoEquipo), {
                              className: 'h-4 w-4',
                            })}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-mono text-xs font-bold text-[#00346F]">
                                {order.codigo}
                              </span>
                              {order.sucursalNombre && (
                                <span className="rounded-full px-1.5 py-0.2 text-[9px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                                  {order.sucursalNombre.replace(/^[0-9]+ - /, '')}
                                </span>
                              )}
                              {order.prioridad !== 'NORMAL' && (
                                <span
                                  className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold ${order.prioridad === 'URGENTE'
                                    ? 'bg-red-100 text-red-700'
                                    : 'bg-amber-100 text-amber-700'
                                    }`}
                                >
                                  {order.prioridad}
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 truncate text-xs font-semibold text-slate-800">
                              {order.marca} {order.modelo}
                            </p>
                            <div className="mt-0.5 flex items-center gap-2 text-[11px] text-slate-500">
                              <span className="truncate">{order.clienteNombre}</span>
                              <span className="flex items-center gap-0.5">
                                <Phone className="h-3 w-3 text-slate-400" />
                                {order.clienteTelefono}
                              </span>
                            </div>
                          </div>
                        </div>
                        <div className="flex flex-col items-end gap-1 flex-shrink-0">
                          <span
                            className={`whitespace-nowrap rounded-full px-2.5 py-1 text-[10px] font-bold ${estadoStyle.bg} ${estadoStyle.text}`}
                          >
                            {estadoStyle.label}
                          </span>
                          {order.costoTotal > 0 && (
                            <span className="font-mono text-xs font-black text-[#00346F]">
                              Cotizado: S/ {order.costoTotal.toFixed(2)}
                            </span>
                          )}
                          <span className="text-[10px] text-slate-400 font-mono">
                            {order.fechaIngreso}
                          </span>
                        </div>
                      </div>

                      {/* Acciones de Confirmación de Presupuesto para Recepción */}
                      {order.estado === 'PRESUPUESTADO' && !readOnly && (
                        <div className="mt-3 pt-3 border-t border-amber-200/80 bg-amber-50/70 -mx-2 px-3 py-2.5 rounded-xl space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-900">
                            <span>
                              <strong>Confirmar con cliente:</strong> Presupuesto técnico por{' '}
                              <strong className="font-mono text-xs text-[#00346F]">
                                S/ {order.costoTotal.toFixed(2)}
                              </strong>{' '}
                              (Técnico: {order.tecnicoNombre})
                            </span>
                            {order.clienteTelefono && (
                              <a
                                href={getWhatsAppCotizacionUrl(order)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="px-2.5 py-1 bg-[#25D366] hover:bg-[#1EBE5D] text-white rounded-lg font-bold text-[10px] flex items-center gap-1 shadow-2xs transition-colors"
                              >
                                <MessageSquare className="w-3 h-3" />
                                Enviar por WhatsApp
                              </a>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleDecisionClienteRecepcion(order, 'APROBAR')}
                              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold text-[11px] flex items-center gap-1 shadow-2xs transition-colors cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              ✓ Cliente Aceptó (Iniciar Reparación)
                            </button>

                            <button
                              type="button"
                              onClick={() => handleDecisionClienteRecepcion(order, 'ESPERA_REPUESTOS')}
                              className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold text-[11px] flex items-center gap-1 shadow-2xs transition-colors cursor-pointer"
                            >
                              <Clock3 className="w-3.5 h-3.5" />
                              Aceptó (Espera Repuestos)
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                if (
                                  confirm(
                                    `¿Confirmar que el cliente ${order.clienteNombre} RECHAZÓ el presupuesto de S/ ${order.costoTotal.toFixed(2)}?`
                                  )
                                ) {
                                  handleDecisionClienteRecepcion(order, 'RECHAZAR');
                                }
                              }}
                              className="px-3 py-1.5 bg-red-100 hover:bg-red-200 text-red-700 border border-red-300 rounded-lg font-bold text-[11px] flex items-center gap-1 transition-colors cursor-pointer"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              ✕ Cliente Rechazó
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </section>

          {/* Right Column: Servicios listos + accesos rápidos */}
          <div className="lg:col-span-5 space-y-5">
            {/* Servicios listos para entrega */}
            <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
              <div className="flex items-center justify-between border-b border-slate-200 bg-emerald-50 px-5 py-4">
                <div className="flex items-center gap-2">
                  <Truck className="h-4 w-4 text-emerald-700" />
                  <div>
                    <h2 className="text-sm font-bold text-emerald-800">
                      Listos para entrega
                    </h2>
                    <p className="mt-0.5 text-[11px] text-emerald-600">
                      Coordinar retiro con el cliente
                    </p>
                  </div>
                </div>
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-100 text-xs font-bold text-emerald-700">
                  {serviciosListos.length}
                </span>
              </div>
              <div className="divide-y divide-slate-100">
                {serviciosListos.length === 0 ? (
                  <p className="px-5 py-6 text-center text-xs text-slate-400">
                    No hay servicios listos para entrega en este momento.
                  </p>
                ) : (
                  serviciosListos.map((order) => {
                    const isGarantia =
                      order.codigo?.startsWith('GAR-') || order.tipoEquipo === 'GARANTIA_OFICIAL';
                    const saldoPend = Math.max(0, order.costoTotal - order.adelantoPagado);
                    return (
                      <div
                        key={order.id}
                        className="px-5 py-3.5 transition-colors hover:bg-emerald-50/40 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <button
                                type="button"
                                onClick={() => setActiveView('taller')}
                                className="font-mono text-xs font-bold text-[#00346F] hover:underline cursor-pointer"
                              >
                                {order.codigo}
                              </button>
                              {isGarantia && (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[9px] font-bold">
                                  GARANTÍA
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 truncate text-[11px] font-semibold text-slate-700">
                              {order.marca} {order.modelo}
                            </p>
                            <p className="mt-0.5 truncate text-[10px] text-slate-500">
                              {order.clienteNombre} • {order.clienteTelefono}
                            </p>
                          </div>
                          <div className="flex flex-col items-end gap-0.5 flex-shrink-0">
                            {isGarantia ? (
                              <span className="font-mono text-[11px] font-bold text-emerald-700">
                                S/ 0.00
                              </span>
                            ) : (
                              <>
                                {order.costoTotal > 0 && (
                                  <span className="font-mono text-xs font-bold text-slate-800">
                                    S/ {order.costoTotal.toFixed(2)}
                                  </span>
                                )}
                                {saldoPend > 0 && (
                                  <span className="text-[10px] font-semibold text-amber-700">
                                    Saldo: S/ {saldoPend.toFixed(2)}
                                  </span>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                        {!readOnly && (
                          <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100">
                            <button
                              type="button"
                              onClick={() => {
                                setOrderToDeliver(order);
                                setDeliveryConfirmedCheck(false);
                                setDeliveryNote('');
                              }}
                              className="flex-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center justify-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Confirmar Entrega al Cliente
                            </button>
                            <button
                              type="button"
                              onClick={() => setActiveView('taller')}
                              className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold transition-colors cursor-pointer"
                            >
                              Ver ficha
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </section>

            {/* Entregados recientemente */}
            <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
              <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  <h2 className="text-xs font-bold text-slate-800">
                    Entregados recientemente
                  </h2>
                </div>
                <span className="rounded-full bg-slate-200/80 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                  {serviciosEntregados.length}
                </span>
              </div>
              <div className="divide-y divide-slate-100">
                {serviciosEntregados.length === 0 ? (
                  <p className="px-5 py-4 text-center text-[11px] text-slate-400">
                    Aún no hay entregas confirmadas recientemente.
                  </p>
                ) : (
                  serviciosEntregados.map((order) => (
                    <div
                      key={order.id}
                      className="flex items-center justify-between gap-2 px-5 py-2.5 text-left"
                    >
                      <div className="min-w-0">
                        <p className="font-mono text-[11px] font-bold text-slate-800">
                          {order.codigo}
                        </p>
                        <p className="truncate text-[10px] text-slate-600">
                          {order.marca} {order.modelo} • {order.clienteNombre}
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-700 shrink-0">
                        <CheckCircle2 className="w-3 h-3" />
                        Entregado
                      </span>
                    </div>
                  ))
                )}
              </div>
            </section>

            {/* Accesos rápidos */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <h2 className="mb-3 text-sm font-bold text-slate-800">Accesos rápidos</h2>
              <div className="space-y-2">
                <QuickAction
                  icon={<Wrench className="h-4 w-4" />}
                  label="Gestionar servicios técnicos"
                  onClick={() => setActiveView('taller')}
                />
                <QuickAction
                  icon={<Users className="h-4 w-4" />}
                  label={`Directorio de clientes (${clientes.length})`}
                  onClick={() => setActiveView('clientes')}
                />
                <QuickAction
                  icon={<Package className="h-4 w-4" />}
                  label={`Equipos registrados (${equipos.length})`}
                  onClick={() => setActiveView('equipos')}
                />
              </div>
            </section>
          </div>
        </div>

        {/* Equipos recién ingresados */}
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-200 bg-[#EFF4FF] px-5 py-4">
            <div className="flex items-center gap-2">
              <Laptop className="h-4 w-4 text-[#00346F]" />
              <div>
                <h2 className="text-sm font-bold text-[#00346F]">
                  Equipos recién ingresados
                </h2>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Últimos equipos registrados en el sistema
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveView('equipos')}
              className="flex items-center gap-1 text-[11px] font-bold text-[#00346F] hover:text-[#004A99]"
            >
              Ver todos <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {equiposRecientes.length === 0 ? (
            <p className="px-5 py-8 text-center text-xs text-slate-400">
              No hay equipos recién ingresados.
            </p>
          ) : (
            <div className="grid grid-cols-1 divide-y divide-slate-100 sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-3">
              {equiposRecientes.map((equipo) => {
                const Icon = getEquipoIcon(equipo.tipo);
                return (
                  <div
                    key={equipo.id}
                    className="flex items-center gap-3 border-b border-slate-100 px-5 py-3.5 transition-colors hover:bg-blue-50/30 sm:border-r last:border-r-0"
                  >
                    <div className="rounded-lg bg-blue-50 p-2.5 text-[#00346F]">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-slate-800">
                        {equipo.marca} {equipo.modelo}
                      </p>
                      <p className="mt-0.5 truncate text-[10px] text-slate-500">
                        {getClientName(equipo.clienteId)}
                      </p>
                      <div className="mt-0.5 flex items-center gap-2">
                        <span className="text-[10px] font-mono text-slate-400">
                          {equipo.numeroSerie}
                        </span>
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold ${equipo.estado === 'EN_SERVICIO'
                            ? 'bg-blue-50 text-[#00346F]'
                            : 'bg-amber-50 text-amber-700'
                            }`}
                        >
                          {equipo.estado === 'EN_SERVICIO' ? 'En servicio' : 'Registrado'}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
        {/* Warranty Intake Modal */}
        <WarrantyIntakeModal
          isOpen={isWarrantyModalOpen}
          onClose={() => setIsWarrantyModalOpen(false)}
          currentUser={currentUser}
          usuarios={usuarios}
          activeSucursalId={activeSucursalId}
          onShowToast={onShowToast || ((_t, _m) => { })}
          onConvertToService={() => {
            onOpenServices();
          }}
          onOrderCreated={(nuevaOrden: any) => {
            if (onSaveOrden) {
              const matchedClient = clientes.find(
                (c) => c.razonSocial.toLowerCase() === (nuevaOrden.cliente || '').toLowerCase()
              ) || clientes[0];

              const fullOrder: OrdenServicio = {
                id: nuevaOrden.id || Date.now(),
                codigo: nuevaOrden.codigo || 'GAR-00001',
                sucursalId: nuevaOrden.sucursalId || activeSucursalId || currentUser.sucursalId || 1,
                clienteId: matchedClient?.id || 1,
                clienteNombre: nuevaOrden.cliente || matchedClient?.razonSocial || 'Cliente en Garantía',
                clienteDocumento: matchedClient?.numeroDocumento || '00000000',
                clienteTelefono: nuevaOrden.telefono || matchedClient?.telefono || 'N/A',
                tipoEquipo: 'GARANTIA_OFICIAL',
                marca: nuevaOrden.marca || 'MG SOLUTIONS',
                modelo: nuevaOrden.modelo || nuevaOrden.producto || 'Equipo en Garantía',
                numeroSerie: nuevaOrden.numeroSerie || nuevaOrden.serie || 'S/N-SINDATO',
                passwordEquipo: 'No aplica',
                accesoriosDejados: ['Cargador original'],
                fallaReportada: nuevaOrden.falla || 'Falla reclamada por garantía',
                estadoEstetico: 'Inspección conforme',
                especificacionesIngreso: nuevaOrden.especificacionesIngreso || '',
                prioridad: 'NORMAL',
                tecnicoId: nuevaOrden.tecnicoId || currentUser.id,
                tecnicoNombre: nuevaOrden.tecnicoNombre || currentUser.nombreCompleto,
                recepcionadoPorId: currentUser.id,
                recepcionadoPorNombre: currentUser.nombreCompleto,
                fechaIngreso: nuevaOrden.fecha || new Date().toLocaleString('es-PE'),
                fechaEstimadaEntrega: '3 a 7 días hábiles (Trámite oficial de Garantía)',
                estado: 'RECEPCIONADO',
                repuestos: [],
                serviciosManoObra: [],
                costoTotalRepuestos: 0,
                costoTotalManoObra: 0,
                costoTotal: 0,
                adelantoPagado: 0,
                saldoPendiente: 0,
                bitacora: [
                  {
                    id: `b-${Date.now()}`,
                    fecha: new Date().toLocaleString('es-PE'),
                    autorNombre: currentUser.nombreCompleto,
                    autorRol: currentUser.rol,
                    titulo: 'Ingreso por Garantía Oficial de Tienda (S/ 0.00)',
                    descripcion: `Equipo ingresado bajo garantía oficial con S/N ${nuevaOrden.serie}. Falla: ${nuevaOrden.falla}.`,
                    estadoNuevo: 'RECEPCIONADO',
                  },
                ],
                comunicaciones: [],
                garantiaDias: 180,
              };
              onSaveOrden(fullOrder);
            }
          }}
        />
        {/* Ticket Intake Modal (Recepción en Mostrador) */}
        <TicketIntakeModal
          isOpen={isTicketModalOpen}
          onClose={() => setIsTicketModalOpen(false)}
          currentUser={currentUser}
          activeSucursalId={activeSucursalId}
          clientes={clientes}
          usuarios={usuarios}
          categorias={categorias}
          proveedores={proveedores}
          ordenes={ordenes}
          onSaveOrden={(nueva) => {
            if (onSaveOrden) onSaveOrden(nueva);
          }}
          onSaveCliente={onSaveCliente}
          onShowToast={onShowToast || ((_t, _m) => { })}
        />

        {/* Modal: Confirmar Entrega al Cliente */}
        {orderToDeliver && (() => {
          const isGarantia =
            orderToDeliver.codigo?.startsWith('GAR-') ||
            orderToDeliver.tipoEquipo === 'GARANTIA_OFICIAL';
          const saldoPend = Math.max(0, orderToDeliver.costoTotal - orderToDeliver.adelantoPagado);
          return (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
              <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
                <div className="bg-emerald-700 px-5 py-4 text-white flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-5 h-5 text-emerald-200" />
                    <div>
                      <h3 className="text-sm font-bold">Confirmar Entrega al Cliente</h3>
                      <p className="text-[11px] text-emerald-100 font-mono">{orderToDeliver.codigo}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setOrderToDeliver(null)}
                    className="text-white/80 hover:text-white cursor-pointer"
                  >
                    <XCircle className="w-5 h-5" />
                  </button>
                </div>

                <div className="p-5 space-y-4 text-xs">
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-1.5">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Cliente:</span>
                      <span className="font-bold text-slate-800 text-right">{orderToDeliver.clienteNombre}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Equipo:</span>
                      <span className="font-semibold text-slate-800 text-right">
                        {orderToDeliver.marca} {orderToDeliver.modelo}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">N° de Serie:</span>
                      <span className="font-mono text-slate-700">{orderToDeliver.numeroSerie}</span>
                    </div>
                  </div>

                  {isGarantia ? (
                    <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-emerald-900 font-bold flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>Garantía Oficial — Sin cobro al cliente (S/ 0.00)</span>
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="rounded-lg bg-slate-50 border border-slate-200 p-2">
                        <span className="block text-[10px] text-slate-500 font-semibold">Total</span>
                        <span className="font-mono font-bold text-slate-800">
                          S/ {orderToDeliver.costoTotal.toFixed(2)}
                        </span>
                      </div>
                      <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-2">
                        <span className="block text-[10px] text-emerald-700 font-semibold">Adelanto</span>
                        <span className="font-mono font-bold text-emerald-800">
                          S/ {orderToDeliver.adelantoPagado.toFixed(2)}
                        </span>
                      </div>
                      <div className="rounded-lg bg-amber-50 border border-amber-200 p-2">
                        <span className="block text-[10px] text-amber-800 font-semibold">Saldo a cobrar</span>
                        <span className="font-mono font-bold text-amber-900">
                          S/ {saldoPend.toFixed(2)}
                        </span>
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Nota de entrega (Opcional)
                    </label>
                    <input
                      type="text"
                      value={deliveryNote}
                      onChange={(e) => setDeliveryNote(e.target.value)}
                      placeholder="Ej: Recogió titular con DNI / Se entregó con cargador"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-emerald-600 focus:outline-none"
                    />
                  </div>

                  <label className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={deliveryConfirmedCheck}
                      onChange={(e) => setDeliveryConfirmedCheck(e.target.checked)}
                      className="mt-0.5 rounded text-emerald-600"
                    />
                    <span className="text-[11px] font-semibold text-emerald-950 leading-snug">
                      Confirmo que el cliente recogió su equipo conforme y que esta orden puede cerrarse como <strong>Entregado</strong>.
                    </span>
                  </label>

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setOrderToDeliver(null)}
                      className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 font-bold text-xs hover:bg-slate-50 cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={!deliveryConfirmedCheck || isConfirmingDelivery}
                      onClick={handleConfirmarEntregaCliente}
                      className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      {isConfirmingDelivery ? 'Confirmando...' : 'Confirmar Entrega'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}
      </div>
    </div>
  );
};

// --- Sub-components ---

function MetricCard({
  icon,
  label,
  value,
  tone,
  subtitle,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  tone: 'blue' | 'amber' | 'emerald' | 'rose';
  subtitle?: string;
}) {
  const toneClasses = {
    blue: 'bg-blue-50 text-[#00346F]',
    amber: 'bg-amber-50 text-amber-700',
    emerald: 'bg-emerald-50 text-emerald-700',
    rose: 'bg-rose-50 text-rose-700',
  }[tone];

  return (
    <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition-transform hover:scale-[1.02]">
      <div className={`rounded-lg p-3 ${toneClasses}`}>{icon}</div>
      <div>
        <p className="text-[11px] font-semibold text-slate-500">{label}</p>
        <p className="mt-1 text-2xl font-bold text-slate-800">{value}</p>
        {subtitle && (
          <p className="mt-0.5 text-[10px] text-slate-400">{subtitle}</p>
        )}
      </div>
    </div>
  );
}

function QuickAction({
  icon,
  label,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-3 rounded-lg border border-slate-200 px-3 py-3 text-left text-xs font-semibold text-slate-700 transition-colors hover:border-[#00346F] hover:bg-[#EFF4FF] hover:text-[#00346F]"
    >
      <span className="text-[#00346F]">{icon}</span>
      {label}
      <ArrowRight className="ml-auto h-3.5 w-3.5 text-slate-400" />
    </button>
  );
}
