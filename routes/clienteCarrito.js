const express = require('express');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');
const { createClientStoreModule } = require('../clientStore');

const router = express.Router();
const { controller } = createClientStoreModule();

router.use(authenticateToken, authorizeRoles('cliente'));

router.get('/', controller.getCart);
router.post('/items', controller.addCartItem);
router.patch('/items/:itemId', controller.updateCartItem);
router.delete('/items/:itemId', controller.removeCartItem);

module.exports = router;
