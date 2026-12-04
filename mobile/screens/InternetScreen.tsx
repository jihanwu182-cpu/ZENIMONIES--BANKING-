
import React, { useState } from 'react';
import {
  ActivityIndicator,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  Alert,
} from 'react-native';

import colors from '../theme/colors';

type InternetProvider = 'SMILE' | 'SPECTRANET';

type InternetScreenProps = {
  onBack: () => void;
  onContinue: (details: {
    provider: InternetProvider;
    customerId: string;
  }) => void;
};

const BRAND_GREEN = '#00843D';
const DARK_GREEN = '#006B32';
const LIGHT_GREEN = '#E8F3D9';
const DARK_TEXT = '#172018';
const MUTED_TEXT = '#858B83';
const BORDER = '#E9EDE5';
const WHITE = '#FFFFFF';
const BACKGROUND = '#F6F8F3';

export default function InternetScreen({
  onBack,
  onContinue,
}: InternetScreenProps) {
  const [provider, setProvider] =
    useState<InternetProvider>('SMILE');

  const [customerId, setCustomerId] = useState('');
  const [loading, setLoading] = useState(false);

  const handleContinue = () => {
    const account = customerId.trim();

    if (!account) {
      Alert.alert(
        'Account details required',
        'Please enter your internet account number.',
      );
      return;
    }

    if (account.length < 5) {
      Alert.alert(
        'Invalid account number',
        'Please check your account number and try again.',
      );
      return;
    }

    onContinue({
      provider,
      customerId: account,
    });
  };

  const selectProvider = (value: InternetProvider) => {
    setProvider(value);
    setCustomerId('');
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" />

      {/* HEADER */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={onBack}
          activeOpacity={0.7}
        >
          <Text style={styles.backIcon}>‹</Text>
        </TouchableOpacity>

        <Text style={styles.headerTitle}>
          Internet
        </Text>

        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
      >
        {/* BADGE */}
        <View style={styles.sectionBadge}>
          <Text style={styles.sectionBadgeText}>
            INTERNET SERVICES
          </Text>
        </View>

        {/* TITLE */}
        <Text style={styles.title}>
          Internet Subscription
        </Text>

        <Text style={styles.subtitle}>
          Select your broadband provider and enter your
          customer account details.
        </Text>

        {/* PROVIDER SELECTION */}
        <Text style={styles.sectionTitle}>
          Select Provider
        </Text>

        <View style={styles.providerContainer}>
          <TouchableOpacity
            style={[
              styles.providerCard,
              provider === 'SMILE' && styles.selectedProvider,
            ]}
            onPress={() => selectProvider('SMILE')}
            activeOpacity={0.75}
          >
            <View style={styles.providerIcon}>
              <Text style={styles.smileIcon}>S</Text>
            </View>

            <View style={styles.providerDetails}>
              <Text style={styles.providerName}>
                Smile
              </Text>

              <Text style={styles.providerDescription}>
                Smile broadband
              </Text>
            </View>

            <View
              style={[
                styles.radio,
                provider === 'SMILE' && styles.radioSelected,
              ]}
            >
              {provider === 'SMILE' && (
                <View style={styles.radioInner} />
              )}
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.providerCard,
              provider === 'SPECTRANET' &&
                styles.selectedProvider,
            ]}
            onPress={() => selectProvider('SPECTRANET')}
            activeOpacity={0.75}
          >
            <View style={styles.providerIcon}>
              <Text style={styles.spectranetIcon}>S</Text>
            </View>

            <View style={styles.providerDetails}>
              <Text style={styles.providerName}>
                Spectranet
              </Text>

              <Text style={styles.providerDescription}>
                Spectranet broadband
              </Text>
            </View>

            <View
              style={[
                styles.radio,
                provider === 'SPECTRANET' &&
                  styles.radioSelected,
              ]}
            >
              {provider === 'SPECTRANET' && (
                <View style={styles.radioInner} />
              )}
            </View>
          </TouchableOpacity>
        </View>

        {/* CUSTOMER DETAILS */}
        <Text style={styles.sectionTitle}>
          Customer Details
        </Text>

        <View style={styles.inputCard}>
          <Text style={styles.inputLabel}>
            {provider === 'SMILE'
              ? 'Smile Account Number'
              : 'Spectranet Account Number'}
          </Text>

          <TextInput
            style={styles.input}
            placeholder="Enter your account number"
            placeholderTextColor="#A5AAA2"
            value={customerId}
            onChangeText={setCustomerId}
            keyboardType="default"
            autoCapitalize="none"
            autoCorrect={false}
            editable={!loading}
            maxLength={40}
          />

          <Text style={styles.inputHint}>
            Enter the account details registered with your
            internet provider.
          </Text>
        </View>

        {/* CONTINUE BUTTON */}
        <TouchableOpacity
          style={[
            styles.continueButton,
            loading && styles.disabledButton,
          ]}
          onPress={handleContinue}
          disabled={loading}
          activeOpacity={0.8}
        >
          {loading ? (
            <ActivityIndicator color={WHITE} />
          ) : (
            <Text style={styles.continueButtonText}>
              Continue
            </Text>
          )}
        </TouchableOpacity>

        {/* SECURITY NOTICE */}
        <View style={styles.securityNotice}>
          <Text style={styles.securityIcon}>🔒</Text>

          <Text style={styles.securityText}>
            Always verify your internet account details
            before confirming a subscription payment.
            Your transaction PIN will be required before
            payment.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: BACKGROUND,
  },

  header: {
    height: 62,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
  },

  backButton: {
    width: 42,
    height: 42,
    justifyContent: 'center',
  },

  backIcon: {
    fontSize: 35,
    color: DARK_TEXT,
    marginTop: -4,
  },

  headerTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: DARK_TEXT,
  },

  headerSpacer: {
    width: 42,
  },

  content: {
    paddingHorizontal: 22,
    paddingTop: 28,
    paddingBottom: 40,
  },

  sectionBadge: {
    alignSelf: 'flex-start',
    backgroundColor: LIGHT_GREEN,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    marginBottom: 22,
  },

  sectionBadgeText: {
    color: BRAND_GREEN,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1,
  },

  title: {
    fontSize: 29,
    fontWeight: '900',
    color: DARK_TEXT,
    letterSpacing: -0.6,
  },

  subtitle: {
    fontSize: 14,
    color: MUTED_TEXT,
    lineHeight: 22,
    marginTop: 10,
    marginBottom: 30,
  },

  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: DARK_TEXT,
    marginBottom: 13,
  },

  providerContainer: {
    backgroundColor: WHITE,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: BORDER,
    overflow: 'hidden',
    marginBottom: 28,
  },

  providerCard: {
    minHeight: 94,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 15,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },

  selectedProvider: {
    backgroundColor: '#F2F8EF',
  },

  providerIcon: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: LIGHT_GREEN,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 14,
  },

  smileIcon: {
    color: BRAND_GREEN,
    fontSize: 24,
    fontWeight: '900',
  },

  spectranetIcon: {
    color: DARK_GREEN,
    fontSize: 24,
    fontWeight: '900',
  },

  providerDetails: {
    flex: 1,
  },

  providerName: {
    color: DARK_TEXT,
    fontSize: 16,
    fontWeight: '800',
  },

  providerDescription: {
    color: MUTED_TEXT,
    fontSize: 12,
    marginTop: 5,
  },

  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: '#B8C0B7',
    justifyContent: 'center',
    alignItems: 'center',
  },

  radioSelected: {
    borderColor: BRAND_GREEN,
  },

  radioInner: {
    width: 11,
    height: 11,
    borderRadius: 6,
    backgroundColor: BRAND_GREEN,
  },

  inputCard: {
    backgroundColor: WHITE,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 17,
  },

  inputLabel: {
    fontSize: 14,
    fontWeight: '800',
    color: DARK_TEXT,
    marginBottom: 12,
  },

  input: {
    height: 54,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 12,
    paddingHorizontal: 14,
    fontSize: 15,
    color: DARK_TEXT,
    backgroundColor: '#FFFFFF',
  },

  inputHint: {
    fontSize: 12,
    color: MUTED_TEXT,
    lineHeight: 19,
    marginTop: 10,
  },

  continueButton: {
    height: 56,
    backgroundColor: BRAND_GREEN,
    borderRadius: 15,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 25,
  },

  disabledButton: {
    opacity: 0.6,
  },

  continueButtonText: {
    color: WHITE,
    fontSize: 16,
    fontWeight: '900',
  },

  securityNotice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginTop: 28,
    paddingHorizontal: 5,
  },

  securityIcon: {
    fontSize: 16,
    marginRight: 11,
  },

  securityText: {
    flex: 1,
    fontSize: 12,
    color: MUTED_TEXT,
    lineHeight: 21,
  },
});
