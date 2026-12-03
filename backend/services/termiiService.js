
const axios = require('axios');

const BASE_URL = (
  process.env.TERMII_BASE_URL ||
  'https://api.ng.termii.com/api'
).replace(/\/+$/, '');

const API_KEY = process.env.TERMII_API_KEY;

const SENDER_ID = 'N-Alert';
const CHANNEL = 'generic';

// ============================================================
// PHONE NUMBER FORMAT
// ============================================================

const formatPhone = (phone) => {
  const digits = String(phone || '').replace(/\D/g, '');

  if (/^0[789]\d{9}$/.test(digits)) {
    return `234${digits.substring(1)}`;
  }

  if (/^234[789]\d{9}$/.test(digits)) {
    return digits;
  }

  throw new Error('Invalid Nigerian phone number.');
};

// ============================================================
// SAFE TERMII ERROR LOGGING
// ============================================================

const logTermiiError = (error) => {
  const response = error.response;

  if (response) {
    const data = response.data || {};

    console.error(
      '[TERMII SMS ERROR]',
      JSON.stringify({
        http_status: response.status,
        error_code: data.code || data.error_code || null,
        message:
          data.message ||
          data.error ||
          data.detail ||
          null,
      }).slice(0, 2000)
    );

    return;
  }

  console.error('[TERMII CONNECTION ERROR]', {
    code: error.code || null,
    message: error.message || 'Unknown connection error',
  });
};

// ============================================================
// SEND PHONE OTP THROUGH TERMII DND
// ============================================================

const sendPhoneOtp = async ({ phone, otp }) => {
  if (!API_KEY) {
    throw new Error('TERMII_API_KEY is missing.');
  }

  if (!phone || !otp) {
    throw new Error(
      'Phone number and OTP are required.'
    );
  }

  if (!/^\d{6}$/.test(String(otp))) {
    throw new Error('OTP must contain exactly 6 digits.');
  }

  const recipient = formatPhone(phone);

  const message =
    `Your ZENIMONIES verification code is ${otp}. ` +
    'This code expires in 10 minutes. Do not share it with anyone.';

  try {
    const response = await axios.post(
      `${BASE_URL}/sms/send`,
      {
        api_key: API_KEY,
        to: recipient,
        from: SENDER_ID,
        sms: message,
        type: 'plain',
        channel: CHANNEL,
      },
      {
        headers: {
          'Content-Type': 'application/json',
        },
        timeout: 30000,
      }
    );

    console.log(
      '[TERMII DND SMS ACCEPTED]',
      JSON.stringify({
        sender: SENDER_ID,
        channel: CHANNEL,
        messageId: response.data?.message_id || null,
        code: response.data?.code || null,
      })
    );

    return response.data;

  } catch (error) {
    logTermiiError(error);

    throw new Error(
      'Termii could not process the phone verification SMS.'
    );
  }
};

// ============================================================
// EXPORTS
// ============================================================

module.exports = {
  sendPhoneOtp,
  formatPhone,
};
