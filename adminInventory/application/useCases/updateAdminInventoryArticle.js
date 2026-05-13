async function uploadOptionalAsset(assetStorageService, file) {
  if (!file) {
    return null;
  }

  const asset = await assetStorageService.uploadArticleImage(file);
  return asset.publicUrl;
}

async function updateAdminInventoryArticle(dependencies, sessionUser, identifier, payload, files = {}) {
  await dependencies.inventoryRepository.resolveAdminContext(sessionUser);
  const existing = await dependencies.inventoryRepository.findArticleById(identifier);

  if (!existing) {
    throw new dependencies.AdminInventoryError('No encontramos el articulo solicitado', 404, 'ARTICLE_NOT_FOUND');
  }

  const article = dependencies.catalog.normalizeArticlePayload(payload, { requireStock: false });
  const uploadedImageUrl = await uploadOptionalAsset(dependencies.assetStorageService, files.imagen);
  article.imagen_url = uploadedImageUrl || existing.imagen_url;
  const category = await dependencies.inventoryRepository.categoryExists(article.categoria_id);
  if (!category) {
    throw new dependencies.AdminInventoryError('La categoria seleccionada no existe', 404, 'CATEGORY_NOT_FOUND');
  }

  await dependencies.inventoryRepository.ensureSkuAvailable(article.sku, existing.id);
  await dependencies.inventoryRepository.updateArticle(existing.id, article);
  const updated = await dependencies.inventoryRepository.findArticleById(existing.id);

  if (uploadedImageUrl && existing.imagen_url) {
    await dependencies.assetStorageService.safeDeleteByPublicUrl(existing.imagen_url);
  }

  return { articulo: updated };
}

module.exports = { updateAdminInventoryArticle };
