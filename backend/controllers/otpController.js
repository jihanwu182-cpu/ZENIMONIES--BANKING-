
const crypto = require('crypto');
const pool = require('../config/database');

// ============================================================
// OTP SETTINGS
// ============================================================

const OTP_LENGTH = 6;
const OTP_EXPIRY_MINUTES = 10;
const MAX_OTP_ATTEMPTS = 5;

// ============================================================
// TERMII SETTINGS
// ============================================================

const TERMII_API_URL = 'https://api.ng.termii.com/api/sms/send';
const TERMII_SENDER_ID = 'OE Alert';
const TERMII_CHANNEL = 'dnd';
const TERMII_API_KEY = process.env.TERMII_API_KEY;

// ============================================================
// HELPERS
// ============================================================

const generateOtp = () => {
  return crypto
    .randomInt(0, 1000000)
    .toString()
    .padStart(OTP_LENGTH, '0');
};

const hashOtp = (otp) => {
  return crypto
    .createHash('sha256')
    .update(otp)
    .digest('hex');
};

// Convert Nigerian phone numbers to international format.
const normalizeNigerianPhone = (phone) => {
  const digits = String(phone || '').replace(/\D/g, '');

  if (/^0[789]\d{9}$/.test(digits)) {
    return `234${digits.slice(1)}`;
  }

  if (/^234[789]\d{9}$/.test(digits)) {
    return digits;
  }

  return null;
};

// ============================================================
// SEND SMS THROUGH TERMII DND
// ============================================================

const sendTermiiSms = async (phone, otp) => {
  if (!TERMII_API_KEY) {
    throw new Error('TERMII_API_KEY is not configured.');
  }

  const recipient = normalizeNigerianPhone(phone);

  if (!recipient) {
    throw new Error('Invalid Nigerian phone number.');
  }

  const message =
    `Your ZENIMONIES verification code is ${otp}. ` +
    'This code expires in 10 minutes. Do not share it with anyone.';

  const controller = new AbortController();

  const timeout = setTimeout(() => {
    controller.abort();
  }, 20000);

  try {
    const response = await fetch(TERMII_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        api_key: TERMII_API_KEY,
        to: recipient,
        from: TERMII_SENDER_ID,
        sms: message,
        type: 'plain',
        channel: TERMII_CHANNEL,
      }),
      signal: controller.signal,
    });

    const responseText = await response.text();

    let data;

    try {
      data = responseText ? JSON.parse(responseText) : {};
    } catch {
      throw new Error('Termii returned an invalid response.');
    }

    if (!response.ok || !data.message_id) {
      console.error(
        '[TERMII SMS ERROR]',
        JSON.stringify({
          httpStatus: response.status,
          message: data.message || 'SMS request failed',
        })
      );

      throw new Error(
        data.message || 'Termii could not send the SMS.'
      );
    }

    console.log(
      '[TERMII SMS ACCEPTED]',
      JSON.stringify({
        messageId: data.message_id,
        sender: TERMII_SENDER_ID,
        channel: TERMII_CHANNEL,
      })
    );

    return data;
  } catch (error) {
    if (error.name === 'AbortError') {
      throw new Error('Termii SMS request timed out.');
    }

    throw error;
  } finally {
    clearTimeout(timeout);
  }
};

// ============================================================
// SEND PHONE OTP
//
// POST /api/auth/send-phone-otp
// ============================================================

const sendPhoneOtp = async (req, res) => {
  const userId = req.user?.id;

  if (!userId) {
    return res.status(401).json({
      success: false,
      message: 'Authentication required.',
    });
  }

  let savedTokenId = null;

  try {
    const userResult = await pool.query(
      `
      SELECT
        id,
        phone,
        is_verified
      FROM users
      WHERE id = $1
      `,
      [userId]
    );

    if (userResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'User not found.',
      });
    }

    const user = userResult.rows[0];

    if (user.is_verified) {
      return res.status(400).json({
        success: false,
        message: 'Phone number is already verified.',
      });
    }

    if (!user.phone) {
      return res.status(400).json({
        success: false,
        message: 'No phone number is registered on this account.',
      });
    }

    if (!normalizeNigerianPhone(user.phone)) {
      return res.status(400).json({
        success: false,
        message: 'The registered phone number is invalid.',
      });
    }

    if (!TERMII_API_KEY) {
      console.error('TERMII_API_KEY is missing.');

      return res.status(500).json({
        success: false,
        message: 'SMS service is not configured.',
      });
    }

    // Invalidate previous unused phone OTPs.
    await pool.query(
      `
      UPDATE security_tokens
      SET used_at = CURRENT_TIMESTAMP
      WHERE user_id = $1
        AND token_type = 'phone_verification'
        AND used_at IS NULL
      `,
      [userId]
    );

    const otp = generateOtp();
    const tokenHash = hashOtp(otp);

    const expiresAt = new Date(
      Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000
    );

    // Store OTP hash before sending SMS.
    const tokenResult = await pool.query(
      `
      INSERT INTO security_tokens (
        user_id,
        token_hash,
        token_type,
        expires_at
      )
      VALUES (
        $1,
        $2,
        'phone_verification',
        $3
      )
      RETURNING id
      `,
      [userId, tokenHash, expiresAt]
    );

    savedTokenId = tokenResult.rows[0].id;

    // Send OTP using approved Termii DND channel.
    await sendTermiiSms(user.phone, otp);

    // Audit successful OTP request.
    await pool.query(
      `
      INSERT INTO audit_logs (
        user_id,
        action,
        description,
        ip_address,
        user_agent
      )
      VALUES (
        $1,
        'phone_otp_requested',
        $2,
        $3,
        $4
      )
      `,
      [
        userId,
        'Phone verification OTP sent through Termii DND.',
        req.ip || null,
        req.get('user-agent') || null,
      ]
    );

    return res.status(200).json({
      success: true,
      message:
        'Verification code has been sent to your registered phone number.',
      expires_in_minutes: OTP_EXPIRY_MINUTES,
    });
  } catch (error) {
    console.error(
      'Send phone OTP error:',
      error.message
    );

    // Invalidate the OTP if SMS sending fails.
    if (savedTokenId) {
      try {
        await pool.query(
          `
          UPDATE security_tokens
          SET used_at = CURRENT_TIMESTAMP
          WHERE id = $1
            AND used_at IS NULL
          `,
          [savedTokenId]
        );
      } catch (invalidateError) {
        console.error(
          'OTP invalidation error:',
          invalidateError.message
        );
      }
    }

    return res.status(502).json({
      success: false,
      message:
        'Unable to send verification code. Please try again.',
    });
  }
};

// ============================================================
// VERIFY PHONE OTP
//
// POST /api/auth/verify-phone
//
// Body:
// {
//   "otp": "123456"
// }
// ============================================================

const verifyPhoneOtp = async (req, res) => {
  const userId = req.user?.id;

  const otp = String(
    req.body?.otp || ''
  ).trim();

  if (!userId) {
    return res.status(401).json({
      success: false,
      message: 'Authentication required.',
    });
  }

  if (!/^\d{6}$/.test(otp)) {
    return res.status(400).json({
      success: false,
      message: 'OTP must contain exactly 6 digits.',
    });
  }

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const userResult = await client.query(
      `
      SELECT
        id,
        phone,
        is_verified
      FROM users
      WHERE id = $1
      FOR UPDATE
      `,
      [userId]
    );

    if (userResult.rows.length === 0) {
      await client.query('ROLLBACK');

      return res.status(404).json({
        success: false,
        message: 'User not found.',
      });
    }

    const user = userResult.rows[0];

    if (user.is_verified) {
      await client.query('ROLLBACK');

      return res.status(400).json({
        success: false,
        message: 'Phone number is already verified.',
      });
    }

    const tokenHash = hashOtp(otp);

    const tokenResult = await client.query(
      `
      SELECT
        id,
        token_hash,
        expires_at,
        used_at
      FROM security_tokens
      WHERE user_id = $1
        AND token_type = 'phone_verification'
        AND used_at IS NULL
      ORDER BY created_at DESC
      LIMIT 1
      FOR UPDATE
      `,
      [userId]
    );

    if (tokenResult.rows.length === 0) {
      await client.query('ROLLBACK');

      return res.status(400).json({
        success: false,
        message:
          'No active verification code found. Please request a new code.',
      });
    }

    const token = tokenResult.rows[0];

    // Check expiration.
    if (
      new Date(token.expires_at).getTime() <= Date.now()
    ) {
      await client.query(
        `
        UPDATE security_tokens
        SET used_at = CURRENT_TIMESTAMP
        WHERE id = $1
        `,
        [token.id]
      );

      await client.query('COMMIT');

      return res.status(400).json({
        success: false,
        message:
          'Verification code has expired. Please request a new code.',
      });
    }

    // Check OTP.
    if (token.token_hash !== tokenHash) {
      await client.query('ROLLBACK');

      return res.status(400).json({
        success: false,
        message: 'Invalid verification code.',
      });
    }

    // Mark OTP as used.
    await client.query(
      `
      UPDATE security_tokens
      SET used_at = CURRENT_TIMESTAMP
      WHERE id = $1
      `,
      [token.id]
    );

    // Verify user phone.
    await client.query(
      `
      UPDATE users
      SET
        is_verified = true,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $1
      `,
      [userId]
    );

    // Audit log.
    await client.query(
      `
      INSERT INTO audit_logs (
        user_id,
        action,
        description,
        ip_address,
        user_agent
      )
      VALUES (
        $1,
        'phone_verified',
        $2,
        $3,
        $4
      )
      `,
      [
        userId,
        'Phone number successfully verified using OTP.',
        req.ip || null,
        req.get('user-agent') || null,
      ]
    );

    await client.query('COMMIT');

    return res.status(200).json({
      success: true,
      message: 'Phone number verified successfully.',
      verified: true,
    });
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (_) {}

    console.error(
      'Verify phone OTP error:',
      error.message
    );

    return res.status(500).json({
      success: false,
      message: 'Unable to verify phone number.',
    });
  } finally {
    client.release();
  }
};

// ============================================================
// EXPORTS
// ============================================================

module.exports = {
  sendPhoneOtp,
  verifyPhoneOtp,
};
