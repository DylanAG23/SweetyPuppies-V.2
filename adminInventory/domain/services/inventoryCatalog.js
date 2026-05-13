const { AdminInventoryError } = require('../errors/AdminInventoryError');

const LOW_STOCK_THRESHOLD = 5;
const STATUS_OPTIONS = ['todos', 'activos', 'inactivos'];
const MOVEMENT_TYPES = ['entrada', 'salida', 'ajuste'];

function normalizeOptionalText(value) {
  if (value === undefined || value === null) {
    return null;
  }

  const normalized = String(value).trim();
  return normalized || null;
}

function normalizeRequiredText(value, fieldName) {
  const normalized = normalizeOptionalText(value);
  if (!normalized) {
    throw new AdminInventoryError(`Debes indicar ${fieldName}`, 400, 'REQUIRED_FIELD');
  }

  return normalized;
}

function normalizeBoolean(value, fieldName) {
  if (typeof value === 'boolean') {
    return value;
  }

  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (['true', '1', 'si', 'sí'].includes(normalized)) {
      return true;
    }

    if (['false', '0', 'no'].includes(normalized)) {
      return false;
    }
  }

  if (typeof value === 'number') {
    return value === 1;
  }

  if (value === undefined || value === null) {
    return false;
  }

  throw new AdminInventoryError(`Debes indicar un valor valido para ${fieldName}`, 400, 'INVALID_BOOLEAN');
}

function normalizeNonNegativeInteger(value, fieldName, errorCode = 'INVALID_NUMBER') {
  const numericValue = Number(value);
  if (!Number.isFinite(numericValue) || numericValue < 0) {
    throw new AdminInventoryError(`Debes indicar un valor no negativo para ${fieldName}`, 400, errorCode);
  }

  return Math.round(numericValue);
}

function normalizePositiveInteger(value, fieldName, errorCode = 'INVALID_NUMBER') {
  const numericValue = Number(value);
  if (!Number.isFinite(numericValue) || numericValue <= 0) {
    throw new AdminInventoryError(`Debes indicar un valor mayor a 0 para ${fieldName}`, 400, errorCode);
  }

  return Math.round(numericValue);
}

function normalizePrice(value) {
  return normalizeNonNegativeInteger(value, 'el precio del articulo', 'INVALID_PRICE');
}

function normalizeStock(value) {
  return normalizeNonNegativeInteger(value, 'el stock del articulo', 'INVALID_STOCK');
}

function normalizeSearchTerm(query) {
  return normalizeOptionalText(query?.search || query?.q || query?.texto || '') || '';
}

function normalizeStatusFilter(query) {
  const normalized = (normalizeOptionalText(query?.estado || query?.status || 'todos') || 'todos').toLowerCase();
  if (!STATUS_OPTIONS.includes(normalized)) {
    throw new AdminInventoryError('Debes indicar un estado valido para filtrar inventario', 400, 'INVALID_STATUS_FILTER');
  }

  return normalized;
}

function normalizeCategoryFilter(query) {
  return normalizeOptionalText(query?.categoriaId || query?.categoria_id || query?.categoria || '');
}

function normalizeLimit(value, fallback = 20, max = 50) {
  if (value === undefined || value === null || value === '') {
    return fallback;
  }

  const numericValue = Number(value);
  if (!Number.isFinite(numericValue) || numericValue <= 0) {
    return fallback;
  }

  return Math.min(Math.round(numericValue), max);
}

function normalizeArticlePayload(payload, { requireStock = false } = {}) {
  const base = {
    categoria_id: normalizeRequiredText(
      payload?.categoria_id ?? payload?.categoriaId,
      'la categoria del articulo'
    ),
    nombre: normalizeRequiredText(payload?.nombre, 'el nombre del articulo'),
    descripcion: normalizeOptionalText(payload?.descripcion),
    precio: normalizePrice(payload?.precio),
    sku: normalizeOptionalText(payload?.sku),
    imagen_url: normalizeOptionalText(payload?.imagen_url ?? payload?.imagenUrl),
    activo: payload?.activo === undefined ? true : normalizeBoolean(payload.activo, 'el estado del articulo')
  };

  if (requireStock) {
    return {
      ...base,
      stock: normalizeStock(payload?.stock)
    };
  }

  return base;
}

function normalizeStatusPayload(payload) {
  return {
    activo: normalizeBoolean(payload?.activo, 'el estado del articulo')
  };
}

function normalizeMovementType(value) {
  const normalized = normalizeRequiredText(value, 'el tipo de movimiento')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  if (!MOVEMENT_TYPES.includes(normalized)) {
    throw new AdminInventoryError(
      'Debes indicar un tipo de movimiento valido: entrada, salida o ajuste',
      400,
      'INVALID_MOVEMENT_TYPE'
    );
  }

  return normalized;
}

function normalizeStockMovementPayload(payload) {
  const tipo = normalizeMovementType(payload?.tipo);
  const motivo = normalizeOptionalText(payload?.motivo);

  if (tipo === 'ajuste') {
    return {
      tipo,
      motivo,
      stock_objetivo: normalizeStock(payload?.stock_objetivo ?? payload?.stockObjetivo ?? payload?.stock)
    };
  }

  return {
    tipo,
    motivo,
    cantidad: normalizePositiveInteger(payload?.cantidad, 'la cantidad del movimiento', 'INVALID_MOVEMENT_QUANTITY')
  };
}

function buildInventorySummary(items) {
  const total = items.length;
  const activos = items.filter((item) => item.activo).length;
  const inactivos = total - activos;
  const bajoStock = items.filter((item) => item.stock_bajo).length;
  const agotados = items.filter((item) => item.agotado).length;

  return {
    total,
    activos,
    inactivos,
    bajoStock,
    agotados,
    lowStockThreshold: LOW_STOCK_THRESHOLD
  };
}

module.exports = {
  LOW_STOCK_THRESHOLD,
  normalizeOptionalText,
  normalizeSearchTerm,
  normalizeStatusFilter,
  normalizeCategoryFilter,
  normalizeLimit,
  normalizeArticlePayload,
  normalizeStatusPayload,
  normalizeStockMovementPayload,
  buildInventorySummary
};
