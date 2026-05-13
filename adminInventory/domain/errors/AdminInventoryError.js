class AdminInventoryError extends Error {
  constructor(message, status = 400, code = 'ADMIN_INVENTORY_ERROR') {
    super(message);
    this.name = 'AdminInventoryError';
    this.status = status;
    this.code = code;
  }
}

module.exports = { AdminInventoryError };
