async function addClientCartItem(dependencies, sessionUser, payload) {
  const clientContext = await dependencies.storeRepository.resolveClientContext(sessionUser);
  const normalized = dependencies.rules.normalizeAddToCartPayload(payload);
  const cart = await dependencies.storeRepository.ensureActiveCart(clientContext.primaryClientId);

  await dependencies.storeRepository.addItemToCart(cart.id, normalized.articulo_id, normalized.cantidad);
  const carrito = await dependencies.storeRepository.getActiveCartForClient(clientContext.primaryClientId);

  return { carrito };
}

module.exports = { addClientCartItem };
