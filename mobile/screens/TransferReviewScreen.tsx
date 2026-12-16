import React, { useMemo } from 'react';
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

export type TransferReviewScreenProps = {
  recipient: {
    name: string;
    phone: string;
  };
  amount: number;
  narration: string;
  fee?: number;
  onContinue: () => void;
  onBack: () => void;
};

const formatNaira = (amount: number): string => {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  return `₦${safeAmount.toLocaleString('en-NG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

export default function TransferReviewScreen({
  recipient,
  amount,
  narration,
  fee = 0,
  onContinue,
  onBack,
}: TransferReviewScreenProps) {
  const { colors, mode } = useTheme();
  const isDark = mode === 'dark';

  const styles = useMemo(
    () => createStyles(colors),
    [colors]
  );

  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const safeFee = Number.isFinite(fee) && fee >= 0 ? fee : 0;
  const totalDebit = safeAmount + safeFee;

  const trimmedName = recipient?.name?.trim() || 'ZENIMONIES User';
  const avatarInitial = trimmedName.charAt(0).toUpperCase() || 'Z';
  const trimmedNarration = narration?.trim() || '';

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar
        barStyle={isDark ? 'light-content' : 'dark-content'}
        backgroundColor={colors.backgroundSoft}
      />

      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity
            onPress={onBack}
            style={styles.backButton}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <Text style={styles.backText}>‹</Text>
          </TouchableOpacity>

          <Text style={styles.headerTitle}>Review Transfer</Text>
        </View>

        {/* Amount */}
        <View style={styles.amountCard}>
          <Text style={styles.amountLabel}>You are sending</Text>

          <Text selectable style={styles.amount}>
            {formatNaira(safeAmount)}
          </Text>
        </View>

        {/* Recipient */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Recipient Details</Text>

          <View style={styles.recipientRow}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{avatarInitial}</Text>
            </View>

            <View style={styles.recipientInfo}>
              <Text style={styles.recipientName}>{trimmedName}</Text>

              <Text selectable style={styles.recipientPhone}>
                {recipient?.phone || ''}
              </Text>

              <Text style={styles.verifiedText}>Account verified</Text>
            </View>
          </View>
        </View>

        {/* Transfer Details */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Transfer Details</Text>

          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Transfer amount</Text>

            <Text style={styles.detailValue}>
              {formatNaira(safeAmount)}
            </Text>
          </View>

          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Transfer fee</Text>

            <Text style={styles.detailValue}>
              {formatNaira(safeFee)}
            </Text>
          </View>

          <View style={styles.divider} />

          <View style={styles.detailRow}>
            <Text style={styles.totalLabel}>Total debit</Text>

            <Text style={styles.totalValue}>
              {formatNaira(totalDebit)}
            </Text>
          </View>

          {!!trimmedNarration && (
            <View style={styles.narrationContainer}>
              <Text style={styles.detailLabel}>Narration</Text>

              <Text style={styles.narrationText}>
                {trimmedNarration}
              </Text>
            </View>
          )}
        </View>

        {/* Continue */}
        <TouchableOpacity
          style={styles.continueButton}
          onPress={onContinue}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel="Continue to PIN authorization"
        >
          <Text style={styles.continueButtonText}>Continue</Text>
        </TouchableOpacity>

        <Text style={styles.securityText}>
          Your transaction is protected.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (colors: ReturnType<typeof getColors>) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.backgroundSoft,
    },

    content: {
      paddingHorizontal: 18,
      paddingTop: 12,
      paddingBottom: 28,
    },

    header: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: 14,
    },

    backButton: {
      width: 42,
      height: 42,
      borderRadius: 13,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: 12,
    },

    backText: {
      color: colors.primary,
      fontSize: 30,
      lineHeight: 34,
      marginTop: -3,
    },

    headerTitle: {
      color: colors.text,
      fontSize: 21,
      fontWeight: '800',
    },

    amountCard: {
      backgroundColor: colors.primary,
      borderRadius: 18,
      paddingVertical: 19,
      paddingHorizontal: 20,
      alignItems: 'center',
      marginBottom: 12,
    },

    amountLabel: {
      color: colors.white || '#FFFFFF',
      fontSize: 14,
      marginBottom: 7,
    },

    amount: {
      color: colors.white || '#FFFFFF',
      fontSize: 29,
      fontWeight: '900',
    },

    card: {
      backgroundColor: colors.surface,
      borderRadius: 18,
      padding: 16,
      marginBottom: 12,
      borderWidth: 1,
      borderColor: colors.border,
    },

    sectionTitle: {
      color: colors.text,
      fontSize: 16,
      fontWeight: '800',
      marginBottom: 12,
    },

    recipientRow: {
      flexDirection: 'row',
      alignItems: 'center',
    },

    avatar: {
      width: 46,
      height: 46,
      borderRadius: 23,
      backgroundColor: colors.surfaceSecondary,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: 12,
    },

    avatarText: {
      color: colors.text,
      fontSize: 18,
      fontWeight: '800',
    },

    recipientInfo: {
      flex: 1,
    },

    recipientName: {
      color: colors.text,
      fontSize: 16,
      fontWeight: '800',
      marginBottom: 3,
    },

    recipientPhone: {
      color: colors.textSecondary,
      fontSize: 13,
      marginBottom: 3,
    },

    verifiedText: {
      color: colors.primary,
      fontSize: 12,
      fontWeight: '800',
    },

    detailRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 12,
    },

    detailLabel: {
      color: colors.textSecondary,
      fontSize: 13,
    },

    detailValue: {
      color: colors.text,
      fontSize: 14,
      fontWeight: '700',
      marginLeft: 12,
      textAlign: 'right',
      flexShrink: 1,
    },

    divider: {
      height: 1,
      backgroundColor: colors.border,
      marginTop: 2,
      marginBottom: 12,
    },

    totalLabel: {
      color: colors.text,
      fontSize: 14,
      fontWeight: '800',
    },

    totalValue: {
      color: colors.primary,
      fontSize: 17,
      fontWeight: '900',
    },

    narrationContainer: {
      marginTop: 8,
      paddingTop: 11,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },

    narrationText: {
      color: colors.text,
      fontSize: 14,
      marginTop: 5,
      lineHeight: 20,
    },

    continueButton: {
      backgroundColor: colors.primary,
      borderRadius: 15,
      height: 52,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 4,
    },

    continueButtonText: {
      color: colors.white || '#FFFFFF',
      fontSize: 15,
      fontWeight: '900',
    },

    securityText: {
      color: colors.textMuted,
      fontSize: 11,
      textAlign: 'center',
      marginTop: 12,
    },
  });