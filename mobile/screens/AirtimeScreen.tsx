import React, { useEffect, useMemo, useRef, useState } from 'react';

import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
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

import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeContext';
import { getColors } from '../theme/colors';

const API_BASE = 'https://zenimonies-banking.onrender.com/api';

const PURCHASE_TIMEOUT_MS = 35000;
const REQUERY_TIMEOUT_MS = 15000;
const MAX_RECONCILE_ATTEMPTS = 6;
const RECONCILE_INTERVAL_MS = 5000;

type Network = 'MTN' | 'Airtel' | 'Glo' | '9mobile';

type Props = {
  token: string;
  onBack: () => void;
  onComplete?: () => void;
};

type NetworkItem = {
  value: Network;
  label: string;
  logo: any;
};

type AirtimeResult = {
  status: 'completed' | 'failed' | 'pending' | 'unconfirmed';
  reference: string;
  message: string;
  amount: number;
  phone: string;
  networkLabel: string;
};

const NETWORKS: NetworkItem[] = [
  {
    value: 'MTN',
    label: 'MTN',
    logo: require('../assets/network-logos/mtn-nigeria-communications-plc--600.png'),
  },
  {
    value: 'Airtel',
    label: 'Airtel',
    logo: require('../assets/network-logos/airtel.png'),
  },
  {
    value: 'Glo',
    label: 'Glo',
    logo: require('../assets/network-logos/glo.png'),
  },
  {
    value: '9mobile',
    label: 'T2 Mobile',
    logo: require('../assets/network-logos/T2-Mobilr.jpg'),
  },
];

const AMOUNTS = [100, 200, 500, 1000, 2000, 5000];

const NETWORK_PREFIXES: Record<string, Network> = {
  // MTN
  '07025': 'MTN',
  '07026': 'MTN',
  '0703': 'MTN',
  '0704': 'MTN',
  '0706': 'MTN',
  '0707': 'MTN',
  '0803': 'MTN',
  '0806': 'MTN',
  '0810': 'MTN',
  '0813': 'MTN',
  '0814': 'MTN',
  '0816': 'MTN',
  '0903': 'MTN',
  '0906': 'MTN',
  '0913': 'MTN',
  '0916': 'MTN',

  // Airtel
  '0701': 'Airtel',
  '0708': 'Airtel',
  '0802': 'Airtel',
  '0808': 'Airtel',
  '0812': 'Airtel',
  '0901': 'Airtel',
  '0902': 'Airtel',
  '0904': 'Airtel',
  '0907': 'Airtel',
  '0911': 'Airtel',
  '0912': 'Airtel',

  // Glo
  '0705': 'Glo',
  '0805': 'Glo',
  '0807': 'Glo',
  '0811': 'Glo',
  '0815': 'Glo',
  '0905': 'Glo',
  '0915': 'Glo',

  // T2 Mobile (9mobile)
  '0809': '9mobile',
  '0817': '9mobile',
  '0818': '9mobile',
  '0908': '9mobile',
  '0909': '9mobile',
};

// Keep the customer's entered national number as-is (with or without the leading 0).
// If +234 is pasted, remove that country prefix because it is displayed separately.
const normalizePhone = (value: string): string => {
  let digits = value.replace(/\D/g, '');
  if (digits.startsWith('234')) {
    digits = digits.slice(3);
  }
  return digits.slice(0, 11);
};

// Prefix detection uses a temporary 0-prefixed form for 10-digit input,
// without changing the number stored or sent to the backend.
const phoneForDetection = (phone: string): string =>
  phone.length >= 10 && !phone.startsWith('0') ? `0${phone}` : phone;

const detectNetwork = (phone: string): Network | null => {
  const detectionPhone = phoneForDetection(phone);
  if (detectionPhone.length < 4) return null;

  return (
    NETWORK_PREFIXES[detectionPhone.substring(0, 5)] ||
    NETWORK_PREFIXES[detectionPhone.substring(0, 4)] ||
    null
  );
};

const networkLabel = (value: Network): string =>
  value === '9mobile' ? 'T2 Mobile' : value;

const fetchJsonWithTimeout = async (
  url: string,
  options: RequestInit,
  timeoutMs: number
): Promise<{ response: Response; data: any }> => {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
    });

    const rawText = await response.text();
    let data: any = {};

    if (rawText) {
      try {
        data = JSON.parse(rawText);
      } catch {
        data = {
          message: response.ok
            ? undefined
            : `Server returned an unexpected response (${response.status}).`,
        };
      }
    }

    return { response, data };
  } finally {
    clearTimeout(timeoutId);
  }
};

export default function AirtimeScreen({
  token,
  onBack,
  onComplete,
}: Props) {
  const { colors, mode } = useTheme();
  const isDark = mode === 'dark';

  const styles = useMemo(
    () => createStyles(colors, isDark),
    [colors, isDark]
  );

  const [phone, setPhone] = useState('');
  const [network, setNetwork] = useState<Network | null>(null);
  const [networkModalVisible, setNetworkModalVisible] =
    useState(false);

  const [amount, setAmount] = useState('');
  const [customAmount, setCustomAmount] = useState('');

  const [pin, setPin] = useState('');
  const [pinVisible, setPinVisible] = useState(false);

  const [loading, setLoading] = useState(false);
  const [reconciling, setReconciling] = useState(false);
  const [pendingReference, setPendingReference] = useState('');

  const [result, setResult] = useState<AirtimeResult | null>(
    null
  );

  const pinInputRef = useRef<TextInput>(null);
  const isSubmittingRef = useRef(false);

  const detectedNetwork = useMemo(
    () => detectNetwork(phone),
    [phone]
  );

  const selectedAmount = Number(amount || customAmount);

  const validPhone =
    /^(?:0[789][01]\d{8}|[789][01]\d{8})$/.test(phone);

  const selectedNetwork = NETWORKS.find(
    (item) => item.value === network
  );

  const transactionLocked =
    loading ||
    result?.status === 'pending' ||
    result?.status === 'unconfirmed';

  const handlePhoneChange = (value: string) => {
    if (transactionLocked) return;

    const normalized = normalizePhone(value);
    setPhone(normalized);
    setResult(null);
    setPendingReference('');
    setNetwork(detectNetwork(normalized));
  };

  const handleNetworkSelection = (value: Network) => {
    if (transactionLocked) return;

    setNetwork(value);
    setNetworkModalVisible(false);
    setResult(null);
  };

  const handleUnlockPending = () => {
    Alert.alert(
      'Start New Purchase',
      'Only start a new purchase after verifying your previous transaction status in your transaction history.',
      [
        { text: 'Stay Here', style: 'cancel' },
        {
          text: 'Start New',
          onPress: () => {
            setResult(null);
            setPendingReference('');
            setReconciling(false);
            setPin('');
          },
        },
      ]
    );
  };

  const handlePurchase = () => {
    if (transactionLocked) return;

    if (!token) {
      Alert.alert(
        'Session unavailable',
        'Please sign in again.'
      );
      return;
    }

    if (!validPhone) {
      Alert.alert(
        'Invalid phone number',
        'Enter a valid Nigerian phone number (10 digits without the first 0, or 11 digits with it).'
      );
      return;
    }

    if (!network) {
      Alert.alert(
        'Select network',
        'Please select the recipient network.'
      );
      return;
    }

    if (
      !Number.isFinite(selectedAmount) ||
      selectedAmount < 50 ||
      selectedAmount > 50000 ||
      Math.round(selectedAmount * 100) !== selectedAmount * 100
    ) {
      Alert.alert(
        'Invalid amount',
        'Enter an amount between ₦50 and ₦50,000.'
      );
      return;
    }

    setPin('');
    setPinVisible(true);
  };

  const confirmPurchase = async () => {
    if (isSubmittingRef.current || transactionLocked) return;

    if (!/^\d{4}$/.test(pin)) {
      Alert.alert(
        'Invalid PIN',
        'Enter your 4-digit transaction PIN.'
      );
      return;
    }

    if (!network) return;

    const submittedPin = pin;
    const currentNetworkLabel = networkLabel(network);
    const currentAmount = selectedAmount;
    const currentPhone = phone;

    isSubmittingRef.current = true;
    setPin('');
    setPinVisible(false);
    setLoading(true);
    setReconciling(false);

    let needsReconciliation = false;

    try {
      const { response, data } = await fetchJsonWithTimeout(
        `${API_BASE}/airtime`,
        {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            network,
            phone: currentPhone,
            amount: currentAmount,
            transaction_pin: submittedPin,
          }),
        },
        PURCHASE_TIMEOUT_MS
      );

      const transaction = data.transaction || {};
      const reference = String(
        transaction.reference || data.reference || ''
      );

      const txStatus = String(
        transaction.status || data.status || ''
      ).toLowerCase();

      if (
        response.status === 200 &&
        data.success === true &&
        txStatus === 'completed'
      ) {
        setResult({
          status: 'completed',
          reference,
          message:
            data.message ||
            'Airtime purchase completed successfully.',
          amount: currentAmount,
          phone: currentPhone,
          networkLabel: currentNetworkLabel,
        });

        onComplete?.();
        return;
      }

      if (
        response.status === 202 ||
        txStatus === 'pending' ||
        txStatus === 'processing' ||
        txStatus === 'reconciliation_required'
      ) {
        if (reference) {
          needsReconciliation = true;
          setPendingReference(reference);
          setReconciling(true);
          return;
        }

        // No reference to poll — lock repeat submissions and notify clearly.
        setResult({
          status: 'pending',
          reference: '',
          message:
            data.message ||
            'Your airtime purchase is being processed. Please check your transaction history before trying again.',
          amount: currentAmount,
          phone: currentPhone,
          networkLabel: currentNetworkLabel,
        });
        return;
      }

      if (
        txStatus === 'failed' ||
        txStatus === 'refunded' ||
        (response.status >= 400 && response.status < 500)
      ) {
        setResult({
          status: 'failed',
          reference,
          message:
            data.message ||
            'The Airtime purchase failed. Check your wallet balance or PIN.',
          amount: currentAmount,
          phone: currentPhone,
          networkLabel: currentNetworkLabel,
        });

        if (txStatus === 'failed' || txStatus === 'refunded') {
          onComplete?.();
        }
        return;
      }

      if (!response.ok) {
        setResult({
          status: 'unconfirmed',
          reference,
          message:
            data.message ||
            'We could not confirm the transaction status. Please check your transaction history before trying again.',
          amount: currentAmount,
          phone: currentPhone,
          networkLabel: currentNetworkLabel,
        });
        return;
      }

      if (reference) {
        needsReconciliation = true;
        setPendingReference(reference);
        setReconciling(true);
        return;
      }

      setResult({
        status: 'unconfirmed',
        reference: '',
        message:
          'We could not confirm the transaction status. Please check your transaction history before trying again.',
        amount: currentAmount,
        phone: currentPhone,
        networkLabel: currentNetworkLabel,
      });
    } catch {
      // Network interruptions or timeouts do not prove the request was not processed.
      setResult({
        status: 'unconfirmed',
        reference: '',
        message:
          'We could not confirm the transaction due to a connection interruption. Please check your transaction history before trying again.',
        amount: currentAmount,
        phone: currentPhone,
        networkLabel: currentNetworkLabel,
      });
    } finally {
      isSubmittingRef.current = false;
      if (!needsReconciliation) {
        setLoading(false);
        setReconciling(false);
      }
    }
  };

  useEffect(() => {
    if (!pendingReference || !loading || !token) return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;

    const currentNetworkLabel = network
      ? networkLabel(network)
      : '';

    const reconcile = async () => {
      if (cancelled) return;
      attempts += 1;

      try {
        const { data } = await fetchJsonWithTimeout(
          `${API_BASE}/airtime/requery/${encodeURIComponent(
            pendingReference
          )}`,
          {
            method: 'POST',
            headers: {
              Accept: 'application/json',
              Authorization: `Bearer ${token}`,
            },
          },
          REQUERY_TIMEOUT_MS
        );

        const status = String(
          data.status ||
            data.transaction?.status ||
            data.transaction?.provider_status ||
            ''
        ).toLowerCase();

        if (cancelled) return;

        if (status === 'completed') {
          setResult({
            status: 'completed',
            reference: pendingReference,
            message:
              data.message ||
              'Airtime purchase completed successfully.',
            amount: selectedAmount,
            phone,
            networkLabel: currentNetworkLabel,
          });
          setPendingReference('');
          setReconciling(false);
          setLoading(false);
          onComplete?.();
          return;
        }

        if (status === 'failed' || status === 'refunded') {
          setResult({
            status: 'failed',
            reference: pendingReference,
            message:
              data.message ||
              'The Airtime purchase failed. Check your wallet balance.',
            amount: selectedAmount,
            phone,
            networkLabel: currentNetworkLabel,
          });
          setPendingReference('');
          setReconciling(false);
          setLoading(false);
          onComplete?.();
          return;
        }
      } catch {
        // Ignore transient requery errors until max attempts are reached.
      }

      if (cancelled) return;

      if (attempts >= MAX_RECONCILE_ATTEMPTS) {
        setResult({
          status: 'pending',
          reference: pendingReference,
          message:
            'Your airtime purchase is still processing. Please check your transaction history for updates before trying again.',
          amount: selectedAmount,
          phone,
          networkLabel: currentNetworkLabel,
        });
        setPendingReference('');
        setReconciling(false);
        setLoading(false);
        return;
      }

      timer = setTimeout(reconcile, RECONCILE_INTERVAL_MS);
    };

    timer = setTimeout(reconcile, 2500);

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [
    pendingReference,
    loading,
    token,
    onComplete,
    network,
    phone,
    selectedAmount,
  ]);

  if (result?.status === 'completed') {
    return (
      <SafeAreaView style={styles.successScreen}>
        <StatusBar
          barStyle={isDark ? 'light-content' : 'dark-content'}
        />

        <View style={styles.successContent}>
          <View style={styles.successIconCircle}>
            <MaterialCommunityIcons
              name="check-circle"
              size={52}
              color={colors.primary}
            />
          </View>

          <Text style={styles.successScreenTitle}>
            Purchase successful
          </Text>

          <Text
            style={[
              styles.successAmount,
              styles.successAmountDisplay,
            ]}
          >
            ₦
            {result.amount.toLocaleString('en-NG', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}
          </Text>

          <Text style={styles.successPhone}>
            {result.networkLabel
              ? `${result.networkLabel} · ${result.phone}`
              : result.phone}
          </Text>

          {!!result.reference && (
            <Text selectable style={styles.successReference}>
              Ref: {result.reference}
            </Text>
          )}
        </View>

        <TouchableOpacity
          style={styles.successDoneButton}
          onPress={onBack}
          activeOpacity={0.85}
        >
          <Text style={styles.successDoneText}>Done</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar
        barStyle={isDark ? 'light-content' : 'dark-content'}
      />

      {/* HEADER */}

      <View style={styles.header}>
        <TouchableOpacity
          onPress={onBack}
          style={styles.backButton}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <MaterialCommunityIcons
            name="arrow-left"
            size={24}
            color={colors.text}
          />
        </TouchableOpacity>

        <Text style={styles.headerTitle}>Buy Airtime</Text>

        <View style={styles.headerSpacer} />
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* PHONE NUMBER + NETWORK PICKER */}

          <Text style={styles.label}>Phone number</Text>

          <View
            style={[
              styles.phoneInput,
              transactionLocked && styles.disabledControl,
            ]}
          >
            <Text style={styles.countryCode}>🇳🇬 +234</Text>

            <TextInput
              value={phone}
              onChangeText={handlePhoneChange}
              keyboardType="phone-pad"
              placeholder="803 123 4567"
              placeholderTextColor={colors.textSecondary}
              maxLength={20}
              editable={!transactionLocked}
              style={styles.input}
            />

            <TouchableOpacity
              style={styles.inlineNetworkPicker}
              onPress={() => setNetworkModalVisible(true)}
              disabled={transactionLocked}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="Select mobile network"
            >
              {selectedNetwork ? (
                <>
                  <Image
                    source={selectedNetwork.logo}
                    style={styles.inlineNetworkLogo}
                    resizeMode="contain"
                  />
                  <Text style={styles.inlineNetworkName}>
                    {selectedNetwork.label}
                  </Text>
                </>
              ) : (
                <Text style={styles.inlineNetworkPlaceholder}>
                  Network
                </Text>
              )}
              <MaterialCommunityIcons
                name="chevron-down"
                size={18}
                color={colors.textSecondary}
              />
            </TouchableOpacity>
          </View>

          {/* AMOUNT */}

          <Text style={styles.label}>Choose amount</Text>

          <View style={styles.amountGrid}>
            {AMOUNTS.map((value) => {
              const isSelected = amount === String(value);

              return (
                <TouchableOpacity
                  key={value}
                  disabled={transactionLocked}
                  onPress={() => {
                    setAmount(String(value));
                    setCustomAmount('');
                    if (result?.status === 'failed') {
                      setResult(null);
                    }
                  }}
                  style={[
                    styles.amountItem,
                    isSelected && styles.amountSelected,
                    transactionLocked && styles.disabledControl,
                  ]}
                >
                  <Text
                    style={[
                      styles.amountText,
                      isSelected && styles.amountTextSelected,
                    ]}
                  >
                    ₦{value.toLocaleString('en-NG')}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* CUSTOM AMOUNT */}

          <Text style={styles.label}>Other amount</Text>

          <View
            style={[
              styles.customAmountInput,
              transactionLocked && styles.disabledControl,
            ]}
          >
            <Text style={styles.currencyPrefix}>₦</Text>

            <TextInput
              value={customAmount}
              editable={!transactionLocked}
              onChangeText={(value) => {
                setCustomAmount(
                  value.replace(/[^0-9.]/g, '')
                );
                setAmount('');
                if (result?.status === 'failed') {
                  setResult(null);
                }
              }}
              keyboardType="decimal-pad"
              placeholder="Enter amount"
              placeholderTextColor={colors.textSecondary}
              style={styles.input}
            />
          </View>

          {/* TRANSACTION RESULT */}

          {result?.status === 'failed' && (
            <View style={[styles.resultBox, styles.failedBox]}>
              <MaterialCommunityIcons
                name="alert-circle"
                size={27}
                color="#D64545"
              />
              <Text style={styles.resultTitle}>
                Purchase failed
              </Text>
              <Text style={styles.resultMessage}>
                {result.message}
              </Text>
              {!!result.reference && (
                <Text selectable style={styles.reference}>
                  Reference: {result.reference}
                </Text>
              )}
            </View>
          )}

          {(result?.status === 'pending' ||
            result?.status === 'unconfirmed') && (
            <View style={[styles.resultBox, styles.warningBox]}>
              <MaterialCommunityIcons
                name="clock-alert-outline"
                size={27}
                color={isDark ? '#F2D99A' : '#B7791F'}
              />
              <Text style={styles.resultTitle}>
                {result.status === 'pending'
                  ? 'Purchase processing'
                  : 'Status unconfirmed'}
              </Text>
              <Text style={styles.resultMessage}>
                {result.message}
              </Text>
              {!!result.reference && (
                <Text selectable style={styles.reference}>
                  Reference: {result.reference}
                </Text>
              )}

              <TouchableOpacity
                onPress={handleUnlockPending}
                style={styles.resetPendingButton}
                activeOpacity={0.8}
              >
                <Text style={styles.resetPendingText}>
                  Start New Purchase
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {/* CONTINUE */}

          <TouchableOpacity
            style={[
              styles.continueButton,
              (transactionLocked ||
                !validPhone ||
                !network ||
                selectedAmount < 50 ||
                selectedAmount > 50000) &&
                styles.disabledButton,
            ]}
            onPress={handlePurchase}
            disabled={
              transactionLocked ||
              !validPhone ||
              !network ||
              selectedAmount < 50 ||
              selectedAmount > 50000
            }
          >
            <Text style={styles.continueText}>Continue</Text>

            <MaterialCommunityIcons
              name="arrow-right"
              size={20}
              color="#FFFFFF"
            />
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* NETWORK SELECTOR */}

      <Modal
        visible={networkModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setNetworkModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.networkModal}>
            <View style={styles.modalHandle} />

            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                Select network
              </Text>

              <TouchableOpacity
                onPress={() => setNetworkModalVisible(false)}
              >
                <MaterialCommunityIcons
                  name="close"
                  size={24}
                  color={colors.text}
                />
              </TouchableOpacity>
            </View>

            {NETWORKS.map((item) => {
              const isSelected = network === item.value;
              const suggested = detectedNetwork === item.value;

              return (
                <TouchableOpacity
                  key={item.value}
                  style={[
                    styles.networkOption,
                    isSelected && styles.networkOptionSelected,
                  ]}
                  onPress={() => handleNetworkSelection(item.value)}
                  activeOpacity={0.75}
                >
                  <Image
                    source={item.logo}
                    style={styles.modalNetworkLogo}
                    resizeMode="contain"
                  />

                  <View style={styles.networkOptionContent}>
                    <Text style={styles.networkOptionTitle}>
                      {item.label}
                    </Text>

                    <Text style={styles.networkOptionSubtitle}>
                      {suggested
                        ? 'Detected from phone number'
                        : 'Mobile network'}
                    </Text>
                  </View>

                  {suggested && (
                    <View style={styles.suggestedBadge}>
                      <Text style={styles.suggestedBadgeText}>
                        Suggested
                      </Text>
                    </View>
                  )}

                  <MaterialCommunityIcons
                    name={
                      isSelected
                        ? 'check-circle'
                        : 'circle-outline'
                    }
                    size={22}
                    color={
                      isSelected
                        ? colors.primary
                        : colors.textSecondary
                    }
                  />
                </TouchableOpacity>
              );
            })}

            <TouchableOpacity
              style={styles.modalCancelButton}
              onPress={() => setNetworkModalVisible(false)}
            >
              <Text style={styles.modalCancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* FULL-SCREEN TRANSACTION PIN AUTHORIZATION */}

      <Modal
        visible={pinVisible}
        transparent={false}
        animationType="slide"
        onShow={() => {
          setTimeout(() => pinInputRef.current?.focus(), 100);
        }}
        onRequestClose={() => {
          if (!loading) {
            setPinVisible(false);
            setPin('');
          }
        }}
      >
        <KeyboardAvoidingView
          style={styles.pinFullScreen}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <SafeAreaView style={styles.pinFullScreenInner}>
            <View style={styles.pinTopBar}>
              <TouchableOpacity
                onPress={() => {
                  if (!loading) {
                    setPinVisible(false);
                    setPin('');
                  }
                }}
                disabled={loading}
                style={styles.pinBackButton}
              >
                <MaterialCommunityIcons
                  name="arrow-left"
                  size={24}
                  color={colors.text}
                />
              </TouchableOpacity>

              <Text style={styles.pinTopTitle}>
                Authorize Payment
              </Text>

              <View style={styles.headerSpacer} />
            </View>

            <View style={styles.pinFullScreenContent}>
              <Text style={styles.pinFullScreenHeading}>
                Enter Transaction PIN
              </Text>

              <Text style={styles.pinFullScreenInstruction}>
                To complete this transaction, enter your
                transaction PIN
              </Text>

              <Text style={styles.pinSummary}>
                {network ? networkLabel(network) : ''} · {phone}
              </Text>

              <Text style={styles.pinAmount}>
                ₦
                {selectedAmount.toLocaleString('en-NG', {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </Text>

              <TouchableOpacity
                activeOpacity={1}
                style={styles.pinBoxesRow}
                onPress={() => pinInputRef.current?.focus()}
              >
                {[0, 1, 2, 3].map((i) => (
                  <View
                    key={i}
                    style={[
                      styles.pinBox,
                      pin.length === i && styles.pinBoxActive,
                    ]}
                  >
                    <Text style={styles.pinBoxDot}>
                      {pin.length > i ? '•' : ''}
                    </Text>
                  </View>
                ))}

                <TextInput
                  ref={pinInputRef}
                  value={pin}
                  onChangeText={(v) =>
                    setPin(v.replace(/\D/g, '').slice(0, 4))
                  }
                  keyboardType="number-pad"
                  secureTextEntry
                  autoFocus
                  maxLength={4}
                  style={styles.hiddenPinInput}
                  caretHidden
                  contextMenuHidden
                />
              </TouchableOpacity>

              {pin.length === 4 && (
                <TouchableOpacity
                  style={styles.confirmButtonCompact}
                  onPress={confirmPurchase}
                  disabled={loading}
                >
                  <Text style={styles.confirmButtonCompactText}>
                    Confirm and Pay
                  </Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                style={styles.pinCancelAction}
                onPress={() => {
                  if (!loading) {
                    setPinVisible(false);
                    setPin('');
                  }
                }}
                disabled={loading}
              >
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </SafeAreaView>
        </KeyboardAvoidingView>
      </Modal>

      {/* LOADING / RECONCILING INDICATOR */}

      <Modal
        visible={loading}
        transparent={false}
        animationType="fade"
        onRequestClose={() => {}}
      >
        <View style={styles.processingFullScreen}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.processingText}>
            {reconciling
              ? 'Confirming your airtime purchase...'
              : 'Processing your airtime purchase...'}
          </Text>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const createStyles = (
  colors: ReturnType<typeof getColors>,
  isDark: boolean
) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: colors.background,
    },

    flex: {
      flex: 1,
    },

    header: {
      height: 58,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 15,
      backgroundColor: colors.surface,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },

    backButton: {
      width: 40,
      height: 40,
      justifyContent: 'center',
    },

    headerTitle: {
      color: colors.text,
      fontSize: 17,
      fontWeight: '800',
    },

    headerSpacer: {
      width: 40,
    },

    content: {
      padding: 20,
      paddingBottom: 40,
    },

    label: {
      color: colors.text,
      fontSize: 13,
      fontWeight: '800',
      marginBottom: 9,
      marginTop: 20,
    },

    phoneInput: {
      minHeight: 55,
      backgroundColor: colors.surface,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 8,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
    },

    countryCode: {
      color: colors.text,
      fontSize: 14,
      fontWeight: '800',
      marginRight: 9,
      flexShrink: 0,
      minWidth: 54,
      textAlign: 'left',
    },

    input: {
      flex: 1,
      minWidth: 0,
      color: colors.text,
      fontSize: 15,
      paddingVertical: 10,
      paddingHorizontal: 3,
      borderWidth: 0,
    },

    inlineNetworkPicker: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      borderLeftWidth: 1,
      borderLeftColor: colors.border,
      paddingLeft: 8,
      marginLeft: 4,
      minHeight: 42,
      width: 108,
      flexShrink: 0,
    },

    inlineNetworkLogo: {
      width: 30,
      height: 28,
    },

    inlineNetworkName: {
      color: colors.text,
      fontSize: 11,
      fontWeight: '800',
      marginHorizontal: 5,
    },

    inlineNetworkPlaceholder: {
      color: colors.textSecondary,
      fontSize: 11,
      marginRight: 4,
    },

    amountGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      gap: 9,
    },

    amountItem: {
      width: '31%',
      minHeight: 48,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      borderRadius: 11,
      alignItems: 'center',
      justifyContent: 'center',
    },

    amountSelected: {
      borderColor: colors.primary,
      backgroundColor: colors.primaryLight,
    },

    amountText: {
      color: colors.text,
      fontSize: 13,
      fontWeight: '800',
    },

    amountTextSelected: {
      color: colors.primary,
    },

    customAmountInput: {
      minHeight: 52,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 13,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      backgroundColor: colors.surface,
    },

    currencyPrefix: {
      color: colors.text,
      fontSize: 16,
      fontWeight: '800',
      marginRight: 9,
    },

    disabledControl: {
      opacity: 0.55,
    },

    continueButton: {
      minHeight: 54,
      borderRadius: 13,
      backgroundColor: colors.primary,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 9,
      marginTop: 23,
    },

    continueText: {
      color: '#FFFFFF',
      fontSize: 14,
      fontWeight: '900',
    },

    disabledButton: {
      opacity: 0.45,
    },

    resultBox: {
      borderRadius: 14,
      padding: 15,
      marginTop: 20,
      alignItems: 'center',
      borderWidth: 1,
      borderColor: colors.border,
    },

    failedBox: {
      backgroundColor: isDark ? '#3C2222' : '#FCEEEE',
    },

    warningBox: {
      backgroundColor: isDark ? '#3B3320' : '#FFF7E5',
    },

    resultTitle: {
      color: colors.text,
      fontSize: 15,
      fontWeight: '900',
      marginTop: 8,
    },

    resultMessage: {
      color: colors.textSecondary,
      fontSize: 12,
      textAlign: 'center',
      lineHeight: 18,
      marginTop: 6,
    },

    reference: {
      color: colors.textSecondary,
      fontSize: 11,
      marginTop: 8,
    },

    resetPendingButton: {
      marginTop: 12,
      paddingVertical: 8,
      paddingHorizontal: 14,
      borderRadius: 9,
      backgroundColor: colors.primary,
    },

    resetPendingText: {
      color: '#FFFFFF',
      fontSize: 12,
      fontWeight: '800',
    },

    modalOverlay: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.55)',
      justifyContent: 'flex-end',
    },

    networkModal: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      paddingHorizontal: 20,
      paddingTop: 12,
      paddingBottom: 25,
    },

    modalHandle: {
      width: 42,
      height: 4,
      borderRadius: 3,
      backgroundColor: colors.border,
      alignSelf: 'center',
      marginBottom: 18,
    },

    modalHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 14,
    },

    modalTitle: {
      color: colors.text,
      fontSize: 18,
      fontWeight: '900',
    },

    networkOption: {
      minHeight: 64,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 13,
      backgroundColor: colors.background,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 12,
      marginBottom: 9,
    },

    networkOptionSelected: {
      borderColor: colors.primary,
      backgroundColor: colors.primaryLight,
    },

    modalNetworkLogo: {
      width: 43,
      height: 38,
    },

    networkOptionContent: {
      flex: 1,
      marginLeft: 11,
    },

    networkOptionTitle: {
      color: colors.text,
      fontSize: 13,
      fontWeight: '800',
    },

    networkOptionSubtitle: {
      color: colors.textSecondary,
      fontSize: 10,
      marginTop: 4,
    },

    suggestedBadge: {
      backgroundColor: colors.primaryLight,
      paddingHorizontal: 8,
      paddingVertical: 5,
      borderRadius: 8,
      marginRight: 8,
    },

    suggestedBadgeText: {
      color: colors.primary,
      fontSize: 9,
      fontWeight: '800',
    },

    modalCancelButton: {
      alignItems: 'center',
      paddingVertical: 14,
      marginTop: 5,
    },

    modalCancelText: {
      color: colors.textSecondary,
      fontSize: 12,
      fontWeight: '800',
    },

    pinSummary: {
      color: colors.textSecondary,
      textAlign: 'center',
      marginTop: 17,
      fontSize: 12,
      fontWeight: '700',
    },

    pinAmount: {
      color: colors.text,
      textAlign: 'center',
      marginTop: 5,
      fontSize: 25,
      fontWeight: '900',
    },

    pinFullScreen: {
      flex: 1,
      backgroundColor: colors.background,
    },

    pinFullScreenInner: {
      flex: 1,
      backgroundColor: colors.background,
    },

    pinTopBar: {
      height: 56,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
    },

    pinBackButton: {
      width: 40,
      height: 40,
      justifyContent: 'center',
    },

    pinTopTitle: {
      color: colors.text,
      fontSize: 17,
      fontWeight: '800',
    },

    pinFullScreenContent: {
      alignItems: 'center',
      paddingHorizontal: 24,
      paddingTop: 48,
    },

    pinFullScreenHeading: {
      color: colors.text,
      fontSize: 24,
      fontWeight: '900',
      textAlign: 'center',
    },

    pinFullScreenInstruction: {
      color: colors.textSecondary,
      fontSize: 13,
      textAlign: 'center',
      marginTop: 12,
      lineHeight: 19,
    },

    pinBoxesRow: {
      flexDirection: 'row',
      gap: 12,
      marginTop: 30,
      justifyContent: 'center',
      position: 'relative',
    },

    pinBox: {
      width: 44,
      height: 48,
      borderWidth: 1.5,
      borderColor: colors.border,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
    },

    pinBoxActive: {
      borderColor: colors.primary,
      borderWidth: 2,
    },

    pinBoxDot: {
      color: colors.text,
      fontSize: 22,
      fontWeight: '900',
    },

    hiddenPinInput: {
      ...StyleSheet.absoluteFillObject,
      opacity: 0,
    },

    confirmButtonCompact: {
      width: '68%',
      height: 46,
      borderRadius: 11,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 40,
    },

    confirmButtonCompactText: {
      color: '#FFFFFF',
      fontSize: 14,
      fontWeight: '900',
    },

    pinCancelAction: {
      alignItems: 'center',
      paddingVertical: 14,
      marginTop: 6,
    },

    processingFullScreen: {
      flex: 1,
      backgroundColor: colors.background,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 24,
      gap: 14,
    },

    processingText: {
      color: colors.textSecondary,
      fontSize: 14,
      fontWeight: '600',
      textAlign: 'center',
    },

    successScreen: {
      flex: 1,
      backgroundColor: colors.background,
      paddingHorizontal: 22,
      paddingTop: 12,
      paddingBottom: 22,
    },

    successContent: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },

    successIconCircle: {
      marginBottom: 12,
    },

    successScreenTitle: {
      color: colors.text,
      fontSize: 18,
      fontWeight: '800',
      textAlign: 'center',
    },

    successAmount: {
      color: colors.primary,
      fontSize: 22,
      fontWeight: '800',
    },

    successAmountDisplay: {
      marginTop: 10,
    },

    successPhone: {
      color: colors.text,
      fontSize: 15,
      fontWeight: '700',
      textAlign: 'center',
      marginTop: 8,
    },

    successReference: {
      color: colors.textSecondary,
      fontSize: 12,
      textAlign: 'center',
      marginTop: 8,
    },

    successDoneButton: {
      height: 44,
      minWidth: 96,
      paddingHorizontal: 18,
      alignSelf: 'flex-end',
      borderRadius: 10,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },

    successDoneText: {
      color: '#FFFFFF',
      fontSize: 14,
      fontWeight: '800',
    },

    cancelText: {
      color: colors.textSecondary,
      fontSize: 12,
      fontWeight: '700',
    },
  });