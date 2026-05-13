async function changeAdminInventoryArticleStatus(dependencies, sessionUser, identifier, payload) {
  await dependencies.inventoryRepository.resolveAdminContext(sessionUser);
  const existing = await dependencies.inventoryRepository.findArticleById(identifier);

  if (!existing) {
    throw new dependencies.AdminInventoryError('No encontramos el articulo solicitado', 404, 'ARTICLE_NOT_FOUND');
  }

  const normalized = dependencies.catalog.normalizeStatusPayload(payload);
  await dependencies.inventoryRepository.changeArticleStatus(existing.id, normalized.activo);
  const updated = await dependencies.inventoryRepository.findArticleById(existing.id);

  return { articulo: updated };
}

module.exports = { changeAdminInventoryArticleStatus };
