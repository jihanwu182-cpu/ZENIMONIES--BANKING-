import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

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

type InternetProvider = 'SMILE' | 'SPECTRANET';

interface Props {
  token?: string;
  onBack?: () => void;
  onComplete?: () => void;
  onContinue?: (details: {
    provider: InternetProvider;
    customerId: string;
  }) => void;
}

interface InternetPlan {
  variation_code: string;
  name: string;
  amount: number;
  fixedPrice?: boolean;
  raw?: any;
}

interface SmileAccount {
  accountId: string;
  friendlyName: string;
}

type TransactionStatus = 'success' | 'pending' | 'failed';

const API_BASE = 'https://zenimonies-banking.onrender.com/api';
const DEFAULT_TIMEOUT_MS = 25000;
const PURCHASE_TIMEOUT_MS = 45000;

// Hosted logo images. Text fallbacks appear if an image cannot load.
const PROVIDER_LOGOS = {
  SMILE:
    'https://cdn.brandfetch.io/idPXCbc6PG/w/390/h/100/theme/dark/logo.png?c=1bxid64Mup7aczewSAYMX&t=1790862813685',

  SPECTRANET:
    'https://cdn.brandfetch.io/idDwOc7QC0/w/1395/h/569/theme/dark/logo.png?c=1bxid64Mup7aczewSAYMX&t=1782810938647',
};

const GREEN = '#00843D';
const DARK_GREEN = '#006B32';
const LIGHT_GREEN = '#E8F3D9';
const TEXT = '#172018';
const MUTED = '#858B83';
const BORDER = '#E9EDE5';
const WHITE = '#FFFFFF';
const BACKGROUND = '#F6F8F3';

const normalizePhone = (value: string) => {
  let digits = value.replace(/\D/g, '');

  if (digits.startsWith('234')) {
    digits = digits.slice(3);
    if (digits && !digits.startsWith('0')) {
      digits = `0${digits}`;
    }
  }

  if (digits.length === 10 && !digits.startsWith('0')) {
    digits = `0${digits}`;
  }

  return digits.slice(0, 11);
};

const formatAmount = (amount: number) => {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: 'NGN',
    maximumFractionDigits: 2,
  }).format(safeAmount);
};

const parseResponse = async (
  response: Response,
  throwOnHttpError = true
) => {
  const text = await response.text();
  let data: any = {};
  let invalidJson = false;

  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      invalidJson = true;
      if (throwOnHttpError) {
        throw new Error('The server returned an invalid response.');
      }
      data = {
        message: 'The server returned an invalid response.',
      };
    }
  }

  if (throwOnHttpError && !response.ok && response.status !== 202) {
    throw new Error(
      data.message ||
        data.error ||
        data.details ||
        `Request failed (${response.status})`
    );
  }

  return {
    ...data,
    httpStatus: response.status,
    invalidJson,
  };
};

const extractPlans = (response: any): any[] => {
  if (Array.isArray(response)) return response;

  const candidates = [
    response?.plans,
    response?.data?.plans,
    response?.data,
    response?.result?.plans,
    response?.result,
    response?.results,
  ];

  return candidates.find(Array.isArray) || [];
};

const normalizePlan = (
  plan: any,
  index: number
): InternetPlan | null => {
  if (!plan || typeof plan !== 'object') return null;

  const variationCode =
    plan.variation_code ?? plan.variationCode ?? plan.code;

  const amount = Number(
    String(
      plan.variation_amount ?? plan.amount ?? plan.price ?? 0
    ).replace(/,/g, '')
  );

  const name =
    plan.name ||
    plan.description ||
    plan.plan_name ||
    `Internet Plan ${index + 1}`;

  if (!variationCode || !Number.isFinite(amount) || amount <= 0) {
    return null;
  }

  return {
    variation_code: String(variationCode),
    name: String(name),
    amount,
    fixedPrice: plan.fixedPrice ?? plan.fixed_price ?? false,
    raw: plan,
  };
};

const getTransactionStatus = (result: any): TransactionStatus => {
  if (!result) return 'pending';

  const status = String(
    result.status ||
      result.transaction?.status ||
      result.data?.status ||
      result.bill?.status ||
      ''
  ).toLowerCase();

  const httpStatus = Number(result.httpStatus || 0);

  if (
    httpStatus === 202 ||
    httpStatus >= 500 ||
    result.invalidJson === true ||
    status === 'pending' ||
    status === 'processing' ||
    status === 'queued' ||
    status === 'initiated' ||
    status === 'unknown' ||
    status === 'reconciliation_required'
  ) {
    return 'pending';
  }

  if (
    status === 'failed' ||
    status === 'failure' ||
    status === 'declined' ||
    status === 'rejected' ||
    status === 'cancelled' ||
    status === 'canceled' ||
    (httpStatus >= 400 && httpStatus < 500) ||
    result.success === false
  ) {
    return 'failed';
  }

  if (
    status === 'completed' ||
    status === 'successful' ||
    status === 'success' ||
    result.success === true
  ) {
    return 'success';
  }

  return 'pending';
};

const getTransactionReference = (result: any): string => {
  return String(
    result?.reference ||
      result?.transaction_reference ||
      result?.transactionReference ||
      result?.bill?.reference ||
      result?.transaction?.reference ||
      result?.data?.reference ||
      result?.data?.transaction?.reference ||
      ''
  ).trim();
};

export default function InternetScreen({
  token,
  onBack,
  onComplete,
}: Props) {
  const authToken = token || '';

  const [provider, setProvider] =
    useState<InternetProvider>('SMILE');

  const [email, setEmail] = useState('');
  const [accounts, setAccounts] = useState<SmileAccount[]>([]);
  const [selectedAccount, setSelectedAccount] =
    useState<SmileAccount | null>(null);

  const [customerId, setCustomerId] = useState('');
  const [phone, setPhone] = useState('');

  const [emailVerified, setEmailVerified] = useState(false);
  const [verifyingEmail, setVerifyingEmail] = useState(false);
  const [emailVerificationMessage, setEmailVerificationMessage] =
    useState('');

  const [logoErrors, setLogoErrors] = useState<
    Record<string, boolean>
  >({});

  const [plans, setPlans] = useState<InternetPlan[]>([]);
  const [selectedPlan, setSelectedPlan] =
    useState<InternetPlan | null>(null);
  const [loadingPlans, setLoadingPlans] = useState(false);

  const [pinModalVisible, setPinModalVisible] = useState(false);
  const [transactionPin, setTransactionPin] = useState('');

  const [processingVisible, setProcessingVisible] = useState(false);
  const [resultVisible, setResultVisible] = useState(false);
  const [transactionResult, setTransactionResult] =
    useState<any>(null);

  const [requerying, setRequerying] = useState(false);
  const [paymentLocked, setPaymentLocked] = useState(false);

  const purchaseLock = useRef(false);
  const plansRequest = useRef(0);
  const smileVerificationRequest = useRef(0);
  const lastVerifiedEmail = useRef('');
  const pinInputRef = useRef<TextInput>(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const normalizedPhone = useMemo(
    () => normalizePhone(phone),
    [phone]
  );

  const selectedCustomerId =
    provider === 'SMILE'
      ? selectedAccount?.accountId || ''
      : customerId.trim();

  const resetProviderDetails = () => {
    smileVerificationRequest.current += 1;
    plansRequest.current += 1;
    lastVerifiedEmail.current = '';

    setEmail('');
    setAccounts([]);
    setSelectedAccount(null);
    setCustomerId('');
    setEmailVerified(false);
    setEmailVerificationMessage('');
    setVerifyingEmail(false);
    setPlans([]);
    setSelectedPlan(null);
    setLoadingPlans(false);
    setTransactionPin('');
  };

  const selectProvider = (next: InternetProvider) => {
    if (paymentLocked || next === provider) return;

    setProvider(next);
    resetProviderDetails();
  };

  // AUTHENTICATED API REQUEST

  const apiRequest = useCallback(
    async (
      path: string,
      method: 'GET' | 'POST',
      body?: any,
      options?: {
        timeoutMs?: number;
        throwOnHttpError?: boolean;
      }
    ) => {
      if (!authToken) {
        throw new Error(
          'Your session has expired. Please log in again.'
        );
      }

      const controller = new AbortController();
      const timeoutId = setTimeout(
        () => controller.abort(),
        options?.timeoutMs ?? DEFAULT_TIMEOUT_MS
      );

      try {
        const response = await fetch(`${API_BASE}${path}`, {
          method,
          headers: {
            Authorization: `Bearer ${authToken}`,
            Accept: 'application/json',
            ...(body
              ? { 'Content-Type': 'application/json' }
              : {}),
          },
          signal: controller.signal,
          ...(body ? { body: JSON.stringify(body) } : {}),
        });

        return await parseResponse(
          response,
          options?.throwOnHttpError ?? true
        );
      } catch (err: any) {
        if (err?.name === 'AbortError') {
          throw new Error(
            'The request timed out. Please check your connection and try again.'
          );
        }
        throw err;
      } finally {
        clearTimeout(timeoutId);
      }
    },
    [authToken]
  );

  // SMILE EMAIL VERIFICATION

  const verifySmileEmail = useCallback(
    async (emailValue: string, silent = false) => {
      if (paymentLocked) return;

      const cleanEmail = emailValue.trim().toLowerCase();

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        if (!silent) {
          Alert.alert(
            'Invalid email',
            'Enter the email address registered with Smile.'
          );
        }
        return;
      }

      if (lastVerifiedEmail.current === cleanEmail) {
        return;
      }

      const requestId = ++smileVerificationRequest.current;

      try {
        setVerifyingEmail(true);
        setEmailVerificationMessage('');
        setAccounts([]);
        setSelectedAccount(null);
        setEmailVerified(false);
        setPlans([]);
        setSelectedPlan(null);

        const data = await apiRequest(
          '/internet/smile/verify',
          'POST',
          { email: cleanEmail }
        );

        if (
          !isMountedRef.current ||
          requestId !== smileVerificationRequest.current
        ) {
          return;
        }

        const returnedAccounts = Array.isArray(data.accounts)
          ? data.accounts
          : Array.isArray(data.data?.accounts)
            ? data.data.accounts
            : [];

        const validAccounts = returnedAccounts
          .map((account: any) => ({
            accountId: String(
              account.accountId || account.account_id || ''
            ),
            friendlyName: String(
              account.friendlyName ||
                account.friendly_name ||
                account.accountId ||
                'Smile Account'
            ),
          }))
          .filter((account: SmileAccount) => account.accountId);

        if (validAccounts.length === 0) {
          throw new Error(
            'No Smile accounts were returned for this email address. Check the email and try again.'
          );
        }

        setAccounts(validAccounts);
        setEmailVerified(true);
        lastVerifiedEmail.current = cleanEmail;
        setEmailVerificationMessage('✓ Email verification successful');

        if (!silent) {
          Alert.alert(
            'Email verified',
            'Your Smile account details have been retrieved. Select the account you want to use.'
          );
        }
      } catch (error: any) {
        if (
          !isMountedRef.current ||
          requestId !== smileVerificationRequest.current
        ) {
          return;
        }

        setEmailVerified(false);
        setAccounts([]);
        setSelectedAccount(null);
        lastVerifiedEmail.current = '';

        const message =
          error?.message || 'Unable to verify your Smile email.';

        setEmailVerificationMessage(message);

        if (!silent) {
          Alert.alert('Verification unsuccessful', message);
        }
      } finally {
        if (
          isMountedRef.current &&
          requestId === smileVerificationRequest.current
        ) {
          setVerifyingEmail(false);
        }
      }
    },
    [apiRequest, paymentLocked]
  );

  // AUTOMATIC SMILE EMAIL VERIFICATION

  useEffect(() => {
    if (provider !== 'SMILE' || paymentLocked) return;

    const cleanEmail = email.trim().toLowerCase();

    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) ||
      lastVerifiedEmail.current === cleanEmail
    ) {
      return;
    }

    const timer = setTimeout(() => {
      verifySmileEmail(cleanEmail, true);
    }, 800);

    return () => clearTimeout(timer);
  }, [email, provider, paymentLocked, verifySmileEmail]);

  // LOAD INTERNET PLANS

  const loadPlans = useCallback(async () => {
    if (provider === 'SMILE' && !selectedAccount) {
      setPlans([]);
      setSelectedPlan(null);
      return;
    }

    if (provider === 'SPECTRANET' && customerId.trim().length < 6) {
      setPlans([]);
      setSelectedPlan(null);
      return;
    }

    const currentRequest = ++plansRequest.current;

    try {
      setLoadingPlans(true);
      setPlans([]);
      setSelectedPlan(null);

      const data = await apiRequest(
        `/internet/plans/${provider.toLowerCase()}`,
        'GET'
      );

      const rawPlans = extractPlans(data);

      const normalized = rawPlans
        .map((plan: any, index: number) =>
          normalizePlan(plan, index)
        )
        .filter(
          (plan: InternetPlan | null): plan is InternetPlan =>
            plan !== null
        );

      if (
        !isMountedRef.current ||
        currentRequest !== plansRequest.current
      ) {
        return;
      }

      setPlans(normalized);

      if (normalized.length === 0) {
        Alert.alert(
          'No plans available',
          'No subscription plans were returned by the provider. Please try again later.'
        );
      }
    } catch (error: any) {
      if (
        !isMountedRef.current ||
        currentRequest !== plansRequest.current
      ) {
        return;
      }

      setPlans([]);

      Alert.alert(
        'Unable to load plans',
        error?.message || 'Please try again.'
      );
    } finally {
      if (
        isMountedRef.current &&
        currentRequest === plansRequest.current
      ) {
        setLoadingPlans(false);
      }
    }
  }, [provider, selectedAccount, customerId, apiRequest]);

  // Debounce Spectranet plan requests while the account number is typed.

  useEffect(() => {
    const canLoadPlans =
      (provider === 'SMILE' && !!selectedAccount) ||
      (provider === 'SPECTRANET' && customerId.trim().length >= 6);

    if (!canLoadPlans) {
      plansRequest.current += 1;
      setPlans([]);
      setSelectedPlan(null);
      setLoadingPlans(false);
      return;
    }

    const timer = setTimeout(
      () => {
        loadPlans();
      },
      provider === 'SPECTRANET' ? 650 : 0
    );

    return () => {
      clearTimeout(timer);
      plansRequest.current += 1;
    };
  }, [provider, selectedAccount, customerId, loadPlans]);

  // SELECT SMILE ACCOUNT

  const chooseSmileAccount = (account: SmileAccount) => {
    if (paymentLocked) return;
    setSelectedAccount(account);
    setSelectedPlan(null);
  };

  // UNLOCK PENDING TRANSACTION

  const handleConfirmUnlock = () => {
    Alert.alert(
      'Start New Subscription',
      'Only start a new subscription if you have verified your previous payment status in your transaction history.',
      [
        { text: 'Stay Here', style: 'cancel' },
        {
          text: 'Start New',
          onPress: () => {
            setPaymentLocked(false);
            setTransactionResult(null);
            setTransactionPin('');
          },
        },
      ]
    );
  };

  // CONTINUE TO PIN

  const handleContinue = () => {
    if (paymentLocked) {
      Alert.alert(
        'Subscription Pending',
        'Please check your transaction history before submitting another payment.'
      );
      return;
    }

    if (!authToken) {
      Alert.alert('Session expired', 'Please log in again.');
      return;
    }

    if (provider === 'SMILE' && !emailVerified) {
      Alert.alert(
        'Verify your email',
        'Please verify your Smile registered email before continuing.'
      );
      return;
    }

    if (!selectedCustomerId) {
      Alert.alert(
        'Account details required',
        'Please select or enter your internet account details.'
      );
      return;
    }

    if (provider === 'SPECTRANET' && selectedCustomerId.length < 6) {
      Alert.alert(
        'Invalid account number',
        'Please enter your Spectranet account number.'
      );
      return;
    }

    if (!/^0[789][01]\d{8}$/.test(normalizedPhone)) {
      Alert.alert(
        'Phone number required',
        'Enter a valid Nigerian phone number, for example 08031234567.'
      );
      return;
    }

    if (!selectedPlan) {
      Alert.alert('Select a plan', 'Please select an internet plan.');
      return;
    }

    setTransactionPin('');
    setPinModalVisible(true);
  };

  // PURCHASE

  const handlePurchase = async () => {
    if (purchaseLock.current || paymentLocked) return;

    if (transactionPin.length !== 4) {
      Alert.alert(
        'Invalid PIN',
        'Enter your 4-digit transaction PIN.'
      );
      return;
    }

    if (!selectedPlan || !selectedCustomerId || !authToken) {
      return;
    }

    purchaseLock.current = true;

    const submittedPin = transactionPin;

    setPinModalVisible(false);
    setProcessingVisible(true);
    setTransactionPin('');

    try {
      const payload: any = {
        provider: provider.toLowerCase(),
        customer_id: selectedCustomerId,
        variation_code: selectedPlan.variation_code,
        amount: selectedPlan.amount,
        phone: normalizedPhone,
        transaction_pin: submittedPin,
      };

      if (provider === 'SMILE') {
        payload.email = email.trim().toLowerCase();
      }

      const data = await apiRequest(
        '/internet/pay',
        'POST',
        payload,
        {
          timeoutMs: PURCHASE_TIMEOUT_MS,
          throwOnHttpError: false,
        }
      );

      const nextResult = {
        ...data,
        httpStatus: data.httpStatus,
        invalidJson: data.invalidJson,
        provider,
        customerId: selectedCustomerId,
        phone: normalizedPhone,
        plan: selectedPlan.name,
        amount: selectedPlan.amount,
        reference: getTransactionReference(data),
      };

      if (getTransactionStatus(nextResult) === 'pending') {
        setPaymentLocked(true);
      }

      setTransactionResult(nextResult);
      setProcessingVisible(false);
      setResultVisible(true);
    } catch (error: any) {
      // Network interruption or timeout ≠ confirmed failure.
      setPaymentLocked(true);
      setTransactionResult({
        success: false,
        status: 'unknown',
        message:
          error?.message ||
          'We could not confirm the transaction status. Check your transaction history before trying again.',
        provider,
        customerId: selectedCustomerId,
        phone: normalizedPhone,
        plan: selectedPlan.name,
        amount: selectedPlan.amount,
      });

      setProcessingVisible(false);
      setResultVisible(true);
    } finally {
      setTransactionPin('');
      purchaseLock.current = false;
    }
  };

  // REQUERY

  const handleRequery = async () => {
    if (requerying) return;

    const reference = getTransactionReference(transactionResult);

    if (!reference) {
      Alert.alert(
        'Reference unavailable',
        'A transaction reference was not returned. Please check your transaction history before trying again.'
      );
      return;
    }

    try {
      setRequerying(true);

      const data = await apiRequest(
        `/internet/requery/${encodeURIComponent(reference)}`,
        'POST',
        {},
        { throwOnHttpError: false }
      );

      setTransactionResult((previous: any) => {
        const updated = {
          ...previous,
          ...data,
          httpStatus: data.httpStatus,
          invalidJson: data.invalidJson,
          provider: previous?.provider || provider,
          customerId: previous?.customerId || selectedCustomerId,
          phone: previous?.phone || normalizedPhone,
          plan: previous?.plan || selectedPlan?.name,
          amount: previous?.amount || selectedPlan?.amount,
          reference: getTransactionReference(data) || reference,
        };

        const resolvedStatus = getTransactionStatus(updated);
        if (
          resolvedStatus === 'success' ||
          resolvedStatus === 'failed'
        ) {
          setPaymentLocked(false);
        }

        return updated;
      });
    } catch (error: any) {
      Alert.alert(
        'Unable to check status',
        error?.message ||
          'We could not retrieve the transaction status. Please try again.'
      );
    } finally {
      setRequerying(false);
    }
  };

  const currentStatus = getTransactionStatus(transactionResult);

  const closeResult = () => {
    setResultVisible(false);

    if (currentStatus === 'success') {
      setPaymentLocked(false);
      onComplete?.();
    }
  };

  // UI

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor={BACKGROUND} />

      <View style={styles.header}>
        {onBack ? (
          <TouchableOpacity
            style={styles.backButton}
            onPress={onBack}
            disabled={processingVisible || requerying}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <Text style={styles.backIcon}>‹</Text>
          </TouchableOpacity>
        ) : (
          <View style={styles.headerSpacer} />
        )}

        <Text style={styles.headerTitle}>Internet</Text>
        <View style={styles.headerSpacer} />
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.content}
        >
          <View style={styles.sectionBadge}>
            <Text style={styles.sectionBadgeText}>
              INTERNET SERVICES
            </Text>
          </View>

          <Text style={styles.title}>Internet Subscription</Text>

          <Text style={styles.subtitle}>
            Select your broadband provider, verify your account and
            choose a subscription plan.
          </Text>

          {paymentLocked && (
            <View style={styles.pendingBanner}>
              <Text style={styles.pendingBannerText}>
                Your previous internet subscription is pending
                confirmation. Please check your transaction history
                before submitting another payment.
              </Text>

              <TouchableOpacity
                style={styles.unlockButton}
                onPress={handleConfirmUnlock}
                activeOpacity={0.85}
              >
                <Text style={styles.unlockButtonText}>
                  Start New Subscription
                </Text>
              </TouchableOpacity>
            </View>
          )}

          <Text style={styles.sectionTitle}>Select Provider</Text>

          <View style={styles.providerContainer}>
            {(['SMILE', 'SPECTRANET'] as InternetProvider[]).map(
              (item) => {
                const active = provider === item;

                return (
                  <TouchableOpacity
                    key={item}
                    style={[
                      styles.providerCard,
                      active && styles.selectedProvider,
                      paymentLocked && !active && styles.disabledButton,
                    ]}
                    onPress={() => selectProvider(item)}
                    disabled={paymentLocked}
                    activeOpacity={0.75}
                  >
                    <View style={styles.providerIcon}>
                      {!logoErrors[item] ? (
                        <Image
                          source={{ uri: PROVIDER_LOGOS[item] }}
                          style={[
                            styles.providerLogo,
                            item === 'SMILE'
                              ? styles.smileLogo
                              : styles.spectranetLogo,
                          ]}
                          resizeMode="contain"
                          onError={() =>
                            setLogoErrors((previous) => ({
                              ...previous,
                              [item]: true,
                            }))
                          }
                        />
                      ) : (
                        <Text style={styles.providerIconText}>
                          {item === 'SMILE' ? 'SM' : 'SP'}
                        </Text>
                      )}
                    </View>
                    <View style={styles.providerDetails}>
                      <Text style={styles.providerName}>
                        {item === 'SMILE' ? 'Smile' : 'Spectranet'}
                      </Text>

                      <Text style={styles.providerDescription}>
                        {item === 'SMILE'
                          ? 'Smile broadband'
                          : 'Spectranet broadband'}
                      </Text>
                    </View>

                    <View
                      style={[
                        styles.radio,
                        active && styles.radioSelected,
                      ]}
                    >
                      {active && <View style={styles.radioInner} />}
                    </View>
                  </TouchableOpacity>
                );
              }
            )}
          </View>

          {provider === 'SMILE' ? (
            <>
              <Text style={styles.sectionTitle}>
                Smile Account Verification
              </Text>

              <View style={styles.inputCard}>
                <Text style={styles.inputLabel}>
                  Registered Email Address
                </Text>

                <TextInput
                  style={[
                    styles.input,
                    paymentLocked && styles.disabledButton,
                  ]}
                  placeholder="Enter your Smile email"
                  placeholderTextColor="#A5AAA2"
                  value={email}
                  onChangeText={(value) => {
                    smileVerificationRequest.current += 1;
                    lastVerifiedEmail.current = '';

                    setEmail(value);
                    setEmailVerified(false);
                    setEmailVerificationMessage('');
                    setAccounts([]);
                    setSelectedAccount(null);
                    setPlans([]);
                    setSelectedPlan(null);
                  }}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!verifyingEmail && !paymentLocked}
                />

                <TouchableOpacity
                  style={[
                    styles.verifyButton,
                    (verifyingEmail || paymentLocked) &&
                      styles.disabledButton,
                  ]}
                  onPress={() => verifySmileEmail(email, false)}
                  disabled={verifyingEmail || paymentLocked}
                >
                  {verifyingEmail ? (
                    <ActivityIndicator color={WHITE} />
                  ) : (
                    <Text style={styles.verifyButtonText}>
                      Verify Smile Email
                    </Text>
                  )}
                </TouchableOpacity>

                {!!emailVerificationMessage && (
                  <Text
                    style={[
                      styles.verifiedText,
                      !emailVerified && styles.verificationError,
                    ]}
                  >
                    {emailVerificationMessage}
                  </Text>
                )}
              </View>

              {accounts.length > 0 && (
                <>
                  <Text style={styles.sectionTitle}>
                    Select Smile Account
                  </Text>

                  <View style={styles.accountContainer}>
                    {accounts.map((account) => {
                      const active =
                        selectedAccount?.accountId ===
                        account.accountId;

                      return (
                        <TouchableOpacity
                          key={account.accountId}
                          style={[
                            styles.accountOption,
                            active && styles.selectedAccount,
                          ]}
                          disabled={paymentLocked}
                          onPress={() => chooseSmileAccount(account)}
                        >
                          <View style={styles.providerDetails}>
                            <Text style={styles.accountName}>
                              {account.friendlyName}
                            </Text>
                            <Text style={styles.accountNumber}>
                              {account.accountId}
                            </Text>
                          </View>

                          <View
                            style={[
                              styles.radio,
                              active && styles.radioSelected,
                            ]}
                          >
                            {active && (
                              <View style={styles.radioInner} />
                            )}
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </>
              )}
            </>
          ) : (
            <>
              <Text style={styles.sectionTitle}>
                Spectranet Account Details
              </Text>

              <View style={styles.inputCard}>
                <Text style={styles.inputLabel}>
                  Spectranet Account Number
                </Text>

                <TextInput
                  style={[
                    styles.input,
                    paymentLocked && styles.disabledButton,
                  ]}
                  placeholder="Enter your Spectranet account number"
                  placeholderTextColor="#A5AAA2"
                  value={customerId}
                  editable={!paymentLocked}
                  onChangeText={(value) => {
                    setCustomerId(value.replace(/\s/g, ''));
                    setSelectedPlan(null);
                  }}
                  autoCapitalize="none"
                  autoCorrect={false}
                  maxLength={40}
                />

                <Text style={styles.inputHint}>
                  Enter the phone number or account number registered
                  with Spectranet.
                </Text>
              </View>
            </>
          )}

          {(selectedAccount ||
            (provider === 'SPECTRANET' &&
              customerId.trim().length >= 6)) && (
            <>
              <Text style={styles.sectionTitle}>
                Contact Phone Number
              </Text>

              <View style={styles.inputCard}>
                <TextInput
                  style={[
                    styles.input,
                    paymentLocked && styles.disabledButton,
                  ]}
                  placeholder="08031234567"
                  placeholderTextColor="#A5AAA2"
                  value={phone}
                  editable={!paymentLocked}
                  onChangeText={(value) =>
                    setPhone(normalizePhone(value))
                  }
                  keyboardType="phone-pad"
                  maxLength={20}
                />

                <Text style={styles.inputHint}>
                  Enter the phone number for your transaction
                  notification.
                </Text>
              </View>

              <View style={styles.plansHeader}>
                <Text style={styles.sectionTitle}>
                  Available Subscription Plans
                </Text>

                {!loadingPlans && (
                  <Text style={styles.planCount}>
                    {plans.length} plans
                  </Text>
                )}
              </View>

              {loadingPlans ? (
                <View style={styles.loadingContainer}>
                  <ActivityIndicator size="large" color={GREEN} />
                  <Text style={styles.loadingText}>
                    Loading {provider} plans...
                  </Text>
                </View>
              ) : plans.length === 0 ? (
                <View style={styles.emptyContainer}>
                  <Text style={styles.emptyTitle}>
                    No plans loaded
                  </Text>
                  <Text style={styles.emptyMessage}>
                    Please check your account details and try again.
                  </Text>
                  <TouchableOpacity
                    style={styles.retryButton}
                    onPress={loadPlans}
                  >
                    <Text style={styles.retryButtonText}>Retry</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <View style={styles.plansContainer}>
                  {plans.map((plan) => {
                    const active =
                      selectedPlan?.variation_code ===
                      plan.variation_code;

                    return (
                      <TouchableOpacity
                        key={plan.variation_code}
                        style={[
                          styles.planCard,
                          active && styles.activePlanCard,
                          paymentLocked &&
                            !active &&
                            styles.disabledButton,
                        ]}
                        disabled={paymentLocked}
                        onPress={() => setSelectedPlan(plan)}
                        activeOpacity={0.8}
                      >
                        <Text style={styles.planName}>
                          {plan.name}
                        </Text>

                        <Text style={styles.planPrice}>
                          {formatAmount(plan.amount)}
                        </Text>

                        {active && (
                          <Text style={styles.selectedPlanText}>
                            ✓ Selected
                          </Text>
                        )}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}
            </>
          )}

          {selectedPlan && (
            <View style={styles.summaryCard}>
              <Text style={styles.summaryTitle}>
                Purchase Summary
              </Text>

              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Provider</Text>
                <Text style={styles.summaryValue}>{provider}</Text>
              </View>

              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Account</Text>
                <Text style={styles.summaryValue}>
                  {selectedCustomerId}
                </Text>
              </View>

              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Plan</Text>
                <Text style={styles.summaryValue}>
                  {selectedPlan.name}
                </Text>
              </View>

              <View style={styles.summaryRow}>
                <Text style={styles.totalLabel}>Total</Text>
                <Text style={styles.totalAmount}>
                  {formatAmount(selectedPlan.amount)}
                </Text>
              </View>
            </View>
          )}

          <TouchableOpacity
            style={[
              styles.continueButton,
              (!selectedPlan || !phone.trim() || paymentLocked) &&
                styles.disabledButton,
            ]}
            disabled={!selectedPlan || !phone.trim() || paymentLocked}
            onPress={handleContinue}
          >
            <Text style={styles.continueButtonText}>
              {paymentLocked ? 'Subscription Pending' : 'Continue'}
            </Text>
            {!paymentLocked && (
              <Text style={styles.continueArrow}>→</Text>
            )}
          </TouchableOpacity>

          <View style={styles.securityNotice}>
            <Text style={styles.securityIcon}>🔒</Text>
            <Text style={styles.securityText}>
              Always verify your account and subscription details.
              Your ZENIMONIES transaction PIN is required before
              payment.
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* TRANSACTION PIN */}

      <Modal
        visible={pinModalVisible}
        transparent={false}
        animationType="slide"
        onShow={() => {
          setTimeout(() => pinInputRef.current?.focus(), 100);
        }}
        onRequestClose={() => {
          setPinModalVisible(false);
          setTransactionPin('');
        }}
      >
        <SafeAreaView style={styles.pinScreen}>
          <KeyboardAvoidingView
            style={styles.flex}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <View style={styles.pinContainer}>
              <Text style={styles.pinTitle}>
                Enter Transaction PIN
              </Text>

              <Text style={styles.pinSubtitle}>
                Enter your 4-digit transaction PIN
              </Text>

              {selectedPlan && (
                <View style={styles.pinSummary}>
                  <Text style={styles.pinPlanName}>
                    {selectedPlan.name}
                  </Text>
                  <Text style={styles.pinAccount}>
                    {provider} • {selectedCustomerId}
                  </Text>
                  <Text style={styles.pinAmount}>
                    {formatAmount(selectedPlan.amount)}
                  </Text>
                </View>
              )}

              <TouchableOpacity
                activeOpacity={1}
                style={styles.pinBoxesWrap}
                onPress={() => pinInputRef.current?.focus()}
              >
                <View style={styles.pinBoxesRow}>
                  {[0, 1, 2, 3].map((index) => (
                    <View
                      key={index}
                      style={[
                        styles.pinBox,
                        transactionPin.length === index &&
                          styles.pinBoxActive,
                      ]}
                    >
                      <Text style={styles.pinDigit}>
                        {transactionPin[index] ? '●' : ''}
                      </Text>
                    </View>
                  ))}
                </View>

                <TextInput
                  ref={pinInputRef}
                  style={styles.hiddenPinInput}
                  keyboardType="number-pad"
                  secureTextEntry
                  maxLength={4}
                  value={transactionPin}
                  onChangeText={(value) =>
                    setTransactionPin(
                      value.replace(/\D/g, '').slice(0, 4)
                    )
                  }
                  autoFocus
                  caretHidden
                  contextMenuHidden
                />
              </TouchableOpacity>

              {transactionPin.length === 4 && (
                <TouchableOpacity
                  style={styles.confirmButton}
                  onPress={handlePurchase}
                >
                  <Text style={styles.confirmButtonText}>
                    Confirm & Pay
                  </Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                style={styles.cancelButton}
                onPress={() => {
                  setPinModalVisible(false);
                  setTransactionPin('');
                }}
              >
                <Text style={styles.cancelButtonText}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>

      {/* PROCESSING */}

      <Modal
        visible={processingVisible}
        transparent={false}
        animationType="fade"
        onRequestClose={() => {}}
      >
        <View style={styles.processingScreen}>
          <ActivityIndicator size="large" color={GREEN} />
          <Text style={styles.processingTitle}>
            Processing subscription
          </Text>
          <Text style={styles.processingSubtitle}>
            Please wait while we process your internet subscription.
          </Text>
        </View>
      </Modal>

      {/* RESULT */}

      <Modal
        visible={resultVisible}
        transparent
        animationType="fade"
        onRequestClose={closeResult}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.resultModal}>
            <View
              style={[
                styles.resultIcon,
                currentStatus === 'failed' && styles.failedResultIcon,
                currentStatus === 'pending' &&
                  styles.pendingResultIcon,
              ]}
            >
              <Text
                style={[
                  styles.resultIconText,
                  {
                    color:
                      currentStatus === 'success'
                        ? GREEN
                        : currentStatus === 'failed'
                          ? '#B42318'
                          : '#986500',
                  },
                ]}
              >
                {currentStatus === 'success'
                  ? '✓'
                  : currentStatus === 'failed'
                    ? '✕'
                    : '…'}
              </Text>
            </View>

            <Text style={styles.resultTitle}>
              {currentStatus === 'success'
                ? 'Purchase Successful'
                : currentStatus === 'failed'
                  ? 'Purchase Failed'
                  : 'Purchase Pending'}
            </Text>

            <Text style={styles.resultMessage}>
              {currentStatus === 'success'
                ? 'Your internet subscription has been completed successfully.'
                : currentStatus === 'failed'
                  ? transactionResult?.message ||
                    transactionResult?.error ||
                    'Your subscription could not be completed.'
                  : transactionResult?.message ||
                    'We have not received final confirmation yet. Please check the transaction status before trying again.'}
            </Text>

            {transactionResult && (
              <View style={styles.resultDetails}>
                <View style={styles.resultRow}>
                  <Text style={styles.resultLabel}>Provider</Text>
                  <Text style={styles.resultValue}>
                    {transactionResult.provider}
                  </Text>
                </View>

                <View style={styles.resultRow}>
                  <Text style={styles.resultLabel}>Account</Text>
                  <Text style={styles.resultValue}>
                    {transactionResult.customerId}
                  </Text>
                </View>

                <View style={styles.resultRow}>
                  <Text style={styles.resultLabel}>Phone</Text>
                  <Text style={styles.resultValue}>
                    {transactionResult.phone}
                  </Text>
                </View>

                <View style={styles.resultRow}>
                  <Text style={styles.resultLabel}>Plan</Text>
                  <Text style={styles.resultValue}>
                    {transactionResult.plan}
                  </Text>
                </View>

                <View style={styles.resultRow}>
                  <Text style={styles.resultLabel}>Amount</Text>
                  <Text style={styles.resultAmount}>
                    {formatAmount(
                      Number(transactionResult.amount) || 0
                    )}
                  </Text>
                </View>
              </View>
            )}

            {currentStatus === 'pending' &&
              !!getTransactionReference(transactionResult) && (
                <TouchableOpacity
                  style={styles.requeryButton}
                  onPress={handleRequery}
                  disabled={requerying}
                >
                  {requerying ? (
                    <ActivityIndicator color={WHITE} />
                  ) : (
                    <Text style={styles.requeryButtonText}>
                      Check Transaction Status
                    </Text>
                  )}
                </TouchableOpacity>
              )}

            <TouchableOpacity
              style={styles.resultButton}
              onPress={closeResult}
            >
              <Text style={styles.resultButtonText}>
                {currentStatus === 'success' ? 'Done' : 'Close'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

// STYLES

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: BACKGROUND,
  },
  flex: {
    flex: 1,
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
    color: TEXT,
    marginTop: -4,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: TEXT,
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
    color: GREEN,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1,
  },
  title: {
    fontSize: 29,
    fontWeight: '900',
    color: TEXT,
    letterSpacing: -0.6,
  },
  subtitle: {
    fontSize: 14,
    color: MUTED,
    lineHeight: 22,
    marginTop: 10,
    marginBottom: 24,
  },
  pendingBanner: {
    backgroundColor: '#FFF7E5',
    borderWidth: 1,
    borderColor: '#F3DC9C',
    borderRadius: 14,
    padding: 14,
    marginBottom: 16,
  },
  pendingBannerText: {
    color: '#765817',
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '600',
  },
  unlockButton: {
    alignSelf: 'flex-start',
    marginTop: 10,
    paddingVertical: 7,
    paddingHorizontal: 13,
    borderRadius: 9,
    backgroundColor: GREEN,
  },
  unlockButtonText: {
    color: WHITE,
    fontSize: 12,
    fontWeight: '800',
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: TEXT,
    marginBottom: 13,
    marginTop: 20,
  },
  providerContainer: {
    backgroundColor: WHITE,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: BORDER,
    overflow: 'hidden',
    marginBottom: 10,
  },
  providerCard: {
    minHeight: 88,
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
    width: 130,
    height: 58,
    borderRadius: 10,
    backgroundColor: WHITE,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 14,
    overflow: 'hidden',
  },
  providerLogo: {
    width: '100%',
    height: '100%',
  },
  smileLogo: {
    width: 126,
    height: 42,
  },
  spectranetLogo: {
    width: 126,
    height: 52,
  },
  providerIconText: {
    color: GREEN,
    fontSize: 22,
    fontWeight: '900',
  },
  providerDetails: {
    flex: 1,
  },
  providerName: {
    color: TEXT,
    fontSize: 16,
    fontWeight: '800',
  },
  providerDescription: {
    color: MUTED,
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
    borderColor: GREEN,
  },
  radioInner: {
    width: 11,
    height: 11,
    borderRadius: 6,
    backgroundColor: GREEN,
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
    color: TEXT,
    marginBottom: 12,
  },
  input: {
    minHeight: 54,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 12,
    paddingHorizontal: 14,
    fontSize: 15,
    color: TEXT,
    backgroundColor: WHITE,
  },
  inputHint: {
    fontSize: 12,
    color: MUTED,
    lineHeight: 19,
    marginTop: 10,
  },
  verifyButton: {
    height: 48,
    backgroundColor: GREEN,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 14,
  },
  verifyButtonText: {
    color: WHITE,
    fontSize: 14,
    fontWeight: '800',
  },
  verifiedText: {
    color: GREEN,
    fontSize: 12,
    fontWeight: '800',
    marginTop: 12,
  },
  verificationError: {
    color: '#B42318',
  },
  accountContainer: {
    backgroundColor: WHITE,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 16,
    overflow: 'hidden',
  },
  accountOption: {
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 15,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  selectedAccount: {
    backgroundColor: '#F2F8EF',
  },
  accountName: {
    fontSize: 14,
    fontWeight: '800',
    color: TEXT,
  },
  accountNumber: {
    fontSize: 12,
    color: MUTED,
    marginTop: 5,
  },
  plansHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  planCount: {
    fontSize: 12,
    color: MUTED,
    marginTop: 18,
  },
  loadingContainer: {
    paddingVertical: 35,
    alignItems: 'center',
  },
  loadingText: {
    color: MUTED,
    fontSize: 13,
    marginTop: 12,
  },
  emptyContainer: {
    backgroundColor: WHITE,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 16,
    padding: 22,
    alignItems: 'center',
  },
  emptyTitle: {
    color: TEXT,
    fontSize: 15,
    fontWeight: '800',
  },
  emptyMessage: {
    color: MUTED,
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 19,
    marginTop: 7,
  },
  retryButton: {
    backgroundColor: GREEN,
    paddingHorizontal: 24,
    paddingVertical: 11,
    borderRadius: 10,
    marginTop: 14,
  },
  retryButtonText: {
    color: WHITE,
    fontWeight: '800',
  },
  plansContainer: {
    gap: 10,
  },
  planCard: {
    backgroundColor: WHITE,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 14,
    padding: 16,
  },
  activePlanCard: {
    borderColor: GREEN,
    borderWidth: 1.7,
    backgroundColor: '#F2F8EF',
  },
  planName: {
    fontSize: 14,
    fontWeight: '800',
    color: TEXT,
  },
  planPrice: {
    fontSize: 18,
    fontWeight: '900',
    color: GREEN,
    marginTop: 8,
  },
  selectedPlanText: {
    color: GREEN,
    fontSize: 12,
    fontWeight: '800',
    marginTop: 7,
  },
  summaryCard: {
    backgroundColor: WHITE,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 16,
    padding: 16,
    marginTop: 22,
  },
  summaryTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: TEXT,
    marginBottom: 12,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginVertical: 7,
  },
  summaryLabel: {
    fontSize: 12,
    color: MUTED,
  },
  summaryValue: {
    fontSize: 12,
    fontWeight: '700',
    color: TEXT,
    maxWidth: '65%',
    textAlign: 'right',
  },
  totalLabel: {
    fontSize: 14,
    fontWeight: '800',
    color: TEXT,
  },
  totalAmount: {
    fontSize: 18,
    fontWeight: '900',
    color: GREEN,
  },
  continueButton: {
    height: 56,
    backgroundColor: GREEN,
    borderRadius: 15,
    justifyContent: 'center',
    alignItems: 'center',
    flexDirection: 'row',
    marginTop: 25,
  },
  disabledButton: {
    opacity: 0.55,
  },
  continueButtonText: {
    color: WHITE,
    fontSize: 16,
    fontWeight: '900',
  },
  continueArrow: {
    color: WHITE,
    fontSize: 20,
    fontWeight: '800',
    marginLeft: 10,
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
    color: MUTED,
    lineHeight: 21,
  },
  pinScreen: {
    flex: 1,
    backgroundColor: WHITE,
  },
  pinContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingBottom: 24,
    backgroundColor: WHITE,
  },
  pinTitle: {
    fontSize: 21,
    fontWeight: '800',
    color: TEXT,
    marginTop: 15,
  },
  pinSubtitle: {
    fontSize: 13,
    color: MUTED,
    marginTop: 7,
    textAlign: 'center',
  },
  pinSummary: {
    width: '100%',
    alignItems: 'center',
    marginTop: 28,
    marginBottom: 12,
  },
  pinPlanName: {
    fontSize: 15,
    fontWeight: '800',
    color: TEXT,
    textAlign: 'center',
  },
  pinAccount: {
    fontSize: 12,
    color: MUTED,
    marginTop: 5,
  },
  pinAmount: {
    fontSize: 20,
    fontWeight: '900',
    color: GREEN,
    marginTop: 10,
  },
  pinBoxesWrap: {
    marginTop: 32,
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinBoxesRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 12,
  },
  pinBox: {
    width: 46,
    height: 48,
    borderWidth: 1.5,
    borderColor: BORDER,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: BACKGROUND,
  },
  pinBoxActive: {
    borderColor: GREEN,
  },
  pinDigit: {
    fontSize: 21,
    fontWeight: '800',
    color: TEXT,
  },
  hiddenPinInput: {
    ...StyleSheet.absoluteFillObject,
    opacity: 0,
  },
  confirmButton: {
    width: '100%',
    height: 52,
    borderRadius: 13,
    backgroundColor: GREEN,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 30,
  },
  confirmButtonText: {
    color: WHITE,
    fontSize: 14,
    fontWeight: '800',
  },
  cancelButton: {
    paddingVertical: 15,
  },
  cancelButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: MUTED,
  },
  processingScreen: {
    flex: 1,
    backgroundColor: BACKGROUND,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 28,
  },
  processingTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: TEXT,
    marginTop: 22,
  },
  processingSubtitle: {
    fontSize: 14,
    color: MUTED,
    textAlign: 'center',
    lineHeight: 21,
    marginTop: 9,
    maxWidth: 280,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  resultModal: {
    width: '100%',
    maxWidth: 420,
    borderRadius: 25,
    padding: 24,
    alignItems: 'center',
    backgroundColor: WHITE,
  },
  resultIcon: {
    width: 75,
    height: 75,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EAF5EE',
  },
  failedResultIcon: {
    backgroundColor: '#FCECEC',
  },
  pendingResultIcon: {
    backgroundColor: '#FFF7E5',
  },
  resultIconText: {
    fontSize: 30,
    fontWeight: '900',
  },
  resultTitle: {
    fontSize: 21,
    fontWeight: '800',
    color: TEXT,
    marginTop: 17,
  },
  resultMessage: {
    fontSize: 13,
    color: MUTED,
    textAlign: 'center',
    lineHeight: 20,
    marginTop: 8,
  },
  resultDetails: {
    width: '100%',
    backgroundColor: BACKGROUND,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 15,
    padding: 15,
    marginTop: 20,
  },
  resultRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginVertical: 7,
  },
  resultLabel: {
    fontSize: 12,
    color: MUTED,
  },
  resultValue: {
    fontSize: 12,
    fontWeight: '700',
    color: TEXT,
    maxWidth: '65%',
    textAlign: 'right',
  },
  resultAmount: {
    fontSize: 12,
    fontWeight: '800',
    color: GREEN,
  },
  requeryButton: {
    width: '100%',
    height: 48,
    borderRadius: 12,
    backgroundColor: DARK_GREEN,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 18,
  },
  requeryButtonText: {
    color: WHITE,
    fontSize: 13,
    fontWeight: '800',
  },
  resultButton: {
    width: '100%',
    height: 52,
    borderRadius: 13,
    backgroundColor: GREEN,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 18,
  },
  resultButtonText: {
    color: WHITE,
    fontSize: 14,
    fontWeight: '800',
  },
});