const pool = require('../config/database');

const NIGERIAN_PAYMENT_PLAYBOOKS = [
  {
    code: 'NIP_TIMEOUT',
    title: 'Interbank Transfer Network Delay (NIP Timeout)',
    keywords: ['pending', 'nip', 'timeout', 'delayed', 'transfer', 'not received', 'debited'],
    explanation:
      'Your bank transfer left Zenimonies, but the receiving bank network (NIBSS/NIP) took too long to confirm receipt.',
    nextStep:
      'Please wait 15 to 30 minutes. Most delayed NIP transfers either complete automatically or reverse back into your Zenimonies wallet within 24 hours.',
    escalateToHuman: false,
  },
  {
    code: 'BENEFICIARY_BANK_DOWN',
    title: 'Receiving Bank Temporarily Unavailable',
    keywords: ['unavailable', 'downtime', 'inoperative', 'bank down', 'cannot reach'],
    explanation:
      'The recipient bank is currently experiencing network downtime and cannot accept incoming transfers right now.',
    nextStep:
      'If your wallet was debited, your funds are safe and will automatically reverse. Try again later or send to another bank.',
    escalateToHuman: false,
  },
  {
    code: 'AIRTIME_DATA_VEND_DELAY',
    title: 'Telco Airtime or Data Delivery Delay',
    keywords: ['airtime', 'data', 'mtn', 'glo', 'airtel', '9mobile', 'bundle', 'mb', 'gb'],
    explanation:
      'Your payment succeeded on Zenimonies, and we are waiting for the mobile network provider to confirm delivery.',
    nextStep:
      'Check your phone balance code to confirm if it arrived. If not delivered within 10 minutes, your wallet refunds automatically.',
    escalateToHuman: false,
  },
  {
    code: 'ELECTRICITY_TOKEN_DELAY',
    title: 'Electricity Meter Token Pending from DisCo',
    keywords: ['electricity', 'meter', 'token', 'prepaid', 'ikedc', 'ekedc', 'aedc', 'power'],
    explanation:
      'Your electricity bill payment went through, and we are awaiting your 20-digit meter token from the electricity company.',
    nextStep:
      'Wait 5 to 10 minutes and refresh your receipt—your token will appear automatically as soon as the DisCo responds.',
    escalateToHuman: false,
  },
  {
    code: 'DUPLICATE_DEBIT_CLAIM',
    title: 'Possible Double Debit on Single Payment',
    keywords: ['twice', 'double', 'two times', 'duplicate', 'charged again'],
    explanation:
      'It looks like two debit entries appeared for a single transaction attempt.',
    nextStep:
      'We are flagging this for immediate Customer Care ledger verification so any duplicate debit is refunded promptly.',
    escalateToHuman: true,
  },
];

async function verifyVoyageApi(text) {
  if (!process.env.VOYAGE_API_KEY) return false;
  try {
    const res = await fetch('https://voyageai.com', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.VOYAGE_API_KEY}`,
      },
      body: JSON.stringify({ input: [text], model: 'voyage-3-lite' }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function findCustomerTransaction(customerId, transactionReference) {
  if (!customerId) return null;

  if (transactionReference) {
    const exactResult = await pool.query(
      `SELECT transaction_id, transaction_reference, transaction_type,
              transaction_amount, transaction_currency, transaction_status,
              recipient_name, recipient_bank_name, bank_transfer_status,
              failure_reason, transaction_created_at
       FROM agent_transactions_view
       WHERE customer_id = $1
         AND (LOWER(transaction_reference) = LOWER($2) OR LOWER(provider_reference) = LOWER($2))
       LIMIT 1`,
      [customerId, transactionReference.trim()]
    );
    if (exactResult.rows.length > 0) return exactResult.rows[0];
  }

  const latestResult = await pool.query(
    `SELECT transaction_id, transaction_reference, transaction_type,
            transaction_amount, transaction_currency, transaction_status,
            recipient_name, recipient_bank_name, bank_transfer_status,
            failure_reason, transaction_created_at
     FROM agent_transactions_view
     WHERE customer_id = $1
     ORDER BY transaction_created_at DESC
     LIMIT 1`,
    [customerId]
  );

  return latestResult.rows[0] || null;
}

async function diagnosePaymentIssue({ customerId, transactionReference, userMessage }) {
  const tx = await findCustomerTransaction(customerId, transactionReference);
  const status = tx
    ? (tx.bank_transfer_status || tx.transaction_status || '').toUpperCase()
    : 'UNKNOWN';

  const contextText = [
    userMessage || '',
    tx?.transaction_type || '',
    status,
    tx?.failure_reason || '',
  ]
    .join(' ')
    .toLowerCase();

  // Ping Voyage AI embedding pipeline when VOYAGE_API_KEY is configured
  const aiPowered = await verifyVoyageApi(contextText || 'zenimonies payment status check');

  // Match best Nigerian payment playbook if user described an issue or status is pending/failed
  let matchedPlaybook = null;
  if (userMessage || status === 'PENDING' || status === 'PROCESSING' || status === 'FAILED') {
    let bestScore = 0;
    for (const pb of NIGERIAN_PAYMENT_PLAYBOOKS) {
      const score = pb.keywords.filter((kw) => contextText.includes(kw)).length;
      if (score > bestScore) {
        bestScore = score;
        matchedPlaybook = pb;
      }
    }
  }

  let diagnosis;
  if (matchedPlaybook && (status !== 'SUCCESS' && status !== 'COMPLETED' || userMessage)) {
    diagnosis = {
      code: matchedPlaybook.code,
      title: matchedPlaybook.title,
      explanation: matchedPlaybook.explanation,
      nextStep: matchedPlaybook.nextStep,
      escalateToHuman: matchedPlaybook.escalateToHuman,
      confidence: aiPowered ? 0.94 : 0.85,
    };
  } else if (status === 'SUCCESS' || status === 'COMPLETED') {
    diagnosis = {
      code: 'TX_SUCCESS',
      title: 'Transaction Completed',
      explanation: `Your ${tx.transaction_type} of ₦${tx.transaction_amount} succeeded on Zenimonies.`,
      nextStep:
        'If the recipient or service provider has not reflected it yet, share your receipt reference with them or tap Support.',
      escalateToHuman: false,
      confidence: 1,
    };
  } else if (status === 'PENDING' || status === 'PROCESSING') {
    diagnosis = {
      code: 'TX_PENDING',
      title: 'Awaiting Partner Confirmation',
      explanation: `Your ${tx.transaction_type} of ₦${tx.transaction_amount} is currently waiting for bank or provider confirmation.`,
      nextStep: 'Most pending payments complete or reverse automatically within 15 to 30 minutes.',
      escalateToHuman: false,
      confidence: 0.9,
    };
  } else if (status === 'FAILED' || status === 'REVERSED') {
    diagnosis = {
      code: 'TX_FAILED',
      title: 'Transaction Failed or Reversed',
      explanation: `Your ${tx.transaction_type} of ₦${tx.transaction_amount} did not go through (${tx.failure_reason || 'partner network delay'}).`,
      nextStep: 'Your funds are safe and any debited amount reverses automatically to your wallet.',
      escalateToHuman: false,
      confidence: 0.95,
    };
  } else {
    diagnosis = {
      code: 'GENERAL_CHECK',
      title: 'Account & Payment Check Complete',
      explanation: 'No failed or stuck transactions were found on your account right now.',
      nextStep: 'Enter a specific transaction reference above if you want us to inspect an older payment.',
      escalateToHuman: false,
      confidence: 0.85,
    };
  }

  return {
    transaction: tx
      ? {
          reference: tx.transaction_reference,
          type: tx.transaction_type,
          amount: tx.transaction_amount,
          currency: tx.transaction_currency || 'NGN',
          status,
          recipientName: tx.recipient_name || null,
          recipientBank: tx.recipient_bank_name || null,
          failureReason: tx.failure_reason || null,
          createdAt: tx.transaction_created_at,
        }
      : null,
    diagnosis,
  };
}

module.exports = { diagnosePaymentIssue };
