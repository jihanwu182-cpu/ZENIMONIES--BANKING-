const pool = require('../config/database');
const { diagnosePaymentIssue } = require('../services/aiDiagnosisService');

const handleAiDiagnose = async (req, res) => {
  try {
    const customerId = req.userId;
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

    // Calls Voyage AI + MongoDB Atlas Vector Search + PostgreSQL transaction lookup
    const result = await diagnosePaymentIssue({
      customerId,
      transactionReference,
      userMessage,
    });

    // Optional: Record the AI reply into support_messages if linked to an open ticket
    if (ticketId) {
      const assistantMessage = `${result.diagnosis.title}: ${result.diagnosis.explanation} Next step: ${result.diagnosis.nextStep}`;

      await pool.query(
        `INSERT INTO support_messages (ticket_id, sender_type, message, is_internal)
         VALUES ($1, 'assistant', $2, FALSE)`,
        [ticketId, assistantMessage]
      );
    }

    return res.status(200).json({
      success: true,
      transaction: result.transaction,
      diagnosis: result.diagnosis.explanation,
      title: result.diagnosis.title,
      nextStep: result.diagnosis.nextStep,
      escalateToHuman: result.diagnosis.escalateToHuman,
      confidence: result.diagnosis.confidence,
    });
  } catch (error) {
    console.error('[AI Support] Diagnosis error:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Unable to run AI payment diagnosis right now.',
    });
  }
};

module.exports = { handleAiDiagnose };
