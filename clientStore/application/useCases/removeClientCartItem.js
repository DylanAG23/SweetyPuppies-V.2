async function removeClientCartItem(dependencies, sessionUser, itemId) {
  const clientContext = await dependencies.storeRepository.resolveClientContext(sessionUser);
  const cart = await dependencies.storeRepository.ensureActiveCart(clientContext.primaryClientId);

  await dependencies.storeRepository.removeCartItem(cart.id, itemId);
  const carrito = await dependencies.storeRepository.getActiveCartForClient(clientContext.primaryClientId);

  return { carrito };
}

module.exports = { removeClientCartItem };
