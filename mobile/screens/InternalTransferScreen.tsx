import React, { useEffect, useRef, useState } from 'react';

import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

import { Ionicons } from '@expo/vector-icons';

const GREEN = '#00843D';
const BG = '#F6F8F3';
const WHITE = '#FFFFFF';
const TEXT = '#172018';
const MUTED = '#858B83';
const BORDER = '#E9EDE5';

export type InternalTransferRecipient = {
  name: string;
  phone: string;
};

export type InternalTransferScreenProps = {
  onVerifyRecipient: (
    phone: string
  ) => Promise<InternalTransferRecipient>;

  onContinue: (payload: {
    recipient: InternalTransferRecipient;
    amount: number;
    narration: string;
  }) => void;

  onBack?: () => void;
};

const normalizeRecipientPhone = (value: string): string => {
  let digits = value.replace(/\D/g, '');

  if (digits.startsWith('234')) {
    digits = digits.slice(3);
    if (digits && !digits.startsWith('0')) {
      digits = `0${digits}`;
    }
  }

  return digits.slice(0, 11);
};

const isValidNigerianPhone = (value: string): boolean =>
  /^0[789][01]\d{8}$/.test(value);

export default function InternalTransferScreen({
  onVerifyRecipient,
  onContinue,
  onBack,
}: InternalTransferScreenProps) {
  const [phone, setPhone] = useState('');
  const [recipient, setRecipient] =
    useState<InternalTransferRecipient | null>(null);

  const [amountText, setAmountText] = useState('');
  const [narration, setNarration] = useState('');

  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState('');

  const verifyRequestIdRef = useRef(0);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // ======================================================
  // RECIPIENT PHONE
  // ======================================================

  const handlePhoneChange = (value: string) => {
    verifyRequestIdRef.current += 1;
    const digits = normalizeRecipientPhone(value);

    setPhone(digits);
    setRecipient(null);
    setError('');
  };

  // ======================================================
  // VERIFY RECIPIENT
  // ======================================================

  const handleVerify = async () => {
    if (verifying) return;

    setError('');
    setRecipient(null);

    if (!isValidNigerianPhone(phone)) {
      setError('Enter a valid 11-digit Nigerian phone number.');
      return;
    }

    const requestId = ++verifyRequestIdRef.current;

    try {
      setVerifying(true);

      const resolved = await onVerifyRecipient(phone);

      if (
        !isMountedRef.current ||
        requestId !== verifyRequestIdRef.current
      ) {
        return;
      }

      if (!resolved?.name || !resolved?.phone) {
        throw new Error(
          'Recipient verification returned incomplete details.'
        );
      }

      setRecipient(resolved);
    } catch (err: any) {
      if (
        !isMountedRef.current ||
        requestId !== verifyRequestIdRef.current
      ) {
        return;
      }

      setError(
        err?.message ||
          'Unable to verify this recipient. Please check the phone number and try again.'
      );
    } finally {
      if (
        isMountedRef.current &&
        requestId === verifyRequestIdRef.current
      ) {
        setVerifying(false);
      }
    }
  };

  // ======================================================
  // AMOUNT
  // ======================================================

  const handleAmountChange = (value: string) => {
    let clean = value.replace(/[^0-9.]/g, '');

    const dot = clean.indexOf('.');

    if (dot >= 0) {
      clean =
        clean.slice(0, dot + 1) +
        clean.slice(dot + 1).replace(/\./g, '');

      clean = clean.slice(0, dot + 3);
    }

    setAmountText(clean);
    setError('');
  };

  const numericAmount = Number(amountText);
  const roundedAmount = Number.isFinite(numericAmount)
    ? Math.round(numericAmount * 100) / 100
    : 0;

  const canVerify = isValidNigerianPhone(phone) && !verifying;

  const canContinue =
    !!recipient && roundedAmount > 0 && !verifying;

  // ======================================================
  // CONTINUE
  // ======================================================

  const handleContinue = () => {
    setError('');

    if (!recipient) {
      setError('Please verify the recipient first.');
      return;
    }

    if (!Number.isFinite(roundedAmount) || roundedAmount <= 0) {
      setError('Enter a valid transfer amount.');
      return;
    }

    onContinue({
      recipient,
      amount: roundedAmount,
      narration: narration.trim(),
    });
  };

  // ======================================================
  // UI
  // ======================================================

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="dark-content" backgroundColor={BG} />

      <KeyboardAvoidingView
        style={styles.keyboard}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* HEADER */}

          <View style={styles.header}>
            {onBack && (
              <TouchableOpacity
                onPress={onBack}
                style={styles.backButton}
                accessibilityRole="button"
                accessibilityLabel="Go back"
              >
                <Ionicons name="chevron-back" size={24} color={GREEN} />
              </TouchableOpacity>
            )}

            <View style={styles.headerTextWrap}>
              <Text style={styles.title}>Send to ZENIMONIES</Text>

              <Text style={styles.subtitle}>
                Transfer money instantly to another account.
              </Text>
            </View>
          </View>

          {/* FORM */}

          <View style={styles.formCard}>
            <Text style={styles.fieldLabel}>
              Recipient Phone Number
            </Text>

            <View style={styles.phoneRow}>
              <View style={styles.phoneInputWrap}>
                <TextInput
                  value={phone}
                  onChangeText={handlePhoneChange}
                  placeholder="Enter 11-digit phone number"
                  placeholderTextColor="#A2AAA1"
                  keyboardType="phone-pad"
                  returnKeyType="done"
                  onSubmitEditing={() => {
                    if (canVerify) {
                      void handleVerify();
                    }
                  }}
                  maxLength={20}
                  style={styles.phoneInput}
                  editable={!verifying}
                />
              </View>

              <TouchableOpacity
                style={[
                  styles.verifyButton,
                  !canVerify && styles.verifyDisabled,
                ]}
                onPress={handleVerify}
                disabled={!canVerify}
                accessibilityRole="button"
                accessibilityLabel="Verify recipient phone number"
                accessibilityState={{ disabled: !canVerify }}
              >
                {verifying ? (
                  <ActivityIndicator size="small" color={WHITE} />
                ) : (
                  <Text style={styles.verifyText}>Verify</Text>
                )}
              </TouchableOpacity>
            </View>

            {/* VERIFIED RECIPIENT */}

            {recipient && (
              <View style={styles.verifiedCard}>
                <View style={styles.verifiedIcon}>
                  <Ionicons
                    name="checkmark-circle"
                    size={21}
                    color={GREEN}
                  />
                </View>

                <View style={styles.verifiedTextWrap}>
                  <Text style={styles.recipientName}>
                    {recipient.name}
                  </Text>

                  <Text style={styles.recipientPhone}>
                    {recipient.phone}
                  </Text>

                  <Text style={styles.verifiedLabel}>
                    Account verified
                  </Text>
                </View>
              </View>
            )}

            {/* AMOUNT & NARRATION */}

            {recipient && (
              <>
                <Text
                  style={[styles.fieldLabel, styles.amountLabel]}
                >
                  Amount
                </Text>

                <View style={styles.amountInputWrap}>
                  <Text style={styles.currency}>₦</Text>

                  <TextInput
                    value={amountText}
                    onChangeText={handleAmountChange}
                    placeholder="0.00"
                    placeholderTextColor="#A2AAA1"
                    keyboardType="decimal-pad"
                    style={styles.amountInput}
                  />
                </View>

                <Text style={styles.fieldLabel}>
                  Narration (Optional)
                </Text>

                <TextInput
                  value={narration}
                  onChangeText={setNarration}
                  placeholder="What's this transfer for?"
                  placeholderTextColor="#A2AAA1"
                  maxLength={80}
                  style={styles.narrationInput}
                />
              </>
            )}
          </View>

          {/* ERROR */}

          {error ? (
            <View style={styles.errorBox}>
              <Ionicons name="alert-circle" size={18} color="#B42318" />

              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          {/* SECURITY NOTICE — NEUTRAL BACKGROUND */}

          <View style={styles.notice}>
            <Ionicons
              name="shield-checkmark"
              size={19}
              color={GREEN}
            />

            <Text style={styles.noticeText}>
              Confirm the recipient's name before proceeding. Transfers
              can only be completed after recipient verification.
            </Text>
          </View>
        </ScrollView>

        {/* FOOTER */}

        <View style={styles.footer}>
          <TouchableOpacity
            style={[
              styles.continueButton,
              !canContinue && styles.continueDisabled,
            ]}
            onPress={handleContinue}
            disabled={!canContinue}
            accessibilityRole="button"
            accessibilityLabel="Continue to transfer confirmation"
            accessibilityState={{ disabled: !canContinue }}
          >
            <Text style={styles.continueText}>Continue</Text>

            <Ionicons name="arrow-forward" size={20} color={WHITE} />
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

// ======================================================
// STYLES
// ======================================================

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: BG,
  },

  keyboard: {
    flex: 1,
  },

  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 24,
  },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 22,
  },

  backButton: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: WHITE,
    borderWidth: 1,
    borderColor: BORDER,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },

  headerTextWrap: {
    flex: 1,
  },

  title: {
    fontSize: 23,
    fontWeight: '800',
    color: TEXT,
  },

  subtitle: {
    fontSize: 13,
    color: MUTED,
    marginTop: 5,
    lineHeight: 19,
  },

  formCard: {
    backgroundColor: WHITE,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 16,
  },

  fieldLabel: {
    color: TEXT,
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 9,
  },

  phoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },

  phoneInputWrap: {
    flex: 1,
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 13,
    paddingHorizontal: 12,
    backgroundColor: WHITE,
  },

  phoneInput: {
    flex: 1,
    color: TEXT,
    fontSize: 14,
    paddingVertical: 10,
  },

  verifyButton: {
    minWidth: 78,
    height: 50,
    borderRadius: 12,
    backgroundColor: GREEN,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },

  verifyDisabled: {
    opacity: 0.45,
  },

  verifyText: {
    color: WHITE,
    fontSize: 14,
    fontWeight: '800',
  },

  // No light-green verification background

  verifiedCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: WHITE,
    borderRadius: 14,
    padding: 13,
    marginTop: 15,
    borderWidth: 1,
    borderColor: BORDER,
  },

  verifiedIcon: {
    marginRight: 10,
  },

  verifiedTextWrap: {
    flex: 1,
  },

  recipientName: {
    color: TEXT,
    fontSize: 15,
    fontWeight: '800',
  },

  recipientPhone: {
    color: MUTED,
    fontSize: 12,
    marginTop: 3,
  },

  verifiedLabel: {
    color: GREEN,
    fontSize: 11,
    fontWeight: '700',
    marginTop: 5,
  },

  amountLabel: {
    marginTop: 19,
  },

  amountInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 13,
    minHeight: 54,
    paddingHorizontal: 14,
    marginBottom: 16,
    backgroundColor: WHITE,
  },

  currency: {
    fontSize: 22,
    fontWeight: '800',
    color: GREEN,
    marginRight: 8,
  },

  amountInput: {
    flex: 1,
    color: TEXT,
    fontSize: 22,
    fontWeight: '700',
    paddingVertical: 9,
  },

  narrationInput: {
    minHeight: 50,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 13,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    color: TEXT,
    backgroundColor: WHITE,
  },

  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF1F0',
    borderRadius: 12,
    padding: 12,
    marginTop: 14,
    gap: 8,
  },

  errorText: {
    flex: 1,
    color: '#B42318',
    fontSize: 13,
    lineHeight: 18,
  },

  // Neutral notice background — no light green

  notice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: WHITE,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 14,
    padding: 14,
    marginTop: 16,
    gap: 10,
  },

  noticeText: {
    flex: 1,
    color: MUTED,
    fontSize: 12,
    lineHeight: 18,
  },

  footer: {
    backgroundColor: BG,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 12,
  },

  continueButton: {
    minHeight: 54,
    borderRadius: 14,
    backgroundColor: GREEN,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
  },

  continueDisabled: {
    opacity: 0.45,
  },

  continueText: {
    color: WHITE,
    fontSize: 15,
    fontWeight: '800',
  },
});