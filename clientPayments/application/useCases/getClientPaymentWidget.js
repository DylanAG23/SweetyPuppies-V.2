async function getClientPaymentWidget(dependencies, sessionUser, query) {
  const clientContext = await dependencies.paymentsRepository.resolveClientContext(sessionUser);
  const orderId = dependencies.rules.normalizePaymentWidgetQuery(query);
  const pedido = await dependencies.paymentsRepository.findOrderPaymentDetail(clientContext.clientIds, orderId);

  if (!pedido) {
    throw new dependencies.PaymentError(
      'No encontramos un pedido pendiente o reciente para mostrar el pago simulado',
      404,
      'ORDER_NOT_FOUND'
    );
  }

  return {
    pedido,
    metodosPago: dependencies.rules.PAYMENT_METHODS
  };
}

module.exports = { getClientPaymentWidget };
