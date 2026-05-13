async function getClientCart(dependencies, sessionUser) {
  const clientContext = await dependencies.storeRepository.resolveClientContext(sessionUser);
  const carrito = await dependencies.storeRepository.getActiveCartForClient(clientContext.primaryClientId);

  return { carrito };
}

module.exports = { getClientCart };
