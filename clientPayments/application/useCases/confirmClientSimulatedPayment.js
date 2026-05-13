async function confirmClientSimulatedPayment(dependencies, sessionUser, payload) {
  const clientContext = await dependencies.paymentsRepository.resolveClientContext(sessionUser);
  const normalized = dependencies.rules.normalizePaymentPayload(payload);
  const evaluation = dependencies.rules.evaluateSimulatedPayment(normalized);
  const result = await dependencies.paymentsRepository.confirmSimulatedPayment(clientContext, normalized, evaluation);

  if (result.aprobado) {
    try {
      await dependencies.notificationService.notifyApprovedStorePurchase({
        pedido: result.pedido
      });
    } catch (notificationError) {
      console.error('No se pudo enviar la notificacion de compra de tienda', notificationError);
    }
  }

  return result;
}

module.exports = { confirmClientSimulatedPayment };
