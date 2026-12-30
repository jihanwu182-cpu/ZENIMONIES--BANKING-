import React, { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

const API_BASE =
  'https://zenimonies-banking.onrender.com/api';


type AiSupportModalProps = {
  visible: boolean;
  token: string;
  initialReference?: string;
  onClose: () => void;
};

type DiagnosisData = {
  title?: string;
  diagnosis: string;
  nextStep: string;
  escalateToHuman?: boolean;
  transaction?: {
    reference: string;
    type: string;
    amount: string | number;
    currency?: string;
    status: string;
  } | null;
};

export default function AiSupportModal({
  visible,
  token,
  initialReference = '',
  onClose,
}: AiSupportModalProps) {
  const [reference, setReference] = useState(initialReference);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DiagnosisData | null>(null);

  const handleDiagnose = async () => {
    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const response = await fetch(`${API_BASE}/ai-support/diagnose`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          transactionReference: reference.trim() || undefined,
          userMessage: message.trim() || undefined,
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok || data?.success !== true) {
        throw new Error(
          data?.message || 'Unable to run AI check right now. Please try again.'
        );
      }

      setResult(data);
    } catch (err: any) {
      setError(err?.message || 'Network error. Please check your connection.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Zenimonies AI Support</Text>
          <TouchableOpacity onPress={onClose} disabled={loading}>
            <Text style={styles.closeText}>Close</Text>
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.subtitle}>
            Enter a transaction reference or describe your issue. Leave the
            reference blank to automatically check your latest transaction.
          </Text>

          <Text style={styles.label}>Transaction Reference (Optional)</Text>
          <TextInput
            style={styles.input}
            value={reference}
            onChangeText={setReference}
            placeholder="e.g. ZEN-20261230-XXXX"
            autoCapitalize="characters"
            editable={!loading}
          />

          <Text style={styles.label}>What issue are you having?</Text>
          <TextInput
            style={[styles.input, styles.textArea]}
            value={message}
            onChangeText={setMessage}
            placeholder="e.g. My bank transfer is still pending / Airtime not received"
            multiline
            numberOfLines={3}
            editable={!loading}
          />

          <TouchableOpacity
            style={styles.primaryButton}
            onPress={() => void handleDiagnose()}
            disabled={loading}
            activeOpacity={0.85}
          >
            {loading ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.primaryButtonText}>Check with AI</Text>
            )}
          </TouchableOpacity>

          {!!error && (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}

          {result && (
            <View style={styles.resultCard}>
              <View style={styles.resultHeader}>
                <Text style={styles.resultTitle}>
                  {result.title || 'AI Payment Diagnosis'}
                </Text>
                {!!result.transaction?.status && (
                  <View style={styles.statusBadge}>
                    <Text style={styles.statusBadgeText}>
                      {result.transaction.status.toUpperCase()}
                    </Text>
                  </View>
                )}
              </View>

              {result.transaction && (
                <Text style={styles.txMeta}>
                  Ref: {result.transaction.reference} • ₦
                  {result.transaction.amount} ({result.transaction.type})
                </Text>
              )}

              <Text style={styles.diagnosisText}>{result.diagnosis}</Text>

              <View style={styles.nextStepBox}>
                <Text style={styles.nextStepTitle}>Next Step</Text>
                <Text style={styles.nextStepText}>{result.nextStep}</Text>
              </View>
            </View>
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#E5EBE8',
  },
  headerTitle: { fontSize: 18, fontWeight: '800', color: '#063B2D' },
  closeText: { fontSize: 15, fontWeight: '700', color: '#087A45' },
  content: { padding: 20 },
  subtitle: { fontSize: 13, lineHeight: 20, color: '#66756E', marginBottom: 18 },
  label: {
    fontSize: 13,
    fontWeight: '700',
    color: '#172018',
    marginBottom: 6,
    marginTop: 10,
  },
  input: {
    borderWidth: 1,
    borderColor: '#DDE5DE',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    color: '#172018',
    backgroundColor: '#FFFFFF',
  },
  textArea: { minHeight: 84, textAlignVertical: 'top' },
  primaryButton: {
    marginTop: 20,
    minHeight: 52,
    borderRadius: 14,
    backgroundColor: '#087A45',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  errorBox: {
    marginTop: 16,
    padding: 14,
    borderRadius: 12,
    backgroundColor: '#FFF4F2',
    borderWidth: 1,
    borderColor: '#FECDCA',
  },
  errorText: { color: '#B42318', fontSize: 13 },
  resultCard: {
    marginTop: 20,
    padding: 16,
    borderRadius: 16,
    backgroundColor: '#F6FAF8',
    borderWidth: 1,
    borderColor: '#D2EEE0',
  },
  resultHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  resultTitle: { fontSize: 16, fontWeight: '800', color: '#063B2D', flex: 1 },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: '#E8F5ED',
  },
  statusBadgeText: { fontSize: 11, fontWeight: '800', color: '#087A45' },
  txMeta: { fontSize: 12, color: '#66756E', marginTop: 6 },
  diagnosisText: {
    fontSize: 14,
    lineHeight: 21,
    color: '#172018',
    marginTop: 12,
  },
  nextStepBox: {
    marginTop: 14,
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D2EEE0',
  },
  nextStepTitle: { fontSize: 12, fontWeight: '800', color: '#087A45' },
  nextStepText: { fontSize: 13, lineHeight: 19, color: '#344054', marginTop: 4 },
});
