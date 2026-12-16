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

// ======================================================
// TYPES
// ======================================================

interface Props {
  token?: string;
  onBack?: () => void;
  onComplete?: () => void;
  colors?: any;
  isDark?: boolean;
}

interface DataPlan {
  variation_code: string;
  name: string;
  amount: number;
  network?: string;
  validity?: string;
  allowance?: string;
  description?: string;
  category?: string;
  fixedPrice?: boolean;
  isPromotional?: boolean;
  raw?: any;
}

interface NetworkItem {
  id: string;
  name: string;
  logo: any;
}

type TransactionStatus = 'success' | 'pending' | 'failed';

// ======================================================
// CONFIGURATION
// ======================================================

const API_BASE = 'https://zenimonies-banking.onrender.com/api';

const PLANS_TIMEOUT_MS = 25000;
const PURCHASE_TIMEOUT_MS = 45000;

const PALETTE = {
  background: '#FFFFFF',
  card: '#FFFFFF',
  text: '#172018',
  muted: '#858B83',
  border: '#E9EDE5',
  green: '#087C3D',
  darkGreen: '#087C3D',
  white: '#FFFFFF',
  black: '#000000',
};

const NETWORKS: NetworkItem[] = [
  {
    id: 'mtn',
    name: 'MTN',
    logo: require('../assets/network-logos/mtn-nigeria-communications-plc--600.png'),
  },
  {
    id: 'airtel',
    name: 'Airtel',
    logo: require('../assets/network-logos/airtel.png'),
  },
  {
    id: 'glo',
    name: 'Glo',
    logo: require('../assets/network-logos/glo.png'),
  },
  {
    id: 't2mobile',
    name: 'T2 Mobile',
    logo: require('../assets/network-logos/T2-Mobilr.jpg'),
  },
];

const CATEGORIES = [
  'All Plans',
  'Daily',
  'Weekly',
  'Monthly',
  'Night',
  'Special',
  'Hot Deals',
  '3 Months',
  'Weekend',
  'Hourly',
  'Other',
];

const PREFIX_MAP: Record<string, string> = {
  // MTN (including 5-digit 07025 / 07026)
  '07025': 'mtn',
  '07026': 'mtn',
  '0703': 'mtn',
  '0704': 'mtn',
  '0706': 'mtn',
  '0707': 'mtn',
  '0803': 'mtn',
  '0806': 'mtn',
  '0810': 'mtn',
  '0813': 'mtn',
  '0814': 'mtn',
  '0816': 'mtn',
  '0903': 'mtn',
  '0906': 'mtn',
  '0913': 'mtn',
  '0916': 'mtn',

  // Airtel
  '0701': 'airtel',
  '0708': 'airtel',
  '0802': 'airtel',
  '0808': 'airtel',
  '0812': 'airtel',
  '0901': 'airtel',
  '0902': 'airtel',
  '0904': 'airtel',
  '0907': 'airtel',
  '0911': 'airtel',
  '0912': 'airtel',

  // Glo
  '0705': 'glo',
  '0805': 'glo',
  '0807': 'glo',
  '0811': 'glo',
  '0815': 'glo',
  '0905': 'glo',
  '0915': 'glo',

  // T2 Mobile (9mobile)
  '0809': 't2mobile',
  '0817': 't2mobile',
  '0818': 't2mobile',
  '0908': 't2mobile',
  '0909': 't2mobile',
};

// ======================================================
// PHONE NUMBER HELPERS
// ======================================================

const cleanPhoneInput = (value: string): string => {
  let digits = value.replace(/\D/g, '');

  if (digits.startsWith('234')) {
    digits = digits.slice(3);
    if (digits && !digits.startsWith('0')) {
      digits = `0${digits}`;
    }
  }

  return digits.slice(0, 11);
};

const normalizePhoneNumber = (value: string): string => {
  let digits = cleanPhoneInput(value);

  if (digits.length === 10 && !digits.startsWith('0')) {
    digits = `0${digits}`;
  }

  return digits;
};

// ======================================================
// NETWORK DETECTION
// ======================================================

const detectNetworkFromPhone = (
  phoneNumber: string
): NetworkItem | null => {
  const normalized = normalizePhoneNumber(phoneNumber);

  if (normalized.length < 4) {
    return null;
  }

  const networkId =
    PREFIX_MAP[normalized.substring(0, 5)] ||
    PREFIX_MAP[normalized.substring(0, 4)];

  if (!networkId) {
    return null;
  }

  return NETWORKS.find((n) => n.id === networkId) || null;
};

// ======================================================
// FETCH HELPER WITH TIMEOUT
// ======================================================

const fetchJsonWithTimeout = async (
  url: string,
  options: RequestInit,
  timeoutMs: number
): Promise<{ response: Response; data: any; invalidJson: boolean }> => {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
    });

    const responseText = await response.text();
    let data: any = {};
    let invalidJson = false;

    if (responseText) {
      try {
        data = JSON.parse(responseText);
      } catch {
        invalidJson = true;
        data = {
          message: response.ok
            ? undefined
            : `The server returned an unexpected response (${response.status}).`,
        };
      }
    }

    return { response, data, invalidJson };
  } finally {
    clearTimeout(timeoutId);
  }
};

// ======================================================
// PLAN NORMALIZATION
// ======================================================

const normalizeDataPlan = (
  plan: any,
  index: number
): DataPlan | null => {
  if (!plan || typeof plan !== 'object') {
    return null;
  }

  const variationCode =
    plan.variation_code ??
    plan.variationCode ??
    plan.code ??
    plan.id ??
    plan.product_id ??
    plan.productId;

  const amountValue =
    plan.amount ??
    plan.price ??
    plan.variation_amount ??
    plan.variationAmount ??
    plan.cost ??
    plan.selling_price;

  const amount = Number(String(amountValue ?? 0).replace(/,/g, ''));

  const name =
    plan.name ??
    plan.plan_name ??
    plan.planName ??
    plan.description ??
    plan.title ??
    `Data Plan ${index + 1}`;

  if (
    variationCode === undefined ||
    variationCode === null ||
    String(variationCode).trim() === '' ||
    !Number.isFinite(amount) ||
    amount <= 0
  ) {
    return null;
  }

  const allowanceMatch = String(name).match(
    /(\d+(?:\.\d+)?\s*(?:MB|GB|TB))/i
  );

  const validityMatch = String(name).match(
    /(\d+\s*(?:day|days|week|weeks|month|months|hour|hours))/i
  );

  return {
    variation_code: String(variationCode),
    name: String(name),
    amount,
    network: plan.network ?? plan.network_name ?? plan.serviceID,
    validity:
      plan.validity ??
      plan.duration ??
      plan.validity_period ??
      plan.expiry ??
      validityMatch?.[1],
    allowance:
      plan.allowance ??
      plan.data_amount ??
      plan.size ??
      plan.volume ??
      allowanceMatch?.[1],
    description: plan.description ?? plan.details ?? plan.name,
    category: plan.category ?? plan.plan_category,
    fixedPrice: plan.fixedPrice ?? plan.fixed_price ?? false,
    isPromotional:
      plan.isPromotional ??
      plan.is_promotional ??
      plan.promotional ??
      plan.promo ??
      false,
    raw: plan,
  };
};

// ======================================================
// EXTRACT PLANS FROM API RESPONSE
// ======================================================

const extractPlansFromResponse = (response: any): any[] => {
  if (!response) return [];

  if (Array.isArray(response)) {
    return response;
  }

  const candidates = [
    response.plans,
    response.data?.plans,
    response.data,
    response.result?.plans,
    response.result,
    response.results,
    response.products,
    response.data?.products,
    response.variations,
    response.data?.variations,
    response.data?.result,
    response.data?.result?.plans,
  ];

  for (const candidate of candidates) {
    if (Array.isArray(candidate)) {
      return candidate;
    }
  }

  return [];
};

// ======================================================
// TRANSACTION STATUS HELPERS
// ======================================================

const getStatusFromResult = (result: any): TransactionStatus => {
  if (!result) {
    return 'failed';
  }

  const status = String(
    result.status ||
      result.transaction?.status ||
      result.data?.status ||
      ''
  ).toLowerCase();

  const httpStatus = Number(result.httpStatus || 0);

  // Pending / unknown / 5xx gateway errors take precedence to avoid duplicate charges
  if (
    httpStatus === 202 ||
    httpStatus >= 500 ||
    result.invalidJson === true ||
    status === 'pending' ||
    status === 'processing' ||
    status === 'queued' ||
    status === 'initiated' ||
    status === 'unknown'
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
    (httpStatus >= 400 && httpStatus < 500)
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

  return 'failed';
};

// ======================================================
// COMPONENT
// ======================================================

const DataScreen = ({
  token,
  onBack,
  onComplete,
  colors,
  isDark = false,
}: Props) => {
  const theme = {
    background: colors?.background ?? PALETTE.background,
    card: colors?.card ?? PALETTE.card,
    text: colors?.text ?? PALETTE.text,
    muted: colors?.muted ?? PALETTE.muted,
    border: colors?.border ?? PALETTE.border,
    green: colors?.green ?? PALETTE.green,
    darkGreen: colors?.darkGreen ?? PALETTE.darkGreen,
    white: PALETTE.white,
  };

  const authToken = token || '';

  // ====================================================
  // STATE
  // ====================================================

  const [selectedNetwork, setSelectedNetwork] = useState<NetworkItem>(
    NETWORKS[0]
  );
  const [networkModalVisible, setNetworkModalVisible] = useState(false);
  const [phone, setPhone] = useState('');
  const [plans, setPlans] = useState<DataPlan[]>([]);
  const [selectedPlan, setSelectedPlan] = useState<DataPlan | null>(null);
  const [selectedCategory, setSelectedCategory] = useState('All Plans');
  const [search, setSearch] = useState('');
  const [loadingPlans, setLoadingPlans] = useState(false);
  const [purchasing, setPurchasing] = useState(false);
  const [processingModalVisible, setProcessingModalVisible] =
    useState(false);
  const [pinModalVisible, setPinModalVisible] = useState(false);
  const [transactionPin, setTransactionPin] = useState('');
  const [resultModalVisible, setResultModalVisible] = useState(false);
  const [transactionResult, setTransactionResult] = useState<any>(null);
  const [paymentLocked, setPaymentLocked] = useState(false);

  const requestIdRef = useRef(0);
  const purchaseInProgressRef = useRef(false);
  const pinInputRef = useRef<TextInput>(null);

  // ====================================================
  // PHONE NUMBER
  // ====================================================

  const handlePhoneChange = useCallback(
    (value: string) => {
      if (paymentLocked) return;

      const cleaned = cleanPhoneInput(value);
      setPhone(cleaned);

      const detected = detectNetworkFromPhone(cleaned);
      if (detected) {
        setSelectedNetwork(detected);
      }
    },
    [paymentLocked]
  );

  // ====================================================
  // LOAD PLANS
  // ====================================================

  const loadPlans = useCallback(async () => {
    const currentRequest = ++requestIdRef.current;

    if (!authToken) {
      setPlans([]);
      setSelectedPlan(null);
      setLoadingPlans(false);
      Alert.alert(
        'Session expired',
        'Please log in again to load data plans.'
      );
      return;
    }

    setLoadingPlans(true);
    setPlans([]);
    setSelectedPlan(null);

    try {
      const url =
        `${API_BASE}/data/plans?network=` +
        encodeURIComponent(selectedNetwork.id);

      const { response, data, invalidJson } = await fetchJsonWithTimeout(
        url,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${authToken}`,
            Accept: 'application/json',
          },
        },
        PLANS_TIMEOUT_MS
      );

      if (currentRequest !== requestIdRef.current) {
        return;
      }

      if (invalidJson) {
        throw new Error('Invalid response received from the server.');
      }

      if (!response.ok) {
        throw new Error(
          data.message ||
            data.error ||
            data.details ||
            `Request failed (${response.status})`
        );
      }

      const rawPlans = extractPlansFromResponse(data);

      const normalizedPlans = rawPlans
        .map((plan: any, index: number) => normalizeDataPlan(plan, index))
        .filter((plan): plan is DataPlan => plan !== null);

      setPlans(normalizedPlans);
      setSelectedCategory('All Plans');
    } catch (error: any) {
      if (currentRequest !== requestIdRef.current) {
        return;
      }

      setPlans([]);
      const isAbort = error?.name === 'AbortError';
      Alert.alert(
        'Unable to load data plans',
        isAbort
          ? 'Loading data plans timed out. Please try again.'
          : error?.message ||
              'Please check your internet connection and try again.'
      );
    } finally {
      if (currentRequest === requestIdRef.current) {
        setLoadingPlans(false);
      }
    }
  }, [authToken, selectedNetwork.id]);

  useEffect(() => {
    loadPlans();
  }, [loadPlans]);

  // ====================================================
  // PLAN CATEGORIES
  // ====================================================

  const getPlanCategory = (plan: DataPlan): string => {
    const text = [
      plan.name,
      plan.validity,
      plan.allowance,
      plan.description,
      plan.category,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();

    if (
      text.includes('hot') ||
      text.includes('deal') ||
      text.includes('discount')
    ) {
      return 'Hot Deals';
    }

    if (text.includes('night') || text.includes('midnight')) {
      return 'Night';
    }

    if (
      text.includes('weekend') ||
      text.includes('saturday') ||
      text.includes('sunday')
    ) {
      return 'Weekend';
    }

    if (text.includes('hour') || text.includes('hourly')) {
      return 'Hourly';
    }

    if (
      text.includes('3 month') ||
      text.includes('90 day') ||
      text.includes('90 days') ||
      text.includes('quarterly')
    ) {
      return '3 Months';
    }

    if (
      text.includes('daily') ||
      text.includes('1 day') ||
      text.includes('2 day') ||
      text.includes('24 hour') ||
      text.includes('48 hour') ||
      text.includes('24hrs') ||
      text.includes('48hrs')
    ) {
      return 'Daily';
    }

    if (
      text.includes('weekly') ||
      text.includes('7 day') ||
      text.includes('7 days')
    ) {
      return 'Weekly';
    }

    if (
      text.includes('monthly') ||
      text.includes('30 day') ||
      text.includes('30 days') ||
      text.includes('31 day')
    ) {
      return 'Monthly';
    }

    if (
      plan.isPromotional ||
      text.includes('promo') ||
      text.includes('bonus') ||
      text.includes('special')
    ) {
      return 'Special';
    }

    return 'Other';
  };

  // ====================================================
  // FILTER PLANS
  // ====================================================

  const filteredPlans = useMemo(() => {
    return plans.filter((plan) => {
      const category = getPlanCategory(plan);

      const matchesCategory =
        selectedCategory === 'All Plans' || category === selectedCategory;

      const searchText = [
        plan.name,
        plan.allowance,
        plan.validity,
        plan.description,
        plan.category,
        plan.amount,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      const matchesSearch =
        search.trim() === '' ||
        searchText.includes(search.trim().toLowerCase());

      return matchesCategory && matchesSearch;
    });
  }, [plans, selectedCategory, search]);

  // ====================================================
  // CURRENCY
  // ====================================================

  const formatAmount = (amount: number) => {
    const safeAmount = Number.isFinite(amount) ? amount : 0;
    return new Intl.NumberFormat('en-NG', {
      style: 'currency',
      currency: 'NGN',
      maximumFractionDigits: 2,
    }).format(safeAmount);
  };

  // ====================================================
  // UNLOCK PENDING TRANSACTION
  // ====================================================

  const handleConfirmUnlock = () => {
    Alert.alert(
      'Start New Purchase',
      'Only start a new purchase if you have verified your previous transaction status in your transaction history.',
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

  // ====================================================
  // PURCHASE VALIDATION
  // ====================================================

  const handleContinue = (planOverride?: DataPlan) => {
    if (paymentLocked) {
      Alert.alert(
        'Purchase Pending',
        'Please check your transaction history before submitting another data purchase.'
      );
      return;
    }

    const planToUse = planOverride ?? selectedPlan;

    if (planOverride) {
      setSelectedPlan(planOverride);
    }

    const normalizedPhone = normalizePhoneNumber(phone);

    if (!phone.trim()) {
      Alert.alert(
        'Phone number required',
        'Please enter the phone number you want to recharge.'
      );
      return;
    }

    if (!/^0[789][01]\d{8}$/.test(normalizedPhone)) {
      Alert.alert(
        'Invalid phone number',
        'Enter a valid Nigerian phone number (e.g. 08031234567).'
      );
      return;
    }

    if (!planToUse) {
      Alert.alert(
        'Select a data plan',
        'Please select a data plan to continue.'
      );
      return;
    }

    if (!authToken) {
      Alert.alert('Session expired', 'Please log in again.');
      return;
    }

    setTransactionPin('');
    setPinModalVisible(true);
  };

  // ====================================================
  // PURCHASE
  // ====================================================

  const handlePurchase = async () => {
    if (purchaseInProgressRef.current || paymentLocked) {
      return;
    }

    if (transactionPin.length !== 4) {
      Alert.alert(
        'Invalid PIN',
        'Please enter your 4-digit transaction PIN.'
      );
      return;
    }

    if (!selectedPlan || !authToken) {
      return;
    }

    purchaseInProgressRef.current = true;

    const normalizedPhone = normalizePhoneNumber(phone);
    const submittedPin = transactionPin;

    setPurchasing(true);
    setPinModalVisible(false);
    setProcessingModalVisible(true);
    setTransactionPin('');

    try {
      const { response, data, invalidJson } = await fetchJsonWithTimeout(
        `${API_BASE}/data`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${authToken}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            network: selectedNetwork.id,
            phone: normalizedPhone,
            variation_code: selectedPlan.variation_code,
            transaction_pin: submittedPin,
          }),
        },
        PURCHASE_TIMEOUT_MS
      );

      const nextResult = {
        ...data,
        httpStatus: response.status,
        invalidJson,
        amount: selectedPlan.amount,
        phone: normalizedPhone,
        network: selectedNetwork.name,
        plan: selectedPlan.name,
      };

      if (getStatusFromResult(nextResult) === 'pending') {
        setPaymentLocked(true);
      }

      setProcessingModalVisible(false);
      setTransactionResult(nextResult);
      setResultModalVisible(true);
    } catch {
      setProcessingModalVisible(false);
      setPaymentLocked(true);

      // Network error or timeout ≠ confirmed failure. Treat as pending/unknown.
      setTransactionResult({
        success: false,
        status: 'unknown',
        message:
          'We could not confirm the transaction status. Your request may have been processed. Check your transaction history before trying again.',
        amount: selectedPlan.amount,
        phone: normalizedPhone,
        network: selectedNetwork.name,
        plan: selectedPlan.name,
      });

      setResultModalVisible(true);
    } finally {
      setTransactionPin('');
      setPurchasing(false);
      purchaseInProgressRef.current = false;
    }
  };

  // ====================================================
  // TRANSACTION STATUS
  // ====================================================

  const getTransactionStatus = (): TransactionStatus => {
    return getStatusFromResult(transactionResult);
  };

  const closeResultModal = () => {
    const currentStatus = getTransactionStatus();
    setResultModalVisible(false);

    if (currentStatus === 'success') {
      onComplete?.();
    }
  };

  // ====================================================
  // SELECT NETWORK
  // ====================================================

  const selectNetwork = (network: NetworkItem) => {
    if (paymentLocked) return;

    setSelectedNetwork(network);
    setNetworkModalVisible(false);
    setSelectedCategory('All Plans');
    setSearch('');
    setSelectedPlan(null);
  };

  // ====================================================
  // UI
  // ====================================================

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: theme.background }]}
    >
      <StatusBar
        barStyle={isDark ? 'light-content' : 'dark-content'}
        backgroundColor={theme.background}
      />

      {/* HEADER */}
      <View style={styles.header}>
        <TouchableOpacity
          style={[
            styles.backButton,
            {
              backgroundColor: theme.card,
              borderColor: theme.border,
            },
          ]}
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Text style={[styles.backText, { color: theme.text }]}>‹</Text>
        </TouchableOpacity>

        <View style={styles.headerTitleContainer}>
          <Text style={[styles.headerTitle, { color: theme.text }]}>
            Buy Data
          </Text>
          <Text style={[styles.headerSubtitle, { color: theme.muted }]}>
            Buy data bundles instantly
          </Text>
        </View>
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.scrollContent}
        >
          {paymentLocked && (
            <View
              style={[
                styles.pendingBanner,
                {
                  backgroundColor: isDark ? '#3B3320' : '#FFF7E5',
                  borderColor: isDark ? '#5C4D2A' : '#F3DC9C',
                },
              ]}
            >
              <Text
                style={[
                  styles.pendingBannerText,
                  { color: isDark ? '#F2D99A' : '#765817' },
                ]}
              >
                Your last data purchase is pending confirmation. Please
                check your transaction history before submitting another
                purchase.
              </Text>

              <TouchableOpacity
                style={[
                  styles.resetPendingButton,
                  { backgroundColor: theme.green },
                ]}
                onPress={handleConfirmUnlock}
                activeOpacity={0.85}
              >
                <Text style={styles.resetPendingText}>
                  Start New Purchase
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {/* PHONE NUMBER */}
          <Text style={[styles.sectionTitle, { color: theme.text }]}>
            Phone Number
          </Text>

          <View
            style={[
              styles.phoneInputContainer,
              {
                backgroundColor: theme.card,
                borderColor: theme.border,
                opacity: paymentLocked ? 0.6 : 1,
              },
            ]}
          >
            <Text style={[styles.countryCode, { color: theme.text }]}>
              🇳🇬 +234
            </Text>

            <TextInput
              style={[styles.phoneInput, { color: theme.text }]}
              placeholder="803 123 4567"
              placeholderTextColor={theme.muted}
              keyboardType="phone-pad"
              value={phone}
              editable={!paymentLocked}
              onChangeText={handlePhoneChange}
              maxLength={20}
            />

            <TouchableOpacity
              style={[
                styles.networkDropdown,
                { borderLeftColor: theme.border },
              ]}
              onPress={() => setNetworkModalVisible(true)}
              disabled={paymentLocked}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="Select mobile network"
            >
              {selectedNetwork ? (
                <>
                  <Image
                    source={selectedNetwork.logo}
                    style={styles.dropdownLogo}
                    resizeMode="contain"
                  />
                  <Text
                    style={[styles.dropdownNetworkName, { color: theme.text }]}
                  >
                    {selectedNetwork.name}
                  </Text>
                </>
              ) : (
                <Text
                  style={[styles.dropdownNetworkName, { color: theme.muted }]}
                >
                  Network
                </Text>
              )}
              <Text style={[styles.dropdownArrow, { color: theme.muted }]}>
                ▾
              </Text>
            </TouchableOpacity>
          </View>

          {/* SEARCH */}
          <View
            style={[
              styles.searchContainer,
              {
                backgroundColor: theme.card,
                borderColor: theme.border,
              },
            ]}
          >
            <Text style={styles.searchIcon}>🔍</Text>

            <TextInput
              style={[styles.searchInput, { color: theme.text }]}
              placeholder="Search data plans..."
              placeholderTextColor={theme.muted}
              value={search}
              onChangeText={setSearch}
            />

            {search.length > 0 && (
              <TouchableOpacity onPress={() => setSearch('')}>
                <Text style={[styles.clearSearch, { color: theme.muted }]}>
                  ✕
                </Text>
              </TouchableOpacity>
            )}
          </View>

          {/* CATEGORIES */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.categoryContainer}
          >
            {CATEGORIES.map((category) => {
              const active = selectedCategory === category;

              return (
                <TouchableOpacity
                  key={category}
                  style={[
                    styles.categoryButton,
                    {
                      backgroundColor: active ? theme.green : theme.card,
                      borderColor: active ? theme.green : theme.border,
                    },
                  ]}
                  onPress={() => setSelectedCategory(category)}
                >
                  <Text
                    style={[
                      styles.categoryText,
                      { color: active ? theme.white : theme.text },
                    ]}
                  >
                    {category}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* AVAILABLE PLANS */}
          <View style={styles.plansHeader}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>
              Available Plans
            </Text>

            {!loadingPlans && (
              <Text style={[styles.planCount, { color: theme.muted }]}>
                {filteredPlans.length} plans
              </Text>
            )}
          </View>

          {loadingPlans ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="large" color={theme.green} />
              <Text style={[styles.loadingText, { color: theme.muted }]}>
                Loading {selectedNetwork.name} plans...
              </Text>
            </View>
          ) : filteredPlans.length === 0 ? (
            <View
              style={[
                styles.emptyContainer,
                {
                  backgroundColor: theme.card,
                  borderColor: theme.border,
                },
              ]}
            >
              <Text style={styles.emptyIcon}>📦</Text>
              <Text style={[styles.emptyTitle, { color: theme.text }]}>
                No plans found
              </Text>
              <Text style={[styles.emptyMessage, { color: theme.muted }]}>
                {plans.length === 0
                  ? `No ${selectedNetwork.name} data plans are currently available. Please try again.`
                  : 'Try another category or search term.'}
              </Text>
              <TouchableOpacity
                style={[styles.retryButton, { backgroundColor: theme.green }]}
                onPress={loadPlans}
              >
                <Text style={styles.retryButtonText}>Retry</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.plansContainer}>
              {filteredPlans.map((plan, index) => {
                const active =
                  selectedPlan?.variation_code === plan.variation_code;
                const category = getPlanCategory(plan);

                return (
                  <View
                    key={`${plan.variation_code}-${index}`}
                    style={[
                      styles.planCard,
                      {
                        backgroundColor: theme.card,
                        borderColor: active ? theme.green : theme.border,
                        borderWidth: active ? 1.5 : 1,
                        opacity: paymentLocked && !active ? 0.6 : 1,
                      },
                    ]}
                  >
                    <TouchableOpacity
                      style={styles.planSelectArea}
                      activeOpacity={0.8}
                      disabled={paymentLocked}
                      onPress={() => setSelectedPlan(plan)}
                    >
                      <Text
                        style={[styles.planName, { color: theme.text }]}
                        numberOfLines={3}
                      >
                        {plan.name}
                      </Text>

                      {plan.allowance ? (
                        <Text
                          style={[
                            styles.planAllowance,
                            { color: theme.muted },
                          ]}
                          numberOfLines={1}
                        >
                          {plan.allowance}
                        </Text>
                      ) : null}

                      {plan.validity ? (
                        <Text
                          style={[styles.planValidity, { color: theme.muted }]}
                          numberOfLines={2}
                        >
                          Validity: {plan.validity}
                        </Text>
                      ) : null}

                      <Text style={[styles.planPrice, { color: theme.green }]}>
                        {formatAmount(Number(plan.amount) || 0)}
                      </Text>

                      <View style={styles.planBottom}>
                        <View
                          style={[
                            styles.planCategoryBadge,
                            { backgroundColor: theme.background },
                          ]}
                        >
                          <Text
                            style={[
                              styles.planCategoryText,
                              { color: theme.darkGreen },
                            ]}
                            numberOfLines={1}
                          >
                            {category}
                          </Text>
                        </View>

                        {plan.isPromotional ? (
                          <View
                            style={[
                              styles.promoBadge,
                              {
                                backgroundColor: theme.background,
                                borderColor: theme.border,
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.promoText,
                                { color: theme.darkGreen },
                              ]}
                            >
                              PROMO
                            </Text>
                          </View>
                        ) : null}
                      </View>

                      {active ? (
                        <View
                          style={[
                            styles.selectedIndicator,
                            { backgroundColor: theme.green },
                          ]}
                        >
                          <Text style={styles.checkText}>✓</Text>
                        </View>
                      ) : null}
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[
                        styles.planBuyButton,
                        {
                          backgroundColor: theme.darkGreen,
                          opacity: paymentLocked ? 0.5 : 1,
                        },
                      ]}
                      activeOpacity={0.85}
                      disabled={paymentLocked}
                      onPress={() => handleContinue(plan)}
                    >
                      <Text style={styles.planBuyButtonText}>Buy Data</Text>
                    </TouchableOpacity>
                  </View>
                );
              })}
            </View>
          )}

          {/* PURCHASE SUMMARY */}
          {selectedPlan && (
            <View
              style={[
                styles.summaryCard,
                {
                  backgroundColor: theme.card,
                  borderColor: theme.border,
                },
              ]}
            >
              <Text style={[styles.summaryTitle, { color: theme.text }]}>
                Purchase Summary
              </Text>

              <View style={styles.summaryRow}>
                <Text style={[styles.summaryLabel, { color: theme.muted }]}>
                  Network
                </Text>
                <Text style={[styles.summaryValue, { color: theme.text }]}>
                  {selectedNetwork.name}
                </Text>
              </View>

              <View style={styles.summaryRow}>
                <Text style={[styles.summaryLabel, { color: theme.muted }]}>
                  Phone Number
                </Text>
                <Text style={[styles.summaryValue, { color: theme.text }]}>
                  {normalizePhoneNumber(phone) || 'Not entered'}
                </Text>
              </View>

              <View style={styles.summaryRow}>
                <Text style={[styles.summaryLabel, { color: theme.muted }]}>
                  Data Plan
                </Text>
                <Text style={[styles.summaryValue, { color: theme.text }]}>
                  {selectedPlan.name}
                </Text>
              </View>

              <View style={styles.summaryRow}>
                <Text style={[styles.totalLabel, { color: theme.text }]}>
                  Total
                </Text>
                <Text style={[styles.totalAmount, { color: theme.green }]}>
                  {formatAmount(Number(selectedPlan.amount) || 0)}
                </Text>
              </View>
            </View>
          )}

          {/* CONTINUE */}
          <TouchableOpacity
            style={[
              styles.continueButton,
              {
                backgroundColor: theme.green,
                opacity: selectedPlan && !paymentLocked ? 1 : 0.5,
              },
            ]}
            disabled={!selectedPlan || paymentLocked}
            onPress={() => handleContinue()}
          >
            <Text style={styles.continueButtonText}>
              {paymentLocked ? 'Purchase Pending' : 'Continue'}
            </Text>
            {!paymentLocked && (
              <Text style={styles.continueArrow}>→</Text>
            )}
          </TouchableOpacity>

          <View style={styles.bottomSpace} />
        </ScrollView>
      </KeyboardAvoidingView>

      {/* NETWORK DROPDOWN MODAL */}
      <Modal
        visible={networkModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setNetworkModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View
            style={[styles.networkModal, { backgroundColor: theme.card }]}
          >
            <View style={styles.modalHandle} />

            <Text style={[styles.networkModalTitle, { color: theme.text }]}>
              Select Network
            </Text>

            <Text
              style={[styles.networkModalSubtitle, { color: theme.muted }]}
            >
              Choose the network for this phone number
            </Text>

            {NETWORKS.map((network) => {
              const active = selectedNetwork.id === network.id;

              return (
                <TouchableOpacity
                  key={network.id}
                  style={[
                    styles.networkOption,
                    {
                      backgroundColor: active ? theme.background : theme.card,
                      borderColor: active ? theme.green : theme.border,
                    },
                  ]}
                  onPress={() => selectNetwork(network)}
                >
                  <Image
                    source={network.logo}
                    style={styles.networkOptionLogo}
                    resizeMode="contain"
                  />

                  <Text
                    style={[styles.networkOptionName, { color: theme.text }]}
                  >
                    {network.name}
                  </Text>

                  {active && (
                    <View
                      style={[
                        styles.networkCheck,
                        { backgroundColor: theme.green },
                      ]}
                    >
                      <Text style={styles.checkText}>✓</Text>
                    </View>
                  )}
                </TouchableOpacity>
              );
            })}

            <TouchableOpacity
              style={styles.modalCancel}
              onPress={() => setNetworkModalVisible(false)}
            >
              <Text style={[styles.modalCancelText, { color: theme.muted }]}>
                Cancel
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* TRANSACTION PIN MODAL */}
      <Modal
        visible={pinModalVisible}
        transparent={false}
        animationType="slide"
        onShow={() => {
          setTimeout(() => pinInputRef.current?.focus(), 100);
        }}
        onRequestClose={() => {
          if (!purchasing) {
            setPinModalVisible(false);
            setTransactionPin('');
          }
        }}
      >
        <SafeAreaView
          style={[
            styles.pinFullScreenOverlay,
            { backgroundColor: theme.background },
          ]}
        >
          <KeyboardAvoidingView
            style={styles.flex}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <View
              style={[
                styles.pinFullScreenContainer,
                { backgroundColor: theme.background },
              ]}
            >
              <Text style={[styles.modalTitle, { color: theme.text }]}>
                Enter Transaction PIN
              </Text>

              <Text style={[styles.modalSubtitle, { color: theme.muted }]}>
                Enter your 4-digit transaction PIN
              </Text>

              {selectedPlan && (
                <View style={styles.pinSummary}>
                  <Text style={[styles.modalPlanName, { color: theme.text }]}>
                    {selectedPlan.name}
                  </Text>

                  <Text style={[styles.modalPhone, { color: theme.muted }]}>
                    {selectedNetwork.name} • {normalizePhoneNumber(phone)}
                  </Text>

                  <Text style={[styles.modalAmount, { color: theme.green }]}>
                    {formatAmount(Number(selectedPlan.amount) || 0)}
                  </Text>
                </View>
              )}

              <TouchableOpacity
                activeOpacity={1}
                style={styles.pinBoxesContainer}
                onPress={() => pinInputRef.current?.focus()}
              >
                <View style={styles.pinBoxesRow}>
                  {[0, 1, 2, 3].map((index) => (
                    <View
                      key={index}
                      style={[
                        styles.pinBox,
                        {
                          borderColor:
                            transactionPin.length === index
                              ? theme.green
                              : theme.border,
                          backgroundColor: theme.card,
                        },
                      ]}
                    >
                      <Text
                        style={[styles.pinBoxDigit, { color: theme.text }]}
                      >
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
                    setTransactionPin(value.replace(/\D/g, '').slice(0, 4))
                  }
                  autoFocus
                  caretHidden
                  contextMenuHidden
                />
              </TouchableOpacity>

              {transactionPin.length === 4 && !purchasing && (
                <TouchableOpacity
                  style={[
                    styles.confirmButton,
                    { backgroundColor: theme.green },
                  ]}
                  onPress={handlePurchase}
                >
                  <Text style={styles.confirmButtonText}>
                    Confirm & Buy Data
                  </Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                style={styles.cancelButton}
                onPress={() => {
                  if (!purchasing) {
                    setPinModalVisible(false);
                    setTransactionPin('');
                  }
                }}
                disabled={purchasing}
              >
                <Text style={[styles.cancelButtonText, { color: theme.muted }]}>
                  Cancel
                </Text>
              </TouchableOpacity>
            </View>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>

      {/* FULL-SCREEN PROCESSING */}
      <Modal
        visible={processingModalVisible}
        transparent={false}
        animationType="fade"
        onRequestClose={() => {}}
      >
        <View
          style={[
            styles.processingScreen,
            { backgroundColor: theme.background },
          ]}
        >
          <ActivityIndicator size="large" color={theme.green} />
          <Text style={[styles.processingTitle, { color: theme.text }]}>
            Processing purchase
          </Text>
          <Text style={[styles.processingSubtitle, { color: theme.muted }]}>
            Please wait while we complete your data purchase.
          </Text>
        </View>
      </Modal>

      {/* TRANSACTION RESULT MODAL */}
      <Modal
        visible={resultModalVisible}
        transparent
        animationType="fade"
        onRequestClose={closeResultModal}
      >
        <View style={styles.modalOverlay}>
          <View
            style={[styles.resultModal, { backgroundColor: theme.card }]}
          >
            {(() => {
              const status = getTransactionStatus();

              if (status === 'success') {
                return (
                  <>
                    <View
                      style={[
                        styles.resultIcon,
                        { backgroundColor: theme.background },
                      ]}
                    >
                      <Text
                        style={[styles.resultIconText, { color: theme.green }]}
                      >
                        ✓
                      </Text>
                    </View>
                    <Text style={[styles.resultTitle, { color: theme.text }]}>
                      Purchase Successful
                    </Text>
                    <Text
                      style={[styles.resultMessage, { color: theme.muted }]}
                    >
                      Your data purchase has been completed successfully.
                    </Text>
                  </>
                );
              }

              if (status === 'pending') {
                return (
                  <>
                    <View
                      style={[
                        styles.resultIcon,
                        {
                          backgroundColor: isDark ? '#3B3320' : '#FFF7E5',
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.resultIconText,
                          { color: isDark ? '#F2D99A' : '#B7791F' },
                        ]}
                      >
                        …
                      </Text>
                    </View>
                    <Text style={[styles.resultTitle, { color: theme.text }]}>
                      Purchase Pending
                    </Text>
                    <Text
                      style={[styles.resultMessage, { color: theme.muted }]}
                    >
                      We could not confirm this purchase yet. Please check
                      your transaction history before trying again.
                    </Text>
                  </>
                );
              }

              return (
                <>
                  <View
                    style={[
                      styles.resultIcon,
                      {
                        backgroundColor: isDark ? '#3C2222' : '#FCEEEE',
                      },
                    ]}
                  >
                    <Text
                      style={[styles.resultIconText, { color: '#D64545' }]}
                    >
                      ✕
                    </Text>
                  </View>
                  <Text style={[styles.resultTitle, { color: theme.text }]}>
                    Purchase Failed
                  </Text>
                  <Text
                    style={[styles.resultMessage, { color: theme.muted }]}
                  >
                    {transactionResult?.message ||
                      transactionResult?.error ||
                      'Your data purchase could not be completed.'}
                  </Text>
                </>
              );
            })()}

            {transactionResult && (
              <View
                style={[
                  styles.resultDetails,
                  {
                    backgroundColor: theme.background,
                    borderColor: theme.border,
                  },
                ]}
              >
                <View style={styles.resultRow}>
                  <Text style={[styles.resultLabel, { color: theme.muted }]}>
                    Network
                  </Text>
                  <Text style={[styles.resultValue, { color: theme.text }]}>
                    {transactionResult.network}
                  </Text>
                </View>

                <View style={styles.resultRow}>
                  <Text style={[styles.resultLabel, { color: theme.muted }]}>
                    Phone Number
                  </Text>
                  <Text style={[styles.resultValue, { color: theme.text }]}>
                    {transactionResult.phone}
                  </Text>
                </View>

                <View style={styles.resultRow}>
                  <Text style={[styles.resultLabel, { color: theme.muted }]}>
                    Plan
                  </Text>
                  <Text style={[styles.resultValue, { color: theme.text }]}>
                    {transactionResult.plan}
                  </Text>
                </View>

                <View style={styles.resultRow}>
                  <Text style={[styles.resultLabel, { color: theme.muted }]}>
                    Amount
                  </Text>
                  <Text style={[styles.resultValue, { color: theme.green }]}>
                    {formatAmount(Number(transactionResult.amount) || 0)}
                  </Text>
                </View>
              </View>
            )}

            <TouchableOpacity
              style={[styles.resultButton, { backgroundColor: theme.green }]}
              onPress={closeResultModal}
            >
              <Text style={styles.resultButtonText}>
                {getTransactionStatus() === 'success' ? 'Done' : 'Close'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

export default DataScreen;

// ======================================================
// STYLES
// ======================================================

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },

  flex: {
    flex: 1,
  },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 15,
  },

  backButton: {
    width: 42,
    height: 42,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },

  backText: {
    fontSize: 30,
    lineHeight: 34,
    marginTop: -3,
  },

  headerTitleContainer: {
    marginLeft: 14,
  },

  headerTitle: {
    fontSize: 21,
    fontWeight: '800',
  },

  headerSubtitle: {
    fontSize: 12,
    marginTop: 3,
  },

  scrollContent: {
    paddingHorizontal: 20,
    paddingBottom: 20,
  },

  pendingBanner: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    marginTop: 8,
  },

  pendingBannerText: {
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '600',
  },

  resetPendingButton: {
    alignSelf: 'flex-start',
    marginTop: 10,
    paddingVertical: 7,
    paddingHorizontal: 13,
    borderRadius: 9,
  },

  resetPendingText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },

  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginTop: 20,
    marginBottom: 12,
  },

  phoneInputContainer: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    borderWidth: 1,
    borderRadius: 14,
    overflow: 'hidden',
  },

  countryCode: {
    fontSize: 14,
    fontWeight: '800',
    marginRight: 10,
    minWidth: 64,
    flexShrink: 0,
  },

  phoneInput: {
    flex: 1,
    minWidth: 0,
    fontSize: 15,
    paddingVertical: 10,
    paddingHorizontal: 2,
    borderWidth: 0,
  },

  networkDropdown: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 7,
    marginLeft: 5,
    minHeight: 44,
    width: 106,
    flexShrink: 0,
    borderLeftWidth: 1,
  },

  dropdownLogo: {
    width: 28,
    height: 28,
  },

  dropdownNetworkName: {
    fontSize: 11,
    fontWeight: '700',
    marginLeft: 4,
  },

  dropdownArrow: {
    fontSize: 12,
    marginLeft: 4,
    fontWeight: '700',
  },

  searchContainer: {
    height: 48,
    borderWidth: 1,
    borderRadius: 13,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    marginTop: 22,
  },

  searchIcon: {
    fontSize: 15,
    marginRight: 9,
  },

  searchInput: {
    flex: 1,
    fontSize: 14,
  },

  clearSearch: {
    fontSize: 17,
    paddingHorizontal: 5,
  },

  categoryContainer: {
    paddingVertical: 12,
    gap: 6,
  },

  categoryButton: {
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },

  categoryText: {
    fontSize: 11,
    fontWeight: '700',
  },

  plansHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },

  planCount: {
    fontSize: 12,
    marginTop: 20,
  },

  plansContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-start',
    alignItems: 'stretch',
    gap: 5,
  },

  planCard: {
    width: '31.5%',
    flexBasis: '31.5%',
    flexGrow: 0,
    flexShrink: 0,
    minWidth: 0,
    minHeight: 112,
    borderRadius: 9,
    padding: 6,
    justifyContent: 'space-between',
  },

  planSelectArea: {
    flexGrow: 1,
    minHeight: 72,
  },

  planName: {
    fontSize: 9,
    fontWeight: '800',
    lineHeight: 11,
  },

  planAllowance: {
    fontSize: 8,
    marginTop: 2,
  },

  planValidity: {
    fontSize: 8,
    marginTop: 2,
  },

  planPrice: {
    fontSize: 10,
    fontWeight: '900',
    marginTop: 4,
  },

  selectedIndicator: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },

  checkText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '900',
  },

  planBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 5,
    gap: 4,
    flexWrap: 'wrap',
  },

  planBuyButton: {
    height: 24,
    borderRadius: 6,
    marginTop: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },

  planBuyButtonText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
  },

  planCategoryBadge: {
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: 6,
  },

  planCategoryText: {
    fontSize: 9,
    fontWeight: '700',
  },

  promoBadge: {
    borderWidth: 1,
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: 6,
  },

  promoText: {
    fontSize: 9,
    fontWeight: '800',
  },

  loadingContainer: {
    paddingVertical: 40,
    alignItems: 'center',
  },

  loadingText: {
    fontSize: 13,
    marginTop: 12,
  },

  emptyContainer: {
    borderWidth: 1,
    borderRadius: 15,
    padding: 25,
    alignItems: 'center',
  },

  emptyIcon: {
    fontSize: 35,
    marginBottom: 10,
  },

  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
  },

  emptyMessage: {
    fontSize: 12,
    textAlign: 'center',
    marginTop: 6,
  },

  retryButton: {
    paddingHorizontal: 25,
    paddingVertical: 11,
    borderRadius: 10,
    marginTop: 15,
  },

  retryButtonText: {
    color: '#FFFFFF',
    fontWeight: '700',
  },

  summaryCard: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    marginTop: 20,
  },

  summaryTitle: {
    fontSize: 16,
    fontWeight: '800',
    marginBottom: 15,
  },

  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginVertical: 7,
  },

  summaryLabel: {
    fontSize: 12,
  },

  summaryValue: {
    fontSize: 12,
    fontWeight: '600',
    maxWidth: '60%',
    textAlign: 'right',
  },

  totalLabel: {
    fontSize: 14,
    fontWeight: '800',
  },

  totalAmount: {
    fontSize: 18,
    fontWeight: '900',
  },

  continueButton: {
    height: 55,
    borderRadius: 15,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 22,
  },

  continueButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },

  continueArrow: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '700',
    marginLeft: 10,
  },

  bottomSpace: {
    height: 40,
  },

  pinFullScreenOverlay: {
    flex: 1,
  },

  pinFullScreenContainer: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingBottom: 24,
  },

  pinSummary: {
    width: '100%',
    alignItems: 'center',
    marginTop: 28,
    marginBottom: 12,
  },

  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },

  modalHandle: {
    width: 40,
    height: 5,
    borderRadius: 5,
    backgroundColor: '#E9EDE5',
    alignSelf: 'center',
    marginBottom: 20,
  },

  networkModal: {
    width: '100%',
    maxWidth: 420,
    borderRadius: 25,
    padding: 24,
  },

  networkModalTitle: {
    fontSize: 20,
    fontWeight: '800',
    textAlign: 'center',
  },

  networkModalSubtitle: {
    fontSize: 12,
    textAlign: 'center',
    marginTop: 7,
    marginBottom: 20,
  },

  networkOption: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
  },

  networkOptionLogo: {
    width: 38,
    height: 38,
  },

  networkOptionName: {
    fontSize: 15,
    fontWeight: '700',
    marginLeft: 12,
    flex: 1,
  },

  networkCheck: {
    width: 23,
    height: 23,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },

  modalCancel: {
    alignItems: 'center',
    paddingVertical: 12,
  },

  modalCancelText: {
    fontSize: 13,
    fontWeight: '600',
  },

  modalTitle: {
    fontSize: 21,
    fontWeight: '800',
    marginTop: 15,
  },

  modalSubtitle: {
    fontSize: 13,
    marginTop: 7,
    textAlign: 'center',
  },

  modalPlanName: {
    fontSize: 15,
    fontWeight: '800',
    textAlign: 'center',
  },

  modalPhone: {
    fontSize: 12,
    marginTop: 5,
  },

  modalAmount: {
    fontSize: 20,
    fontWeight: '900',
    marginTop: 10,
  },

  pinBoxesContainer: {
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
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },

  pinBoxDigit: {
    fontSize: 21,
    fontWeight: '800',
  },

  hiddenPinInput: {
    ...StyleSheet.absoluteFillObject,
    opacity: 0,
  },

  processingScreen: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 28,
  },

  processingTitle: {
    fontSize: 20,
    fontWeight: '800',
    marginTop: 22,
  },

  processingSubtitle: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 21,
    marginTop: 9,
    maxWidth: 280,
  },

  confirmButton: {
    width: '100%',
    height: 52,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 24,
  },

  confirmButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },

  cancelButton: {
    paddingVertical: 15,
  },

  cancelButtonText: {
    fontSize: 13,
    fontWeight: '600',
  },

  resultModal: {
    width: '100%',
    maxWidth: 420,
    borderRadius: 25,
    padding: 24,
    alignItems: 'center',
  },

  resultIcon: {
    width: 75,
    height: 75,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },

  resultIconText: {
    fontSize: 30,
    fontWeight: '900',
  },

  resultTitle: {
    fontSize: 21,
    fontWeight: '800',
    marginTop: 17,
  },

  resultMessage: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 20,
    marginTop: 8,
  },

  resultDetails: {
    width: '100%',
    borderWidth: 1,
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
  },

  resultValue: {
    fontSize: 12,
    fontWeight: '700',
    maxWidth: '60%',
    textAlign: 'right',
  },

  resultButton: {
    width: '100%',
    height: 52,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 20,
  },

  resultButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
});