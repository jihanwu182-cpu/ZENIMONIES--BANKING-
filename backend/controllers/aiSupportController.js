const pool = require('../config/database');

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

    // 1. Check the customer's real transaction in PostgreSQL
    const txResult = transactionReference
      ? await pool.query(
          `SELECT transaction_reference, transaction_type, transaction_amount,
                  transaction_status, bank_transfer_status, failure_reason
           FROM agent_transactions_view
           WHERE customer_id = $1
             AND (
               LOWER(transaction_reference) = LOWER($2)
               OR LOWER(provider_reference) = LOWER($2)
             )
           LIMIT 1`,
          [customerId, transactionReference.trim()]
        )
      : await pool.query(
          `SELECT transaction_reference, transaction_type, transaction_amount,
                  transaction_status, bank_transfer_status, failure_reason
           FROM agent_transactions_view
           WHERE customer_id = $1
           ORDER BY transaction_created_at DESC
           LIMIT 1`,
          [customerId]
        );

    const tx = txResult.rows[0] || null;
    const status = tx
      ? (tx.bank_transfer_status || tx.transaction_status || '').toUpperCase()
      : 'UNKNOWN';

    // 2. Plain-English diagnosis based on real transaction status
    let diagnosis = 'We are checking your payment with our banking partner.';
    let nextStep = 'Please wait 10 minutes and check your receipt again.';

    if (status === 'SUCCESS' || status === 'COMPLETED') {
      diagnosis = `Your ${tx.transaction_type} of ₦${tx.transaction_amount} succeeded on our end.`;
      nextStep = 'If the receiver has not seen it yet, share your receipt reference with their bank.';
    } else if (status === 'PENDING' || status === 'PROCESSING') {
      diagnosis = `Your ${tx.transaction_type} of ₦${tx.transaction_amount} is currently waiting for bank confirmation.`;
      nextStep = 'Most pending transfers complete or reverse automatically within 15 to 30 minutes.';
    } else if (status === 'FAILED' || status === 'REVERSED') {
      diagnosis = `Your ${tx.transaction_type} of ₦${tx.transaction_amount} did not go through (${tx.failure_reason || 'bank network issue'}).`;
      nextStep = 'Your money is safe and any debited amount reverses automatically to your wallet.';
    }

    // 3. Optional: Record the AI reply into support_messages if linked to a ticket
    if (ticketId) {
      await pool.query(
        `INSERT INTO support_messages (ticket_id, sender_type, message, is_internal)
         VALUES ($1, 'assistant', $2, FALSE)`,
        [ticketId, `${diagnosis} ${nextStep}`]
      );
    }

    return res.status(200).json({
      success: true,
      transaction: tx,
      diagnosis,
      nextStep,
      userMessage: userMessage || null,
    });
  } catch (error) {
    console.error('[AI Support] Error:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Unable to check transaction right now.',
    });
  }
};

module.exports = { handleAiDiagnose };
