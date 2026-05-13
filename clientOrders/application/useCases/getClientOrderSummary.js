async function getClientOrderSummary(dependencies, sessionUser, query) {
  const clientContext = await dependencies.ordersRepository.resolveClientContext(sessionUser);
  const selectedAppointmentId = dependencies.rules.normalizeSelectedAppointment(query);
  const [appointments, cart] = await Promise.all([
    dependencies.ordersRepository.listCurrentAppointments(clientContext.clientIds),
    dependencies.ordersRepository.getActiveCartForClient(clientContext.primaryClientId)
  ]);

  let appointment = null;
  const resolvedAppointmentId = selectedAppointmentId || null;

  if (resolvedAppointmentId) {
    appointment = await dependencies.ordersRepository.findCurrentAppointmentDetail(
      resolvedAppointmentId,
      clientContext.clientIds
    );

    if (!appointment) {
      throw new dependencies.OrderError(
        'La cita seleccionada no esta disponible para preparar el pedido',
        404,
        'APPOINTMENT_NOT_FOUND'
      );
    }
  }

  return {
    citasDisponibles: appointments,
    citaSeleccionada: appointment,
    carrito: cart,
    resumen: dependencies.rules.buildOrderSummary({
      appointment,
      cart
    })
  };
}

module.exports = { getClientOrderSummary };
