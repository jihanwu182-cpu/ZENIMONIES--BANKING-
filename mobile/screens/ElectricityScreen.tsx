import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

interface ElectricityProvider {
  id: string;
  name: string;
  shortName: string;
}

interface MeterCustomer {
  name?: string;
  customerName?: string;
  address?: string;
  meterNumber?: string;
  customerNumber?: string;
  customerType?: string;
  accountNumber?: string;
}

interface ElectricityPaymentResult {
  success?: boolean;
  status?: string;
  message?: string;
  reference?: string;
  providerReference?: string;
  token?: string;
  electricity_token?: string;
  units?: string | number;
  customer?: MeterCustomer;
  refunded?: boolean;
  provider_code?: string | null;
  token_recovery_stopped?: boolean;
}

interface ElectricityScreenProps {
  onBack?: () => void;

  onValidate?: (
    provider: string,
    meterNumber: string,
    meterType: 'prepaid' | 'postpaid'
  ) => Promise<MeterCustomer>;

  onPay?: (
    provider: string,
    meterNumber: string,
    meterType: 'prepaid' | 'postpaid',
    amount: number,
    transactionPin: string
  ) => Promise<ElectricityPaymentResult>;

  onRequery?: (reference: string) => Promise<ElectricityPaymentResult>;
}

const GREEN = '#00843D';
const DARK_GREEN = '#006B32';
const BLACK = '#172018';
const MUTED = '#858B83';
const BACKGROUND = '#F6F8F3';
const WHITE = '#FFFFFF';
const BORDER = '#E9EDE5';

const MAX_PENDING_REQUERY_ATTEMPTS = 6;
const TOKEN_RECOVERY_DELAYS_MS = [5000, 10000, 15000];

const PROVIDERS: ElectricityProvider[] = [
  { id: 'APLE', name: 'Aba Electricity', shortName: 'APLE' },
  { id: 'AEDC', name: 'Abuja Electricity', shortName: 'AEDC' },
  { id: 'BEDC', name: 'Benin Electricity', shortName: 'BEDC' },
  { id: 'EKEDC', name: 'Eko Electricity', shortName: 'EKEDC' },
  { id: 'EEDC', name: 'Enugu Electricity', shortName: 'EEDC' },
  { id: 'IBEDC', name: 'Ibadan Electricity', shortName: 'IBEDC' },
  { id: 'IKEDC', name: 'Ikeja Electricity', shortName: 'IKEDC' },
  { id: 'JED', name: 'Jos Electricity', shortName: 'JED' },
  { id: 'KAEDCO', name: 'Kaduna Electricity', shortName: 'KAEDCO' },
  { id: 'KEDCO', name: 'Kano Electricity', shortName: 'KEDCO' },
  { id: 'PHEDC', name: 'Port Harcourt Electricity', shortName: 'PHEDC' },
  { id: 'YEDC', name: 'Yola Electricity', shortName: 'YEDC' },
];

// Providers temporarily unavailable while Sandbox verification/token delivery
// issues are being resolved. Keep their logos and configuration for restoration.
const COMING_SOON_PROVIDER_IDS = new Set([
  'APLE',
  'EKEDC',
  'KEDCO',
  'JED',
]);

const isProviderAvailable = (id: string) =>
  !COMING_SOON_PROVIDER_IDS.has(id);

// Local electricity provider logos in mobile/assets/electricity.
const PROVIDER_LOGOS: Record<string, number> = {
  APLE: require('../assets/electricity/aple.jpg'),
  AEDC: require('../assets/electricity/aedc.jpg'),
  BEDC: require('../assets/electricity/bedc.jpg'),
  EKEDC: require('../assets/electricity/ekedc.jpg'),
  EEDC: require('../assets/electricity/eedc.jpg'),
  IBEDC: require('../assets/electricity/ibedc.jpg'),
  IKEDC: require('../assets/electricity/ikeja.jpg'),
  JED: require('../assets/electricity/jed.jpg'),
  KAEDCO: require('../assets/electricity/kaedco.jpg'),
  KEDCO: require('../assets/electricity/kedco.jpg'),
  PHEDC: require('../assets/electricity/phedc.jpg'),
  YEDC: require('../assets/electricity/yedc.jpg'),
};

const QUICK_AMOUNTS = [100, 200, 300, 500, 1000, 2000];
const MIN_AMOUNT = 100;
const MAX_AMOUNT = 1000000;

type PaymentStatus =
  | 'idle'
  | 'validating'
  | 'verified'
  | 'paying'
  | 'success'
  | 'pending'
  | 'failed';

const formatCurrency = (amount: number) =>
  `₦${Number(amount || 0).toLocaleString('en-NG')}`;

// Providers may return token values such as:
// "Token: 123456", "Token : token: 123456", or " 123456 ".
// Remove repeated display labels without changing the actual token.
const normalizeElectricityToken = (value?: string | null): string => {
  if (!value) return '';

  return String(value)
    .trim()
    .replace(/^(?:token\s*[:#-]?\s*)+/i, '')
    .trim();
};

const isPendingResponse = (result: ElectricityPaymentResult) => {
  const value = String(result.status || '').toLowerCase();

  return [
    'pending',
    'processing',
    'queued',
    'unknown',
    'initiated',
    'reconciliation_required',
  ].includes(value);
};

const isSuccessfulResponse = (result: ElectricityPaymentResult) => {
  const value = String(result.status || '').toLowerCase();

  return (
    result.success === true &&
    ['success', 'successful', 'completed'].includes(value)
  );
};

const ElectricityScreen: React.FC<ElectricityScreenProps> = ({
  onBack,
  onValidate,
  onPay,
  onRequery,
}) => {
  const [provider, setProvider] = useState('');
  const [showProviders, setShowProviders] = useState(false);
  const [meterNumber, setMeterNumber] = useState('');
  const [meterType, setMeterType] =
    useState<'prepaid' | 'postpaid'>('prepaid');
  const [amount, setAmount] = useState('');
  const [transactionPin, setTransactionPin] = useState('');

  const [customer, setCustomer] = useState<MeterCustomer | null>(null);
  const [paymentResult, setPaymentResult] =
    useState<ElectricityPaymentResult | null>(null);

  const [status, setStatus] = useState<PaymentStatus>('idle');
  const [verificationError, setVerificationError] = useState('');
  const [loading, setLoading] = useState(false);
  const [requeryLoading, setRequeryLoading] = useState(false);
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [pinVisible, setPinVisible] = useState(false);
  const [pendingRequeryExhausted, setPendingRequeryExhausted] =
    useState(false);
  const [tokenRecoveryExhausted, setTokenRecoveryExhausted] =
    useState(false);

  const pinInputRef = useRef<React.ElementRef<typeof TextInput>>(null);
  const verificationAttemptRef = useRef('');
  const validationRequestIdRef = useRef(0);
  const isSubmittingRef = useRef(false);
  const requeryInFlightRef = useRef(false);
  const pendingRequeryAttemptsRef = useRef(0);
  const tokenRecoveryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );
  const tokenRecoveryAttemptsRef = useRef(0);

  const selectedProvider = PROVIDERS.find((item) => item.id === provider);

  const numericAmount = Number(amount.replace(/,/g, ''));

  const isAmountValid =
    Number.isFinite(numericAmount) &&
    numericAmount >= MIN_AMOUNT &&
    numericAmount <= MAX_AMOUNT;

  const isMeterValid = meterNumber.trim().length >= 6;
  const isPinValid = /^\d{4}$/.test(transactionPin);

  const customerName =
    customer?.name || customer?.customerName || 'Verified Customer';

  const displayToken = normalizeElectricityToken(
    paymentResult?.token || paymentResult?.electricity_token
  );

  const resetVerification = () => {
    validationRequestIdRef.current += 1;
    setCustomer(null);
    setPaymentResult(null);
    setVerificationError('');
    setShowConfirmation(false);
    setPinVisible(false);
    setTransactionPin('');
    setPendingRequeryExhausted(false);
    setTokenRecoveryExhausted(false);
    pendingRequeryAttemptsRef.current = 0;
    tokenRecoveryAttemptsRef.current = 0;
    setStatus('idle');
  };

  const handleProviderSelect = (value: string) => {
    if (!isProviderAvailable(value)) {
      Alert.alert(
        'Coming Soon',
        'This electricity provider is temporarily unavailable while we complete testing.'
      );
      return;
    }

    verificationAttemptRef.current = '';
    setProvider(value);
    setShowProviders(false);
    resetVerification();
  };

  const handleMeterNumberChange = (value: string) => {
    verificationAttemptRef.current = '';
    setMeterNumber(value.replace(/\D/g, '').slice(0, 20));
    resetVerification();
  };

  const handleMeterTypeChange = (value: 'prepaid' | 'postpaid') => {
    verificationAttemptRef.current = '';
    setMeterType(value);
    resetVerification();
  };

  const handleAmountChange = (value: string) => {
    setAmount(value.replace(/\D/g, ''));
  };

  const handleChangeMeter = () => {
    if (loading) return;
    verificationAttemptRef.current = '';
    resetVerification();
  };

  const handleContinue = async (isRetry = false) => {
    if (!provider) {
      Alert.alert(
        'Select electricity provider',
        'Please select your electricity distribution company.'
      );
      return;
    }

    if (!isProviderAvailable(provider)) {
      Alert.alert(
        'Coming Soon',
        'This electricity provider is temporarily unavailable while we complete testing.'
      );
      return;
    }

    if (!isMeterValid) {
      Alert.alert(
        'Invalid meter number',
        'Please enter a valid meter number.'
      );
      return;
    }

    if (!onValidate) {
      Alert.alert(
        'Unavailable',
        'Meter validation is currently unavailable.'
      );
      return;
    }

    if (isRetry) {
      verificationAttemptRef.current = `${provider}|${meterType}|${meterNumber.trim()}`;
    }

    const requestId = ++validationRequestIdRef.current;

    setLoading(true);
    setStatus('validating');
    setVerificationError('');
    setCustomer(null);
    setPaymentResult(null);
    setShowConfirmation(false);

    try {
      const result = await onValidate(
        provider,
        meterNumber.trim(),
        meterType
      );

      if (requestId !== validationRequestIdRef.current) return;

      if (!result || !(result.name || result.customerName)) {
        throw new Error(
          'The provider did not return a verified customer name. Please try again.'
        );
      }

      setCustomer(result);
      setStatus('verified');
    } catch (error: any) {
      if (requestId !== validationRequestIdRef.current) return;

      const message =
        error?.response?.data?.message ||
        error?.message ||
        'Unable to verify this meter number. Please check the details and try again.';
      setStatus('idle');
      setVerificationError(message);
    } finally {
      if (requestId === validationRequestIdRef.current) {
        setLoading(false);
      }
    }
  };

  // Automatically verify once the provider, meter type, and meter number are ready.
  // A short debounce prevents a request for every digit typed.
  useEffect(() => {
    if (
      !provider ||
      !isMeterValid ||
      customer ||
      loading ||
      showConfirmation ||
      status === 'success' ||
      status === 'pending' ||
      status === 'failed'
    ) {
      return;
    }

    const attemptKey = `${provider}|${meterType}|${meterNumber.trim()}`;
    if (verificationAttemptRef.current === attemptKey) return;

    const timer = setTimeout(() => {
      verificationAttemptRef.current = attemptKey;
      void handleContinue();
    }, 800);

    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    provider,
    meterNumber,
    meterType,
    customer,
    loading,
    showConfirmation,
    status,
  ]);

  const handleProceedToConfirmation = () => {
    if (!customer) {
      Alert.alert(
        'Meter not verified',
        'Please verify your meter number before continuing.'
      );
      return;
    }

    if (!isAmountValid) {
      Alert.alert(
        'Invalid amount',
        `Enter an amount between ${formatCurrency(MIN_AMOUNT)} and ${formatCurrency(MAX_AMOUNT)}.`
      );
      return;
    }

    setShowConfirmation(true);
    setTransactionPin('');
  };

  const openPinScreen = () => {
    if (!isProviderAvailable(provider)) {
      Alert.alert(
        'Coming Soon',
        'This electricity provider is temporarily unavailable.'
      );
      return;
    }

    if (!customer) {
      Alert.alert(
        'Meter not verified',
        'Please verify your meter number first.'
      );
      return;
    }

    if (!isAmountValid) {
      Alert.alert(
        'Invalid amount',
        `Enter an amount between ${formatCurrency(MIN_AMOUNT)} and ${formatCurrency(MAX_AMOUNT)}.`
      );
      return;
    }

    if (!onPay) {
      Alert.alert(
        'Unavailable',
        'Electricity payment is currently unavailable.'
      );
      return;
    }

    setTransactionPin('');
    setPinVisible(true);
  };

  const executePayment = async () => {
    if (!isProviderAvailable(provider)) {
      Alert.alert(
        'Coming Soon',
        'This electricity provider is temporarily unavailable.'
      );
      return;
    }

    if (
      !onPay ||
      !customer ||
      !isPinValid ||
      loading ||
      isSubmittingRef.current
    ) {
      return;
    }

    if (!isAmountValid) {
      Alert.alert(
        'Invalid amount',
        `The minimum electricity purchase is ${formatCurrency(MIN_AMOUNT)}.`
      );
      return;
    }

    isSubmittingRef.current = true;
    const submittedPin = transactionPin;

    setPinVisible(false);
    setTransactionPin('');
    setLoading(true);
    setStatus('paying');
    setPaymentResult(null);
    setPendingRequeryExhausted(false);
    setTokenRecoveryExhausted(false);
    pendingRequeryAttemptsRef.current = 0;
    tokenRecoveryAttemptsRef.current = 0;

    try {
      const result = await onPay(
        provider,
        meterNumber.trim(),
        meterType,
        numericAmount,
        submittedPin
      );

      setPaymentResult(result);

      if (isPendingResponse(result)) {
        setStatus('pending');
        return;
      }

      if (isSuccessfulResponse(result)) {
        setStatus('success');
        if (result.token_recovery_stopped) {
          setTokenRecoveryExhausted(true);
        }
        return;
      }

      setStatus('failed');

      Alert.alert(
        'Payment unsuccessful',
        result.message ||
          'The payment could not be confirmed as successful. Check your transaction history before trying again.'
      );
    } catch {
      // A connection error does not prove that the provider failed.
      // Keep the transaction pending to prevent an unsafe retry.
      setStatus('pending');
      setPaymentResult({
        status: 'pending',
        message:
          'The payment response could not be confirmed. Please check the transaction status before attempting another payment.',
      });
    } finally {
      isSubmittingRef.current = false;
      setLoading(false);
    }
  };

  // Checks the existing transaction reference only.
  // This function never calls the electricity purchase endpoint.
  const handleRequery = async (silent = false) => {
    const reference = paymentResult?.reference;

    if (!reference || !onRequery || requeryInFlightRef.current) {
      if (!silent && !requeryInFlightRef.current) {
        Alert.alert(
          'Reference unavailable',
          'The original payment reference is missing. Please check your transaction history.'
        );
      }
      return;
    }

    requeryInFlightRef.current = true;

    if (!silent) {
      setRequeryLoading(true);
    }

    try {
      const result = await onRequery(reference);

      const recoveredToken =
        result.token ||
        result.electricity_token ||
        paymentResult?.token ||
        paymentResult?.electricity_token ||
        '';

      const normalizedRecoveredToken =
        normalizeElectricityToken(recoveredToken);

      const updatedResult: ElectricityPaymentResult = {
        ...paymentResult,
        ...result,
        token: recoveredToken,
        electricity_token: recoveredToken,
        reference: result.reference || reference,
      };

      setPaymentResult(updatedResult);

      if (updatedResult.token_recovery_stopped === true) {
        setTokenRecoveryExhausted(true);
      }

      const resultStatus = String(
        updatedResult.status || ''
      ).toLowerCase();

      // Only an explicit completed status confirms payment.
      // A generic success flag may only mean the requery request was handled.
      if (['success', 'successful', 'completed'].includes(resultStatus)) {
        setStatus('success');

        if (!silent) {
          Alert.alert(
            'Payment Confirmed',
            normalizedRecoveredToken
              ? 'The electricity provider has confirmed your payment and token.'
              : 'The electricity payment is confirmed. The token is not available yet; check your transaction history or retry shortly.'
          );
        }
        return;
      }

      if (
        ['failed', 'refunded'].includes(resultStatus) ||
        updatedResult.refunded === true
      ) {
        setStatus('failed');

        if (!silent) {
          Alert.alert(
            'Payment Failed',
            updatedResult.refunded
              ? 'The provider confirmed that the payment failed. Your wallet refund has been processed.'
              : updatedResult.message ||
                  'The provider confirmed that this payment failed.'
          );
        }
        return;
      }

      setStatus('pending');

      if (!silent) {
        Alert.alert(
          'Still Processing',
          updatedResult.message ||
            'The provider has not confirmed the final payment status yet. Do not make another payment.'
        );
      }
    } catch (error: any) {
      if (!silent) {
        Alert.alert(
          'Status Check Unavailable',
          error?.message ||
            'We could not retrieve the payment status. Your transaction remains pending.'
        );
      }
    } finally {
      requeryInFlightRef.current = false;

      if (!silent) {
        setRequeryLoading(false);
      }
    }
  };

  // Automatically reconcile pending payments (bounded) and recover
  // missing prepaid electricity tokens.
  useEffect(() => {
    const reference = paymentResult?.reference;

    if (!reference || !onRequery) {
      return;
    }

    if (paymentResult?.token_recovery_stopped === true) {
      if (tokenRecoveryTimerRef.current) {
        clearTimeout(tokenRecoveryTimerRef.current);
        tokenRecoveryTimerRef.current = null;
      }
      setTokenRecoveryExhausted(true);
      return;
    }

    // A confirmed token needs no further recovery.
    if (status === 'success' && displayToken) {
      tokenRecoveryAttemptsRef.current = 0;

      if (tokenRecoveryTimerRef.current) {
        clearTimeout(tokenRecoveryTimerRef.current);
        tokenRecoveryTimerRef.current = null;
      }

      return;
    }

    // Pending payments retain bounded automatic status checks.
    if (status === 'pending') {
      if (pendingRequeryAttemptsRef.current >= MAX_PENDING_REQUERY_ATTEMPTS) {
        setPendingRequeryExhausted(true);
        return;
      }

      const timer = setTimeout(() => {
        pendingRequeryAttemptsRef.current += 1;
        void handleRequery(true);
      }, 5000);

      return () => clearTimeout(timer);
    }

    // Completed prepaid payments with missing tokens
    // receive controlled automatic recovery attempts.
    if (status === 'success' && meterType === 'prepaid' && !displayToken) {
      const attempt = tokenRecoveryAttemptsRef.current;

      if (attempt >= TOKEN_RECOVERY_DELAYS_MS.length) {
        setTokenRecoveryExhausted(true);
        return;
      }

      tokenRecoveryTimerRef.current = setTimeout(() => {
        tokenRecoveryAttemptsRef.current += 1;
        if (
          tokenRecoveryAttemptsRef.current >= TOKEN_RECOVERY_DELAYS_MS.length
        ) {
          setTokenRecoveryExhausted(true);
        }
        void handleRequery(true);
      }, TOKEN_RECOVERY_DELAYS_MS[attempt]);

      return () => {
        if (tokenRecoveryTimerRef.current) {
          clearTimeout(tokenRecoveryTimerRef.current);
          tokenRecoveryTimerRef.current = null;
        }
      };
    }

    return () => {
      if (tokenRecoveryTimerRef.current) {
        clearTimeout(tokenRecoveryTimerRef.current);
        tokenRecoveryTimerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, paymentResult, displayToken, meterType, onRequery]);

  // Clean up recovery timers when the screen unmounts.
  useEffect(() => {
    return () => {
      if (tokenRecoveryTimerRef.current) {
        clearTimeout(tokenRecoveryTimerRef.current);
      }
    };
  }, []);

  const handleNewPayment = () => {
    verificationAttemptRef.current = '';
    validationRequestIdRef.current += 1;
    setProvider('');
    setShowProviders(false);
    setMeterNumber('');
    setMeterType('prepaid');
    setAmount('');
    setTransactionPin('');
    setCustomer(null);
    setVerificationError('');
    setPendingRequeryExhausted(false);
    setTokenRecoveryExhausted(false);
    pendingRequeryAttemptsRef.current = 0;
    tokenRecoveryAttemptsRef.current = 0;
    setPaymentResult(null);
    setShowConfirmation(false);
    setPinVisible(false);
    setStatus('idle');
  };

  const renderProviderDropdown = () => (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>Select Service Provider</Text>

      <TouchableOpacity
        style={[
          styles.providerDropdown,
          (loading || !!customer) && styles.disabledControl,
        ]}
        onPress={() => setShowProviders((value) => !value)}
        disabled={loading || !!customer}
        activeOpacity={0.8}
      >
        <View style={styles.providerDropdownLeft}>
          {selectedProvider ? (
            <Image
              source={PROVIDER_LOGOS[selectedProvider.id]}
              style={styles.providerDropdownLogo}
              resizeMode="contain"
            />
          ) : null}

          <View style={styles.providerDropdownText}>
            <Text
              style={[
                styles.providerDropdownName,
                !selectedProvider && styles.placeholderText,
              ]}
            >
              {selectedProvider?.name || 'Choose electricity provider'}
            </Text>

            <Text style={styles.providerDropdownSub}>
              {selectedProvider?.shortName ||
                'Select your distribution company'}
            </Text>
          </View>
        </View>

        <Text style={styles.dropdownArrow}>
          {showProviders ? '⌃' : '⌄'}
        </Text>
      </TouchableOpacity>

      {showProviders && (
        <View style={styles.providerList}>
          {PROVIDERS.map((item) => {
            const selected = provider === item.id;
            const available = isProviderAvailable(item.id);

            return (
              <TouchableOpacity
                key={item.id}
                style={[
                  styles.providerOption,
                  selected && styles.providerOptionSelected,
                  !available && styles.providerOptionDisabled,
                ]}
                onPress={() => handleProviderSelect(item.id)}
                disabled={!available || loading || !!customer}
                activeOpacity={available ? 0.7 : 1}
              >
                <View style={styles.providerLogoPlaceholder}>
                  <Image
                    source={PROVIDER_LOGOS[item.id]}
                    style={[
                      styles.providerLogoImage,
                      !available && styles.providerLogoDisabled,
                    ]}
                    resizeMode="contain"
                  />
                </View>

                <View style={styles.providerOptionDetails}>
                  <Text
                    style={[
                      styles.providerOptionName,
                      selected && styles.providerOptionNameSelected,
                      !available && styles.providerOptionNameDisabled,
                    ]}
                  >
                    {item.name}
                  </Text>

                  <Text style={styles.providerOptionCode}>
                    {item.shortName}
                  </Text>
                </View>

                {available ? (
                  <View
                    style={[
                      styles.radioOuter,
                      selected && styles.radioOuterSelected,
                    ]}
                  >
                    {selected && <View style={styles.radioInner} />}
                  </View>
                ) : (
                  <View style={styles.comingSoonBadge}>
                    <Text style={styles.comingSoonText}>
                      COMING SOON
                    </Text>
                  </View>
                )}
              </TouchableOpacity>
            );
          })}
        </View>
      )}
    </View>
  );

  const renderMeterType = () => (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>Meter Type</Text>

      <View style={styles.meterTypeContainer}>
        {(['prepaid', 'postpaid'] as const).map((type) => (
          <TouchableOpacity
            key={type}
            style={[
              styles.meterTypeButton,
              meterType === type && styles.meterTypeButtonSelected,
              (loading || !!customer) && styles.disabledControl,
            ]}
            onPress={() => handleMeterTypeChange(type)}
            disabled={loading || !!customer}
            activeOpacity={0.8}
          >
            <Text
              style={[
                styles.meterTypeTitle,
                meterType === type && styles.meterTypeTitleSelected,
              ]}
            >
              {type.charAt(0).toUpperCase() + type.slice(1)}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );

  const renderAmount = () => {
    const amountLocked =
      loading ||
      showConfirmation ||
      status === 'success' ||
      status === 'pending' ||
      status === 'failed';

    return (
      <>
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Quick Amount</Text>

          <View style={styles.quickAmounts}>
            {QUICK_AMOUNTS.map((value) => (
              <TouchableOpacity
                key={value}
                style={[
                  styles.quickAmountButton,
                  amount === String(value) &&
                    styles.quickAmountButtonSelected,
                ]}
                onPress={() => handleAmountChange(String(value))}
                disabled={amountLocked}
                activeOpacity={0.8}
              >
                <Text
                  style={[
                    styles.quickAmountText,
                    amount === String(value) &&
                      styles.quickAmountTextSelected,
                  ]}
                >
                  {formatCurrency(value)}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Preferred Amount</Text>

          <View style={styles.amountInputContainer}>
            <Text style={styles.currencySymbol}>₦</Text>

            <TextInput
              style={styles.amountInput}
              placeholder="Enter amount"
              placeholderTextColor={MUTED}
              keyboardType="numeric"
              value={amount}
              onChangeText={handleAmountChange}
              editable={!amountLocked}
            />
          </View>

          <Text style={styles.amountHint}>
            Minimum: {formatCurrency(MIN_AMOUNT)}
          </Text>
        </View>
      </>
    );
  };

  const renderCustomerDetails = () => (
    <View style={styles.customerCard}>
      <View style={styles.customerHeader}>
        <View style={styles.customerHeaderLeft}>
          <View style={styles.customerCheck}>
            <Text style={styles.customerCheckText}>✓</Text>
          </View>

          <Text style={styles.customerHeaderText}>Customer Verified</Text>
        </View>

        <TouchableOpacity
          onPress={handleChangeMeter}
          disabled={loading}
          activeOpacity={0.7}
        >
          <Text style={styles.changeMeterText}>Change</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.customerRow}>
        <Text style={styles.customerLabel}>Customer Name</Text>
        <Text style={styles.customerValue}>{customerName}</Text>
      </View>

      {customer?.address ? (
        <View style={styles.customerRow}>
          <Text style={styles.customerLabel}>Address</Text>
          <Text style={styles.customerValue}>{customer.address}</Text>
        </View>
      ) : null}

      <View style={styles.customerRow}>
        <Text style={styles.customerLabel}>Meter Number</Text>
        <Text style={styles.customerValue}>{meterNumber}</Text>
      </View>

      <View style={styles.customerRow}>
        <Text style={styles.customerLabel}>Meter Type</Text>
        <Text style={styles.customerValue}>{meterType.toUpperCase()}</Text>
      </View>

      <View style={styles.customerRow}>
        <Text style={styles.customerLabel}>Provider</Text>
        <Text style={styles.customerValue}>{selectedProvider?.name}</Text>
      </View>

      <View style={styles.customerRow}>
        <Text style={styles.customerLabel}>Amount</Text>
        <Text style={styles.customerValue}>
          {isAmountValid ? formatCurrency(numericAmount) : 'Not entered'}
        </Text>
      </View>
    </View>
  );

  const renderConfirmation = () => (
    <View style={styles.confirmationCard}>
      <View style={styles.confirmationIcon}>
        <Text style={styles.confirmationIconText}>⚡</Text>
      </View>

      <Text style={styles.confirmationTitle}>
        Confirm Electricity Payment
      </Text>

      <Text style={styles.confirmationSubtitle}>
        Review your payment details carefully before proceeding.
      </Text>

      <View style={styles.confirmationDetails}>
        {[
          ['Service Provider', selectedProvider?.name || provider],
          ['Customer Name', customerName],
          ['Meter Number', meterNumber],
          ['Meter Type', meterType.toUpperCase()],
        ].map(([label, value]) => (
          <View key={label} style={styles.confirmationRow}>
            <Text style={styles.confirmationLabel}>{label}</Text>
            <Text style={styles.confirmationValue}>{value}</Text>
          </View>
        ))}

        {customer?.address ? (
          <View style={styles.confirmationRow}>
            <Text style={styles.confirmationLabel}>Address</Text>
            <Text style={styles.confirmationValue}>{customer.address}</Text>
          </View>
        ) : null}

        <View style={styles.confirmationAmountRow}>
          <Text style={styles.confirmationAmountLabel}>
            Payment Amount
          </Text>
          <Text style={styles.confirmationAmount}>
            {formatCurrency(numericAmount)}
          </Text>
        </View>
      </View>

      <View style={styles.confirmationSecurity}>
        <Text style={styles.confirmationSecurityIcon}>🔒</Text>
        <Text style={styles.confirmationSecurityText}>
          Your transaction PIN is required to authorize this payment.
        </Text>
      </View>

      <TouchableOpacity
        style={styles.payButton}
        onPress={openPinScreen}
        disabled={loading}
        activeOpacity={0.8}
      >
        <Text style={styles.payButtonText}>Continue to PIN</Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={styles.cancelConfirmationButton}
        onPress={() => setShowConfirmation(false)}
        disabled={loading}
        activeOpacity={0.8}
      >
        <Text style={styles.cancelConfirmationText}>Back to Details</Text>
      </TouchableOpacity>
    </View>
  );

  const renderSuccess = () => {
    const waitingForToken =
      meterType === 'prepaid' &&
      !displayToken &&
      !tokenRecoveryExhausted &&
      !!paymentResult?.reference &&
      !!onRequery;

    return (
      <View style={styles.resultCard}>
        <View style={styles.resultIcon}>
          <Text style={styles.resultIconText}>✓</Text>
        </View>

        <Text style={styles.resultTitle}>
          {meterType === 'prepaid' && !displayToken
            ? 'Payment Confirmed — Token Pending'
            : 'Payment Successful'}
        </Text>

        <Text style={styles.resultDescription}>
          {meterType === 'prepaid' && !displayToken
            ? 'Your payment has been confirmed, but the electricity token has not yet been received from the provider.'
            : 'Your electricity payment has been completed successfully.'}
        </Text>

        <View style={styles.resultDetails}>
          <View style={styles.resultRow}>
            <Text style={styles.resultLabel}>Amount</Text>
            <Text style={styles.resultValue}>
              {formatCurrency(numericAmount)}
            </Text>
          </View>

          <View style={styles.resultRow}>
            <Text style={styles.resultLabel}>Provider</Text>
            <Text style={styles.resultValue}>{selectedProvider?.name}</Text>
          </View>

          <View style={styles.resultRow}>
            <Text style={styles.resultLabel}>Meter Number</Text>
            <Text style={styles.resultValue}>{meterNumber}</Text>
          </View>

          {paymentResult?.reference ? (
            <View style={styles.resultRow}>
              <Text style={styles.resultLabel}>Reference</Text>
              <Text selectable style={styles.resultValue}>
                {paymentResult.reference}
              </Text>
            </View>
          ) : null}
        </View>

        {meterType === 'prepaid' ? (
          <View style={styles.tokenContainer}>
            <Text style={styles.tokenTitle}>ELECTRICITY TOKEN</Text>

            {displayToken ? (
              <>
                <Text selectable style={styles.tokenValue}>
                  {displayToken}
                </Text>

                {paymentResult?.units ? (
                  <Text style={styles.tokenHint}>
                    Units: {paymentResult.units}
                  </Text>
                ) : null}

                <Text style={styles.tokenHint}>
                  Keep this token safe and enter it into your meter.
                </Text>
              </>
            ) : (
              <>
                {waitingForToken && (
                  <ActivityIndicator
                    size="small"
                    color={GREEN}
                    style={styles.tokenSpinner}
                  />
                )}
                <Text style={styles.tokenHint}>
                  Your payment is confirmed, but the electricity token is
                  still pending. Do not pay again for this meter until the
                  token is recovered or support resolves the transaction.
                </Text>
              </>
            )}
          </View>
        ) : null}

        {meterType === 'prepaid' &&
          !displayToken &&
          !waitingForToken &&
          !!onRequery &&
          !!paymentResult?.reference && (
            <TouchableOpacity
              style={styles.manualCheckButton}
              onPress={() => void handleRequery(false)}
              disabled={requeryLoading}
              activeOpacity={0.8}
            >
              {requeryLoading ? (
                <ActivityIndicator size="small" color={DARK_GREEN} />
              ) : (
                <Text style={styles.manualCheckText}>
                  Check Token Status
                </Text>
              )}
            </TouchableOpacity>
          )}

        {meterType !== 'prepaid' || !!displayToken ? (
          <TouchableOpacity
            style={styles.newPaymentButton}
            onPress={handleNewPayment}
            activeOpacity={0.8}
          >
            <Text style={styles.newPaymentButtonText}>
              Make Another Payment
            </Text>
          </TouchableOpacity>
        ) : (
          onBack && (
            <TouchableOpacity
              style={styles.cancelConfirmationButton}
              onPress={onBack}
              activeOpacity={0.8}
            >
              <Text style={styles.cancelConfirmationText}>Close</Text>
            </TouchableOpacity>
          )
        )}
      </View>
    );
  };

  const renderPending = () => (
    <View style={styles.pendingCard}>
      <View style={styles.pendingIcon}>
        <Text style={styles.pendingIconText}>⏳</Text>
      </View>

      <Text style={styles.pendingTitle}>Payment Processing</Text>

      <Text style={styles.pendingDescription}>
        {paymentResult?.message ||
          'Your electricity payment has been submitted, but the final status has not yet been confirmed.'}
      </Text>

      <View style={styles.pendingNotice}>
        <Text style={styles.pendingNoticeText}>
          Do not make another payment yet. Check the status of this original
          transaction before attempting another payment.
        </Text>
      </View>

      {paymentResult?.reference ? (
        <View style={styles.resultRow}>
          <Text style={styles.resultLabel}>Reference</Text>
          <Text selectable style={styles.resultValue}>
            {paymentResult.reference}
          </Text>
        </View>
      ) : null}

      {onRequery && paymentResult?.reference ? (
        pendingRequeryExhausted ? (
          <TouchableOpacity
            style={styles.manualCheckButton}
            onPress={() => {
              pendingRequeryAttemptsRef.current = 0;
              setPendingRequeryExhausted(false);
              void handleRequery(false);
            }}
            disabled={requeryLoading}
            activeOpacity={0.8}
          >
            {requeryLoading ? (
              <ActivityIndicator size="small" color={DARK_GREEN} />
            ) : (
              <Text style={styles.manualCheckText}>
                Check Payment Status
              </Text>
            )}
          </TouchableOpacity>
        ) : (
          <View style={styles.automaticStatusContainer}>
            <ActivityIndicator size="small" color={GREEN} />
            <Text style={styles.automaticStatusText}>
              {requeryLoading
                ? 'Checking your payment status...'
                : 'We are checking your payment status automatically. You do not need to tap anything.'}
            </Text>
          </View>
        )
      ) : (
        <Text style={styles.noRequeryText}>
          Automatic payment status checking is unavailable at the moment.
          Please check your transaction history before making another payment.
        </Text>
      )}

      {onBack && (
        <TouchableOpacity
          style={styles.cancelConfirmationButton}
          onPress={onBack}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel="Close and return to dashboard"
        >
          <Text style={styles.cancelConfirmationText}>Close</Text>
        </TouchableOpacity>
      )}
    </View>
  );

  const renderFailed = () => (
    <View style={styles.pendingCard}>
      <View style={styles.failedIcon}>
        <Text style={styles.failedIconText}>!</Text>
      </View>

      <Text style={styles.failedResultTitle}>Payment Failed</Text>

      <Text style={styles.pendingDescription}>
        {paymentResult?.message ||
          'The electricity provider confirmed that this payment was unsuccessful.'}
      </Text>

      {paymentResult?.refunded ? (
        <View style={styles.pendingNotice}>
          <Text style={styles.pendingNoticeText}>
            Your wallet refund has been confirmed by the payment system. Check
            your wallet transaction history for the refund entry.
          </Text>
        </View>
      ) : (
        <View style={styles.pendingNotice}>
          <Text style={styles.pendingNoticeText}>
            Please check your wallet and transaction history before making
            another payment.
          </Text>
        </View>
      )}

      {paymentResult?.reference ? (
        <View style={styles.resultRow}>
          <Text style={styles.resultLabel}>Reference</Text>
          <Text selectable style={styles.resultValue}>
            {paymentResult.reference}
          </Text>
        </View>
      ) : null}

      <TouchableOpacity
        style={styles.newPaymentButton}
        onPress={handleNewPayment}
        activeOpacity={0.8}
      >
        <Text style={styles.newPaymentButtonText}>Done</Text>
      </TouchableOpacity>
    </View>
  );

  return (
    <>
      <SafeAreaView style={styles.safeArea}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            contentContainerStyle={styles.container}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.header}>
              {onBack && (
                <TouchableOpacity
                  style={styles.backButton}
                  onPress={onBack}
                  disabled={loading}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel="Back to dashboard"
                >
                  <Text style={styles.backButtonText}>‹</Text>
                </TouchableOpacity>
              )}

              <View style={styles.headerIcon}>
                <Text style={styles.headerIconText}>⚡</Text>
              </View>

              <View style={styles.headerTextContainer}>
                <Text style={styles.title}>Electricity</Text>
                <Text style={styles.subtitle}>
                  {showConfirmation
                    ? 'Review and authorize your payment'
                    : 'Pay your electricity bill securely'}
                </Text>
              </View>
            </View>

            {status !== 'success' &&
              status !== 'pending' &&
              status !== 'failed' &&
              !showConfirmation && (
                <>
                  {renderProviderDropdown()}
                  {renderMeterType()}

                  <View style={styles.section}>
                    <Text style={styles.sectionTitle}>Meter Number</Text>

                    <TextInput
                      style={[
                        styles.input,
                        (loading || !!customer) && styles.disabledControl,
                      ]}
                      placeholder="Enter meter number"
                      placeholderTextColor={MUTED}
                      keyboardType="numeric"
                      value={meterNumber}
                      onChangeText={handleMeterNumberChange}
                      editable={!loading && !customer}
                      maxLength={20}
                    />
                  </View>

                  {loading && !customer && (
                    <View style={styles.verifyingRow}>
                      <ActivityIndicator color={GREEN} size="small" />
                      <Text style={styles.verifyingText}>
                        Verifying meter details...
                      </Text>
                    </View>
                  )}

                  {!!verificationError && !loading && !customer && (
                    <View style={styles.verificationErrorCard}>
                      <Text style={styles.verificationErrorText}>
                        {verificationError}
                      </Text>

                      <TouchableOpacity
                        style={styles.retryVerifyButton}
                        onPress={() => void handleContinue(true)}
                        activeOpacity={0.8}
                      >
                        <Text style={styles.retryVerifyText}>
                          Retry Verification
                        </Text>
                      </TouchableOpacity>
                    </View>
                  )}

                  {renderAmount()}

                  {customer && (
                    <>
                      {renderCustomerDetails()}

                      <TouchableOpacity
                        style={styles.continueButton}
                        onPress={handleProceedToConfirmation}
                        disabled={loading}
                        activeOpacity={0.8}
                      >
                        <Text style={styles.continueButtonText}>
                          Continue to Confirmation
                        </Text>
                      </TouchableOpacity>
                    </>
                  )}
                </>
              )}

            {showConfirmation &&
              customer &&
              status !== 'success' &&
              status !== 'pending' &&
              status !== 'failed' &&
              renderConfirmation()}

            {status === 'success' && paymentResult && renderSuccess()}

            {status === 'pending' && renderPending()}

            {status === 'failed' && paymentResult && renderFailed()}

            <View style={styles.securityFooter}>
              <Text style={styles.securityIcon}>🔒</Text>
              <Text style={styles.securityText}>
                Your payment is protected by ZENIMONIES security.
              </Text>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>

      <Modal
        visible={pinVisible}
        animationType="slide"
        presentationStyle="fullScreen"
        onShow={() => {
          setTimeout(() => pinInputRef.current?.focus(), 100);
        }}
        onRequestClose={() => {
          if (!loading) setPinVisible(false);
        }}
      >
        <SafeAreaView style={styles.pinScreen}>
          <KeyboardAvoidingView
            style={styles.pinScreenInner}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <TouchableOpacity
              style={styles.pinBackButton}
              onPress={() => {
                if (!loading) setPinVisible(false);
              }}
              disabled={loading}
            >
              <Text style={styles.pinBackText}>‹ Back</Text>
            </TouchableOpacity>

            <View style={styles.pinContent}>
              <View style={styles.pinLockCircle}>
                <Text style={styles.pinLockIcon}>🔒</Text>
              </View>

              <Text style={styles.pinScreenTitle}>
                Enter Transaction PIN
              </Text>

              <Text style={styles.pinScreenSubtitle}>
                Authorize your electricity payment of
              </Text>

              <Text style={styles.pinScreenAmount}>
                {formatCurrency(numericAmount)}
              </Text>

              <TouchableOpacity
                style={styles.pinBoxes}
                activeOpacity={1}
                onPress={() => pinInputRef.current?.focus()}
              >
                {[0, 1, 2, 3].map((index) => (
                  <View
                    key={index}
                    style={[
                      styles.pinBox,
                      transactionPin.length > index && styles.pinBoxFilled,
                    ]}
                  >
                    <Text style={styles.pinDot}>
                      {transactionPin.length > index ? '●' : ''}
                    </Text>
                  </View>
                ))}

                <TextInput
                  ref={pinInputRef}
                  value={transactionPin}
                  onChangeText={(value) =>
                    setTransactionPin(value.replace(/\D/g, '').slice(0, 4))
                  }
                  keyboardType="number-pad"
                  secureTextEntry
                  maxLength={4}
                  autoFocus
                  style={styles.hiddenPinInput}
                  caretHidden
                  contextMenuHidden
                  editable={!loading}
                />
              </TouchableOpacity>

              <Text style={styles.pinScreenHint}>
                Your PIN is securely used to authorize this payment.
              </Text>
            </View>

            {isPinValid && (
              <TouchableOpacity
                style={[
                  styles.pinConfirmButton,
                  loading && styles.disabledButton,
                ]}
                onPress={executePayment}
                disabled={loading}
                activeOpacity={0.85}
              >
                <Text style={styles.pinConfirmText}>
                  Confirm & Pay {formatCurrency(numericAmount)}
                </Text>
              </TouchableOpacity>
            )}
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>

      <Modal
        visible={loading && status === 'paying'}
        transparent={false}
        animationType="fade"
        onRequestClose={() => {}}
      >
        <SafeAreaView style={styles.processingScreen}>
          <ActivityIndicator size="large" color={GREEN} />

          <Text style={styles.processingTitle}>Processing Payment</Text>

          <Text style={styles.processingText}>
            Please wait while we process your electricity payment. Do not
            close the app or make another payment.
          </Text>
        </SafeAreaView>
      </Modal>
    </>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: BACKGROUND,
  },
  flex: {
    flex: 1,
  },
  container: {
    padding: 20,
    paddingBottom: 40,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 28,
  },
  backButton: {
    width: 36,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  backButtonText: {
    fontSize: 36,
    lineHeight: 40,
    fontWeight: '500',
    color: DARK_GREEN,
  },
  headerIcon: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: WHITE,
    borderWidth: 1,
    borderColor: BORDER,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  headerIconText: {
    fontSize: 24,
  },
  headerTextContainer: {
    flex: 1,
  },
  title: {
    fontSize: 23,
    fontWeight: '800',
    color: BLACK,
  },
  subtitle: {
    fontSize: 13,
    color: MUTED,
    marginTop: 4,
  },
  section: {
    marginBottom: 22,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: BLACK,
    marginBottom: 12,
  },
  disabledControl: {
    opacity: 0.65,
  },
  providerDropdown: {
    minHeight: 64,
    backgroundColor: WHITE,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  providerDropdownLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  providerDropdownLogo: {
    width: 42,
    height: 42,
    borderRadius: 9,
    marginRight: 12,
    backgroundColor: WHITE,
  },
  providerDropdownText: {
    flex: 1,
  },
  providerDropdownName: {
    fontSize: 14,
    fontWeight: '700',
    color: BLACK,
  },
  providerDropdownSub: {
    fontSize: 11,
    color: MUTED,
    marginTop: 4,
  },
  placeholderText: {
    color: MUTED,
    fontWeight: '600',
  },
  dropdownArrow: {
    fontSize: 22,
    fontWeight: '700',
    color: DARK_GREEN,
    paddingHorizontal: 8,
  },
  providerList: {
    backgroundColor: WHITE,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 12,
    marginTop: 8,
    overflow: 'hidden',
  },
  providerOption: {
    minHeight: 68,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  providerOptionSelected: {
    backgroundColor: BACKGROUND,
  },
  providerOptionDisabled: {
    backgroundColor: '#FAFBF9',
    opacity: 0.78,
  },
  providerLogoPlaceholder: {
    width: 46,
    height: 46,
    borderRadius: 10,
    backgroundColor: WHITE,
    borderWidth: 1,
    borderColor: BORDER,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
    overflow: 'hidden',
  },
  providerLogoImage: {
    width: 38,
    height: 38,
    borderRadius: 8,
  },
  providerLogoDisabled: {
    opacity: 0.45,
  },
  providerOptionDetails: {
    flex: 1,
  },
  providerOptionName: {
    fontSize: 13,
    fontWeight: '700',
    color: BLACK,
  },
  providerOptionNameSelected: {
    color: DARK_GREEN,
  },
  providerOptionNameDisabled: {
    color: MUTED,
  },
  providerOptionCode: {
    fontSize: 11,
    color: MUTED,
    marginTop: 3,
  },
  radioOuter: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: BORDER,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOuterSelected: {
    borderColor: GREEN,
  },
  radioInner: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: GREEN,
  },
  comingSoonBadge: {
    backgroundColor: '#F1F3EF',
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 5,
  },
  comingSoonText: {
    color: MUTED,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  meterTypeContainer: {
    flexDirection: 'row',
    gap: 12,
  },
  meterTypeButton: {
    flex: 1,
    minHeight: 56,
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: WHITE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  meterTypeButtonSelected: {
    borderColor: GREEN,
    borderWidth: 1.5,
    backgroundColor: WHITE,
  },
  meterTypeTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: BLACK,
  },
  meterTypeTitleSelected: {
    color: GREEN,
  },
  input: {
    height: 54,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 12,
    paddingHorizontal: 16,
    backgroundColor: WHITE,
    fontSize: 15,
    color: BLACK,
  },
  verifyingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
  },
  verifyingText: {
    marginLeft: 9,
    color: MUTED,
    fontSize: 13,
    fontWeight: '600',
  },
  verificationErrorCard: {
    backgroundColor: '#FCEDEC',
    borderWidth: 1,
    borderColor: '#F5C2C0',
    borderRadius: 12,
    padding: 14,
    marginBottom: 18,
  },
  verificationErrorText: {
    color: '#B42318',
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '600',
  },
  retryVerifyButton: {
    alignSelf: 'flex-start',
    marginTop: 10,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: WHITE,
    borderWidth: 1,
    borderColor: '#F5C2C0',
  },
  retryVerifyText: {
    color: '#B42318',
    fontSize: 12,
    fontWeight: '700',
  },
  quickAmounts: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 10,
  },
  quickAmountButton: {
    width: '31%',
    minHeight: 48,
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: WHITE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickAmountButtonSelected: {
    borderColor: GREEN,
    borderWidth: 1.5,
    backgroundColor: WHITE,
  },
  quickAmountText: {
    fontSize: 12,
    fontWeight: '700',
    color: BLACK,
  },
  quickAmountTextSelected: {
    color: GREEN,
  },
  amountInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: WHITE,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 12,
    height: 58,
    paddingHorizontal: 16,
  },
  currencySymbol: {
    fontSize: 21,
    fontWeight: '800',
    color: GREEN,
    marginRight: 8,
  },
  amountInput: {
    flex: 1,
    fontSize: 22,
    fontWeight: '700',
    color: BLACK,
  },
  amountHint: {
    fontSize: 11,
    color: MUTED,
    marginTop: 8,
  },
  continueButton: {
    height: 54,
    borderRadius: 12,
    backgroundColor: GREEN,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
    marginBottom: 20,
  },
  continueButtonText: {
    color: WHITE,
    fontSize: 15,
    fontWeight: '800',
  },
  disabledButton: {
    opacity: 0.5,
  },
  customerCard: {
    backgroundColor: WHITE,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 16,
    padding: 16,
    marginBottom: 24,
  },
  customerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  customerHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  customerCheck: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: GREEN,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 9,
  },
  customerCheckText: {
    color: WHITE,
    fontSize: 14,
    fontWeight: '800',
  },
  customerHeaderText: {
    fontSize: 15,
    fontWeight: '800',
    color: DARK_GREEN,
  },
  changeMeterText: {
    fontSize: 13,
    fontWeight: '700',
    color: GREEN,
  },
  customerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  customerLabel: {
    fontSize: 12,
    color: MUTED,
    flex: 1,
  },
  customerValue: {
    fontSize: 12,
    color: BLACK,
    fontWeight: '700',
    flex: 1,
    textAlign: 'right',
  },
  confirmationCard: {
    backgroundColor: WHITE,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 18,
    padding: 20,
    marginBottom: 20,
  },
  confirmationIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: WHITE,
    borderWidth: 1,
    borderColor: BORDER,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  confirmationIconText: {
    fontSize: 27,
  },
  confirmationTitle: {
    fontSize: 19,
    fontWeight: '800',
    color: DARK_GREEN,
    textAlign: 'center',
    marginBottom: 8,
  },
  confirmationSubtitle: {
    fontSize: 12,
    color: MUTED,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 20,
  },
  confirmationDetails: {
    borderTopWidth: 1,
    borderTopColor: BORDER,
    marginBottom: 18,
  },
  confirmationRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  confirmationLabel: {
    fontSize: 12,
    color: MUTED,
    flex: 1,
  },
  confirmationValue: {
    fontSize: 12,
    color: BLACK,
    fontWeight: '700',
    flex: 1,
    textAlign: 'right',
  },
  confirmationAmountRow: {
    paddingVertical: 16,
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  confirmationAmountLabel: {
    fontSize: 12,
    color: MUTED,
    marginBottom: 8,
  },
  confirmationAmount: {
    fontSize: 26,
    fontWeight: '900',
    color: GREEN,
  },
  confirmationSecurity: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: BACKGROUND,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 12,
    padding: 12,
    marginBottom: 20,
  },
  confirmationSecurityIcon: {
    fontSize: 16,
    marginRight: 9,
  },
  confirmationSecurityText: {
    fontSize: 11,
    color: DARK_GREEN,
    flex: 1,
    lineHeight: 17,
  },
  payButton: {
    height: 56,
    borderRadius: 12,
    backgroundColor: GREEN,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 20,
    marginBottom: 10,
  },
  payButtonText: {
    color: WHITE,
    fontSize: 15,
    fontWeight: '800',
  },
  cancelConfirmationButton: {
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: WHITE,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
    width: '100%',
  },
  cancelConfirmationText: {
    fontSize: 14,
    fontWeight: '700',
    color: DARK_GREEN,
  },
  manualCheckButton: {
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: GREEN,
    backgroundColor: '#EAF5DE',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
    width: '100%',
  },
  manualCheckText: {
    fontSize: 14,
    fontWeight: '800',
    color: DARK_GREEN,
  },
  pinScreen: {
    flex: 1,
    backgroundColor: BACKGROUND,
  },
  pinScreenInner: {
    flex: 1,
    padding: 24,
    justifyContent: 'space-between',
  },
  pinBackButton: {
    paddingVertical: 10,
    alignSelf: 'flex-start',
  },
  pinBackText: {
    fontSize: 16,
    color: DARK_GREEN,
    fontWeight: '700',
  },
  pinContent: {
    alignItems: 'center',
    justifyContent: 'center',
    flex: 1,
  },
  pinLockCircle: {
    width: 70,
    height: 70,
    borderRadius: 35,
    backgroundColor: WHITE,
    borderWidth: 1,
    borderColor: BORDER,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 22,
  },
  pinLockIcon: {
    fontSize: 28,
  },
  pinScreenTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: BLACK,
    marginBottom: 10,
  },
  pinScreenSubtitle: {
    fontSize: 13,
    color: MUTED,
  },
  pinScreenAmount: {
    fontSize: 25,
    fontWeight: '900',
    color: GREEN,
    marginTop: 8,
    marginBottom: 30,
  },
  pinBoxes: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 14,
    position: 'relative',
  },
  pinBox: {
    width: 58,
    height: 62,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: BORDER,
    backgroundColor: WHITE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinBoxFilled: {
    borderColor: GREEN,
  },
  pinDot: {
    fontSize: 19,
    color: GREEN,
  },
  hiddenPinInput: {
    ...StyleSheet.absoluteFillObject,
    opacity: 0,
  },
  pinScreenHint: {
    fontSize: 11,
    color: MUTED,
    textAlign: 'center',
    lineHeight: 18,
    marginTop: 24,
    maxWidth: 280,
  },
  pinConfirmButton: {
    height: 56,
    borderRadius: 13,
    backgroundColor: GREEN,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  pinConfirmText: {
    color: WHITE,
    fontSize: 15,
    fontWeight: '800',
  },
  processingScreen: {
    flex: 1,
    backgroundColor: WHITE,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
  },
  processingTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: DARK_GREEN,
    marginTop: 22,
  },
  processingText: {
    fontSize: 13,
    lineHeight: 20,
    color: MUTED,
    textAlign: 'center',
    marginTop: 10,
    maxWidth: 300,
  },
  resultCard: {
    backgroundColor: WHITE,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 20,
    marginBottom: 20,
    alignItems: 'center',
  },
  resultIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: GREEN,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  resultIconText: {
    color: WHITE,
    fontSize: 30,
    fontWeight: '800',
  },
  resultTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: DARK_GREEN,
    marginBottom: 8,
    textAlign: 'center',
  },
  resultDescription: {
    fontSize: 12,
    color: MUTED,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 20,
  },
  resultDetails: {
    width: '100%',
    borderTopWidth: 1,
    borderTopColor: BORDER,
    marginBottom: 16,
  },
  resultRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
    width: '100%',
  },
  resultLabel: {
    fontSize: 12,
    color: MUTED,
    flex: 1,
  },
  resultValue: {
    fontSize: 12,
    fontWeight: '700',
    color: BLACK,
    flex: 1,
    textAlign: 'right',
  },
  tokenContainer: {
    width: '100%',
    backgroundColor: BACKGROUND,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 14,
    padding: 16,
    alignItems: 'center',
    marginBottom: 18,
  },
  tokenTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: DARK_GREEN,
    marginBottom: 10,
  },
  tokenSpinner: {
    marginBottom: 8,
  },
  tokenValue: {
    fontSize: 20,
    fontWeight: '900',
    color: BLACK,
    textAlign: 'center',
    letterSpacing: 2,
  },
  tokenHint: {
    fontSize: 11,
    color: MUTED,
    textAlign: 'center',
    marginTop: 10,
    lineHeight: 17,
  },
  newPaymentButton: {
    width: '100%',
    height: 50,
    borderRadius: 12,
    backgroundColor: GREEN,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 16,
  },
  newPaymentButtonText: {
    color: WHITE,
    fontSize: 14,
    fontWeight: '800',
  },
  pendingCard: {
    backgroundColor: WHITE,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 18,
    padding: 20,
    marginBottom: 20,
    alignItems: 'center',
  },
  pendingIcon: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: BACKGROUND,
    borderWidth: 1,
    borderColor: BORDER,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  pendingIconText: {
    fontSize: 25,
  },
  pendingTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: DARK_GREEN,
    marginBottom: 8,
  },
  pendingDescription: {
    fontSize: 12,
    color: MUTED,
    lineHeight: 18,
    textAlign: 'center',
    marginBottom: 16,
  },
  pendingNotice: {
    backgroundColor: BACKGROUND,
    borderRadius: 12,
    padding: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: BORDER,
    width: '100%',
  },
  pendingNoticeText: {
    color: DARK_GREEN,
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '600',
    textAlign: 'center',
  },
  automaticStatusContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 18,
    paddingHorizontal: 12,
    gap: 10,
  },
  automaticStatusText: {
    flex: 1,
    color: MUTED,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    fontWeight: '600',
  },
  noRequeryText: {
    fontSize: 12,
    lineHeight: 18,
    color: MUTED,
    textAlign: 'center',
    marginVertical: 12,
  },
  failedIcon: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: '#FCEDEC',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  failedIconText: {
    fontSize: 28,
    fontWeight: '900',
    color: '#B42318',
  },
  failedResultTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#B42318',
    marginBottom: 8,
  },
  securityFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
    paddingVertical: 14,
  },
  securityIcon: {
    fontSize: 14,
    marginRight: 8,
  },
  securityText: {
    fontSize: 11,
    color: MUTED,
  },
});

export default ElectricityScreen;