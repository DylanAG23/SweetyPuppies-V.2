async function updateClientCartItem(dependencies, sessionUser, itemId, payload) {
  const clientContext = await dependencies.storeRepository.resolveClientContext(sessionUser);
  const normalized = dependencies.rules.normalizeUpdateCartItemPayload(payload);
  const cart = await dependencies.storeRepository.ensureActiveCart(clientContext.primaryClientId);

  await dependencies.storeRepository.updateCartItemQuantity(cart.id, itemId, normalized.cantidad);
  const carrito = await dependencies.storeRepository.getActiveCartForClient(clientContext.primaryClientId);

  return { carrito };
}

module.exports = { updateClientCartItem };
