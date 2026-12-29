const pool = require('../config/database');
const { diagnosePaymentIssue } = require('../services/aiDiagnosisService');

const handleAiDiagnose = async (req, res) => {
  try {
    const customerId = req.user?.id || req.body.userId;
    const { transactionReference, userMessage, ticketId } = req.body;

    if (!customerId) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required.',
      });
    }

    if (!transactionReference && !userMessage) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a transaction reference or describe your issue.',
      });
    }

    const result = await diagnosePaymentIssue({
      customerId,
      transactionReference,
      userMessage,
    });

    // Optional: If linked to an existing support ticket, record the assistant reply
    if (ticketId) {
      const assistantReply = `${result.diagnosis.title}: ${result.diagnosis.explanation} Next step: ${result.diagnosis.nextStep}`;

      await pool.query(
        `
        INSERT INTO support_messages (
          ticket_id,
          sender_type,
          message,
          is_internal
        )
        VALUES ($1, 'assistant', $2, FALSE)
        `,
        [ticketId, assistantReply]
      );
    }

    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    console.error('[AI Support] Diagnosis failed:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Unable to run AI payment check right now.',
    });
  }
};

module.exports = {
  handleAiDiagnose,
};
