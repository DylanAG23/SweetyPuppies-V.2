const { OrderError } = require('../errors/OrderError');

function normalizeOptionalText(value) {
  if (value === undefined || value === null) {
    return null;
  }

  const normalized = String(value).trim();
  return normalized || null;
}

function normalizeSelectedAppointment(query) {
  return normalizeOptionalText(query?.citaId || query?.cita_id || query?.appointmentId || '');
}

function normalizeCreateOrderPayload(payload) {
  return {
    cita_id: normalizeOptionalText(payload?.cita_id ?? payload?.citaId ?? payload?.appointmentId ?? '')
  };
}

function appointmentSubtotal(appointment) {
  if (!appointment) {
    return 0;
  }

  return Number(appointment.precioFinal || appointment.precioCalculado || appointment.precioBase || 0);
}

function cartSubtotal(cart) {
  return Number(cart?.total || 0);
}

function buildOrderSummary({ appointment, cart }) {
  const subtotalCita = appointmentSubtotal(appointment);
  const subtotalArticulos = cartSubtotal(cart);
  const totalGeneral = subtotalCita + subtotalArticulos;
  const bloqueos = [];

  if (!appointment && !(cart?.items?.length)) {
    bloqueos.push('Debes tener una cita activa o articulos en el carrito para crear un pedido.');
  }

  for (const item of cart?.items || []) {
    if (!item.articulo_activo) {
      bloqueos.push(`El articulo "${item.nombre}" ya no esta activo en la tienda.`);
    } else if (item.agotado) {
      bloqueos.push(`El articulo "${item.nombre}" esta agotado.`);
    } else if (item.supera_stock) {
      bloqueos.push(`La cantidad de "${item.nombre}" supera el stock disponible.`);
    }
  }

  return {
    subtotalCita,
    subtotalArticulos,
    totalGeneral,
    puedeCrearPedido: bloqueos.length === 0 && totalGeneral > 0,
    bloqueos
  };
}

module.exports = {
  normalizeSelectedAppointment,
  normalizeCreateOrderPayload,
  buildOrderSummary,
  appointmentSubtotal,
  cartSubtotal
};
