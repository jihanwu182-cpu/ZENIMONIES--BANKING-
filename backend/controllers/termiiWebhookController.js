
const pool = require('../config/database');
// ============================================================
// TERMII SMS DELIVERY WEBHOOK
// ============================================================

const handleTermiiDeliveryReport = async (req, res) => {
  try {
    const payload = req.body || {};

    console.log('[TERMII DELIVERY REPORT]', {
      message_id: payload.message_id || null,
      status: payload.status || null,
      receiver: payload.receiver || null,
      sender: payload.sender || null,
      network: payload.network || null,
      sent_at: payload.sent_at || null,
    });

    return res.status(200).json({
      success: true,
      received: true,
    });
  } catch (error) {
    console.error('[TERMII WEBHOOK ERROR]', error.message);

    // Return 200 so Termii does not repeatedly retry malformed pings
    return res.status(200).json({
      success: false,
      received: true,
    });
  }
};

module.exports = {
  handleTermiiDeliveryReport,
};
