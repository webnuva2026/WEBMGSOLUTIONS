import React, { useState, useMemo } from 'react';
import {
  Search,
  CheckCircle2,
  XCircle,
  Truck,
  ClipboardCheck,
  Package,
  Store,
  Barcode,
  Plus,
  X,
  Loader2,
  Eye,
  Clock,
  ShieldCheck,
  AlertTriangle,
} from 'lucide-react';
import { Compra, Producto, Usuario } from '../types';
import { purchaseService } from '../services/purchase.service';

interface WarehouseReceptionViewProps {
  currentUser: Usuario;
  compras: Compra[];
  productos: Producto[];
  onAnularCompra: (compraId: number) => void;
  onRefreshData?: () => void;
  onShowToast: (title: string, message?: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
  readOnly?: boolean;
}

export const WarehouseReceptionView: React.FC<WarehouseReceptionViewProps> = ({
  currentUser,
  compras,
  productos,
  onAnularCompra,
  onRefreshData,
  onShowToast,
  readOnly = false,
}) => {
  const [searchCode, setSearchCode] = useState('');
  const [filterStatus, setFilterStatus] = useState<'PENDIENTES' | 'RECIBIDOS' | 'TODOS'>('PENDIENTES');

  // Modal de Verificación Física y Cotejo contra Orden de Compra
  const [verifyingCompra, setVerifyingCompra] = useState<Compra | null>(null);
  const [comprobanteVerificado, setComprobanteVerificado] = useState(false);
  const [numeroGuiaRemision, setNumeroGuiaRemision] = useState('');
  const [numeroFactura, setNumeroFactura] = useState('');
  const [obsVerificacion, setObsVerificacion] = useState('');
  const [seriesMap, setSeriesMap] = useState<Record<number, string[]>>({});
  const [singleSerieInput, setSingleSerieInput] = useState<Record<number, string>>({});
  const [serieErrorMap, setSerieErrorMap] = useState<Record<number, string>>({});
  const [preciosVentaMap, setPreciosVentaMap] = useState<Record<number, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmReject, setConfirmReject] = useState(false);

  const validateSerialNumber = (raw: string): { valid: boolean; reason?: string } => {
    const clean = raw.trim().toUpperCase();
    if (clean.length < 6 || clean.length > 40) {
      return { valid: false, reason: 'El N° de serie debe tener mínimo 6 caracteres (ej: M9N0KD12F304828 o SN-482910).' };
    }
    if (!/^[A-Z0-9-]+$/.test(clean)) {
      return { valid: false, reason: 'Solo se permiten letras, números y guiones (-), sin espacios ni símbolos.' };
    }
    const alnumOnly = clean.replace(/-/g, '');
    if (alnumOnly.length < 6 || !/\d/.test(alnumOnly)) {
      return { valid: false, reason: 'Debe ser un código alfanumérico real con al menos un dígito numérico.' };
    }
    if (/^([A-Z0-9])\1+$/.test(alnumOnly)) {
      return { valid: false, reason: 'No se permiten series con caracteres repetidos (ej: 000000 o 111111).' };
    }
    const blocked = new Set(['123456', '1234567', '12345678', '012345', 'SINSERIE', 'NOAPLICA', 'TEST123', 'PRUEBA1', 'SERIE123']);
    if (blocked.has(alnumOnly)) {
      return { valid: false, reason: 'Ingrese el número de serie físico real del equipo, no un valor genérico.' };
    }
    return { valid: true };
  };

  // Modal Etapa 1: Registro de Llegada Física en Puerta (Guía de Remisión)
  const [arrivalCompra, setArrivalCompra] = useState<Compra | null>(null);
  const [arrivalGuia, setArrivalGuia] = useState<string>('');
  const [arrivalNota, setArrivalNota] = useState<string>('');
  const [arrivalConfirmed, setArrivalConfirmed] = useState<boolean>(false);
  const [arrivalConfirmReject, setArrivalConfirmReject] = useState<boolean>(false);
  const [isSubmittingArrival, setIsSubmittingArrival] = useState<boolean>(false);

  // Modal de vista rápida de orden
  const [detailCompra, setDetailCompra] = useState<Compra | null>(null);

  // Checklist individual por producto (Producto Conforme) y recepción parcial con justificación
  const [productosConformesMap, setProductosConformesMap] = useState<Record<number, boolean>>({});
  const [showPartialWarning, setShowPartialWarning] = useState<boolean>(false);
  const [motivoIncidenciaParcial, setMotivoIncidenciaParcial] = useState<string>('');

  const isGlobalAdmin = currentUser.rol === 'SUPERADMIN';
  const normalizeBranch = (val?: string | null) =>
    (val || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toLowerCase();

  const scopedCompras = useMemo(() => {
    if (isGlobalAdmin || (!currentUser.sucursalId && !currentUser.sucursalNombre)) {
      return compras;
    }
    return compras.filter((c) => {
      if (currentUser.sucursalId && c.sucursalId) {
        return Number(c.sucursalId) === Number(currentUser.sucursalId);
      }
      return currentUser.sucursalNombre
        ? normalizeBranch(c.sucursalDestino) === normalizeBranch(currentUser.sucursalNombre)
        : true;
    });
  }, [compras, isGlobalAdmin, currentUser.sucursalId, currentUser.sucursalNombre]);

  const pendingOrders = useMemo(
    () =>
      scopedCompras.filter(
        (c) => c.estado === 'SOLICITADO' || c.estado === 'APROBADO' || c.estado === 'EN_REVISION'
      ),
    [scopedCompras]
  );

  const receivedOrders = useMemo(
    () => scopedCompras.filter((c) => c.estado === 'REGISTRADA'),
    [scopedCompras]
  );

  const isItemOmitted = (compra: Compra, itemName: string) => {
    if (!compra.productosOmitidos || compra.productosOmitidos.length === 0) return false;
    const norm = itemName.trim().toLowerCase();
    return compra.productosOmitidos.some((o) => {
      const oNorm = o.trim().toLowerCase();
      return oNorm === norm || norm.includes(oNorm) || oNorm.includes(norm);
    });
  };

  const totalUnitsReceived = useMemo(
    () =>
      receivedOrders.reduce(
        (sum, c) =>
          sum +
          c.items.reduce(
            (acc, it) => (isItemOmitted(c, it.nombre) ? acc : acc + Number(it.cantidad || 0)),
            0
          ),
        0
      ),
    [receivedOrders]
  );

  const filteredCompras = useMemo(() => {
    const q = searchCode.trim().toLowerCase();
    return scopedCompras.filter((c) => {
      if (
        filterStatus === 'PENDIENTES' &&
        c.estado !== 'SOLICITADO' &&
        c.estado !== 'APROBADO' &&
        c.estado !== 'EN_REVISION'
      ) {
        return false;
      }
      if (filterStatus === 'RECIBIDOS' && c.estado !== 'REGISTRADA') {
        return false;
      }
      if (!q) return true;
      return (
        c.codigoComprobante.toLowerCase().includes(q) ||
        c.proveedorRazonSocial.toLowerCase().includes(q) ||
        c.proveedorRuc.toLowerCase().includes(q) ||
        c.sucursalDestino.toLowerCase().includes(q)
      );
    });
  }, [scopedCompras, filterStatus, searchCode]);

  const handleOpenArrivalModal = (compra: Compra) => {
    setArrivalCompra(compra);
    setArrivalGuia(compra.numeroGuiaRemision || '');
    setArrivalNota('');
    setArrivalConfirmed(false);
    setArrivalConfirmReject(false);
  };

  const handleSubmitArrival = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!arrivalCompra) return;
    const cleanGuia = arrivalGuia.trim();
    if (cleanGuia.length < 2) {
      onShowToast(
        'Falta Guía de Remisión',
        'Ingresa el N° de Guía de Remisión que trajo el courier o proveedor (campo libre).',
        'warning'
      );
      return;
    }
    if (!arrivalConfirmed) {
      onShowToast(
        'Confirmación requerida',
        'Marca la casilla confirmando la recepción física de las cajas/paquetes.',
        'warning'
      );
      return;
    }
    setIsSubmittingArrival(true);
    try {
      const res = await purchaseService.registrarLlegada(arrivalCompra.id, {
        numeroGuiaRemision: cleanGuia,
        observacionesLlegada: arrivalNota.trim(),
      });
      if (res.success) {
        onShowToast(
          'Llegada Física Registrada',
          res.message || `Orden ${arrivalCompra.codigoComprobante} lista para Revisión de Productos.`,
          'success'
        );
        setArrivalCompra(null);
        if (onRefreshData) onRefreshData();
      } else {
        onShowToast('Error', res.message || 'No se pudo registrar la llegada física.', 'error');
      }
    } catch (err: any) {
      onShowToast('Error', err?.message || 'Fallo al conectar con el servidor.', 'error');
    } finally {
      setIsSubmittingArrival(false);
    }
  };

  const handleOpenVerifyModal = (compra: Compra) => {
    setVerifyingCompra(compra);
    setComprobanteVerificado(true);
    setConfirmReject(false);
    setNumeroGuiaRemision(compra.numeroGuiaRemision || '');
    setNumeroFactura('');
    setObsVerificacion('');

    const initSeries: Record<number, string[]> = {};
    const initInput: Record<number, string> = {};
    const initPrecios: Record<number, string> = {};
    const initConformes: Record<number, boolean> = {};
    compra.items.forEach((it) => {
      initSeries[it.productoId] = [];
      initInput[it.productoId] = '';
      initConformes[it.productoId] = false;
      const prod = productos.find((p) => p.id === it.productoId);
      initPrecios[it.productoId] = prod?.precioVenta ? String(prod.precioVenta) : '';
    });
    setSeriesMap(initSeries);
    setSingleSerieInput(initInput);
    setSerieErrorMap({});
    setPreciosVentaMap(initPrecios);
    setProductosConformesMap(initConformes);
    setShowPartialWarning(false);
    setMotivoIncidenciaParcial('');
  };

  const handleAddSerie = (productoId: number, maxCant: number) => {
    const raw = (singleSerieInput[productoId] || '').trim().toUpperCase();
    if (!raw) return;

    // Soporta pegar varias series separadas por coma o salto de línea
    const tokens = raw
      .split(/[\n,;]+/)
      .map((t) => t.trim().toUpperCase())
      .filter(Boolean);

    const validTokens: string[] = [];
    for (const t of tokens) {
      const check = validateSerialNumber(t);
      if (!check.valid) {
        setSerieErrorMap((prev) => ({
          ...prev,
          [productoId]: `Serie inválida "${t}": ${check.reason}`,
        }));
        onShowToast('Número de serie inválido', `"${t}": ${check.reason}`, 'warning');
        return;
      }
      validTokens.push(t);
    }

    setSerieErrorMap((prev) => ({ ...prev, [productoId]: '' }));
    setSeriesMap((prev) => {
      const current = prev[productoId] || [];
      const next = [...current];
      for (const t of validTokens) {
        if (next.length >= maxCant) break;
        if (!next.includes(t)) {
          next.push(t);
        }
      }
      return { ...prev, [productoId]: next };
    });
    setSingleSerieInput((prev) => ({ ...prev, [productoId]: '' }));
  };

  const handleRemoveSerie = (productoId: number, serie: string) => {
    setSeriesMap((prev) => ({
      ...prev,
      [productoId]: (prev[productoId] || []).filter((s) => s !== serie),
    }));
  };

  const executeApproveReception = async (partialConfirmed: boolean) => {
    if (!verifyingCompra) return;

    const cleanGuia = (numeroGuiaRemision || verifyingCompra.numeroGuiaRemision || '').trim();
    const cleanFactura = numeroFactura.trim();

    if (cleanFactura.length < 2) {
      onShowToast(
        'Falta N° de Factura',
        'Ingresa el N° de Factura del proveedor (campo libre, mínimo 2 caracteres) para aprobar el ingreso al stock.',
        'warning'
      );
      return;
    }

    const conformedItems = verifyingCompra.items.filter((it) => productosConformesMap[it.productoId]);
    const uncheckedItems = verifyingCompra.items.filter((it) => !productosConformesMap[it.productoId]);

    if (conformedItems.length === 0) {
      onShowToast(
        'Ningún producto marcado',
        'Marca al menos un producto como "Producto conforme" para ingresarlo al stock, o usa "No Procede / Rechazar".',
        'warning'
      );
      return;
    }

    const itemRequiereSerie = (it: { productoId: number; requiereSerie?: boolean }) => {
      const prod = productos.find((p) => p.id === it.productoId);
      if (prod && prod.requiereSerie !== undefined) return Boolean(prod.requiereSerie);
      return it.requiereSerie !== false;
    };

    // Validar series únicamente de los productos marcados como conformes que requieren serie
    for (const it of conformedItems) {
      if (!itemRequiereSerie(it)) continue;
      const list = seriesMap[it.productoId] || [];
      if (list.length < it.cantidad) {
        onShowToast(
          'Faltan números de serie',
          `El producto "${it.nombre}" requiere ${it.cantidad} número(s) de serie físicos para ingresar al stock (registrados: ${list.length}).`,
          'warning'
        );
        return;
      }
      for (const sn of list) {
        const check = validateSerialNumber(sn);
        if (!check.valid) {
          onShowToast('Serie inválida', `La serie "${sn}" de "${it.nombre}" no es válida: ${check.reason}`, 'warning');
          return;
        }
      }
    }

    // Si quedaron productos SIN marcar, mostrar advertencia y pedir justificación obligatoria
    if (uncheckedItems.length > 0 && !partialConfirmed) {
      setShowPartialWarning(true);
      return;
    }

    if (uncheckedItems.length > 0 && motivoIncidenciaParcial.trim().length < 3) {
      onShowToast(
        'Justificación requerida',
        'Debes indicar el motivo por el cual no se marcaron los productos faltantes o observados.',
        'warning'
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const primaryDoc = cleanFactura || cleanGuia;
      const res = await purchaseService.recepcionarCompra(verifyingCompra.id, {
        codigoComprobante: primaryDoc,
        tipoDocumentoRecepcion: cleanFactura ? 'FACTURA' : 'GUIA_REMISION',
        numeroDocumentoRecepcion: primaryDoc,
        numeroGuiaRemision: cleanGuia || undefined,
        numeroFactura: cleanFactura || undefined,
        observacionesRecepcion: obsVerificacion.trim(),
        seriesPorProducto: seriesMap,
        preciosVentaPorProducto: Object.fromEntries(
          Object.entries(preciosVentaMap).map(([k, v]) => [k, parseFloat(v) || 0])
        ),
        productosConformesIds: conformedItems.map((it) => it.productoId),
        motivoIncidenciaParcial: uncheckedItems.length > 0 ? motivoIncidenciaParcial.trim() : undefined,
      });

      if (res.success) {
        onShowToast(
          uncheckedItems.length > 0 ? 'Recepción Parcial Aprobada' : 'Pedido Conforme y Sumado al Stock',
          res.message || `Orden ${verifyingCompra.codigoComprobante} verificada. Stock actualizado en ${verifyingCompra.sucursalDestino}.`,
          'success'
        );
        setVerifyingCompra(null);
        setShowPartialWarning(false);
        setMotivoIncidenciaParcial('');
        if (onRefreshData) onRefreshData();
      } else {
        onShowToast('Error al Aprobar Ingreso', res.message || 'No se pudo completar la recepción.', 'error');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleApproveReception = async (e: React.FormEvent) => {
    e.preventDefault();
    await executeApproveReception(false);
  };

  const handleRejectDelivery = () => {
    if (!verifyingCompra) return;
    onAnularCompra(verifyingCompra.id);
    setVerifyingCompra(null);
    setConfirmReject(false);
    if (onRefreshData) onRefreshData();
  };

  const handleQuickLookupSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchCode.trim().toLowerCase();
    if (!q) return;
    const exact = pendingOrders.find((c) => c.codigoComprobante.toLowerCase() === q);
    if (exact && !readOnly) {
      handleOpenVerifyModal(exact);
    } else if (pendingOrders.length === 1 && filteredCompras.length === 1 && !readOnly) {
      handleOpenVerifyModal(filteredCompras[0]);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[#F8F9FF] p-5 md:p-8">
      <div className="mx-auto max-w-7xl space-y-6">
        {/* Header */}
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
              <ClipboardCheck className="h-3.5 w-3.5" />
              ÁREA DE ALMACÉN • CONTROL DE LLEGADAS
            </span>
            <h1 className="mt-1 text-2xl font-black tracking-tight text-[#0B1C30]">
              Recepción y Verificación de Pedidos de Proveedores
            </h1>
            <p className="mt-1 text-xs text-slate-500">
              Coteja el comprobante que trae el proveedor contra la Orden de Compra emitida, verifica físicamente los productos y series, y aprueba para sumar al stock.
            </p>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-5 shadow-xs">
            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
              Pendientes por Verificar en Almacén
            </p>
            <p className="mt-2 text-2xl font-black text-amber-700">{pendingOrders.length}</p>
            <p className="mt-1 text-xs text-amber-700">Órdenes enviadas al proveedor esperando llegada física</p>
          </div>
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-5 shadow-xs">
            <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
              Pedidos Verificados y Aprobados
            </p>
            <p className="mt-2 text-2xl font-black text-emerald-700">{receivedOrders.length}</p>
            <p className="mt-1 text-xs text-emerald-700">Conformados físicamente e ingresados a inventario</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Unidades Sumadas al Stock
            </p>
            <p className="mt-2 text-2xl font-black text-[#00346F]">{totalUnitsReceived} un.</p>
            <p className="mt-1 text-xs text-slate-500">Equipos y productos verificados con número de serie</p>
          </div>
        </div>

        {/* Barra de Cotejo Rápido por Código de Orden + Filtros */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <form onSubmit={handleQuickLookupSubmit} className="relative flex-1 flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={searchCode}
                onChange={(e) => setSearchCode(e.target.value)}
                placeholder="Buscar o escanear comprobante del proveedor (ej: OC-00112, RUC o proveedor)..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs font-medium text-slate-800 outline-none focus:border-[#00346F] focus:bg-white"
              />
            </div>
            {searchCode.trim() && (
              <button
                type="submit"
                className="rounded-xl bg-[#00346F] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#004A99] cursor-pointer shrink-0"
              >
                Cotejar
              </button>
            )}
          </form>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setFilterStatus('PENDIENTES')}
              className={`rounded-xl px-3 py-2 text-xs font-bold transition cursor-pointer ${filterStatus === 'PENDIENTES'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
            >
              ⏳ Pendientes ({pendingOrders.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterStatus('RECIBIDOS')}
              className={`rounded-xl px-3 py-2 text-xs font-bold transition cursor-pointer ${filterStatus === 'RECIBIDOS'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
            >
              ✅ Verificados ({receivedOrders.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterStatus('TODOS')}
              className={`rounded-xl px-3 py-2 text-xs font-bold transition cursor-pointer ${filterStatus === 'TODOS'
                ? 'bg-[#00346F] text-white shadow-xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
            >
              Todos ({scopedCompras.length})
            </button>
          </div>
        </div>

        {/* Tabla de Órdenes para Verificación */}
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3.5">Orden / Comprobante</th>
                  <th className="px-5 py-3.5">Proveedor</th>
                  <th className="px-5 py-3.5">Responsables (Pidió / Recibió)</th>
                  <th className="px-5 py-3.5">Sede Destino</th>
                  <th className="px-5 py-3.5">Productos Esperados</th>
                  <th className="px-5 py-3.5 text-center">Estado en Almacén</th>
                  <th className="px-5 py-3.5 text-right">Verificación</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredCompras.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-slate-400">
                      <Package className="mx-auto h-8 w-8 text-slate-300 mb-2" />
                      <p className="font-bold text-slate-600">No hay pedidos en esta vista</p>
                      <p className="text-[11px] mt-0.5">
                        Cuando el área de Pedidos & Proveedores emita una orden, aparecerá aquí lista para verificación física.
                      </p>
                    </td>
                  </tr>
                ) : (
                  filteredCompras.map((c) => {
                    const isWaitingArrival = c.estado === 'SOLICITADO' || c.estado === 'APROBADO';
                    const isInReview = c.estado === 'EN_REVISION';
                    const isPending = isWaitingArrival || isInReview;
                    const totalUnits = c.items.reduce((s, it) => s + Number(it.cantidad || 0), 0);

                    return (
                      <tr
                        key={c.id}
                        className={`transition-colors ${isInReview
                          ? 'bg-blue-50/35 hover:bg-blue-50/60'
                          : isWaitingArrival
                            ? 'bg-amber-50/25 hover:bg-amber-50/50'
                            : 'hover:bg-slate-50/70'
                          }`}
                      >
                        <td className="px-5 py-3.5">
                          <span className="font-mono text-sm font-black text-[#00346F]">{c.codigoComprobante}</span>
                          <span className="block text-[10px] text-slate-400">{c.fecha}</span>
                        </td>
                        <td className="px-5 py-3.5">
                          <p className="font-bold text-slate-800">{c.proveedorRazonSocial}</p>
                          <p className="text-[10px] font-mono text-slate-500">RUC: {c.proveedorRuc}</p>
                        </td>
                        <td className="px-5 py-3.5">
                          <p className="text-[11px] font-semibold text-slate-800">
                            <span className="font-normal text-slate-400">Pidió:</span> {c.compradorNombre}
                          </p>
                          {c.recepcionadoPor ? (
                            <p className="text-[11px] font-bold text-emerald-700 mt-0.5">
                              <span className="font-normal text-emerald-600">Recibió:</span> {c.recepcionadoPor}
                              {c.fechaRecepcion && (
                                <span className="block text-[9px] font-normal text-slate-400">{c.fechaRecepcion}</span>
                              )}
                            </p>
                          ) : c.estado !== 'ANULADA' ? (
                            <p className="text-[10px] text-amber-600 italic mt-0.5">Recibió: Pendiente</p>
                          ) : null}
                        </td>
                        <td className="px-5 py-3.5">
                          <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#00346F]">
                            <Store className="h-3 w-3" />
                            {c.sucursalDestino}
                          </span>
                        </td>
                        <td className="px-5 py-3.5">
                          <p className="font-bold text-slate-800">
                            {totalUnits} un. ({c.items.length} prod.)
                          </p>
                          <p className="text-[10px] text-slate-500 truncate max-w-[220px]">
                            {c.items.map((it) => `${it.cantidad}x ${it.nombre}`).join(', ')}
                          </p>
                        </td>
                        <td className="px-5 py-3.5 text-center">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold ${c.estado === 'ANULADA'
                              ? 'bg-rose-100 text-rose-700'
                              : isInReview
                                ? 'bg-blue-100 text-[#00346F] border border-blue-300'
                                : isWaitingArrival
                                  ? 'bg-amber-100 text-amber-800 border border-amber-300'
                                  : c.recepcionParcial
                                    ? 'bg-amber-100 text-amber-900 border border-amber-300'
                                    : 'bg-emerald-100 text-emerald-700'
                              }`}
                          >
                            {c.estado === 'ANULADA'
                              ? '❌ Rechazado / Anulado'
                              : isInReview
                                ? '📦 En Revisión Física'
                                : isWaitingArrival
                                  ? '⏳ Pendiente de Llegada'
                                  : c.recepcionParcial
                                    ? '⚠️ Recepción Parcial'
                                    : '✅ Aprobado y en Stock'}
                          </span>
                          {isInReview && c.numeroGuiaRemision && (
                            <p className="text-[9px] text-[#00346F] font-mono font-bold mt-0.5">
                              Guía: {c.numeroGuiaRemision}
                            </p>
                          )}
                          {c.recepcionParcial && c.productosOmitidos && c.productosOmitidos.length > 0 && (
                            <p className="text-[9px] text-rose-700 font-bold mt-0.5 max-w-[170px] mx-auto truncate" title={`No ingresó: ${c.productosOmitidos.join(', ')}`}>
                              No ingresó: {c.productosOmitidos.join(', ')}
                            </p>
                          )}
                          {c.recepcionadoPor && (
                            <p className="text-[9px] text-emerald-700 mt-0.5 font-medium">
                              Verificó: {c.recepcionadoPor.split('-')[0].trim()}
                            </p>
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {isWaitingArrival && !readOnly && (
                              <button
                                type="button"
                                onClick={() => handleOpenArrivalModal(c)}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-[#00346F] px-3 py-1.5 text-[11px] font-bold text-white shadow-xs hover:bg-[#004A99] transition cursor-pointer"
                              >
                                <Package className="h-3.5 w-3.5" />
                                Registrar Llegada
                              </button>
                            )}
                            {isInReview && !readOnly && (
                              <button
                                type="button"
                                onClick={() => handleOpenVerifyModal(c)}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white shadow-xs hover:bg-emerald-700 transition cursor-pointer"
                              >
                                <ClipboardCheck className="h-3.5 w-3.5" />
                                Revisión de Productos
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setDetailCompra(c)}
                              className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-[#EFF4FF] hover:text-[#00346F] cursor-pointer"
                              title="Ver detalle de la Orden de Compra"
                            >
                              <Eye className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* ─── MODAL ETAPA 1: LLEGADA FÍSICA EN PUERTA (GUÍA DE REMISIÓN) ─── */}
      {arrivalCompra && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs animate-in fade-in">
          <div className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between bg-gradient-to-r from-[#00346F] to-[#004A99] p-5 text-white">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15">
                  <Package className="h-5 w-5" />
                </div>
                <div>
                  <span className="text-[10px] font-black uppercase tracking-wider text-blue-200">
                    Etapa 1 • Recepción en Puerta de Almacén
                  </span>
                  <h3 className="text-base font-black">
                    Registrar Llegada de {arrivalCompra.codigoComprobante}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setArrivalCompra(null)}
                className="rounded-lg p-1 text-white/80 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitArrival} className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
              <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-black text-[#00346F] flex items-center gap-1.5 text-xs">
                    <ShieldCheck className="h-4 w-4" />
                    1. Cotejo de Pedido a Proveedor
                  </span>
                  <span className="font-mono font-black text-xs bg-[#00346F] text-white px-2.5 py-0.5 rounded-lg">
                    {arrivalCompra.codigoComprobante}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-slate-700 bg-white p-3 rounded-lg border border-blue-100">
                  <div>
                    <span className="text-slate-400 font-bold uppercase text-[10px] block">Proveedor</span>
                    <strong className="text-slate-900">{arrivalCompra.proveedorRazonSocial}</strong>
                    <span className="block font-mono text-slate-500">RUC: {arrivalCompra.proveedorRuc}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 font-bold uppercase text-[10px] block">Sede Receptora</span>
                    <strong className="text-[#00346F]">{arrivalCompra.sucursalDestino}</strong>
                    <span className="block text-slate-500">
                      {arrivalCompra.items.reduce((s, it) => s + Number(it.cantidad || 0), 0)} un. ({arrivalCompra.items.length} prod.)
                    </span>
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    N° Guía de Remisión * <span className="font-normal text-slate-400">(Campo libre según courier/proveedor)</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={arrivalGuia}
                    onChange={(e) => setArrivalGuia(e.target.value)}
                    placeholder="Ej. T001000491, GR-2026-845, OLVA-9921..."
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 font-mono font-bold text-slate-800 focus:border-[#00346F] outline-none"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Observación de llegada / Estado de cajas <span className="font-normal text-slate-400">(Opcional)</span>
                  </label>
                  <input
                    type="text"
                    value={arrivalNota}
                    onChange={(e) => setArrivalNota(e.target.value)}
                    placeholder="Ej. 2 cajas selladas recibidas por agencia..."
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-800 focus:border-[#00346F] outline-none"
                  />
                </div>

                <label className="flex items-start gap-2.5 rounded-xl bg-blue-50/70 p-3 border border-blue-200 cursor-pointer hover:bg-blue-50">
                  <input
                    type="checkbox"
                    checked={arrivalConfirmed}
                    onChange={(e) => setArrivalConfirmed(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded text-[#00346F] focus:ring-0"
                  />
                  <span className="font-bold text-slate-800 leading-snug">
                    Confirmo que se recibió físicamente la caja/paquete de la Orden{' '}
                    <span className="font-mono text-[#00346F]">{arrivalCompra.codigoComprobante}</span> el día{' '}
                    <span className="text-[#00346F]">
                      {new Date().toLocaleDateString('es-PE', { timeZone: 'America/Lima' })}
                    </span>.
                  </span>
                </label>
              </div>

              {arrivalConfirmReject && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 space-y-2">
                  <p className="font-bold text-rose-800 text-[11px]">
                    ¿Rechazar y anular la orden {arrivalCompra.codigoComprobante}? No se ingresará al almacén.
                  </p>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setArrivalConfirmReject(false)}
                      className="rounded-lg bg-white border border-slate-300 px-3 py-1 text-[11px] font-bold text-slate-600 cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onAnularCompra(arrivalCompra.id);
                        setArrivalCompra(null);
                        setArrivalConfirmReject(false);
                        if (onRefreshData) onRefreshData();
                      }}
                      className="rounded-lg bg-rose-600 px-3 py-1 text-[11px] font-black text-white hover:bg-rose-700 cursor-pointer"
                    >
                      Sí, Rechazar Entrega
                    </button>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setArrivalConfirmReject(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 cursor-pointer"
                >
                  <XCircle className="h-4 w-4" />
                  No Procede
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setArrivalCompra(null)}
                    className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmittingArrival || !arrivalConfirmed || arrivalGuia.trim().length < 2}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#00346F] px-4 py-2 text-xs font-black text-white shadow-md hover:bg-[#004A99] disabled:opacity-50 cursor-pointer"
                  >
                    {isSubmittingArrival ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Guardando...
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="h-4 w-4" />
                        Confirmar Llegada Física
                      </>
                    )}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── MODAL ETAPA 2: REVISIÓN DE PRODUCTOS, FACTURA Y SERIES ─── */}
      {verifyingCompra && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs animate-in fade-in">
          <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            {/* Header */}
            <div className="flex items-center justify-between bg-gradient-to-r from-emerald-700 to-teal-700 p-5 text-white">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15">
                  <ClipboardCheck className="h-5 w-5" />
                </div>
                <div>
                  <span className="text-[10px] font-black uppercase tracking-wider text-emerald-200">
                    Etapa 2 • Revisión Física de Productos y Factura
                  </span>
                  <h3 className="text-base font-black">
                    Revisar Orden {verifyingCompra.codigoComprobante} y Sumar al Stock
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setVerifyingCompra(null)}
                className="rounded-lg p-1 text-white/80 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleApproveReception} className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
              {/* Resumen de llegada física registrada en Etapa 1 */}
              <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-black text-[#00346F] flex items-center gap-1.5 text-xs">
                    <ShieldCheck className="h-4 w-4" />
                    Llegada Física Registrada (Etapa 1)
                  </span>
                  <span className="font-mono font-black text-xs bg-[#00346F] text-white px-2.5 py-0.5 rounded-lg">
                    {verifyingCompra.codigoComprobante}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] text-slate-700 bg-white p-2.5 rounded-lg border border-blue-100">
                  <div>
                    <span className="text-slate-400 font-bold uppercase text-[9px] block">Proveedor</span>
                    <strong className="text-slate-900">{verifyingCompra.proveedorRazonSocial}</strong>
                  </div>
                  <div>
                    <span className="text-slate-400 font-bold uppercase text-[9px] block">Guía de Remisión</span>
                    <strong className="font-mono text-[#00346F]">
                      {verifyingCompra.numeroGuiaRemision || numeroGuiaRemision || '—'}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-400 font-bold uppercase text-[9px] block">Sede / Total</span>
                    <strong className="text-slate-800">{verifyingCompra.sucursalDestino}</strong>
                    <span className="block text-[10px] text-slate-500">S/ {verifyingCompra.total.toFixed(2)}</span>
                  </div>
                </div>
              </div>

              {/* Factura del Proveedor (campo libre) + Nota */}
              <div className="space-y-2">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      N° Factura del Proveedor * <span className="font-normal text-slate-400">(Campo libre)</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={numeroFactura}
                      onChange={(e) => setNumeroFactura(e.target.value)}
                      placeholder="Ej. FACT_59222662182, F001-002849..."
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono font-bold text-slate-800 focus:border-emerald-600 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Conformidad / Nota de Revisión</label>
                    <input
                      type="text"
                      value={obsVerificacion}
                      onChange={(e) => setObsVerificacion(e.target.value)}
                      placeholder="Empaques y unidades conformes..."
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-800 focus:border-emerald-600 outline-none"
                    />
                  </div>
                </div>
                <p className="text-[10px] text-slate-500">
                  Verifica las unidades recibidas contra la factura del proveedor y registra las series en los productos que aplique.
                </p>
              </div>

              {/* Paso 3: Verificación de Productos y Números de Serie */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-black text-slate-800 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                    <Barcode className="h-4 w-4 text-emerald-700" />
                    2. Verificar Productos Conformes y Registrar Números de Serie
                  </p>
                  <span className="rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-[10px] font-bold text-slate-700">
                    Conformes: {verifyingCompra.items.filter((i) => productosConformesMap[i.productoId]).length} / {verifyingCompra.items.length}
                  </span>
                </div>

                {verifyingCompra.items.map((it) => {
                  const isConforme = Boolean(productosConformesMap[it.productoId]);
                  const prodInfo = productos.find((p) => p.id === it.productoId);
                  const reqSerie =
                    prodInfo && prodInfo.requiereSerie !== undefined
                      ? Boolean(prodInfo.requiereSerie)
                      : it.requiereSerie !== false;
                  const list = seriesMap[it.productoId] || [];
                  const complete = isConforme && (!reqSerie || list.length >= it.cantidad);
                  return (
                    <div
                      key={it.productoId}
                      className={`rounded-xl border p-4 space-y-3 transition-colors ${complete
                        ? 'border-emerald-300 bg-emerald-50/40'
                        : isConforme
                          ? 'border-blue-300 bg-blue-50/20'
                          : 'border-slate-200 bg-slate-50/80'
                        }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2.5">
                          <label className="mt-0.5 inline-flex items-center cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={isConforme}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                setProductosConformesMap((prev) => ({
                                  ...prev,
                                  [it.productoId]: checked,
                                }));
                                setShowPartialWarning(false);
                              }}
                              className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                            />
                          </label>
                          <div>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-mono text-[10px] text-slate-500 bg-slate-200 px-1.5 py-0.5 rounded">
                                {it.codigo || 'PROD'}
                              </span>
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${isConforme
                                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                  : 'bg-slate-200/80 text-slate-600'
                                  }`}
                              >
                                {isConforme ? '✓ Producto conforme' : 'Pendiente de marcar'}
                              </span>
                            </div>
                            <p className="font-black text-slate-900 text-sm mt-0.5">{it.nombre}</p>
                            <p className="text-[11px] text-slate-500">
                              Costo pactado: <strong>S/ {Number(it.precioCostoUnitario || 0).toFixed(2)}</strong> c/u
                            </p>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="rounded-lg bg-[#00346F] px-2.5 py-1 text-xs font-black text-white">
                            +{it.cantidad} un.
                          </span>
                          {isConforme && (
                            <p
                              className={`text-[10px] font-bold mt-1 ${complete ? 'text-emerald-700' : 'text-amber-700'
                                }`}
                            >
                              {reqSerie ? `Series: ${list.length} / ${it.cantidad}` : '✓ Por cantidad (Sin S/N)'}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Bloque de números de serie: solo para productos con requiereSerie=true */}
                      {!isConforme ? (
                        <div className="rounded-lg border border-dashed border-slate-300 bg-white/70 px-3 py-2 text-[11px] text-slate-500 italic">
                          {reqSerie ? (
                            <>
                              Marca la casilla <strong>Producto conforme</strong> cuando verifiques físicamente este ítem para registrar sus números de serie.
                            </>
                          ) : (
                            <>
                              Marca la casilla <strong>Producto conforme</strong> cuando verifiques físicamente las {it.cantidad} unidades recibidas.
                            </>
                          )}
                        </div>
                      ) : !reqSerie ? (
                        <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-[11px] text-emerald-800 font-semibold">
                          📦 Control por cantidad (+{it.cantidad} un.) — Este producto no requiere número de serie individual.
                        </div>
                      ) : (
                        <>
                          {!complete && (
                            <div className="space-y-1.5">
                              <div className="flex items-center gap-2">
                                <input
                                  type="text"
                                  value={singleSerieInput[it.productoId] || ''}
                                  onChange={(e) => {
                                    setSingleSerieInput((prev) => ({
                                      ...prev,
                                      [it.productoId]: e.target.value,
                                    }));
                                    if (serieErrorMap[it.productoId]) {
                                      setSerieErrorMap((prev) => ({ ...prev, [it.productoId]: '' }));
                                    }
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      handleAddSerie(it.productoId, it.cantidad);
                                    }
                                  }}
                                  placeholder="N° de serie real (mín. 6 caracteres, ej: M9N0KD12F304828)..."
                                  className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs uppercase outline-none focus:border-emerald-600"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleAddSerie(it.productoId, it.cantidad)}
                                  className="inline-flex items-center gap-1 rounded-lg bg-[#00346F] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#004A99] cursor-pointer"
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                  Agregar
                                </button>
                              </div>
                              {serieErrorMap[it.productoId] && (
                                <p className="text-[11px] font-bold text-rose-600">
                                  {serieErrorMap[it.productoId]}
                                </p>
                              )}
                            </div>
                          )}

                          {list.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {list.map((sn) => (
                                <span
                                  key={sn}
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-white border border-emerald-300 px-2.5 py-1 font-mono text-[11px] font-bold text-emerald-900"
                                >
                                  {sn}
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveSerie(it.productoId, sn)}
                                    className="text-slate-400 hover:text-rose-600 cursor-pointer"
                                  >
                                    <X className="h-3 w-3" />
                                  </button>
                                </span>
                              ))}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Advertencia de Recepción Parcial (cuando faltan productos sin marcar) */}
              {showPartialWarning && (() => {
                const unchecked = verifyingCompra.items.filter((it) => !productosConformesMap[it.productoId]);
                const checked = verifyingCompra.items.filter((it) => productosConformesMap[it.productoId]);
                if (unchecked.length === 0) return null;
                return (
                  <div className="rounded-xl border-2 border-amber-400 bg-amber-50 p-4 space-y-3">
                    <div className="flex items-start gap-2.5 text-amber-950">
                      <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <p className="font-black text-xs">
                          Advertencia: No se marcaron todos los productos como conformes
                        </p>
                        <p className="text-[11px] text-amber-900 leading-relaxed">
                          Los siguientes productos <strong>NO se marcaron</strong> y <strong>NO se sumarán al stock</strong>:
                        </p>
                        <ul className="list-disc pl-4 text-[11px] font-bold text-rose-800 space-y-0.5">
                          {unchecked.map((it) => (
                            <li key={it.productoId}>
                              {it.nombre} ({it.cantidad} un.)
                            </li>
                          ))}
                        </ul>
                        <p className="text-[11px] text-emerald-800 font-semibold pt-1">
                          Solo se sumarán al stock: {checked.map((it) => `${it.nombre} (+${it.cantidad} un.)`).join(', ')}.
                        </p>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-amber-950 mb-1">
                        Justifica el motivo de los productos no recibidos / dañados *
                      </label>
                      <textarea
                        rows={2}
                        value={motivoIncidenciaParcial}
                        onChange={(e) => setMotivoIncidenciaParcial(e.target.value)}
                        placeholder="Ej: La laptop llegó con la pantalla rota / el proveedor no envió este ítem..."
                        className="w-full rounded-xl border border-amber-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-amber-600 outline-none"
                      />
                    </div>

                    <div className="flex flex-wrap justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowPartialWarning(false)}
                        className="rounded-lg bg-white border border-slate-300 px-3 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        Volver a revisar
                      </button>
                      <button
                        type="button"
                        disabled={isSubmitting}
                        onClick={() => executeApproveReception(true)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 px-3.5 py-1.5 text-[11px] font-black text-white shadow-xs disabled:opacity-50 cursor-pointer"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Aceptar y Sumar solo lo recibido
                      </button>
                    </div>
                  </div>
                );
              })()}

              {/* Confirmación de rechazo si no procede */}
              {confirmReject && (
                <div className="rounded-xl border-2 border-rose-300 bg-rose-50 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-start gap-2 text-rose-900">
                    <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                    <span className="text-[11px] font-bold">
                      ¿Confirmar que esta entrega NO procede? La orden será rechazada y NO se sumará nada al stock.
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setConfirmReject(false)}
                      className="rounded-lg bg-white border border-slate-300 px-2.5 py-1 text-[11px] font-bold text-slate-700 cursor-pointer"
                    >
                      Volver
                    </button>
                    <button
                      type="button"
                      onClick={handleRejectDelivery}
                      className="rounded-lg bg-rose-600 px-3 py-1 text-[11px] font-black text-white hover:bg-rose-700 cursor-pointer"
                    >
                      Sí, Rechazar Entrega
                    </button>
                  </div>
                </div>
              )}

              {/* Footer Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setConfirmReject(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-700 hover:bg-rose-100 cursor-pointer"
                >
                  <XCircle className="h-4 w-4" />
                  No Procede / Rechazar
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setVerifyingCompra(null)}
                    className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting || numeroFactura.trim().length < 2}
                    className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-black text-white shadow-md hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Sumando al Stock...
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="h-4 w-4" />
                        Pedido Conforme y Sumar al Stock
                      </>
                    )}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── MODAL DETALLE RÁPIDO DE ORDEN DE COMPRA ─── */}
      {detailCompra && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="relative w-full max-w-xl rounded-2xl bg-white p-6 shadow-2xl space-y-4 text-xs">
            <button
              type="button"
              onClick={() => setDetailCompra(null)}
              className="absolute right-4 top-4 rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
            <div>
              <span className="rounded bg-[#00346F] px-2 py-0.5 text-[10px] font-black text-white">
                ORDEN DE COMPRA
              </span>
              <h3 className="mt-1.5 text-xl font-black text-[#0B1C30]">{detailCompra.codigoComprobante}</h3>
              <p className="text-slate-500">
                Proveedor: <strong>{detailCompra.proveedorRazonSocial}</strong> (RUC: {detailCompra.proveedorRuc})
              </p>
              <p className="text-slate-500">Sede destino: <strong>{detailCompra.sucursalDestino}</strong></p>
              <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-xl bg-slate-50 border border-slate-200 p-3 text-[11px]">
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Pedido emitido por</span>
                  <strong className="text-slate-800">{detailCompra.compradorNombre}</strong>
                  <span className="block text-[10px] text-slate-400">{detailCompra.fecha}</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Verificado / Recibido en Almacén</span>
                  {detailCompra.recepcionadoPor ? (
                    <>
                      <strong className="text-emerald-700">{detailCompra.recepcionadoPor}</strong>
                      {detailCompra.fechaRecepcion && (
                        <span className="block text-[10px] text-slate-400">{detailCompra.fechaRecepcion}</span>
                      )}
                    </>
                  ) : (
                    <span className="text-amber-700 italic">Pendiente de recepción</span>
                  )}
                </div>
                {detailCompra.docFisicoRecepcion && (
                  <div className="sm:col-span-2 pt-1 border-t border-slate-200 text-emerald-800 font-bold">
                    {detailCompra.docFisicoRecepcion}
                  </div>
                )}
              </div>
            </div>
            {detailCompra.recepcionParcial && (
              <div className="rounded-xl border-2 border-amber-300 bg-amber-50 p-3.5 space-y-1.5 text-[11px]">
                <div className="flex items-center gap-1.5 font-black text-amber-950">
                  <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                  <span>Incidencia: Recepción Parcial en Almacén</span>
                </div>
                {detailCompra.productosOmitidos && detailCompra.productosOmitidos.length > 0 && (
                  <p className="text-rose-800 font-bold">
                    No ingresó al stock: <span className="underline">{detailCompra.productosOmitidos.join(', ')}</span>
                  </p>
                )}
                {detailCompra.motivoIncidenciaParcial && (
                  <p className="text-amber-950 bg-white/80 rounded-lg border border-amber-200 px-2.5 py-1.5">
                    <strong>Motivo registrado:</strong> {detailCompra.motivoIncidenciaParcial}
                  </p>
                )}
              </div>
            )}

            <div className="overflow-hidden rounded-xl border border-slate-200">
              <table className="w-full text-left">
                <thead className="bg-slate-100 text-[10px] font-bold uppercase text-slate-600">
                  <tr>
                    <th className="px-3 py-2">Producto</th>
                    <th className="px-3 py-2 text-center">Cant.</th>
                    <th className="px-3 py-2 text-center">Estado Almacén</th>
                    <th className="px-3 py-2 text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {detailCompra.items.map((it, i) => {
                    const omitted = isItemOmitted(detailCompra, it.nombre);
                    return (
                      <tr key={i} className={omitted ? 'bg-rose-50/50' : ''}>
                        <td className={`px-3 py-2 font-semibold ${omitted ? 'text-rose-800 line-through' : 'text-slate-800'}`}>
                          {it.nombre}
                        </td>
                        <td className="px-3 py-2 text-center font-bold">{it.cantidad}</td>
                        <td className="px-3 py-2 text-center">
                          {detailCompra.estado === 'REGISTRADA' ? (
                            omitted ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 text-rose-700 border border-rose-200 px-2 py-0.5 text-[10px] font-bold">
                                ✕ No ingresó
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 text-emerald-700 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold">
                                ✓ Ingresado
                              </span>
                            )
                          ) : (
                            <span className="text-[10px] text-slate-400 italic">Pendiente</span>
                          )}
                        </td>
                        <td className={`px-3 py-2 text-right font-mono font-bold ${omitted ? 'text-rose-400 line-through' : 'text-[#00346F]'}`}>
                          S/ {Number(it.subtotal).toFixed(2)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setDetailCompra(null)}
                className="rounded-xl bg-slate-100 px-4 py-2 font-bold text-slate-700 hover:bg-slate-200 cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

