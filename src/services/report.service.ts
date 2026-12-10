const API_BASE_URL = '/api';

const getAuthHeaders = (): Record<string, string> => {
  const token = sessionStorage.getItem('mg_auth_token');
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
};

export interface ReporteComparativaSede {
  sucursalId: number;
  sucursalNombre: string;
  ventasCantidad: number;
  ventasTotal: number;
  prestamosEnviados: number;
  prestamosRecibidos: number;
  trasladosEnviados: number;
  trasladosRecibidos: number;
  pedidosTotalCantidad: number;
  pedidosLlegadosCantidad: number;
  pedidosPendientesCantidad: number;
  pedidosMontoTotal: number;
}

export interface ReporteVentaItem {
  id: number;
  codigoComprobante: string;
  tipoComprobante: string;
  sucursalId: number;
  sucursalNombre: string;
  clienteNombre: string;
  clienteDocumento: string;
  vendedorNombre: string;
  metodoPago: string;
  subtotal: number;
  igv: number;
  total: number;
  estado: 'EMITIDO' | 'ANULADO';
  fechaVenta: string;
  totalItems: number;
  totalUnidades: number;
}

export interface ReporteMovimientoItem {
  id: number;
  codigo: string;
  tipo: 'PRESTAMO' | 'TRASLADO';
  productoCodigo: string;
  productoNombre: string;
  sedeOrigenId: number;
  sedeOrigenNombre: string;
  sedeDestinoId: number;
  sedeDestinoNombre: string;
  cantidad: number;
  solicitadoPor: string;
  aprobadoPor: string;
  recibidoPor: string;
  estadoCodigo: string;
  estadoNombre: string;
  motivo: string;
  fechaSolicitud: string;
  fechaRecepcion: string | null;
  fechaDevolucion: string | null;
}

export interface ReportePedidoItemDetalle {
  codigo: string;
  nombre: string;
  categoria: string;
  marca: string;
  cantidad: number;
  precioUnitario: number;
  subtotal: number;
  tipoDestino: string;
}

export interface ReportePedidoProveedor {
  id: number;
  codigo: string;
  proveedorId: number;
  proveedorRuc: string;
  proveedorRazonSocial: string;
  sucursalId: number;
  sucursalNombre: string;
  compradorNombre: string;
  total: number;
  fechaCompra: string;
  estadoFlujo: 'PENDIENTE' | 'APROBADO' | 'LLEGO_EN_REVISION' | 'INGRESADO_STOCK' | 'ANULADO';
  estadoEtiqueta: string;
  llego: boolean;
  guiaRemision: string;
  facturaProveedor: string;
  llegadaInfo: string;
  recepcionInfo: string;
  totalUnidades: number;
  items: ReportePedidoItemDetalle[];
}

export interface ReporteResumenResponse {
  success: boolean;
  message?: string;
  filtros?: {
    fechaInicio: string;
    fechaFin: string;
    sucursalId: number | null;
  };
  kpis?: {
    totalVendido: number;
    cantidadVentas: number;
    cantidadVentasAnuladas: number;
    ticketPromedio: number;
    totalMovimientos: number;
    totalPrestamos: number;
    totalTraslados: number;
    movimientosPendientes: number;
    totalUnidadesMovidas: number;
    totalPedidos: number;
    pedidosLlegados: number;
    pedidosPendientes: number;
    totalPedidosMonto: number;
    totalLlegadosMonto: number;
  };
  comparativaSedes?: ReporteComparativaSede[];
  ventas?: {
    porMetodoPago: Array<{ metodo: string; cantidad: number; total: number }>;
    detalle: ReporteVentaItem[];
  };
  movimientos?: {
    detalle: ReporteMovimientoItem[];
  };
  pedidos?: {
    detalle: ReportePedidoProveedor[];
  };
}

export const reportService = {
  async getResumen(params: {
    fechaInicio: string;
    fechaFin: string;
    sucursalId?: number | null;
  }): Promise<ReporteResumenResponse> {
    try {
      const qs = new URLSearchParams();
      qs.set('fechaInicio', params.fechaInicio);
      qs.set('fechaFin', params.fechaFin);
      qs.set('sucursal_id', params.sucursalId ? String(params.sucursalId) : 'ALL');

      const res = await fetch(`${API_BASE_URL}/reportes/resumen?${qs.toString()}`, {
        headers: getAuthHeaders(),
      });
      return await res.json();
    } catch (error: any) {
      console.error('Error al consultar reportes:', error);
      return {
        success: false,
        message: 'No se pudo conectar con el servidor para cargar los reportes.',
      };
    }
  },
};
