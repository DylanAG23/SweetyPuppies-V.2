const { HistoryError } = require('../../domain/errors/HistoryError');

async function getClientStorePurchaseDetail(dependencies, sessionUser, orderId) {
  const clientContext = await dependencies.historyRepository.resolveClientContext(sessionUser);
  const compra = await dependencies.historyRepository.findStorePurchaseDetail(orderId, clientContext.clientIds);

  if (!compra) {
    throw new HistoryError('La compra solicitada no pertenece a tu historial', 404, 'STORE_PURCHASE_NOT_FOUND');
  }

  return { compra };
}

module.exports = { getClientStorePurchaseDetail };
