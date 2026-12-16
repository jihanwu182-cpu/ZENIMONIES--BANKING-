import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Keyboard,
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

export type TransferPinScreenProps = {
  amount: number;
  recipientName: string;
  recipientPhone: string;
  onConfirm: (pin: string) => Promise<void>;
  onBack: () => void;
};

const GREEN = '#07803F';
const BLACK = '#172018';
const MUTED = '#858B83';
const WHITE = '#FFFFFF';
const BORDER = '#DADADA';

const formatAmount = (value: number): string => {
  const safeValue = Number.isFinite(value) ? value : 0;
  return `₦${safeValue.toLocaleString('en-NG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

const isAmbiguousTransferError = (error: any): boolean => {
  if (!error) return false;

  if (error.ambiguous === true) return true;

  const statusCode = Number(
    error.status ?? error.httpStatus ?? error.response?.status ?? 0
  );
  if (statusCode === 202 || statusCode >= 500) return true;

  const code = String(error.code || '');
  if (
    ['ECONNABORTED', 'ETIMEDOUT', 'ECONNRESET', 'ERR_NETWORK'].includes(
      code
    )
  ) {
    return true;
  }

  if (error.name === 'AbortError') return true;

  const message = String(error.message || '').toLowerCase();
  return (
    message.includes('network request failed') ||
    message.includes('timed out') ||
    message.includes('timeout')
  );
};

export default function TransferPinScreen({
  amount,
  recipientName,
  recipientPhone,
  onConfirm,
  onBack,
}: TransferPinScreenProps) {
  const [pin, setPin] = useState('');
  const [loading, setLoading] = useState(false);
  const [transferLocked, setTransferLocked] = useState(false);

  const pinInputRef = useRef<TextInput>(null);
  const isSubmittingRef = useRef(false);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    const focusTimer = setTimeout(() => {
      pinInputRef.current?.focus();
    }, 100);

    return () => {
      isMountedRef.current = false;
      clearTimeout(focusTimer);
    };
  }, []);

  const handleConfirm = async () => {
    if (
      pin.length !== 4 ||
      loading ||
      transferLocked ||
      isSubmittingRef.current
    ) {
      return;
    }

    isSubmittingRef.current = true;
    const submittedPin = pin;

    Keyboard.dismiss();
    setPin('');
    setLoading(true);

    try {
      await onConfirm(submittedPin);
    } catch (error: any) {
      if (!isMountedRef.current) return;

      if (isAmbiguousTransferError(error)) {
        setTransferLocked(true);
        Alert.alert(
          'Transfer Status Unknown',
          error?.message ||
            'We could not confirm the final status of this transfer. Please check your transaction history before trying again.'
        );
      } else {
        Alert.alert(
          'Transfer Failed',
          error?.message ||
            'Unable to complete your transfer. Please try again.'
        );
      }
    } finally {
      isSubmittingRef.current = false;
      if (isMountedRef.current) {
        setLoading(false);
      }
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor={WHITE} />

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Back button */}
          <TouchableOpacity
            onPress={onBack}
            style={styles.backButton}
            disabled={loading}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <Text style={styles.backText}>‹</Text>
          </TouchableOpacity>

          {/* Compact PIN content */}
          <View style={styles.content}>
            <Text style={styles.title}>Transaction PIN</Text>

            <Text style={styles.subtitle}>
              Enter your 4-digit PIN to authorize this transfer.
            </Text>

            {/* Compact transfer summary */}
            <View style={styles.summary}>
              <Text style={styles.amountLabel}>TRANSFER AMOUNT</Text>
              <Text style={styles.amount}>{formatAmount(amount)}</Text>

              <View style={styles.summaryDivider} />

              <Text style={styles.recipientLabel}>Sending to</Text>
              <Text style={styles.recipientName}>{recipientName}</Text>
              <Text style={styles.recipientPhone}>{recipientPhone}</Text>
            </View>

            {transferLocked && (
              <View style={styles.warningCard}>
                <Text style={styles.warningText}>
                  We could not confirm the status of your transfer.
                  Please check your transaction history before
                  attempting another transfer.
                </Text>
              </View>
            )}

            {/* PIN entry */}
            <Text style={styles.pinLabel}>Enter transaction PIN</Text>

            <TouchableOpacity
              style={styles.pinContainer}
              activeOpacity={1}
              disabled={loading || transferLocked}
              onPress={() => pinInputRef.current?.focus()}
            >
              <View style={styles.pinBoxes}>
                {[0, 1, 2, 3].map((index) => (
                  <View
                    key={index}
                    style={[
                      styles.pinBox,
                      index < pin.length && styles.pinBoxFilled,
                      index === pin.length &&
                        pin.length < 4 &&
                        !transferLocked &&
                        styles.pinBoxActive,
                    ]}
                  >
                    <Text style={styles.pinDot}>
                      {index < pin.length ? '●' : ''}
                    </Text>
                  </View>
                ))}
              </View>

              <TextInput
                ref={pinInputRef}
                value={pin}
                onChangeText={(value) =>
                  setPin(value.replace(/\D/g, '').slice(0, 4))
                }
                keyboardType="number-pad"
                secureTextEntry
                maxLength={4}
                autoFocus
                editable={!loading && !transferLocked}
                autoComplete="off"
                textContentType="none"
                caretHidden
                contextMenuHidden
                style={styles.pinInput}
              />
            </TouchableOpacity>

            {/* Confirmation button appears after all digits are entered */}
            {(pin.length === 4 || loading) && !transferLocked && (
              <TouchableOpacity
                onPress={handleConfirm}
                disabled={loading}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel={`Confirm transfer of ${formatAmount(amount)}`}
                style={[
                  styles.confirmButton,
                  loading && styles.loadingButton,
                ]}
              >
                {loading ? (
                  <View style={styles.loadingRow}>
                    <ActivityIndicator color={WHITE} size="small" />
                    <Text style={styles.confirmText}>
                      Processing Transfer...
                    </Text>
                  </View>
                ) : (
                  <Text style={styles.confirmText}>
                    Confirm Transfer
                  </Text>
                )}
              </TouchableOpacity>
            )}

            <Text style={styles.securityText}>
              Your PIN is securely used to authorize this transaction.
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: WHITE,
  },

  flex: {
    flex: 1,
  },

  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingTop: 12,
    paddingBottom: 28,
  },

  backButton: {
    width: 44,
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: WHITE,
    alignItems: 'center',
    justifyContent: 'center',
  },

  backText: {
    color: GREEN,
    fontSize: 32,
    lineHeight: 36,
    marginTop: -3,
  },

  content: {
    flex: 1,
    alignItems: 'center',
    paddingTop: 12,
  },

  title: {
    color: BLACK,
    fontSize: 23,
    fontWeight: '800',
    textAlign: 'center',
  },

  subtitle: {
    color: MUTED,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
    marginTop: 5,
    marginBottom: 14,
  },

  summary: {
    width: '100%',
    backgroundColor: WHITE,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 14,
    alignItems: 'center',
    marginBottom: 16,
  },

  amountLabel: {
    color: MUTED,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
  },

  amount: {
    color: GREEN,
    fontSize: 26,
    fontWeight: '900',
    marginTop: 3,
  },

  summaryDivider: {
    width: '100%',
    height: 1,
    backgroundColor: BORDER,
    marginVertical: 11,
  },

  recipientLabel: {
    color: MUTED,
    fontSize: 12,
  },

  recipientName: {
    color: BLACK,
    fontSize: 15,
    fontWeight: '800',
    marginTop: 3,
    textAlign: 'center',
  },

  recipientPhone: {
    color: MUTED,
    fontSize: 12,
    marginTop: 2,
  },

  warningCard: {
    width: '100%',
    backgroundColor: '#FFF7E5',
    borderWidth: 1,
    borderColor: '#F3DC9C',
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
  },

  warningText: {
    color: '#765817',
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '600',
    textAlign: 'center',
  },

  pinLabel: {
    color: BLACK,
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 10,
  },

  pinContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },

  pinInput: {
    ...StyleSheet.absoluteFillObject,
    opacity: 0,
  },

  pinBoxes: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
  },

  pinBox: {
    width: 54,
    height: 56,
    backgroundColor: WHITE,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },

  pinBoxFilled: {
    borderColor: GREEN,
  },

  pinBoxActive: {
    borderColor: GREEN,
    borderWidth: 2,
  },

  pinDot: {
    color: GREEN,
    fontSize: 18,
    fontWeight: '900',
  },

  confirmButton: {
    width: '100%',
    height: 52,
    borderRadius: 14,
    backgroundColor: GREEN,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 18,
  },

  loadingButton: {
    opacity: 0.85,
  },

  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },

  confirmText: {
    color: WHITE,
    fontSize: 15,
    fontWeight: '900',
  },

  securityText: {
    color: MUTED,
    fontSize: 11,
    textAlign: 'center',
    lineHeight: 16,
    marginTop: 14,
  },
});