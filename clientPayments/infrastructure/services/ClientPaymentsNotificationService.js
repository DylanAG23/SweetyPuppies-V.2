const { sendStorePurchaseEmail } = require('../../../services/emailService');

function extractEmailFromMailFrom(mailFrom) {
  const match = String(mailFrom || '').match(/<([^>]+)>/);
  return match ? match[1] : mailFrom || null;
}

class ClientPaymentsNotificationService {
  getAdministrativeEmail() {
    return process.env.MAIL_USER || extractEmailFromMailFrom(process.env.MAIL_FROM) || 'sweetypuppies01@gmail.com';
  }

  async notifyApprovedStorePurchase({ pedido }) {
    if (!pedido || !Array.isArray(pedido.items) || !pedido.items.length || Number(pedido.subtotalArticulos || 0) <= 0) {
      return [];
    }

    const tasks = [];
    const customerEmail = pedido.cliente?.email || null;
    const adminEmail = this.getAdministrativeEmail();

    if (customerEmail) {
      tasks.push(
        sendStorePurchaseEmail({
          email: customerEmail,
          pedido,
          recipientRole: 'cliente'
        })
      );
    }

    if (adminEmail) {
      tasks.push(
        sendStorePurchaseEmail({
          email: adminEmail,
          pedido,
          recipientRole: 'negocio'
        })
      );
    }

    return Promise.allSettled(tasks);
  }
}

module.exports = { ClientPaymentsNotificationService };
