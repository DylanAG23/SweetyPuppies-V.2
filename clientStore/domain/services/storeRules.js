const { StoreError } = require('../errors/StoreError');

const LOW_STOCK_THRESHOLD = 3;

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
    throw new StoreError(`Debes indicar ${fieldName}`, 400, 'REQUIRED_FIELD');
  }

  return normalized;
}

function normalizePositiveInteger(value, fieldName, code = 'INVALID_QUANTITY') {
  const numericValue = Number(value);
  if (!Number.isFinite(numericValue) || numericValue <= 0) {
    throw new StoreError(`Debes indicar un valor mayor a 0 para ${fieldName}`, 400, code);
  }

  return Math.round(numericValue);
}

function normalizeStoreFilters(query) {
  return {
    search: normalizeOptionalText(query?.search || query?.q || query?.texto || '') || '',
    categoryId: normalizeOptionalText(query?.categoriaId || query?.categoria_id || query?.categoria || '')
  };
}

function normalizeAddToCartPayload(payload) {
  return {
    articulo_id: normalizeRequiredText(
      payload?.articulo_id ?? payload?.articuloId,
      'el articulo que quieres agregar'
    ),
    cantidad: normalizePositiveInteger(payload?.cantidad, 'la cantidad')
  };
}

function normalizeUpdateCartItemPayload(payload) {
  return {
    cantidad: normalizePositiveInteger(payload?.cantidad, 'la cantidad')
  };
}

function buildStoreSummary(articles, cart) {
  const activos = Array.isArray(articles) ? articles : [];
  const carrito = cart || { totalItems: 0, total: 0 };

  return {
    articulosDisponibles: activos.filter((item) => item.stock > 0).length,
    articulosAgotados: activos.filter((item) => item.stock <= 0).length,
    categoriasDisponibles: new Set(activos.map((item) => item.categoria_id).filter(Boolean)).size,
    articulosStockBajo: activos.filter((item) => item.stock_bajo).length,
    carritoItems: carrito.totalItems || 0,
    carritoTotal: carrito.total || 0,
    lowStockThreshold: LOW_STOCK_THRESHOLD
  };
}

module.exports = {
  LOW_STOCK_THRESHOLD,
  normalizeStoreFilters,
  normalizeAddToCartPayload,
  normalizeUpdateCartItemPayload,
  buildStoreSummary
};
