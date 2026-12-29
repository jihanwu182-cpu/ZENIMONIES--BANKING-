const { MongoClient } = require('mongodb');
const pool = require('../config/database');

let mongoClient;

async function getMongoCollection() {
  if (!process.env.MONGODB_URI) {
    throw new Error('MONGODB_URI is not configured.');
  }

  if (!mongoClient) {
    mongoClient = new MongoClient(process.env.MONGODB_URI);
    await mongoClient.connect();
  }

  return mongoClient.db('zenimonies_ai').collection('error_playbooks');
}

async function getVoyageEmbedding(text) {
  if (!process.env.VOYAGE_API_KEY) {
    throw new Error('VOYAGE_API_KEY is not configured.');
  }

  const response = await fetch('https://voyageai.com', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${process.env.VOYAGE_API_KEY}`,
    },
    body: JSON.stringify({
      input: [text],
      model: 'voyage-3-lite',
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Voyage AI error (${response.status}): ${errorText}`);
  }

  const payload = await response.json();
  return payload.data[0].embedding;
}

async function findCustomerTransaction(customerId, transactionReference) {
  if (!customerId) return null;

  if (transactionReference) {
    const exactResult = await pool.query(
      `
      SELECT
        transaction_id,
        transaction_reference,
        transaction_type,
        transaction_amount,
        transaction_currency,
        transaction_status,
        transaction_description,
        recipient_name,
        recipient_bank_name,
        bank_transfer_status,
        failure_reason,
        transaction_created_at
      FROM agent_transactions_view
      WHERE customer_id = $1
        AND (
          LOWER(transaction_reference) = LOWER($2)
          OR LOWER(provider_reference) = LOWER($2)
        )
      LIMIT 1
      `,
      [customerId, transactionReference.trim()]
    );

    if (exactResult.rows.length > 0) {
      return exactResult.rows[0];
    }
  }

  const latestResult = await pool.query(
    `
    SELECT
      transaction_id,
      transaction_reference,
      transaction_type,
      transaction_amount,
      transaction_currency,
      transaction_status,
      transaction_description,
      recipient_name,
      recipient_bank_name,
      bank_transfer_status,
      failure_reason,
      transaction_created_at
    FROM agent_transactions_view
    WHERE customer_id = $1
    ORDER BY transaction_created_at DESC
    LIMIT 1
    `,
    [customerId]
  );

  return latestResult.rows[0] || null;
}

function getStatusFallback(tx) {
  const status = tx
    ? (tx.bank_transfer_status || tx.transaction_status || '').toUpperCase()
    : 'UNKNOWN';

  if (status === 'SUCCESS' || status === 'COMPLETED') {
    return {
      code: 'TX_SUCCESS',
      title: 'Transaction Completed',
      explanation: `Your ${tx.transaction_type} of ₦${tx.transaction_amount} succeeded on our end.`,
      nextStep:
        'If the recipient has not seen the credit yet, share your receipt reference with their bank.',
      escalateToHuman: false,
      confidence: 1,
    };
  }

  if (status === 'PENDING' || status === 'PROCESSING') {
    return {
      code: 'TX_PENDING',
      title: 'Awaiting Bank Confirmation',
      explanation: `Your ${tx.transaction_type} of ₦${tx.transaction_amount} is currently waiting for bank network confirmation.`,
      nextStep:
        'Most pending transfers complete or reverse automatically within 15 to 30 minutes.',
      escalateToHuman: false,
      confidence: 1,
    };
  }

  if (status === 'FAILED' || status === 'REVERSED') {
    return {
      code: 'TX_FAILED',
      title: 'Transaction Failed or Reversed',
      explanation: `Your ${tx.transaction_type} of ₦${tx.transaction_amount} did not go through (${tx.failure_reason || 'bank network delay'}).`,
      nextStep:
        'Your funds are safe and any debited amount reverses automatically to your Zenimonies wallet.',
      escalateToHuman: false,
      confidence: 1,
    };
  }

  return {
    code: 'GENERAL_CHECK',
    title: 'Transaction Under Review',
    explanation: 'Your transaction is currently being verified with our banking partner.',
    nextStep:
      'Please wait 5 to 10 minutes and check your receipt again, or reply to chat with our support team.',
    escalateToHuman: false,
    confidence: 0,
  };
}

async function diagnosePaymentIssue({ customerId, transactionReference, userMessage }) {
  const tx = await findCustomerTransaction(customerId, transactionReference);

  const queryParts = [
    userMessage ? `Customer message: ${userMessage}` : '',
    tx ? `Transaction type: ${tx.transaction_type}` : '',
    tx ? `Status: ${tx.bank_transfer_status || tx.transaction_status}` : '',
    tx && tx.failure_reason ? `Failure reason: ${tx.failure_reason}` : '',
    tx && tx.recipient_bank_name ? `Bank: ${tx.recipient_bank_name}` : '',
  ].filter(Boolean);

  const combinedQuery =
    queryParts.join('. ') || 'General digital payment or bank transfer delay in Nigeria';

  let diagnosis = null;

  try {
    const queryVector = await getVoyageEmbedding(combinedQuery);
    const collection = await getMongoCollection();

    const matches = await collection
      .aggregate([
        {
          $vectorSearch: {
            index: 'playbook_vector_index',
            path: 'embedding',
            queryVector,
            numCandidates: 20,
            limit: 1,
          },
        },
        {
          $project: {
            _id: 0,
            code: 1,
            title: 1,
            plainEnglishExplanation: 1,
            userAction: 1,
            escalateToHuman: 1,
            score: { $meta: 'vectorSearchScore' },
          },
        },
      ])
      .toArray();

    if (matches.length > 0 && (matches[0].score || 0) >= 0.65) {
      const playbook = matches[0];
      diagnosis = {
        code: playbook.code,
        title: playbook.title,
        explanation: playbook.plainEnglishExplanation,
        nextStep: playbook.userAction,
        escalateToHuman: Boolean(playbook.escalateToHuman),
        confidence: Number((playbook.score || 0).toFixed(3)),
      };
    }
  } catch (aiError) {
    console.warn('[AI Support] Falling back to status diagnosis:', aiError.message);
  }

  if (!diagnosis) {
    diagnosis = getStatusFallback(tx);
  }

  return {
    transaction: tx
      ? {
          reference: tx.transaction_reference,
          type: tx.transaction_type,
          amount: tx.transaction_amount,
          currency: tx.transaction_currency,
          status: tx.bank_transfer_status || tx.transaction_status,
          recipientName: tx.recipient_name || null,
          recipientBank: tx.recipient_bank_name || null,
          failureReason: tx.failure_reason || null,
          createdAt: tx.transaction_created_at,
        }
      : null,
    diagnosis,
  };
}

module.exports = {
  getVoyageEmbedding,
  diagnosePaymentIssue,
};
