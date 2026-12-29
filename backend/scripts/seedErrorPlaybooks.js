require('dotenv').config();
const { MongoClient } = require('mongodb');
const { getVoyageEmbedding } = require('../services/aiDiagnosisService');

const PLAYBOOKS = [
  {
    code: 'NIP_TIMEOUT',
    title: 'Interbank Transfer Network Delay (NIP Timeout)',
    sampleTriggers:
      'transfer pending, NIP timeout, destination bank did not respond, money debited not received, hanging transfer',
    plainEnglishExplanation:
      'Your bank transfer left Zenimonies, but the receiving bank network (NIBSS/NIP) took too long to confirm receipt.',
    userAction:
      'Please wait 15 to 30 minutes. Most delayed NIP transfers either complete automatically or reverse back into your Zenimonies wallet within 24 hours.',
    escalateToHuman: false,
  },
  {
    code: 'BENEFICIARY_BANK_DOWN',
    title: 'Receiving Bank Temporarily Unavailable',
    sampleTriggers:
      'bank unavailable, issuer or switch inoperative, destination bank downtime, cannot reach bank',
    plainEnglishExplanation:
      'The recipient bank is currently experiencing network downtime and cannot accept incoming transfers right now.',
    userAction:
      'If your wallet was debited, your funds are safe and will automatically reverse. Try sending again later or use an alternative bank account.',
    escalateToHuman: false,
  },
  {
    code: 'INVALID_ACCOUNT_OR_NAME',
    title: 'Incorrect Account Number or Bank Selected',
    sampleTriggers:
      'invalid account, account not found, wrong bank selected, transfer failed name mismatch',
    plainEnglishExplanation:
      'The receiving bank rejected the transfer because the account number does not match an active account at that bank.',
    userAction:
      'Double-check the 10-digit account number and confirm the exact bank name before retrying.',
    escalateToHuman: false,
  },
  {
    code: 'AIRTIME_DATA_VEND_DELAY',
    title: 'Telco Airtime or Data Delivery Delay',
    sampleTriggers:
      'airtime not received, data bundle pending, MTN Glo Airtel 9mobile delay, debited no data',
    plainEnglishExplanation:
      'Your payment succeeded, and we are waiting for the mobile network provider to confirm your airtime or data top-up.',
    userAction:
      'Dial your network balance code to check if it arrived silently. If not delivered within 10 minutes, it reverses automatically.',
    escalateToHuman: false,
  },
  {
    code: 'ELECTRICITY_TOKEN_DELAY',
    title: 'Electricity Meter Token Pending from DisCo',
    sampleTriggers:
      'electricity token not generated, prepaid meter pending, IKEDC EKEDC AEDC token delay, bill paid no token',
    plainEnglishExplanation:
      'Your bill payment went through, but the electricity distribution company (DisCo) has not returned the 20-digit meter token yet.',
    userAction:
      'Wait 5 to 10 minutes and refresh your transaction receipt—your token will appear automatically as soon as the DisCo responds.',
    escalateToHuman: false,
  },
  {
    code: 'DUPLICATE_DEBIT_CLAIM',
    title: 'Possible Double Debit on Single Transaction',
    sampleTriggers:
      'debited twice, double charge, charged two times for one transfer, duplicate transaction',
    plainEnglishExplanation:
      'It looks like two debit entries appeared for one payment attempt.',
    userAction:
      'We are flagging this for immediate Customer Care and ledger verification so any duplicate debit is refunded promptly.',
    escalateToHuman: true,
  },
  {
    code: 'KYC_LIMIT_EXCEEDED',
    title: 'Daily or Single Transfer Limit Exceeded',
    sampleTriggers:
      'limit exceeded, tier limit, cannot send high amount, upgrade KYC, transfer blocked limit',
    plainEnglishExplanation:
      'This transfer amount is above the transaction limit allowed for your current KYC verification tier.',
    userAction:
      'Open Profile -> KYC Verification to complete your next tier upgrade and unlock higher daily transfer limits.',
    escalateToHuman: false,
  },
];

async function seed() {
  const client = new MongoClient(process.env.MONGODB_URI);
  try {
    await client.connect();
    const collection = client.db('zenimonies_ai').collection('error_playbooks');

    console.log('Embedding and seeding ZENIMONIES error playbooks...');

    for (const item of PLAYBOOKS) {
      const textToEmbed = `${item.title}. ${item.sampleTriggers}. ${item.plainEnglishExplanation}`;
      const embedding = await getVoyageEmbedding(textToEmbed);

      await collection.updateOne(
        { code: item.code },
        {
          $set: {
            ...item,
            embedding,
            updatedAt: new Date(),
          },
        },
        { upsert: true }
      );

      console.log(`Seeded: ${item.code}`);
    }

    console.log('Done! Now create the Atlas Vector Search index named "playbook_vector_index" (512 dimensions, cosine) on collection "error_playbooks".');
  } finally {
    await client.close();
  }
}

seed().catch(console.error);
