async function createClientOrder(dependencies, sessionUser, payload) {
  const clientContext = await dependencies.ordersRepository.resolveClientContext(sessionUser);
  const normalized = dependencies.rules.normalizeCreateOrderPayload(payload);
  const order = await dependencies.ordersRepository.createOrderFromSummary(clientContext, normalized);

  return { pedido: order };
}

module.exports = { createClientOrder };
