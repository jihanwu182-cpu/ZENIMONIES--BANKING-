
const pool = require('../config/database');

// ============================================================
// TERMII SMS DELIVERY WEBHOOK
// ============================================================

const handleTermiiDeliveryReport = async (req, res) => {
  try {
    const payload = req.body || {};

    // Log only safe delivery metadata.
    console.log('[TERMII DELIVERY REPORT]', {
      message_id: payload.message_id || null,
      status: payload.status || null,
      receiver: payload.receiver || null,
    });

    // Acknowledge the report.
    // Database persistence will be added after we confirm
    // the exact delivery-report fields sent by your Termii account.
    return res.status(200).json({
      success: true,
      received: true,
    });

  } catch (error) {
    console.error(
      '[TERMII WEBHOOK ERROR]',
      error.message
    );

    return res.status(500).json({
      success: false,
      message: 'Unable to process delivery report.',
    });
  }
};

module.exports = {
  handleTermiiDeliveryReport,
};
