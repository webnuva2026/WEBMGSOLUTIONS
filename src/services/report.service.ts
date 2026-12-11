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
  repuestosRetiradosUnidades: number;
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
  codigoOperacion?: string;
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

export interface ReporteRepuestoTecnicoResumen {
  tecnicoId: number;
  tecnicoNombre: string;
  totalSolicitudes: number;
  unidadesDescontadas: number;
  unidadesReservadas: number;
  montoTotal: number;
}

export interface ReporteRepuestoTecnicoItem {
  id: number;
  ordenId: number;
  ordenCodigo: string;
  sucursalId: number;
  sucursalNombre: string;
  tecnicoId: number;
  tecnicoNombre: string;
  equipoNombre: string;
  clienteNombre: string;
  productoCodigo: string;
  descripcion: string;
  cantidad: number;
  precioUnitario: number;
  total: number;
  descontadoStock: boolean;
  estadoOrden: string;
  fechaRegistro: string;
}

export interface ReporteResumenResponse {
  success: boolean;
  message?: string;
  filtros?: {
    fechaInicio: string;
    fechaFin: string;
    sucursalId: number | null;
    sedeNombre?: string;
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
    totalRepuestosTecnicos: number;
    unidadesRepuestosDescontadas: number;
    montoRepuestosTecnicos: number;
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
  repuestosTecnicos?: {
    porTecnico: ReporteRepuestoTecnicoResumen[];
    detalle: ReporteRepuestoTecnicoItem[];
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

  async descargarExcel(params: {
    fechaInicio: string;
    fechaFin: string;
    sucursalId?: number | null;
  }): Promise<{ success: boolean; filename?: string; message?: string }> {
    try {
      const qs = new URLSearchParams();
      qs.set('fechaInicio', params.fechaInicio);
      qs.set('fechaFin', params.fechaFin);
      qs.set('sucursal_id', params.sucursalId ? String(params.sucursalId) : 'ALL');

      const token = sessionStorage.getItem('mg_auth_token');
      const res = await fetch(`${API_BASE_URL}/reportes/excel?${qs.toString()}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });

      if (!res.ok) {
        return { success: false, message: 'No se pudo generar el archivo Excel.' };
      }

      const blob = await res.blob();
      const filename = `Reporte_MG_Solutions_${params.fechaInicio}_al_${params.fechaFin}.xlsx`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      return { success: true, filename };
    } catch (error: any) {
      console.error('Error descargando Excel:', error);
      return { success: false, message: 'Error de conexión al descargar el Excel.' };
    }
  },
};
