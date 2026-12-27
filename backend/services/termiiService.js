const axios = require('axios');

const BASE_URL = (
  process.env.TERMII_BASE_URL ||
  'https://termii.com'
).replace(/\/+$/, '');

const API_KEY = process.env.TERMII_API_KEY;
const SENDER_ID = 'N-Alert';
const CHANNEL = 'dnd';

function formatPhone(phone) {
  let digits = String(phone || '').replace(/\D/g, '');

  if (digits.startsWith('0')) {
    digits = `234${digits.slice(1)}`;
  } else if (digits.startsWith('234')) {
    // Already in international format
  } else if (digits.length === 10) {
    digits = `234${digits}`;
  }

  return digits;
}

async function sendPhoneOtp({ phone, otp }) {
  if (!API_KEY) {
    throw new Error('Termii API key is not configured.');
  }

  const to = formatPhone(phone);

  if (!/^234[789]\d{9}$/.test(to)) {
    throw new Error('Invalid Nigerian phone number.');
  }

  try {
    const response = await axios.post(
      `${BASE_URL}/api/sms/send`,
      {
        api_key: API_KEY,
        to,
        from: SENDER_ID,
        sms: `Your ZENIMONIES verification code is ${otp}. This code expires in 10 minutes. Do not share it with anyone.`,
        type: 'plain',
        channel: CHANNEL,
      },
      { timeout: 30000 }
    );

    console.log('[TERMII SMS ACCEPTED]', {
      messageId: response.data?.message_id || null,
      phone: to,
      status: response.data?.message || null,
    });

    return response.data;
  } catch (error) {
    console.error('[TERMII SMS ERROR]', {
      status: error.response?.status,
      data: error.response?.data || error.message,
    });

    throw new Error(
      error.response?.data?.message ||
      'Unable to send verification SMS.'
    );
  }
}

module.exports = {
  sendPhoneOtp,
  formatPhone,
};
