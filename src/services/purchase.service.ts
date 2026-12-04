import { Compra, Proveedor } from '../types';

const API_BASE_URL = '/api';

const getAuthHeaders = (): Record<string, string> => {
  const token = sessionStorage.getItem('mg_auth_token');
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
};

export const purchaseService = {
  // ─── PROVEEDORES ───
  async getProveedores(): Promise<{ success: boolean; proveedores?: Proveedor[]; message?: string }> {
    try {
      const res = await fetch(`${API_BASE_URL}/proveedores`, {
        headers: getAuthHeaders(),
      });
      return await res.json();
    } catch (error: any) {
      console.error('Error al obtener proveedores:', error);
      return { success: false, message: 'Error de conexión con el servidor.' };
    }
  },

  async createProveedor(data: {
    ruc: string;
    razonSocial: string;
    contacto?: string;
    telefono?: string;
    email?: string;
    direccion?: string;
  }): Promise<{ success: boolean; proveedor?: Proveedor; message?: string }> {
    try {
      const res = await fetch(`${API_BASE_URL}/proveedores`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(data),
      });
      return await res.json();
    } catch (error: any) {
      console.error('Error al registrar proveedor:', error);
      return { success: false, message: 'Error al guardar proveedor.' };
    }
  },

  async updateProveedor(
    id: number,
    data: {
      ruc: string;
      razonSocial: string;
      contacto?: string;
      telefono?: string;
      email?: string;
      direccion?: string;
    }
  ): Promise<{ success: boolean; proveedor?: Proveedor; message?: string }> {
    try {
      const res = await fetch(`${API_BASE_URL}/proveedores/${id}`, {
        method: 'PUT',
        headers: getAuthHeaders(),
        body: JSON.stringify(data),
      });
      return await res.json();
    } catch (error: any) {
      console.error('Error al actualizar proveedor:', error);
      return { success: false, message: 'Error al actualizar proveedor.' };
    }
  },

  async toggleProveedorEstado(id: number): Promise<{ success: boolean; nuevoEstado?: string; message?: string }> {
    try {
      const res = await fetch(`${API_BASE_URL}/proveedores/${id}/estado`, {
        method: 'PATCH',
        headers: getAuthHeaders(),
      });
      return await res.json();
    } catch (error: any) {
      console.error('Error al cambiar estado del proveedor:', error);
      return { success: false, message: 'Error al cambiar estado del proveedor.' };
    }
  },

  // ─── COMPRAS & REABASTECIMIENTO ───
  async getCompras(params?: { sucursal_id?: number | null }): Promise<{ success: boolean; compras?: Compra[]; message?: string }> {
    try {
      const query = new URLSearchParams();
      if (params?.sucursal_id) {
        query.append('sucursal_id', String(params.sucursal_id));
      }
      const qs = query.toString();
      const res = await fetch(`${API_BASE_URL}/compras${qs ? `?${qs}` : ''}`, {
        headers: getAuthHeaders(),
      });
      return await res.json();
    } catch (error: any) {
      console.error('Error al obtener compras:', error);
      return { success: false, message: 'Error de conexión con el servidor.' };
    }
  },

  async createCompra(payload: {
    codigoComprobante?: string;
    proveedorId: number;
    proveedorRuc?: string;
    sucursalDestino: string | number;
    compradorId?: number;
    modoIngreso?: 'SOLICITADO' | 'RECEPCION_DIRECTA';
    items: Array<{
      productoId: number;
      cantidad: number;
      precioCostoUnitario: number;
      series?: string[];
    }>;
    total?: number;
    observaciones?: string;
  }): Promise<{
    success: boolean;
    compraId?: number;
    codigoComprobante?: string;
    estado?: 'SOLICITADO' | 'REGISTRADA';
    message?: string;
  }> {
    try {
      const res = await fetch(`${API_BASE_URL}/compras`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(payload),
      });
      return await res.json();
    } catch (error: any) {
      console.error('Error al registrar compra:', error);
      return { success: false, message: 'Error al procesar la compra.' };
    }
  },

  async aprobarCompra(id: number): Promise<{ success: boolean; estado?: string; message?: string }> {
    try {
      const res = await fetch(`${API_BASE_URL}/compras/${id}/aprobar`, {
        method: 'PUT',
        headers: getAuthHeaders(),
      });
      return await res.json();
    } catch (error: any) {
      console.error('Error al aprobar orden de compra:', error);
      return { success: false, message: 'Error al aprobar orden de compra.' };
    }
  },

  async registrarLlegada(
    id: number,
    payload: {
      numeroGuiaRemision: string;
      observacionesLlegada?: string;
    }
  ): Promise<{
    success: boolean;
    estado?: string;
    numeroGuiaRemision?: string;
    fechaLlegadaFisica?: string;
    recibidoPuertaPor?: string;
    message?: string;
  }> {
    try {
      const res = await fetch(`${API_BASE_URL}/compras/${id}/registrar-llegada`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(payload),
      });
      return await res.json();
    } catch (error: any) {
      console.error('Error al registrar llegada física:', error);
      return { success: false, message: 'Error al registrar llegada física en almacén.' };
    }
  },

  async recepcionarCompra(
    id: number,
    payload: {
      codigoComprobante?: string;
      tipoDocumentoRecepcion?: 'GUIA_REMISION' | 'FACTURA';
      numeroDocumentoRecepcion?: string;
      numeroGuiaRemision?: string;
      numeroFactura?: string;
      observacionesRecepcion?: string;
      seriesPorProducto?: Record<number, string[]>;
      preciosVentaPorProducto?: Record<number, number>;
      destinosPorProducto?: Record<number, string>;
      mostrarEnPosPorProducto?: Record<number, boolean>;
      productosConformesIds?: number[];
      motivoIncidenciaParcial?: string;
    }
  ): Promise<{ success: boolean; codigoComprobante?: string; estado?: string; message?: string }> {
    try {
      const res = await fetch(`${API_BASE_URL}/compras/${id}/recepcionar`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(payload),
      });
      return await res.json();
    } catch (error: any) {
      console.error('Error al recepcionar pedido en almacén:', error);
      return { success: false, message: 'Error al recepcionar el pedido en almacén.' };
    }
  },

  async enviarOrdenCompraEmail(id: number): Promise<{ success: boolean; message?: string }> {
    try {
      const res = await fetch(`${API_BASE_URL}/compras/${id}/enviar-email`, {
        method: 'POST',
        headers: getAuthHeaders(),
      });
      return await res.json();
    } catch (error: any) {
      console.error('Error al enviar orden de compra por correo:', error);
      return { success: false, message: 'Error al enviar correo al proveedor.' };
    }
  },

  async anularCompra(id: number): Promise<{ success: boolean; message?: string }> {
    try {
      const res = await fetch(`${API_BASE_URL}/compras/${id}/anular`, {
        method: 'PUT',
        headers: getAuthHeaders(),
      });
      return await res.json();
    } catch (error: any) {
      console.error('Error al anular compra:', error);
      return { success: false, message: 'Error al anular la compra.' };
    }
  },
};
