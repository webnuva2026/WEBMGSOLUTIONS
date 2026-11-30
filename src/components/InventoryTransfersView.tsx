import React, { useState, useEffect } from 'react';
import {
  ArrowRightLeft,
  CheckCircle2,
  Clock3,
  Package,
  Plus,
  Truck,
  XCircle,
  RotateCcw,
  Search,
  Filter,
  Layers,
  Store,
  Info,
  Laptop,
  Check,
  Send,
  Building2,
  RefreshCw,
} from 'lucide-react';
import { MovimientoInventario, Producto, Sucursal, UserRole, EstadoMovimientoInventario, TransferPrefill } from '../types';
import { transferService, SerieDisponible } from '../services/transfer.service';

interface InventoryTransfersViewProps {
  productos: Producto[];
  sucursales: Sucursal[];
  movimientos: MovimientoInventario[];
  onSaveMovimiento: (data: any) => Promise<boolean | void> | void;
  onUpdateMovimiento: (movimientoId: number, nuevoEstado: EstadoMovimientoInventario, series?: string[]) => Promise<boolean | void> | void;
  onShowToast: (title: string, message?: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
  currentUserName: string;
  currentUserRole: UserRole;
  currentUserSucursalId?: number | null;
  currentUserSucursalNombre?: string | null;
  onRefreshMovimientos?: () => void;
  prefillRequest?: TransferPrefill | null;
  onClearPrefill?: () => void;
}

const STATUS_CONFIG: Record<EstadoMovimientoInventario, { label: string; bg: string; text: string; icon: any }> = {
  SOLICITADO: { label: 'Solicitado', bg: 'bg-amber-50 border-amber-200', text: 'text-amber-700', icon: Clock3 },
  APROBADO: { label: 'Aprobado', bg: 'bg-blue-50 border-blue-200', text: 'text-blue-700', icon: CheckCircle2 },
  EN_TRANSITO: { label: 'En tránsito', bg: 'bg-purple-50 border-purple-200', text: 'text-purple-700', icon: Truck },
  RECIBIDO: { label: 'Recibido', bg: 'bg-emerald-50 border-emerald-200', text: 'text-emerald-700', icon: CheckCircle2 },
  DEVUELTO: { label: 'Devuelto a origen', bg: 'bg-teal-50 border-teal-200', text: 'text-teal-700', icon: RotateCcw },
  CANCELADO: { label: 'Cancelado', bg: 'bg-rose-50 border-rose-200', text: 'text-rose-700', icon: XCircle },
};

export const InventoryTransfersView: React.FC<InventoryTransfersViewProps> = ({
  productos,
  sucursales,
  movimientos,
  onSaveMovimiento,
  onUpdateMovimiento,
  onShowToast,
  currentUserName,
  currentUserRole,
  currentUserSucursalId = null,
  currentUserSucursalNombre = null,
  onRefreshMovimientos,
  prefillRequest = null,
  onClearPrefill,
}) => {
  const activeBranches = sucursales.filter((b) => b.estado === 'ACTIVO');

  // Estados de filtros y búsqueda
  const [filterTab, setFilterTab] = useState<'TODOS' | 'PENDIENTES' | 'EN_TRANSITO' | 'COMPLETADOS'>('TODOS');
  const [searchTerm, setSearchTerm] = useState('');

  // Estados del modal de creación (todos los envíos entre sedes son traslados definitivos)
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedProductoId, setSelectedProductoId] = useState<number>(productos[0]?.id || 0);
  const [sedeOrigenId, setSedeOrigenId] = useState<number>(activeBranches[0]?.id || 1);
  const [sedeDestinoId, setSedeDestinoId] = useState<number>(
    currentUserSucursalId && activeBranches.some((b) => b.id === currentUserSucursalId && b.id !== (activeBranches[0]?.id || 1))
      ? currentUserSucursalId
      : activeBranches[1]?.id || (activeBranches[0]?.id ? activeBranches[0]?.id + 1 : 2)
  );
  const [cantidad, setCantidad] = useState<number>(1);
  const [motivoObservaciones, setMotivoObservaciones] = useState<string>('');

  // Modal de Despacho: Sede Origen selecciona los números de serie físicos a enviar
  const [dispatchingMov, setDispatchingMov] = useState<MovimientoInventario | null>(null);
  const [dispatchSeriesDisponibles, setDispatchSeriesDisponibles] = useState<SerieDisponible[]>([]);
  const [dispatchSeriesSeleccionadas, setDispatchSeriesSeleccionadas] = useState<string[]>([]);
  const [loadingDispatchSeries, setLoadingDispatchSeries] = useState(false);
  const [actionInProgress, setActionInProgress] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const normalizedRole = String(currentUserRole || '').toUpperCase();
  const isSuperAdmin = normalizedRole === 'SUPERADMIN';
  const isGlobalAdmin = normalizedRole === 'SUPERADMIN' || normalizedRole === 'ADMIN';
  const isAdminOrAlmacenGlobalRole = [
    'SUPERADMIN',
    'ADMIN',
    'ADMINISTRADOR',
    'ALMACEN',
    'ALMACEN_Y_LOGISTICA',
  ].includes(normalizedRole);

  const normalizeBranch = (val?: string | null) =>
    (val || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toLowerCase();

  const matchesUserBranch = (movSedeId?: number, movSedeNombre?: string): boolean => {
    if (currentUserSucursalId && movSedeId && Number(currentUserSucursalId) === Number(movSedeId)) {
      return true;
    }
    if (currentUserSucursalNombre && movSedeNombre) {
      return normalizeBranch(currentUserSucursalNombre) === normalizeBranch(movSedeNombre);
    }
    return false;
  };

  const hasAssignedBranch = Boolean(currentUserSucursalId || currentUserSucursalNombre);

  // Control por sede: cada sucursal solo visualiza movimientos donde es origen o destino
  const scopedMovimientos =
    !isGlobalAdmin && hasAssignedBranch
      ? movimientos.filter(
          (m) =>
            matchesUserBranch(m.sedeOrigenId, m.sedeOrigen) ||
            matchesUserBranch(m.sedeDestinoId, m.sedeDestino)
        )
      : movimientos;

  const canActOrigin = (m: MovimientoInventario) =>
    isSuperAdmin ||
    (!hasAssignedBranch && isAdminOrAlmacenGlobalRole) ||
    matchesUserBranch(m.sedeOrigenId, m.sedeOrigen);

  const canActDestino = (m: MovimientoInventario) =>
    isSuperAdmin ||
    (!hasAssignedBranch && isAdminOrAlmacenGlobalRole) ||
    matchesUserBranch(m.sedeDestinoId, m.sedeDestino);

  const canActReturn = (m: MovimientoInventario) => canActOrigin(m) || canActDestino(m);

  // Actualizar automáticamente movimientos cada 15s mientras está abierto el panel
  useEffect(() => {
    if (!onRefreshMovimientos) return;
    const interval = setInterval(() => {
      onRefreshMovimientos();
    }, 15000);
    return () => clearInterval(interval);
  }, [onRefreshMovimientos]);

  // Prellenar modal cuando se solicita traslado directo desde el POS
  useEffect(() => {
    if (!prefillRequest) return;
    setSelectedProductoId(prefillRequest.productoId);
    setSedeOrigenId(prefillRequest.sedeOrigenId);
    setSedeDestinoId(prefillRequest.sedeDestinoId);
    setCantidad(prefillRequest.cantidad || 1);
    setMotivoObservaciones(prefillRequest.motivo || 'Traslado solicitado desde Punto de Venta (POS)');
    setIsModalOpen(true);
    onClearPrefill?.();
  }, [prefillRequest]);

  // Obtener producto seleccionado
  const selectedProd = productos.find((p) => p.id === selectedProductoId);

  // Obtener stock del producto en la sede origen elegida
  const getBranchStock = (prod: Producto | undefined, branchId: number): number => {
    if (!prod) return 0;
    if (prod.stockPorSedeId && branchId in prod.stockPorSedeId) {
      return Number(prod.stockPorSedeId[branchId]) || 0;
    }
    const branchObj = sucursales.find((s) => s.id === branchId);
    const branchName = branchObj ? branchObj.nombre : '';
    const stockMap = prod.stockPorSede || {};
    return Number(stockMap[branchName] ?? 0);
  };

  const stockDisponibleEnOrigen = getBranchStock(selectedProd, sedeOrigenId);

  // Enviar solicitud (sin selección de series: la sede origen las asignará al despachar)
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!selectedProd) {
      onShowToast('Seleccione un producto', 'Debe seleccionar un producto válido.', 'warning');
      return;
    }

    if (sedeOrigenId === sedeDestinoId) {
      onShowToast('Sedes inválidas', 'La sede de origen debe ser diferente a la sede de destino.', 'warning');
      return;
    }

    if (cantidad < 1) {
      onShowToast('Cantidad inválida', 'La cantidad debe ser mayor a 0.', 'warning');
      return;
    }

    if (cantidad > stockDisponibleEnOrigen) {
      onShowToast('Stock insuficiente', `La sede origen solo cuenta con ${stockDisponibleEnOrigen} unidad(es) de este producto.`, 'error');
      return;
    }

    const payload = {
      tipo: 'TRASLADO' as const,
      productoId: selectedProd.id,
      sedeOrigenId,
      sedeDestinoId,
      cantidad,
      solicitadoPor: currentUserName,
      motivo: motivoObservaciones.trim() || 'Traslado definitivo entre sedes',
    };

    await onSaveMovimiento(payload);
    setIsModalOpen(false);
    // Resetear formulario
    setMotivoObservaciones('');
    setCantidad(1);
  };

  // Cambio de estado simple (Aprobar, Rechazar, Recibir en Destino)
  const handleCambiarEstado = async (
    movimientoId: number,
    nuevoEstado: EstadoMovimientoInventario,
    series?: string[]
  ) => {
    setActionInProgress(movimientoId);
    const result = await onUpdateMovimiento(movimientoId, nuevoEstado, series);
    setActionInProgress(null);
    return result;
  };

  // Abrir flujo de Despacho desde Sede Origen: verifica si hay series físicas por asignar
  const handleOpenDispatch = async (mov: MovimientoInventario) => {
    setDispatchingMov(mov);
    setDispatchSeriesSeleccionadas(mov.series && mov.series.length > 0 ? [...mov.series] : []);
    setDispatchSeriesDisponibles([]);
    setLoadingDispatchSeries(true);

    try {
      const res = await transferService.getSeriesDisponibles(mov.productoId, mov.sedeOrigenId);
      setLoadingDispatchSeries(false);
      if (res.success && res.series && res.series.length > 0) {
        setDispatchSeriesDisponibles(res.series);
      } else {
        // Si el producto no tiene series físicas registradas y no requiere serie, despachar directo
        const prod = productos.find((p) => p.id === mov.productoId);
        if (!prod?.requiereSerie) {
          setDispatchingMov(null);
          await handleCambiarEstado(mov.id, 'EN_TRANSITO');
        }
      }
    } catch {
      setLoadingDispatchSeries(false);
    }
  };

  const toggleDispatchSerie = (sn: string) => {
    if (!dispatchingMov) return;
    setDispatchSeriesSeleccionadas((prev) => {
      if (prev.includes(sn)) {
        return prev.filter((s) => s !== sn);
      }
      if (prev.length >= dispatchingMov.cantidad) {
        onShowToast(
          'Límite alcanzado',
          `Solo debes seleccionar ${dispatchingMov.cantidad} número(s) de serie para este traslado.`,
          'info'
        );
        return prev;
      }
      return [...prev, sn];
    });
  };

  const handleConfirmDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dispatchingMov) return;

    if (dispatchSeriesDisponibles.length > 0 && dispatchSeriesSeleccionadas.length !== dispatchingMov.cantidad) {
      onShowToast(
        'Series incompletas',
        `Debes seleccionar exactamente ${dispatchingMov.cantidad} número(s) de serie físicos para despachar. (Seleccionadas: ${dispatchSeriesSeleccionadas.length}).`,
        'warning'
      );
      return;
    }

    const ok = await handleCambiarEstado(
      dispatchingMov.id,
      'EN_TRANSITO',
      dispatchSeriesSeleccionadas.length > 0 ? dispatchSeriesSeleccionadas : undefined
    );
    if (ok !== false) {
      setDispatchingMov(null);
      setDispatchSeriesDisponibles([]);
      setDispatchSeriesSeleccionadas([]);
    }
  };

  // Filtrado de movimientos (ya acotados a la sede cuando corresponde)
  const filteredMovimientos = scopedMovimientos.filter((m) => {
    // Filtro por tab
    if (filterTab === 'PENDIENTES' && !['SOLICITADO', 'APROBADO'].includes(m.estado)) return false;
    if (filterTab === 'EN_TRANSITO' && m.estado !== 'EN_TRANSITO') return false;
    if (filterTab === 'COMPLETADOS' && m.estado !== 'RECIBIDO') return false;

    // Filtro por búsqueda
    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase();
      const matchCod = m.codigo?.toLowerCase().includes(term);
      const matchProd = m.productoNombre?.toLowerCase().includes(term);
      const matchOrig = m.sedeOrigen?.toLowerCase().includes(term);
      const matchDest = m.sedeDestino?.toLowerCase().includes(term);
      const matchSol = m.solicitadoPor?.toLowerCase().includes(term);
      const matchSeries = m.series?.some((s) => s.toLowerCase().includes(term));
      return matchCod || matchProd || matchOrig || matchDest || matchSol || matchSeries;
    }

    return true;
  });

  // Métricas
  const totalPendientesAprobacion = scopedMovimientos.filter((m) => m.estado === 'SOLICITADO').length;
  const totalPorDespachar = scopedMovimientos.filter((m) => m.estado === 'APROBADO').length;
  const totalEnTransito = scopedMovimientos.filter((m) => m.estado === 'EN_TRANSITO').length;
  const totalCompletados = scopedMovimientos.filter((m) => m.estado === 'RECIBIDO').length;

  const pendingMyOriginActions = scopedMovimientos.filter(
    (m) => (m.estado === 'SOLICITADO' || m.estado === 'APROBADO') && canActOrigin(m)
  ).length;
  const pendingMyDestActions = scopedMovimientos.filter(
    (m) => m.estado === 'EN_TRANSITO' && canActDestino(m)
  ).length;
  const totalMyPendingActions = pendingMyOriginActions + pendingMyDestActions;

  return (
    <div className="flex-1 overflow-y-auto bg-[#F8F9FF] p-6 md:p-8">
      <div className="mx-auto w-full max-w-7xl space-y-6">
        {/* Cabecera Principal */}
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-100 px-2.5 py-0.5 text-[11px] font-bold tracking-wide text-[#00346F]">
                <ArrowRightLeft className="h-3 w-3" /> LOGÍSTICA MULTI-SEDE
              </span>
            </div>
            <h1 className="mt-1 text-2xl font-black tracking-tight text-[#0B1C30]">
              Traslados de Inventario entre Sedes
            </h1>
            <p className="mt-1 text-xs text-slate-500">
              Transferencia definitiva de productos y equipos entre sucursales. Al confirmarse la recepción, el stock pasa automáticamente al almacén destino.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {onRefreshMovimientos && (
              <button
                type="button"
                onClick={() => {
                  setRefreshing(true);
                  onRefreshMovimientos();
                  setTimeout(() => setRefreshing(false), 600);
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 shadow-xs transition-all hover:bg-slate-50 active:scale-95"
                title="Actualizar solicitudes entre sedes"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin text-[#00346F]' : ''}`} />
                Actualizar
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                if (productos.length > 0 && !selectedProductoId) {
                  setSelectedProductoId(productos[0].id);
                }
                setIsModalOpen(true);
              }}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#00346F] px-5 py-2.5 text-xs font-bold text-white shadow-md shadow-blue-900/10 transition-all hover:bg-[#002652] active:scale-95"
            >
              <Plus className="h-4 w-4" />
              Nuevo Traslado entre Sedes
            </button>
          </div>
        </div>

        {/* Banner de Acciones Pendientes para la Sede del Usuario */}
        {totalMyPendingActions > 0 && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-xs text-amber-900 shadow-xs">
            <div className="flex items-start sm:items-center gap-2.5">
              <Info className="h-4 w-4 text-amber-600 shrink-0 mt-0.5 sm:mt-0" />
              <div>
                <span className="font-extrabold">
                  Tienes {totalMyPendingActions} movimiento(s) pendiente(s) de tu sede
                  {currentUserSucursalNombre ? ` (${currentUserSucursalNombre})` : ''}:
                </span>{' '}
                <span>
                  {pendingMyOriginActions > 0 &&
                    `${pendingMyOriginActions} por aprobar/despachar (en Acciones: Aprobar → Despachar). `}
                  {pendingMyDestActions > 0 &&
                    `${pendingMyDestActions} en camino para confirmar con "Recibir en Destino".`}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setFilterTab('PENDIENTES')}
              className="shrink-0 rounded-lg bg-amber-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-amber-700 transition-colors self-start sm:self-auto"
            >
              Ver Pendientes
            </button>
          </div>
        )}

        {/* Tarjetas de Métricas Operativas */}
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Por Aprobar</span>
              <div className="rounded-lg bg-amber-50 p-2 text-amber-600">
                <Clock3 className="h-4 w-4" />
              </div>
            </div>
            <div className="mt-2 text-2xl font-black text-amber-700">{totalPendientesAprobacion}</div>
            <p className="text-[10px] text-slate-400 mt-0.5">Solicitudes esperando aprobación</p>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Por Despachar</span>
              <div className="rounded-lg bg-blue-50 p-2 text-blue-600">
                <Package className="h-4 w-4" />
              </div>
            </div>
            <div className="mt-2 text-2xl font-black text-blue-700">{totalPorDespachar}</div>
            <p className="text-[10px] text-slate-400 mt-0.5">Aprobados para asignar series y enviar</p>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">En Tránsito</span>
              <div className="rounded-lg bg-purple-50 p-2 text-purple-600">
                <Truck className="h-4 w-4" />
              </div>
            </div>
            <div className="mt-2 text-2xl font-black text-purple-700">{totalEnTransito}</div>
            <p className="text-[10px] text-slate-400 mt-0.5">En viaje físico entre sucursales</p>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Completados</span>
              <div className="rounded-lg bg-emerald-50 p-2 text-emerald-600">
                <CheckCircle2 className="h-4 w-4" />
              </div>
            </div>
            <div className="mt-2 text-2xl font-black text-emerald-700">{totalCompletados}</div>
            <p className="text-[10px] text-slate-400 mt-0.5">Transferidos definitivamente a destino</p>
          </div>
        </div>

        {/* Barra de Filtros y Búsqueda */}
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center rounded-2xl border border-slate-200/80 bg-white p-3 shadow-xs">
          {/* Pestañas de Vista */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={() => setFilterTab('TODOS')}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-all ${
                filterTab === 'TODOS'
                  ? 'bg-[#00346F] text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              Todos ({scopedMovimientos.length})
            </button>
            <button
              onClick={() => setFilterTab('PENDIENTES')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all ${
                filterTab === 'PENDIENTES'
                  ? 'bg-amber-600 text-white shadow-xs'
                  : 'text-amber-700 hover:bg-amber-50'
              }`}
            >
              ⏳ Por Aprobar / Despachar ({totalPendientesAprobacion + totalPorDespachar})
            </button>
            <button
              onClick={() => setFilterTab('EN_TRANSITO')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all ${
                filterTab === 'EN_TRANSITO'
                  ? 'bg-purple-700 text-white shadow-xs'
                  : 'text-purple-700 hover:bg-purple-50'
              }`}
            >
              🚚 En Tránsito ({totalEnTransito})
            </button>
            <button
              onClick={() => setFilterTab('COMPLETADOS')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all ${
                filterTab === 'COMPLETADOS'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-emerald-700 hover:bg-emerald-50'
              }`}
            >
              ✅ Completados ({totalCompletados})
            </button>
          </div>

          {/* Campo de Búsqueda */}
          <div className="relative min-w-[260px]">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar por serie, producto o código..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/50 py-2 pl-9 pr-3 text-xs outline-none transition-all focus:border-[#00346F] focus:bg-white focus:ring-2 focus:ring-blue-100"
            />
          </div>
        </div>

        {/* Tabla Principal de Movimientos */}
        <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                <tr>
                  <th className="px-5 py-3.5">Código & Tipo</th>
                  <th className="px-5 py-3.5">Producto & Series Físicas</th>
                  <th className="px-5 py-3.5">Ruta de Sedes</th>
                  <th className="px-5 py-3.5 text-center">Cant.</th>
                  <th className="px-5 py-3.5">Solicitado Por</th>
                  <th className="px-5 py-3.5">Estado</th>
                  <th className="px-5 py-3.5 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredMovimientos.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-12 text-center">
                      <div className="mx-auto flex max-w-sm flex-col items-center">
                        <div className="rounded-full bg-slate-100 p-3 text-slate-400">
                          <ArrowRightLeft className="h-6 w-6" />
                        </div>
                        <p className="mt-3 text-xs font-bold text-slate-700">No hay movimientos registrados</p>
                        <p className="mt-1 text-[11px] text-slate-400">
                          {searchTerm ? 'No se encontraron resultados con ese criterio.' : 'Inicia un nuevo traslado o préstamo entre sedes con el botón superior.'}
                        </p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredMovimientos.map((m) => {
                    const statusCfg = STATUS_CONFIG[m.estado] || STATUS_CONFIG.SOLICITADO;
                    const StatusIcon = statusCfg.icon;
                    const esPrestamo = m.tipo === 'PRESTAMO';
                    const isProcessing = actionInProgress === m.id;

                    return (
                      <tr key={m.id} className="transition-colors hover:bg-slate-50/60">
                        {/* Código & Tipo */}
                        <td className="px-5 py-4 align-top">
                          <div className="font-mono text-[11px] font-bold text-slate-800">{m.codigo || `MOV-#${m.id}`}</div>
                          <div className="mt-1">
                            <span className="inline-flex items-center gap-1 rounded-md bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-[#00346F] border border-blue-200">
                              🚚 TRASLADO DEFINITIVO
                            </span>
                          </div>
                          {m.motivo && (
                            <p className="mt-1.5 text-[10px] text-slate-400 italic line-clamp-1" title={m.motivo}>
                              "{m.motivo}"
                            </p>
                          )}
                        </td>

                        {/* Producto & Series */}
                        <td className="px-5 py-4 align-top">
                          <div className="flex items-start gap-2">
                            <div className="rounded-lg bg-blue-50 p-1.5 text-[#00346F] shrink-0">
                              <Package className="h-4 w-4" />
                            </div>
                            <div>
                              <div className="font-bold text-slate-900">{m.productoNombre}</div>
                              {m.productoCodigo && (
                                <div className="text-[10px] font-mono text-slate-400">{m.productoCodigo}</div>
                              )}

                              {/* Series involucradas */}
                              {m.series && m.series.length > 0 && (
                                <div className="mt-2 flex flex-wrap gap-1">
                                  {m.series.map((sn, idx) => (
                                    <span
                                      key={idx}
                                      className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-700 border border-slate-200"
                                    >
                                      <Laptop className="h-2.5 w-2.5 text-slate-400" />
                                      {sn}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>

                        {/* Ruta de Sedes */}
                        <td className="px-5 py-4 align-top">
                          <div className="flex items-center gap-2 text-[11px]">
                            <span className="font-semibold text-slate-700">{m.sedeOrigen}</span>
                            <ArrowRightLeft className="h-3 w-3 text-blue-500 shrink-0" />
                            <span className="font-semibold text-[#00346F]">{m.sedeDestino}</span>
                          </div>
                        </td>

                        {/* Cantidad */}
                        <td className="px-5 py-4 text-center align-top font-bold text-slate-800">
                          <span className="inline-block rounded-md bg-slate-100 px-2.5 py-1 text-xs">
                            {m.cantidad}
                          </span>
                        </td>

                        {/* Solicitado Por & Fecha */}
                        <td className="px-5 py-4 align-top text-slate-600">
                          <div className="font-medium text-slate-800">{m.solicitadoPor}</div>
                          <div className="text-[10px] text-slate-400">{m.fecha || 'Hoy'}</div>
                          {m.recibidoPor && (
                            <div className="mt-1 text-[10px] text-emerald-600 font-medium">
                              Recibió: {m.recibidoPor}
                            </div>
                          )}
                        </td>

                        {/* Estado */}
                        <td className="px-5 py-4 align-top">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-bold ${statusCfg.bg} ${statusCfg.text}`}
                          >
                            <StatusIcon className="h-3 w-3" />
                            {statusCfg.label}
                          </span>
                        </td>

                        {/* Acciones */}
                        <td className="px-5 py-4 text-right align-top">
                          <div className="flex items-center justify-end gap-1.5">
                            {/* Estado SOLICITADO -> Aprobar / Rechazar (Sede Origen / Almacén / Admin) */}
                            {m.estado === 'SOLICITADO' && canActOrigin(m) && (
                              <>
                                <button
                                  type="button"
                                  disabled={isProcessing}
                                  onClick={() => handleCambiarEstado(m.id, 'APROBADO')}
                                  className="rounded-lg bg-blue-600 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-blue-700 transition-colors"
                                >
                                  Aprobar
                                </button>
                                <button
                                  type="button"
                                  disabled={isProcessing}
                                  onClick={() => handleCambiarEstado(m.id, 'CANCELADO')}
                                  className="rounded-lg bg-slate-100 px-2 py-1 text-[10px] font-bold text-rose-600 hover:bg-rose-50"
                                >
                                  Rechazar
                                </button>
                              </>
                            )}
                            {m.estado === 'SOLICITADO' && !canActOrigin(m) && (
                              <span className="text-[10px] font-medium text-amber-600">
                                Esperando aprobación de {m.sedeOrigen}
                              </span>
                            )}

                            {/* Estado APROBADO -> Despachar con asignación de series (Sede Origen / Almacén / Admin) */}
                            {m.estado === 'APROBADO' && canActOrigin(m) && (
                              <button
                                type="button"
                                disabled={isProcessing}
                                onClick={() => handleOpenDispatch(m)}
                                className="inline-flex items-center gap-1 rounded-lg bg-purple-600 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-purple-700 transition-colors cursor-pointer"
                              >
                                <Truck className="h-3 w-3" /> Despachar
                              </button>
                            )}
                            {m.estado === 'APROBADO' && !canActOrigin(m) && (
                              <span className="text-[10px] font-medium text-blue-600">
                                Listo para despacho en {m.sedeOrigen}
                              </span>
                            )}

                            {/* Estado EN_TRANSITO -> Confirmar Recepción (Sede Destino / Almacén / Admin) */}
                            {m.estado === 'EN_TRANSITO' && canActDestino(m) && (
                              <button
                                type="button"
                                disabled={isProcessing}
                                onClick={() => handleCambiarEstado(m.id, 'RECIBIDO')}
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-emerald-700 transition-colors shadow-xs cursor-pointer"
                              >
                                <Check className="h-3 w-3" /> Recibir en Destino
                              </button>
                            )}
                            {m.estado === 'EN_TRANSITO' && !canActDestino(m) && (
                              <span className="text-[10px] font-medium text-purple-600">
                                En tránsito hacia {m.sedeDestino}
                              </span>
                            )}

                            {m.estado === 'RECIBIDO' && (
                              <span className="text-[10px] font-semibold text-emerald-700">Completado</span>
                            )}

                            {m.estado === 'DEVUELTO' && (
                              <span className="text-[10px] font-medium text-teal-600">Cerrado</span>
                            )}

                            {m.estado === 'CANCELADO' && (
                              <span className="text-[10px] font-medium text-rose-500">Cancelado</span>
                            )}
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

      {/* ──────────────── MODAL CREAR TRASLADO DEFINITIVO ENTRE SEDES ──────────────── */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl animate-in fade-in zoom-in-95 duration-150">
            {/* Header del Modal */}
            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/80 px-6 py-4">
              <div className="flex items-center gap-2">
                <div className="rounded-lg bg-[#00346F] p-2 text-white">
                  <ArrowRightLeft className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm font-black text-[#0B1C30]">
                    Solicitar Traslado Definitivo entre Sedes
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    La sede origen verificará el pedido y asignará los números de serie al despachar
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200 hover:text-slate-600 transition-colors cursor-pointer"
              >
                <XCircle className="h-5 w-5" />
              </button>
            </div>

            {/* Formulario */}
            <form onSubmit={handleSubmit} className="space-y-4 p-6 text-xs max-h-[80vh] overflow-y-auto">
              {/* Sedes Origen y Destino */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Sede Origen (Quien envía)
                  </label>
                  <select
                    value={sedeOrigenId}
                    onChange={(e) => {
                      const newId = Number(e.target.value);
                      setSedeOrigenId(newId);
                      if (newId === sedeDestinoId) {
                        const other = activeBranches.find((b) => b.id !== newId);
                        if (other) setSedeDestinoId(other.id);
                      }
                    }}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 outline-none focus:border-[#00346F] focus:ring-1 focus:ring-blue-100"
                  >
                    {activeBranches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.nombre}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Sede Destino (Quien recibe)
                  </label>
                  <select
                    value={sedeDestinoId}
                    onChange={(e) => setSedeDestinoId(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 outline-none focus:border-[#00346F] focus:ring-1 focus:ring-blue-100"
                  >
                    {activeBranches
                      .filter((b) => b.id !== sedeOrigenId)
                      .map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.nombre}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              {/* Selector de Producto + Indicador de Stock (Sin selección de series) */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-bold text-slate-700">Producto a Solicitar</label>
                  {stockDisponibleEnOrigen > 0 ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                      <CheckCircle2 className="h-3 w-3" />
                      Con stock disponible ({stockDisponibleEnOrigen} und.)
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 border border-rose-200 px-2.5 py-0.5 text-[11px] font-bold text-rose-700">
                      <XCircle className="h-3 w-3" />
                      Sin stock en sede origen
                    </span>
                  )}
                </div>
                <select
                  value={selectedProductoId}
                  onChange={(e) => {
                    const newId = Number(e.target.value);
                    setSelectedProductoId(newId);
                    setCantidad(1);
                  }}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 outline-none focus:border-[#00346F] focus:ring-1 focus:ring-blue-100"
                >
                  {productos
                    .filter((p) => p.estado === 'ACTIVO')
                    .map((p) => {
                      const st = getBranchStock(p, sedeOrigenId);
                      return (
                        <option key={p.id} value={p.id}>
                          {p.codigo} - {p.nombre} ({st > 0 ? `Con stock: ${st}` : 'Sin stock'})
                        </option>
                      );
                    })}
                </select>
              </div>

              {/* Cantidad de Unidades */}
              <div>
                <label className="block font-bold text-slate-700 mb-1">Cantidad de Unidades</label>
                <input
                  type="number"
                  min="1"
                  max={stockDisponibleEnOrigen || 1}
                  value={cantidad}
                  onChange={(e) => setCantidad(Math.max(1, Number(e.target.value)))}
                  disabled={stockDisponibleEnOrigen < 1}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold outline-none focus:border-[#00346F] disabled:bg-slate-100"
                />
                <p className="mt-1 text-[10px] text-slate-400">
                  La sede origen seleccionará los números de serie exactos al aprobar y despachar el envío.
                </p>
              </div>

              {/* Campo único: Motivo / Observaciones */}
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Motivo / Observaciones <span className="font-normal text-slate-400">(Opcional)</span>
                </label>
                <textarea
                  rows={2}
                  value={motivoObservaciones}
                  onChange={(e) => setMotivoObservaciones(e.target.value)}
                  placeholder="Ej: Reposición de stock para venta en sucursal, urgencia de cliente, detalles de envío..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs outline-none focus:border-[#00346F]"
                />
              </div>

              {/* Footer con Botones */}
              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="rounded-xl px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={stockDisponibleEnOrigen < 1}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#00346F] px-5 py-2 text-xs font-bold text-white hover:bg-[#002652] transition-colors shadow-sm disabled:opacity-50 cursor-pointer"
                >
                  <Send className="h-3.5 w-3.5" />
                  Registrar Solicitud
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ──────────────── MODAL DE DESPACHO: SEDE ORIGEN ASIGNA SERIES FÍSICAS ──────────────── */}
      {dispatchingMov && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between bg-gradient-to-r from-purple-700 to-indigo-700 px-6 py-4 text-white">
              <div className="flex items-center gap-2.5">
                <div className="rounded-xl bg-white/20 p-2">
                  <Truck className="h-5 w-5 text-white" />
                </div>
                <div>
                  <span className="text-[10px] font-black uppercase tracking-wider text-purple-200">
                    Despacho desde {dispatchingMov.sedeOrigen}
                  </span>
                  <h2 className="text-sm font-black">
                    Asignar Series Físicas ({dispatchingMov.codigo})
                  </h2>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDispatchingMov(null)}
                className="rounded-lg p-1 text-white/80 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <XCircle className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmDispatch} className="p-6 space-y-4 text-xs">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-black text-slate-900 text-sm">{dispatchingMov.productoNombre}</span>
                  <span className="rounded-lg bg-[#00346F] px-2.5 py-0.5 text-[11px] font-black text-white">
                    {dispatchingMov.cantidad} un.
                  </span>
                </div>
                <p className="text-[11px] text-slate-600">
                  Ruta: <strong>{dispatchingMov.sedeOrigen}</strong> → <strong className="text-[#00346F]">{dispatchingMov.sedeDestino}</strong>
                </p>
              </div>

              <div className="rounded-xl border border-purple-200 bg-purple-50/40 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-purple-900 flex items-center gap-1.5">
                    <Laptop className="h-4 w-4 text-purple-700" />
                    Selecciona los Números de Serie que vas a enviar
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                      dispatchSeriesSeleccionadas.length === dispatchingMov.cantidad
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-purple-100 text-purple-800'
                    }`}
                  >
                    {dispatchSeriesSeleccionadas.length} / {dispatchingMov.cantidad}
                  </span>
                </div>

                {loadingDispatchSeries ? (
                  <div className="py-5 text-center text-slate-500">
                    Consultando series físicas disponibles en {dispatchingMov.sedeOrigen}...
                  </div>
                ) : dispatchSeriesDisponibles.length === 0 ? (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-[11px] text-amber-800">
                    No se encontraron números de serie disponibles registrados en <strong>{dispatchingMov.sedeOrigen}</strong> para este producto.
                  </div>
                ) : (
                  <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
                    {dispatchSeriesDisponibles.map((serie) => {
                      const isSelected = dispatchSeriesSeleccionadas.includes(serie.numeroSerie);
                      return (
                        <div
                          key={serie.id}
                          onClick={() => toggleDispatchSerie(serie.numeroSerie)}
                          className={`flex items-center justify-between p-2.5 rounded-lg cursor-pointer border transition-all ${
                            isSelected
                              ? 'bg-white border-purple-600 text-purple-900 font-bold shadow-xs ring-1 ring-purple-200'
                              : 'bg-white/80 border-slate-200 text-slate-600 hover:bg-white'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => {}}
                              className="rounded text-purple-600 focus:ring-0"
                            />
                            <span className="font-mono text-xs">{serie.numeroSerie}</span>
                          </div>
                          <span className="text-[10px] text-slate-400">{serie.condicion || 'NUEVO'}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setDispatchingMov(null)}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={
                    loadingDispatchSeries ||
                    actionInProgress === dispatchingMov.id ||
                    (dispatchSeriesDisponibles.length > 0 &&
                      dispatchSeriesSeleccionadas.length !== dispatchingMov.cantidad)
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-purple-600 px-5 py-2 text-xs font-black text-white shadow-sm hover:bg-purple-700 disabled:opacity-50 cursor-pointer"
                >
                  <Truck className="h-3.5 w-3.5" />
                  Confirmar Despacho
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};