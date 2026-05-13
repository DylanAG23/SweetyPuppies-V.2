const { PaymentError } = require('../errors/PaymentError');

const PAYMENT_METHODS = [
  { value: 'efectivo', label: 'Efectivo', description: 'Pago presencial simulado en caja.' },
  { value: 'nequi', label: 'Nequi', description: 'Confirmacion simulada por billetera digital.' },
  { value: 'daviplata', label: 'Daviplata', description: 'Transferencia simulada desde Daviplata.' },
  { value: 'tarjeta_simulada', label: 'Tarjeta simulada', description: 'Formulario ficticio sin pasarela real.' },
  { value: 'transferencia', label: 'Transferencia', description: 'Comprobante interno simulado.' }
];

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
    throw new PaymentError(`Debes indicar ${fieldName}`, 400, 'REQUIRED_FIELD');
  }

  return normalized;
}

function normalizePaymentMethod(value) {
  const normalized = normalizeRequiredText(value, 'el metodo de pago').toLowerCase();
  const method = PAYMENT_METHODS.find((item) => item.value === normalized);

  if (!method) {
    throw new PaymentError('Debes seleccionar un metodo de pago valido', 400, 'INVALID_PAYMENT_METHOD');
  }

  return method.value;
}

function normalizeCardNumber(value) {
  return String(value || '').replace(/\s+/g, '');
}

function normalizePaymentWidgetQuery(query) {
  return normalizeOptionalText(query?.pedidoId || query?.pedido_id || query?.orderId || '');
}

function normalizePaymentPayload(payload) {
  const metodo_pago = normalizePaymentMethod(payload?.metodo_pago ?? payload?.metodoPago);
  const pedido_id = normalizeRequiredText(
    payload?.pedido_id ?? payload?.pedidoId ?? payload?.orderId,
    'el pedido a pagar'
  );

  return {
    pedido_id,
    metodo_pago,
    tarjeta: metodo_pago === 'tarjeta_simulada'
      ? {
          titular: normalizeOptionalText(payload?.titular ?? payload?.nombreTitular ?? payload?.nombre_titular),
          numero: normalizeCardNumber(payload?.numeroTarjeta ?? payload?.numero_tarjeta ?? payload?.tarjeta),
          fecha: normalizeOptionalText(payload?.fecha ?? payload?.expiracion ?? payload?.fecha_expiracion),
          cvv: normalizeOptionalText(payload?.cvv)
        }
      : null
  };
}

function validateExpiry(rawValue) {
  if (!rawValue) {
    return { valid: false, message: 'Debes indicar la fecha de expiracion simulada.' };
  }

  const normalized = String(rawValue).trim();
  const match = normalized.match(/^(\d{2})\/(\d{2}|\d{4})$/);
  if (!match) {
    return { valid: false, message: 'La fecha simulada debe tener formato MM/YY.' };
  }

  const month = Number(match[1]);
  const yearToken = match[2];
  const year = yearToken.length === 2 ? Number(`20${yearToken}`) : Number(yearToken);

  if (month < 1 || month > 12) {
    return { valid: false, message: 'El mes de la tarjeta simulada no es valido.' };
  }

  const expiryDate = new Date(year, month, 0, 23, 59, 59, 999);
  if (Number.isNaN(expiryDate.getTime()) || expiryDate < new Date()) {
    return { valid: false, message: 'La tarjeta simulada aparece vencida.' };
  }

  return { valid: true, normalized: `${String(month).padStart(2, '0')}/${String(year).slice(-2)}` };
}

function evaluateSimulatedPayment(payload) {
  if (payload.metodo_pago !== 'tarjeta_simulada') {
    return {
      aprobado: true,
      mensaje: 'Pago simulado aprobado correctamente.',
      detalleSeguro: {
        tipo: payload.metodo_pago,
        simulado: true
      }
    };
  }

  const titular = payload.tarjeta?.titular || '';
  const numero = payload.tarjeta?.numero || '';
  const cvv = payload.tarjeta?.cvv || '';
  const expiry = validateExpiry(payload.tarjeta?.fecha);

  if (titular.trim().length < 4) {
    return {
      aprobado: false,
      mensaje: 'El nombre del titular simulado es demasiado corto.',
      detalleSeguro: { tipo: payload.metodo_pago, simulado: true }
    };
  }

  if (!/^\d{16}$/.test(numero)) {
    return {
      aprobado: false,
      mensaje: 'El numero de tarjeta simulado debe tener 16 digitos.',
      detalleSeguro: { tipo: payload.metodo_pago, simulado: true }
    };
  }

  if (!/^\d{3,4}$/.test(cvv)) {
    return {
      aprobado: false,
      mensaje: 'El CVV simulado debe tener 3 o 4 digitos.',
      detalleSeguro: { tipo: payload.metodo_pago, simulado: true }
    };
  }

  if (!expiry.valid) {
    return {
      aprobado: false,
      mensaje: expiry.message,
      detalleSeguro: { tipo: payload.metodo_pago, simulado: true }
    };
  }

  return {
    aprobado: true,
    mensaje: 'Pago simulado aprobado correctamente.',
    detalleSeguro: {
      tipo: payload.metodo_pago,
      simulado: true,
      titular: titular.trim(),
      ultimos4: numero.slice(-4),
      expiracion: expiry.normalized
    }
  };
}

module.exports = {
  PAYMENT_METHODS,
  normalizePaymentWidgetQuery,
  normalizePaymentPayload,
  evaluateSimulatedPayment
};
