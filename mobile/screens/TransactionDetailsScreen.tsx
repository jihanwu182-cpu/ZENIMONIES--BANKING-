import React, { useMemo, useState } from 'react';
import {
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { getColors } from '../theme/colors';
import TransactionReceiptScreen from './TransactionReceiptScreen';

// ======================================================
// ZENIMONIES BANKING — TRANSACTION DETAILS
// Theme-aware Light / Dark appearance
// ======================================================

type Transaction = {
  id: string;
  title: string;
  description?: string;
  amount: string;
  type: 'credit' | 'debit';
  date: string;
  status?: string;
  reference?: string;
  currency?: string;
  transactionType?: string;
  fee?: string;
  totalDebit?: string;
  recipientName?: string;
  recipientAccount?: string;
  recipientBank?: string;
  senderName?: string;
  senderAccount?: string;
  provider?: string;
  phone?: string;
  customerNumber?: string;
  electricityToken?: string;
};

type Props = {
  transaction: Transaction;
  onBack: () => void;
};

type DetailItem = {
  label: string;
  value?: string;
};

type DetailRowProps = {
  label: string;
  value: string;
  last?: boolean;
  styles: ReturnType<typeof createStyles>;
};

const DetailRow: React.FC<DetailRowProps> = ({
  label,
  value,
  last = false,
  styles,
}) => (
  <View style={[styles.detailRow, last && styles.lastDetailRow]}>
    <Text style={styles.detailLabel}>{label}</Text>
    <Text selectable style={styles.detailValue}>
      {value}
    </Text>
  </View>
);

export default function TransactionDetailsScreen({
  transaction,
  onBack,
}: Props) {
  const { colors, mode } = useTheme();
  const isDark = mode === 'dark';

  const styles = useMemo(
    () => createStyles(colors, isDark),
    [colors, isDark]
  );

  const [showReceipt, setShowReceipt] = useState(false);

  const isCredit = transaction.type === 'credit';
  const cleanedAmount = String(transaction.amount || '')
    .trim()
    .replace(/^[+-]\s*/, '');

  const status = (transaction.status || 'Unknown').toLowerCase();

  const statusColor =
    status.includes('success') || status.includes('completed')
      ? colors.success
      : status.includes('pending') ||
          status.includes('processing') ||
          status.includes('queued') ||
          status.includes('initiated')
        ? colors.warning
        : status.includes('failed') ||
            status.includes('reversed') ||
            status.includes('refunded') ||
            status.includes('declined')
          ? colors.error
          : colors.textSecondary;

  const statusBadgeBg = /^#[0-9A-Fa-f]{6}$/.test(statusColor)
    ? `${statusColor}18`
    : colors.surfaceSecondary;

  const renderSectionCard = (title: string, items: DetailItem[]) => {
    const visibleItems = items.filter(
      (item): item is { label: string; value: string } =>
        Boolean(item.value && String(item.value).trim() !== '')
    );

    if (visibleItems.length === 0) return null;

    return (
      <View style={styles.detailsCard}>
        <Text style={styles.sectionTitle}>{title}</Text>

        {visibleItems.map((item, index) => (
          <DetailRow
            key={item.label}
            label={item.label}
            value={item.value}
            last={index === visibleItems.length - 1}
            styles={styles}
          />
        ))}
      </View>
    );
  };

  // ====================================================
  // OPEN TRANSACTION RECEIPT
  // ====================================================

  if (showReceipt) {
    return (
      <TransactionReceiptScreen
        transaction={transaction}
        onBack={() => setShowReceipt(false)}
      />
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar
        barStyle={isDark ? 'light-content' : 'dark-content'}
        backgroundColor={colors.surface}
      />

      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Text style={styles.backArrow}>‹</Text>
        </TouchableOpacity>

        <Text style={styles.headerTitle}>Transaction Details</Text>

        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        <View style={styles.amountCard}>
          <View
            style={[
              styles.directionIcon,
              isCredit ? styles.creditBackground : styles.debitBackground,
            ]}
          >
            <Text
              style={[
                styles.directionIconText,
                {
                  color: isCredit ? colors.success : colors.error,
                },
              ]}
            >
              {isCredit ? '↓' : '↑'}
            </Text>
          </View>

          <Text style={styles.transactionTitle}>
            {transaction.title}
          </Text>

          <Text
            selectable
            style={[
              styles.amount,
              {
                color: isCredit ? colors.success : colors.text,
              },
            ]}
          >
            {isCredit ? '+' : '-'}
            {cleanedAmount}
          </Text>

          <View
            style={[
              styles.statusBadge,
              { backgroundColor: statusBadgeBg },
            ]}
          >
            <View
              style={[
                styles.statusDot,
                { backgroundColor: statusColor },
              ]}
            />
            <Text style={[styles.statusText, { color: statusColor }]}>
              {transaction.status || 'Unknown'}
            </Text>
          </View>

          <Text style={styles.dateText}>{transaction.date}</Text>
        </View>

        {renderSectionCard('Transaction information', [
          { label: 'Transaction ID', value: transaction.id },
          { label: 'Reference', value: transaction.reference },
          { label: 'Transaction type', value: transaction.transactionType },
          { label: 'Description', value: transaction.description },
          { label: 'Currency', value: transaction.currency || 'NGN' },
          { label: 'Transaction fee', value: transaction.fee },
          { label: 'Total debit', value: transaction.totalDebit },
        ])}

        {renderSectionCard('Transfer information', [
          { label: 'Sender', value: transaction.senderName },
          { label: 'Sender account', value: transaction.senderAccount },
          { label: 'Recipient', value: transaction.recipientName },
          {
            label: 'Recipient account',
            value: transaction.recipientAccount,
          },
          { label: 'Recipient bank', value: transaction.recipientBank },
        ])}

        {renderSectionCard('Payment information', [
          { label: 'Service provider', value: transaction.provider },
          { label: 'Phone number', value: transaction.phone },
          { label: 'Customer number', value: transaction.customerNumber },
          {
            label: 'Electricity token',
            value: transaction.electricityToken,
          },
        ])}

        <View style={styles.receiptNote}>
          <Text style={styles.receiptNoteTitle}>
            ZENIMONIES transaction record
          </Text>
          <Text style={styles.receiptNoteText}>
            Keep this transaction information for your personal records.
            Transaction details are displayed from the information
            available on your ZENIMONIES account.
          </Text>
        </View>

        <TouchableOpacity
          style={styles.receiptButton}
          onPress={() => setShowReceipt(true)}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel="View transaction receipt"
        >
          <Text style={styles.receiptButtonIcon}>▤</Text>
          <Text style={styles.receiptButtonText}>
            View Transaction Receipt
          </Text>
        </TouchableOpacity>

        <Text style={styles.footer}>ZENIMONIES BANKING</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

// ======================================================
// THEME-AWARE STYLES
// ======================================================

const createStyles = (
  colors: ReturnType<typeof getColors>,
  isDark: boolean
) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.backgroundSoft,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 20,
      paddingVertical: 17,
      backgroundColor: colors.surface,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    backButton: {
      width: 42,
      height: 42,
      borderRadius: 21,
      backgroundColor: colors.surfaceSecondary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    backArrow: {
      fontSize: 35,
      lineHeight: 39,
      color: colors.text,
      marginTop: -4,
    },
    headerTitle: {
      fontSize: 17,
      fontWeight: '800',
      color: colors.text,
    },
    headerSpacer: {
      width: 42,
    },
    content: {
      padding: 18,
      paddingBottom: 35,
    },
    amountCard: {
      backgroundColor: colors.surface,
      borderRadius: 20,
      padding: 25,
      alignItems: 'center',
      borderWidth: 1,
      borderColor: colors.border,
      marginBottom: 18,
    },
    directionIcon: {
      width: 58,
      height: 58,
      borderRadius: 29,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 15,
    },
    creditBackground: {
      backgroundColor: colors.primaryLight,
    },
    debitBackground: {
      backgroundColor: isDark ? '#452725' : '#FCECEC',
    },
    directionIconText: {
      fontSize: 31,
      fontWeight: '800',
    },
    transactionTitle: {
      fontSize: 15,
      fontWeight: '700',
      color: colors.textSecondary,
      textAlign: 'center',
    },
    amount: {
      fontSize: 30,
      fontWeight: '900',
      marginTop: 12,
    },
    statusBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 13,
      paddingVertical: 7,
      borderRadius: 20,
      marginTop: 15,
    },
    statusDot: {
      width: 7,
      height: 7,
      borderRadius: 4,
      marginRight: 7,
    },
    statusText: {
      fontSize: 12,
      fontWeight: '800',
      textTransform: 'capitalize',
    },
    dateText: {
      fontSize: 12,
      color: colors.textMuted,
      marginTop: 12,
    },
    detailsCard: {
      backgroundColor: colors.surface,
      borderRadius: 17,
      padding: 18,
      borderWidth: 1,
      borderColor: colors.border,
      marginBottom: 16,
    },
    sectionTitle: {
      fontSize: 15,
      fontWeight: '900',
      color: colors.text,
      marginBottom: 15,
    },
    detailRow: {
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    lastDetailRow: {
      borderBottomWidth: 0,
      paddingBottom: 2,
    },
    detailLabel: {
      fontSize: 11,
      color: colors.textSecondary,
      marginBottom: 5,
    },
    detailValue: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.text,
    },
    receiptNote: {
      backgroundColor: colors.primaryLight,
      borderRadius: 14,
      padding: 17,
      marginTop: 2,
    },
    receiptNoteTitle: {
      fontSize: 13,
      fontWeight: '900',
      color: colors.primary,
      marginBottom: 7,
    },
    receiptNoteText: {
      fontSize: 11,
      lineHeight: 18,
      color: colors.textSecondary,
    },
    receiptButton: {
      minHeight: 55,
      backgroundColor: colors.primary,
      borderRadius: 14,
      marginTop: 18,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
    },
    receiptButtonIcon: {
      fontSize: 22,
      color: colors.white,
      marginRight: 10,
    },
    receiptButtonText: {
      fontSize: 14,
      fontWeight: '900',
      color: colors.white,
    },
    footer: {
      textAlign: 'center',
      fontSize: 10,
      fontWeight: '900',
      letterSpacing: 2,
      color: colors.textMuted,
      marginTop: 25,
    },
  });