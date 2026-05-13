class StoreError extends Error {
  constructor(message, status = 400, code = 'STORE_ERROR') {
    super(message);
    this.name = 'StoreError';
    this.status = status;
    this.code = code;
  }
}

module.exports = { StoreError };
