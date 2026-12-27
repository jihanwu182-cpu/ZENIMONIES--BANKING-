
const pool = require('../config/database');
// ============================================================
// TERMII SMS DELIVERY WEBHOOK
// ============================================================

const handleTermiiDeliveryReport = async (req, res) => {
  try {
    const secret = process.env.TERMII_WEBHOOK_SECRET;
    const signature = req.get('x-termii-signature');

    if (secret && signature && Buffer.isBuffer(req.rawBody)) {
      const expected = crypto
        .createHmac('sha512', secret)
        .update(req.rawBody)
        .digest('hex');

      const sigBuf = Buffer.from(signature, 'utf8');
      const expBuf = Buffer.from(expected, 'utf8');

      if (
        sigBuf.length !== expBuf.length ||
        !crypto.timingSafeEqual(sigBuf, expBuf)
      ) {
        console.warn('[TERMII WEBHOOK] Invalid X-Termii-Signature');
        return res.status(401).json({ success: false });
      }
    }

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

    return res.status(200).json({
      success: false,
      received: true,
    });
  }
};

module.exports = {
  handleTermiiDeliveryReport,
};
