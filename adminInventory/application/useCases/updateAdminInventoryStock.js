async function updateAdminInventoryStock(dependencies, sessionUser, identifier, payload) {
  const admin = await dependencies.inventoryRepository.resolveAdminContext(sessionUser);
  const existing = await dependencies.inventoryRepository.findArticleById(identifier);

  if (!existing) {
    throw new dependencies.AdminInventoryError('No encontramos el articulo solicitado', 404, 'ARTICLE_NOT_FOUND');
  }

  const movement = dependencies.catalog.normalizeStockMovementPayload(payload);
  await dependencies.inventoryRepository.applyStockMovement(existing.id, admin.id, movement);

  const updated = await dependencies.inventoryRepository.findArticleById(existing.id);
  const movimientos = await dependencies.inventoryRepository.listArticleMovements(existing.id, 20);

  return {
    articulo: {
      ...updated,
      movimientos
    }
  };
}

module.exports = { updateAdminInventoryStock };
