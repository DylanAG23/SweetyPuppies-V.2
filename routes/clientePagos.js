const express = require('express');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');
const { createClientPaymentsModule } = require('../clientPayments');

const router = express.Router();
const { controller } = createClientPaymentsModule();

router.use(authenticateToken, authorizeRoles('cliente'));

router.get('/widget', controller.getWidget);
router.post('/confirmar', controller.confirmPayment);

module.exports = router;
