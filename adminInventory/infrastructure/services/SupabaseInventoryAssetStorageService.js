const { deleteByPublicUrl, uploadBufferToSupabase } = require('../../../services/supabaseStorage');

class SupabaseInventoryAssetStorageService {
  async uploadArticleImage(file) {
    return uploadBufferToSupabase({
      buffer: file.buffer,
      originalName: file.originalname,
      mimeType: file.mimetype,
      folder: 'inventario/articulos'
    });
  }

  async safeDeleteByPublicUrl(publicUrl) {
    if (!publicUrl) {
      return;
    }

    try {
      await deleteByPublicUrl(publicUrl);
    } catch (error) {
      console.warn('No se pudo eliminar una imagen anterior del inventario:', error.message);
    }
  }
}

module.exports = { SupabaseInventoryAssetStorageService };
