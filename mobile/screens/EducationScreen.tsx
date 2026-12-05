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

import { useTheme } from '../theme/ThemeContext';

type EducationService =
  | 'waec-registration'
  | 'waec'
  | 'jamb';

interface EducationPlan {
  variation_code: string;
  name: string;
  amount: number;
  fixedPrice?: boolean | null;
}

interface EducationScreenProps {
  token: string;
  onBack?: () => void;
  onComplete?: () => void;
}

type PaymentResult = {
  status: 'completed' | 'pending' | 'failed' | 'unknown';
  reference?: string;
  requestId?: string;
  message: string;
  purchasedCode?: string | null;
  tokens?: any[];
  amount?: number;
  customerName?: string | null;
};

const API_BASE =
  'https://zenimonies-banking.onrender.com/api';

const EDUCATION_LOGOS = {
  waec: 'https://waecinternational.org/timetable/images/logo.png',
  jamb: 'https://www.nigeriaprivateschools.com/blogimages/JAMB%20LOGO.jpg',
};

const formatNaira = (value: number) =>
  `₦${Number(value || 0).toLocaleString('en-NG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const getErrorMessage = (data: any, fallback: string) =>
  data?.message || data?.error || fallback;

const SERVICES: {
  id: EducationService;
  title: string;
  description: string;
}[] = [
  {
    id: 'waec-registration',
    title: 'WAEC Registration',
    description: 'Purchase your WAEC registration PIN',
  },
  {
    id: 'waec',
    title: 'WAEC Result Checker',
    description: 'Purchase a WAEC result checking PIN',
  },
  {
    id: 'jamb',
    title: 'JAMB PIN',
    description: 'Purchase your JAMB examination PIN',
  },
];

const formatEducationCredentials = (value: any): string[] => {
  if (value === null || value === undefined || value === '') return [];

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return [];

    // Some providers return credential data as a JSON string.
    if (
      (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
      (trimmed.startsWith('[') && trimmed.endsWith(']'))
    ) {
      try {
        return formatEducationCredentials(JSON.parse(trimmed));
      } catch {
        // Continue with normal text formatting when it is not valid JSON.
      }
    }

    const formatted = trimmed
      .replace(/\s*\|\|\s*/g, '\n')
      .replace(/\s*,\s*(?=(?:serial\s*(?:no|number)|serialno|pin|token)\s*[:=])/gi, '\n')
      .replace(/\bserial\s*(?:no|number)\s*[:=]\s*/gi, 'Serial No: ')
      .replace(/\bserialno\s*[:=]\s*/gi, 'Serial No: ')
      .replace(/\bpin\s*[:=]\s*/gi, 'PIN: ')
      .replace(/\btoken\s*[:=]\s*/gi, 'Token: ')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .join('\n');

    return formatted ? [formatted] : [];
  }

  if (Array.isArray(value)) {
    return value.flatMap((item) => formatEducationCredentials(item));
  }

  if (typeof value === 'object') {
    const serial =
      value.serialNumber ??
      value.serial_number ??
      value.serial_no ??
      value.serialNo ??
      value.serialno ??
      value.SerialNo ??
      value.serial;
    const pin =
      value.pin ?? value.PIN ?? value.token ?? value.Token ?? value.code;

    if (serial !== undefined || pin !== undefined) {
      return [[
        serial !== undefined && serial !== null && String(serial).trim()
          ? `Serial No: ${String(serial).trim()}`
          : '',
        pin !== undefined && pin !== null && String(pin).trim()
          ? `PIN: ${String(pin).trim()}`
          : '',
      ].filter(Boolean).join('\n')];
    }

    return Object.entries(value)
      .filter(([, item]) => item !== null && item !== undefined && typeof item !== 'object')
      .map(([key, item]) => `${key}: ${String(item)}`);
  }

  return [String(value)];
};

const EducationScreen: React.FC<EducationScreenProps> = ({
  token,
  onBack,
  onComplete,
}) => {
  const { colors, mode } = useTheme();
  const isDark = mode === 'dark';

  const styles = useMemo(
    () => createStyles(colors, isDark),
    [colors, isDark]
  );

  const [selectedService, setSelectedService] =
    useState<EducationService>('waec-registration');

  const [plans, setPlans] = useState<EducationPlan[]>([]);
  const [selectedPlan, setSelectedPlan] =
    useState<EducationPlan | null>(null);

  const [loadingPlans, setLoadingPlans] = useState(false);
  const [plansError, setPlansError] = useState('');

  const [phone, setPhone] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [profileId, setProfileId] = useState('');

  const [verifiedName, setVerifiedName] = useState('');
  const [verifyingJamb, setVerifyingJamb] = useState(false);
  const [jambVerified, setJambVerified] = useState(false);
  const [verificationMessage, setVerificationMessage] =
    useState('');

  const [pinModalVisible, setPinModalVisible] = useState(false);
  const [transactionPin, setTransactionPin] = useState('');
  const [pinError, setPinError] = useState('');
  const pinInputRef = useRef<TextInput>(null);

  const [processingVisible, setProcessingVisible] = useState(false);
  const [resultModalVisible, setResultModalVisible] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [result, setResult] =
    useState<PaymentResult | null>(null);

  const educationCredentials = useMemo(() => {
    if (result?.status !== 'completed') return [];

    const entries = [
      ...formatEducationCredentials(result.purchasedCode),
      ...formatEducationCredentials(result.tokens),
    ];

    const seen = new Set<string>();
    return entries.filter((entry) => {
      // Compare the credential value rather than its display label.
      // For example, "Token: 0100..." and "0100..." are the same token.
      const normalized = entry
        .split('\n')
        .map((line) =>
          line
            .trim()
            .replace(/^(?:token|pin|serial\s*no\.?|serial\s*number)\s*:\s*/i, '')
        )
        .filter(Boolean)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();

      if (!normalized || seen.has(normalized)) return false;
      seen.add(normalized);
      return true;
    });
  }, [result?.status, result?.purchasedCode, result?.tokens]);

  const [requerying, setRequerying] = useState(false);

  const purchaseInProgressRef = useRef(false);
  const requeryInProgressRef = useRef(false);

  const isJamb = selectedService === 'jamb';

  const isQuantityService =
    selectedService === 'waec' ||
    selectedService === 'waec-registration';

  const selectedQuantity = Number(quantity);

  const validQuantity =
    Number.isInteger(selectedQuantity) &&
    selectedQuantity >= 1 &&
    selectedQuantity <= 100;

  const validPhone = /^0\d{10}$/.test(phone.trim());

  const validProfileId = /^\d{10}$/.test(profileId.trim());

  const estimatedTotal =
    selectedPlan && validQuantity
      ? selectedPlan.amount *
        (isQuantityService ? selectedQuantity : 1)
      : 0;

  const authHeaders = useMemo(
    () => ({
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    }),
    [token]
  );

  // LOAD EDUCATION PLANS

  const loadPlans = useCallback(
    async (service: EducationService) => {
      setLoadingPlans(true);
      setPlansError('');
      setPlans([]);
      setSelectedPlan(null);

      try {
        const response = await fetch(
          `${API_BASE}/education/plans?service=${encodeURIComponent(service)}`,
          {
            method: 'GET',
            headers: {
              Accept: 'application/json',
              Authorization: `Bearer ${token}`,
            },
          }
        );

        const data = await response.json();

        if (!response.ok || !data?.success) {
          throw new Error(
            getErrorMessage(
              data,
              'Unable to load education plans.'
            )
          );
        }

        const receivedPlans = Array.isArray(data?.plans)
          ? data.plans
              .filter(
                (plan: any) =>
                  plan?.variation_code &&
                  Number.isFinite(Number(plan?.amount)) &&
                  Number(plan.amount) > 0
              )
              .map((plan: any) => ({
                variation_code: String(plan.variation_code),
                name: String(plan.name || 'Education Plan'),
                amount: Number(plan.amount),
                fixedPrice: plan.fixedPrice ?? null,
              }))
          : [];

        setPlans(receivedPlans);

        if (receivedPlans.length === 0) {
          setPlansError(
            'No plans are currently available for this service.'
          );
        }
      } catch (error: any) {
        setPlansError(
          error?.message ||
            'Unable to load education plans. Please try again.'
        );
      } finally {
        setLoadingPlans(false);
      }
    },
    [token]
  );

  useEffect(() => {
    loadPlans(selectedService);
  }, [selectedService, loadPlans]);

  // AUTOMATIC JAMB PROFILE VERIFICATION

  useEffect(() => {
    if (
      selectedService !== 'jamb' ||
      !selectedPlan ||
      !/^\d{10}$/.test(profileId.trim())
    ) {
      setJambVerified(false);
      setVerifiedName('');
      setVerifyingJamb(false);
      setVerificationMessage('');
      return;
    }

    const controller = new AbortController();

    setJambVerified(false);
    setVerifiedName('');
    setVerificationMessage('');
    setVerifyingJamb(true);

    const timer = setTimeout(async () => {
      try {
        const response = await fetch(
          `${API_BASE}/education/jamb/verify`,
          {
            method: 'POST',
            headers: authHeaders,
            signal: controller.signal,
            body: JSON.stringify({
              profile_id: profileId.trim(),
              variation_code: selectedPlan.variation_code,
            }),
          }
        );

        const data = await response.json();

        if (controller.signal.aborted) return;

        if (
          response.ok &&
          data?.success &&
          data?.status === 'completed'
        ) {
          setJambVerified(true);
          setVerifiedName(data?.customerName || '');
          setVerificationMessage(
            'Profile verified successfully.'
          );
        } else if (
          data?.status === 'pending' ||
          response.status === 202
        ) {
          setVerificationMessage(
            data?.message ||
              'Verification is processing. Please try again shortly.'
          );
        } else {
          setVerificationMessage(
            data?.message ||
              'JAMB Profile ID could not be verified.'
          );
        }
      } catch (error: any) {
        if (error?.name !== 'AbortError') {
          setVerificationMessage(
            'Unable to verify your profile. Check your connection.'
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setVerifyingJamb(false);
        }
      }
    }, 600);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [
    selectedService,
    selectedPlan?.variation_code,
    profileId,
    authHeaders,
  ]);

  // SERVICE SELECTION

  const changeService = (service: EducationService) => {
    setSelectedService(service);
    setPhone('');
    setQuantity('1');
    setProfileId('');
    setVerifiedName('');
    setJambVerified(false);
    setVerificationMessage('');
    setPlansError('');
  };

  const selectPlan = (plan: EducationPlan) => {
    setSelectedPlan(plan);
    setJambVerified(false);
    setVerifiedName('');
    setVerificationMessage('');
  };

  // PURCHASE VALIDATION

  const validatePurchase = () => {
    if (!selectedPlan) {
      Alert.alert('Select a plan', 'Please select an education plan.');
      return false;
    }

    if (!validPhone) {
      Alert.alert(
        'Invalid phone number',
        'Enter a valid 11-digit Nigerian phone number starting with 0.'
      );
      return false;
    }

    if (isQuantityService && !validQuantity) {
      Alert.alert(
        'Invalid quantity',
        'Enter a quantity between 1 and 100.'
      );
      return false;
    }

    if (isJamb) {
      if (!validProfileId) {
        Alert.alert(
          'Profile ID required',
          'Enter your 10-digit JAMB Profile ID.'
        );
        return false;
      }

      if (verifyingJamb) {
        Alert.alert(
          'Please wait',
          'Your JAMB Profile ID is still being verified.'
        );
        return false;
      }

      if (!jambVerified) {
        Alert.alert(
          'Verification required',
          'Your JAMB Profile ID must be verified before payment.'
        );
        return false;
      }
    }

    return true;
  };

  const openPinModal = () => {
    if (!validatePurchase()) return;

    setTransactionPin('');
    setPinError('');
    setPinModalVisible(true);
  };

  // PURCHASE EDUCATION

  const handlePurchase = async () => {
    if (purchaseInProgressRef.current || submitting) return;
    if (!validatePurchase()) return;

    if (!/^\d{4}$/.test(transactionPin)) {
      setPinError('Enter your 4-digit transaction PIN.');
      return;
    }

    purchaseInProgressRef.current = true;
    setSubmitting(true);
    setPinError('');
    setPinModalVisible(false);
    setProcessingVisible(true);

    const requestBody: Record<string, any> = {
      service: selectedService,
      variation_code: selectedPlan!.variation_code,
      phone: phone.trim(),
      transaction_pin: transactionPin,
    };

    if (isQuantityService) {
      requestBody.quantity = selectedQuantity;
    }

    if (isJamb) {
      requestBody.profile_id = profileId.trim();
    }

    try {
      const response = await fetch(`${API_BASE}/education`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify(requestBody),
      });

      const data = await response.json();

      if (data?.status === 'completed' && data?.success) {
        setResult({
          status: 'completed',
          reference: data?.reference,
          requestId: data?.requestId,
          message:
            data?.message || 'Education payment successful.',
          purchasedCode: data?.purchasedCode || null,
          tokens: Array.isArray(data?.tokens) ? data.tokens : [],
          amount: Number(data?.amount || estimatedTotal),
          customerName: data?.customerName || verifiedName || null,
        });

        setProcessingVisible(false);
        setResultModalVisible(true);
        return;
      }

      if (data?.status === 'pending' || response.status === 202) {
        setResult({
          status: 'pending',
          reference: data?.reference,
          requestId: data?.requestId,
          message:
            data?.message ||
            'Your education payment is being processed.',
          amount: Number(data?.amount || estimatedTotal),
        });

        setProcessingVisible(false);
        setResultModalVisible(true);
        return;
      }

      if (data?.status === 'failed') {
        setResult({
          status: 'failed',
          reference: data?.reference,
          requestId: data?.requestId,
          message:
            data?.message ||
            'Education payment failed. Check your transaction history.',
          amount: Number(data?.amount || estimatedTotal),
        });

        setProcessingVisible(false);
        setResultModalVisible(true);
        return;
      }

      setResult({
        status: 'unknown',
        reference: data?.reference,
        requestId: data?.requestId,
        message: getErrorMessage(
          data,
          'We could not confirm the payment status. Please check your transaction history before trying again.'
        ),
        amount: Number(data?.amount || estimatedTotal),
      });

      setProcessingVisible(false);
      setResultModalVisible(true);
    } catch {
      setProcessingVisible(false);

      Alert.alert(
        'Unable to confirm payment',
        'The connection was interrupted. Please check your transaction history before attempting another payment.'
      );
    } finally {
      setTransactionPin('');
      setSubmitting(false);
      purchaseInProgressRef.current = false;
    }
  };

  // REQUERY PENDING TRANSACTION

  const handleRequery = async () => {
    if (
      !result?.requestId ||
      requeryInProgressRef.current ||
      requerying
    ) {
      return;
    }

    requeryInProgressRef.current = true;
    setRequerying(true);

    try {
      const response = await fetch(
        `${API_BASE}/education/requery`,
        {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({
            request_id: result.requestId,
          }),
        }
      );

      const data = await response.json();

      if (data?.status === 'completed' && data?.success) {
        setResult((previous) => ({
          ...previous!,
          status: 'completed',
          reference: data?.reference || previous?.reference,
          message:
            data?.message ||
            'Education payment completed successfully.',
          purchasedCode:
            data?.purchasedCode ||
            previous?.purchasedCode ||
            null,
          tokens: Array.isArray(data?.tokens)
            ? data.tokens
            : previous?.tokens || [],
        }));
        return;
      }

      if (data?.status === 'failed') {
        setResult((previous) => ({
          ...previous!,
          status: 'failed',
          reference: data?.reference || previous?.reference,
          message:
            data?.message ||
            'Education payment failed. Please check your wallet balance.',
        }));
        return;
      }

      if (data?.status === 'pending') {
        setResult((previous) => ({
          ...previous!,
          status: 'pending',
          message:
            data?.message ||
            'Your payment is still being processed.',
          purchasedCode:
            data?.purchasedCode ||
            previous?.purchasedCode ||
            null,
          tokens: Array.isArray(data?.tokens)
            ? data.tokens
            : previous?.tokens || [],
        }));
        return;
      }

      Alert.alert(
        'Status unavailable',
        getErrorMessage(data, 'Unable to confirm the payment status.')
      );
    } catch {
      Alert.alert(
        'Connection issue',
        'Unable to check the payment status. Please try again.'
      );
    } finally {
      setRequerying(false);
      requeryInProgressRef.current = false;
    }
  };

  // RESULT ACTIONS

  const closeResult = () => {
    setResultModalVisible(false);

    if (result?.status === 'completed') {
      onComplete?.();
    }
  };

  const resetForm = () => {
    setSelectedPlan(null);
    setPhone('');
    setQuantity('1');
    setProfileId('');
    setVerifiedName('');
    setJambVerified(false);
    setVerificationMessage('');
    setResult(null);
    loadPlans(selectedService);
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar
        barStyle={isDark ? 'light-content' : 'dark-content'}
        backgroundColor={colors.background}
      />

      <View style={styles.header}>
        <TouchableOpacity
          onPress={onBack}
          style={styles.backButton}
        >
          <Text style={styles.backText}>‹</Text>
        </TouchableOpacity>

        <View style={styles.headerText}>
          <Text style={styles.brandName}>ZENIMONIES</Text>
          <Text style={styles.headerTitle}>Education</Text>
          <Text style={styles.headerSubtitle}>
            Pay for education services
          </Text>
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.introCard}>
          <Text style={styles.introTitle}>Education payments</Text>
          <Text style={styles.introDescription}>
            Purchase examination PINs securely with your
            ZENIMONIES wallet.
          </Text>
        </View>

        <Text style={styles.sectionTitle}>Select a service</Text>

        {SERVICES.map((service) => {
          const active = selectedService === service.id;

          return (
            <TouchableOpacity
              key={service.id}
              onPress={() => changeService(service.id)}
              style={[
                styles.serviceCard,
                active && styles.activeCard,
              ]}
            >
              <Image
               source={{
              uri: service.id === 'jamb'
               ? EDUCATION_LOGOS.jamb
               : EDUCATION_LOGOS.waec,
            }}
                 style={styles.serviceLogo}
                resizeMode="contain"
              />
             
              <View style={styles.serviceDetails}>
                <Text style={styles.serviceTitle}>
                  {service.title}
                </Text>
                <Text style={styles.serviceDescription}>
                  {service.description}
                </Text>
              </View>

              <View
                style={[
                  styles.radioOuter,
                  active && styles.radioOuterActive,
                ]}
              >
                {active && <View style={styles.radioInner} />}
              </View>
            </TouchableOpacity>
          );
        })}

        <View style={styles.planHeading}>
          <Text style={styles.sectionTitle}>Select a plan</Text>

          <TouchableOpacity
            onPress={() => loadPlans(selectedService)}
            disabled={loadingPlans}
          >
            <Text style={styles.refreshText}>Refresh</Text>
          </TouchableOpacity>
        </View>

        {loadingPlans ? (
          <View style={styles.loadingPlans}>
            <ActivityIndicator
              color={colors.primary}
              size="small"
            />
            <Text style={styles.loadingText}>
              Loading available plans...
            </Text>
          </View>
        ) : plansError ? (
          <View style={styles.errorCard}>
            <Text style={styles.errorText}>{plansError}</Text>

            <TouchableOpacity
              style={styles.retryButton}
              onPress={() => loadPlans(selectedService)}
            >
              <Text style={styles.retryText}>Try again</Text>
            </TouchableOpacity>
          </View>
        ) : (
          plans.map((plan) => {
            const active =
              selectedPlan?.variation_code === plan.variation_code;

            return (
              <TouchableOpacity
                key={plan.variation_code}
                onPress={() => selectPlan(plan)}
                style={[
                  styles.planCard,
                  active && styles.activeCard,
                ]}
              >
                <View style={styles.planDetails}>
                  <Text style={styles.planName}>{plan.name}</Text>
                  <Text style={styles.planAmount}>
                    {formatNaira(plan.amount)}
                  </Text>
                </View>

                <View
                  style={[
                    styles.radioOuter,
                    active && styles.radioOuterActive,
                  ]}
                >
                  {active && <View style={styles.radioInner} />}
                </View>
              </TouchableOpacity>
            );
          })
        )}

        {selectedPlan && (
          <>
            {isJamb && (
              <View style={styles.formSection}>
                <Text style={styles.label}>JAMB Profile ID</Text>

                <TextInput
                  value={profileId}
                  onChangeText={(value) => {
                    setProfileId(
                      value.replace(/\D/g, '').slice(0, 10)
                    );
                  }}
                  keyboardType="number-pad"
                  placeholder="Enter your JAMB Profile ID"
                  placeholderTextColor={colors.textMuted}
                  maxLength={10}
                  style={[
                    styles.input,
                    jambVerified && styles.verifiedInput,
                  ]}
                  autoCapitalize="none"
                  autoCorrect={false}
                />

                {verifyingJamb && (
                  <View style={styles.verificationStatus}>
                    <ActivityIndicator color={colors.primary} />
                    <Text style={styles.verificationPending}>
                      Verifying JAMB Profile ID...
                    </Text>
                  </View>
                )}

                {jambVerified && (
                  <View style={styles.verifiedCard}>
                    <Text style={styles.verifiedTitle}>
                      ✓ Profile verified
                    </Text>

                    {!!verifiedName && (
                      <Text style={styles.verifiedName}>
                        {verifiedName}
                      </Text>
                    )}
                  </View>
                )}

                {!!verificationMessage &&
                  !jambVerified &&
                  !verifyingJamb && (
                    <Text style={styles.verificationError}>
                      {verificationMessage}
                    </Text>
                  )}
              </View>
            )}

            {isQuantityService && (
              <View style={styles.formSection}>
                <Text style={styles.label}>Quantity</Text>

                <TextInput
                  value={quantity}
                  onChangeText={(value) =>
                    setQuantity(value.replace(/[^0-9]/g, ''))
                  }
                  keyboardType="number-pad"
                  placeholder="Enter quantity"
                  placeholderTextColor={colors.textMuted}
                  style={styles.input}
                />

                <Text style={styles.helperText}>
                  You can purchase between 1 and 100 items.
                </Text>
              </View>
            )}

            <View style={styles.formSection}>
              <Text style={styles.label}>Phone number</Text>

              <TextInput
                value={phone}
                onChangeText={(value) =>
                  setPhone(value.replace(/\D/g, '').slice(0, 11))
                }
                keyboardType="phone-pad"
                placeholder="08012345678"
                placeholderTextColor={colors.textMuted}
                maxLength={11}
                style={styles.input}
              />

              <Text style={styles.helperText}>
                Enter your Nigerian phone number.
              </Text>
            </View>

            <View style={styles.summaryCard}>
              <Text style={styles.summaryHeading}>
                Payment summary
              </Text>

              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Service</Text>
                <Text style={styles.summaryValue}>
                  {
                    SERVICES.find(
                      (item) => item.id === selectedService
                    )?.title
                  }
                </Text>
              </View>

              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>
                  Selected plan
                </Text>
                <Text style={styles.summaryValue}>
                  {selectedPlan.name}
                </Text>
              </View>

              {isQuantityService && (
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>Quantity</Text>
                  <Text style={styles.summaryValue}>
                    {validQuantity ? selectedQuantity : '—'}
                  </Text>
                </View>
              )}

              <View style={styles.summaryDivider} />

              <View style={styles.summaryRow}>
                <Text style={styles.totalLabel}>
                  Estimated total
                </Text>
                <Text style={styles.totalAmount}>
                  {formatNaira(estimatedTotal)}
                </Text>
              </View>
            </View>

            <TouchableOpacity
              style={[
                styles.continueButton,
                (
                  !validPhone ||
                  !selectedPlan ||
                  (isQuantityService && !validQuantity) ||
                  (isJamb && (!jambVerified || verifyingJamb))
                ) && styles.disabledButton,
              ]}
              onPress={openPinModal}
              disabled={
                !validPhone ||
                !selectedPlan ||
                (isQuantityService && !validQuantity) ||
                (isJamb && (!jambVerified || verifyingJamb))
              }
            >
              <Text style={styles.continueButtonText}>
                Continue to payment
              </Text>
            </TouchableOpacity>
          </>
        )}

        <View style={styles.bottomSpace} />
      </ScrollView>

      {/* TRANSACTION PIN */}

      <Modal
        visible={pinModalVisible}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={() => setPinModalVisible(false)}
      >
        <SafeAreaView style={styles.fullScreenModal}>
          <View style={styles.modalHeader}>
            <TouchableOpacity
              onPress={() => setPinModalVisible(false)}
              style={styles.modalBackButton}
            >
              <Text style={styles.modalBackText}>‹</Text>
            </TouchableOpacity>

            <Text style={styles.modalHeaderTitle}>
              Transaction PIN
            </Text>

            <View style={styles.headerSpacer} />
          </View>

          <KeyboardAvoidingView
            style={styles.pinContent}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <Text style={styles.pinBrand}>ZENIMONIES</Text>

            <Text style={styles.pinTitle}>
              Enter your transaction PIN
            </Text>

            <Text style={styles.pinSubtitle}>
              Confirm your education payment securely.
            </Text>

            <TouchableOpacity
              activeOpacity={1}
              style={styles.pinBoxesContainer}
              onPress={() => pinInputRef.current?.focus()}
              accessibilityRole="button"
              accessibilityLabel="Enter your four-digit transaction PIN"
            >
              {Array.from({ length: 4 }).map((_, index) => (
                <View
                  key={`pin-box-${index}`}
                  style={[
                    styles.pinBox,
                    index === transactionPin.length && styles.pinBoxActive,
                  ]}
                >
                  <Text style={styles.pinDot}>
                    {transactionPin.length > index ? '•' : ''}
                  </Text>
                </View>
              ))}
              <TextInput
                ref={pinInputRef}
                value={transactionPin}
                onChangeText={(value) => {
                  setTransactionPin(value.replace(/\D/g, '').slice(0, 4));
                  setPinError('');
                }}
                keyboardType="number-pad"
                secureTextEntry
                maxLength={4}
                autoFocus
                caretHidden
                contextMenuHidden
                accessible={false}
                style={styles.hiddenPinInput}
              />
            </TouchableOpacity>

            {!!pinError && (
              <Text style={styles.pinError}>{pinError}</Text>
            )}

            <View style={styles.pinAmountCard}>
              <Text style={styles.pinAmountLabel}>
                Amount to pay
              </Text>
              <Text style={styles.pinAmount}>
                {formatNaira(estimatedTotal)}
              </Text>
            </View>

            <TouchableOpacity
              style={[
                styles.confirmButton,
                transactionPin.length !== 4 && styles.disabledButton,
              ]}
              onPress={handlePurchase}
              disabled={transactionPin.length !== 4 || submitting}
            >
              <Text style={styles.confirmButtonText}>
                Confirm payment
              </Text>
            </TouchableOpacity>

            <Text style={styles.secureNote}>
              Your transaction PIN is protected.
            </Text>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>

      {/* FULL-SCREEN PROCESSING */}

      <Modal
        visible={processingVisible}
        animationType="fade"
        presentationStyle="fullScreen"
      >
        <SafeAreaView style={styles.processingScreen}>
          <View style={styles.processingContent}>
            <ActivityIndicator
              size="large"
              color={colors.primary}
            />

            <Text style={styles.processingBrand}>
              ZENIMONIES
            </Text>

            <Text style={styles.processingTitle}>
              Processing payment
            </Text>

            <Text style={styles.processingSubtitle}>
              Please wait while we process your education payment.
              Do not close the app.
            </Text>
          </View>
        </SafeAreaView>
      </Modal>

      {/* PAYMENT RESULT */}

      <Modal
        visible={resultModalVisible}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={closeResult}
      >
        <SafeAreaView style={styles.fullScreenModal}>
          <View style={styles.modalHeader}>
            <View style={styles.headerSpacer} />

            <Text style={styles.modalHeaderTitle}>
              Payment result
            </Text>

            <View style={styles.headerSpacer} />
          </View>

          <ScrollView
            contentContainerStyle={styles.resultContent}
            showsVerticalScrollIndicator={false}
          >
            <Text style={styles.resultBrand}>ZENIMONIES</Text>

            <View style={styles.resultIndicator}>
              <Text style={styles.resultIconText}>
                {result?.status === 'completed'
                  ? '✓'
                  : result?.status === 'failed'
                  ? '×'
                  : '…'}
              </Text>
            </View>

            <Text style={styles.resultTitle}>
              {result?.status === 'completed'
                ? 'Payment successful'
                : result?.status === 'failed'
                ? 'Payment failed'
                : result?.status === 'unknown'
                ? 'Payment status unavailable'
                : 'Payment processing'}
            </Text>

            <Text style={styles.resultMessage}>
              {result?.message}
            </Text>

            {result?.amount ? (
              <View style={styles.resultAmountCard}>
                <Text style={styles.resultAmountLabel}>
                  Amount
                </Text>
                <Text style={styles.resultAmount}>
                  {formatNaira(result.amount)}
                </Text>
              </View>
            ) : null}

            {result?.reference ? (
              <View style={styles.referenceCard}>
                <Text style={styles.referenceLabel}>
                  Transaction reference
                </Text>
                <Text
                  selectable
                  style={styles.referenceValue}
                >
                  {result.reference}
                </Text>
              </View>
            ) : null}

            {result?.customerName ? (
              <View style={styles.referenceCard}>
                <Text style={styles.referenceLabel}>
                  Customer name
                </Text>
                <Text style={styles.referenceValue}>
                  {result.customerName}
                </Text>
              </View>
            ) : null}

            {educationCredentials.length > 0 ? (
              <View style={styles.pinResultCard}>
                <Text style={styles.pinResultHeading}>
                  Purchased PIN
                </Text>

                {educationCredentials.map((entry, index) => (
                  <View
                    key={`education-credential-${index}`}
                    style={[
                      styles.credentialItem,
                      index > 0 && styles.credentialDivider,
                    ]}
                  >
                    <Text selectable style={styles.purchasedCode}>
                      {entry}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}

            {result?.status === 'pending' &&
            result?.requestId ? (
              <TouchableOpacity
                style={[
                  styles.requeryButton,
                  requerying && styles.disabledButton,
                ]}
                onPress={handleRequery}
                disabled={requerying}
              >
                {requerying ? (
                  <ActivityIndicator color={colors.white} />
                ) : (
                  <Text style={styles.requeryButtonText}>
                    Check payment status
                  </Text>
                )}
              </TouchableOpacity>
            ) : null}

            {result?.status === 'unknown' ? (
              <Text style={styles.unknownNote}>
                Please check your transaction history before
                attempting another payment.
              </Text>
            ) : null}

            <TouchableOpacity
              style={styles.resultDoneButton}
              onPress={() => {
                if (result?.status === 'completed') {
                  closeResult();
                } else if (result?.status === 'failed') {
                  setResultModalVisible(false);
                  resetForm();
                } else {
                  setResultModalVisible(false);
                }
              }}
            >
              <Text style={styles.resultDoneText}>
                {result?.status === 'completed'
                  ? 'Done'
                  : result?.status === 'failed'
                  ? 'Close'
                  : 'Back'}
              </Text>
            </TouchableOpacity>
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
};

// THEME-AWARE STYLES

const createStyles = (colors: any, isDark: boolean) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },

    header: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 20,
      paddingVertical: 14,
      backgroundColor: colors.background,
    },

    backButton: {
      width: 42,
      height: 42,
      borderRadius: 13,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },

    backText: {
      fontSize: 32,
      lineHeight: 35,
      marginTop: -4,
      color: colors.text,
    },

    headerText: {
      marginLeft: 13,
    },

    brandName: {
      color: colors.primary,
      fontSize: 11,
      fontWeight: '900',
      letterSpacing: 2,
      marginBottom: 3,
    },

    headerTitle: {
      fontSize: 20,
      fontWeight: '800',
      color: colors.text,
    },

    headerSubtitle: {
      fontSize: 12,
      marginTop: 3,
      color: colors.textSecondary,
    },

    scrollContent: {
      paddingHorizontal: 20,
      paddingTop: 8,
    },

    introCard: {
      backgroundColor: colors.surface,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: colors.border,
      padding: 18,
      marginBottom: 25,
    },

    introTitle: {
      fontSize: 16,
      fontWeight: '900',
      color: colors.text,
    },

    introDescription: {
      fontSize: 12,
      color: colors.textSecondary,
      lineHeight: 19,
      marginTop: 7,
    },

    sectionTitle: {
      fontSize: 15,
      fontWeight: '800',
      color: colors.text,
      marginBottom: 12,
    },

    serviceCard: {
      backgroundColor: colors.surface,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 14,
      padding: 16,
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: 10,
    },

    activeCard: {
      borderColor: colors.primary,
      borderWidth: 1.5,
    },

    serviceDetails: {
      flex: 1,
    },

    serviceTitle: {
      fontSize: 14,
      fontWeight: '800',
      color: colors.text,
    },

    serviceDescription: {
      fontSize: 11,
      color: colors.textSecondary,
      marginTop: 5,
    },

    radioOuter: {
      width: 20,
      height: 20,
      borderRadius: 10,
      borderWidth: 1.7,
      borderColor: colors.textMuted,
      alignItems: 'center',
      justifyContent: 'center',
    },

    radioOuterActive: {
      borderColor: colors.primary,
    },

    radioInner: {
      width: 10,
      height: 10,
      borderRadius: 5,
      backgroundColor: colors.primary,
    },

    planHeading: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginTop: 17,
    },

    refreshText: {
      color: colors.primary,
      fontSize: 12,
      fontWeight: '800',
      marginBottom: 12,
    },

    loadingPlans: {
      padding: 25,
      alignItems: 'center',
      justifyContent: 'center',
    },

    loadingText: {
      fontSize: 12,
      marginTop: 10,
      color: colors.textSecondary,
    },

    errorCard: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 14,
      padding: 16,
      marginBottom: 12,
    },

    errorText: {
      color: colors.textSecondary,
      fontSize: 12,
      lineHeight: 18,
    },

    retryButton: {
      alignSelf: 'flex-start',
      marginTop: 12,
    },

    retryText: {
      color: colors.primary,
      fontWeight: '800',
    },

    planCard: {
      backgroundColor: colors.surface,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 14,
      padding: 15,
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: 10,
    },

    planDetails: {
      flex: 1,
    },

    planName: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.text,
    },

    planAmount: {
      fontSize: 13,
      fontWeight: '800',
      color: colors.primary,
      marginTop: 6,
    },

    formSection: {
      marginTop: 17,
    },

    label: {
      fontSize: 13,
      fontWeight: '800',
      color: colors.text,
      marginBottom: 9,
    },

    input: {
      height: 52,
      borderRadius: 13,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      paddingHorizontal: 15,
      fontSize: 14,
      color: colors.text,
    },

    verifiedInput: {
      borderColor: colors.primary,
    },

    helperText: {
      fontSize: 11,
      color: colors.textSecondary,
      marginTop: 7,
    },

    verificationStatus: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: 14,
      padding: 14,
      backgroundColor: colors.surfaceSecondary,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
    },

    verificationPending: {
      color: colors.text,
      fontSize: 13,
      fontWeight: '700',
      marginLeft: 10,
    },

    verificationError: {
      color: colors.textSecondary,
      fontSize: 12,
      marginTop: 12,
      lineHeight: 18,
    },

    verifiedCard: {
      marginTop: 12,
      padding: 13,
      borderRadius: 12,
      backgroundColor: colors.surfaceSecondary,
      borderWidth: 1,
      borderColor: colors.primary,
    },

    verifiedTitle: {
      color: colors.primary,
      fontWeight: '800',
      fontSize: 12,
    },

    verifiedName: {
      color: colors.text,
      fontWeight: '700',
      fontSize: 14,
      marginTop: 5,
    },

    summaryCard: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      padding: 16,
      borderRadius: 15,
      marginTop: 22,
    },

    summaryHeading: {
      fontSize: 14,
      fontWeight: '900',
      color: colors.text,
      marginBottom: 14,
    },

    summaryRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      marginBottom: 11,
    },

    summaryLabel: {
      fontSize: 12,
      color: colors.textSecondary,
      flex: 1,
    },

    summaryValue: {
      fontSize: 12,
      color: colors.text,
      fontWeight: '700',
      flex: 1,
      textAlign: 'right',
    },

    summaryDivider: {
      height: 1,
      backgroundColor: colors.border,
      marginVertical: 5,
    },

    totalLabel: {
      color: colors.text,
      fontSize: 13,
      fontWeight: '800',
    },

    totalAmount: {
      color: colors.primary,
      fontSize: 17,
      fontWeight: '900',
    },

    continueButton: {
      height: 54,
      borderRadius: 14,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 20,
    },

    continueButtonText: {
      color: colors.white,
      fontSize: 14,
      fontWeight: '900',
    },

    disabledButton: {
      opacity: 0.45,
    },

    bottomSpace: {
      height: 35,
    },

    fullScreenModal: {
      flex: 1,
      backgroundColor: colors.background,
    },

    modalHeader: {
      minHeight: 58,
      paddingHorizontal: 20,
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
      backgroundColor: colors.background,
    },

    modalBackButton: {
      width: 42,
      height: 42,
      justifyContent: 'center',
    },

    modalBackText: {
      fontSize: 32,
      color: colors.text,
      lineHeight: 35,
    },

    modalHeaderTitle: {
      color: colors.text,
      fontSize: 16,
      fontWeight: '900',
    },

    headerSpacer: {
      width: 42,
    },

    pinContent: {
      flex: 1,
      backgroundColor: colors.background,
      paddingHorizontal: 25,
      alignItems: 'center',
      justifyContent: 'center',
    },

    pinBrand: {
      color: colors.primary,
      fontSize: 12,
      fontWeight: '900',
      letterSpacing: 2,
      marginBottom: 25,
    },

    pinTitle: {
      fontSize: 20,
      fontWeight: '900',
      color: colors.text,
      textAlign: 'center',
    },

    pinSubtitle: {
      color: colors.textSecondary,
      fontSize: 13,
      textAlign: 'center',
      marginTop: 8,
    },

    pinBoxesContainer: {
      width: '78%',
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginTop: 28,
      position: 'relative',
    },

    pinBox: {
      width: 58,
      height: 62,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
    },

    pinBoxActive: {
      borderColor: colors.primary,
      borderWidth: 2,
    },

    pinDot: {
      color: colors.text,
      fontSize: 30,
      lineHeight: 36,
      fontWeight: '800',
    },

    hiddenPinInput: {
      position: 'absolute',
      width: 1,
      height: 1,
      opacity: 0,
      left: 0,
      bottom: 0,
    },

    pinError: {
      color: colors.error,
      fontSize: 12,
      marginTop: 10,
    },

    pinAmountCard: {
      width: '100%',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 15,
      padding: 17,
      marginTop: 28,
      alignItems: 'center',
    },

    pinAmountLabel: {
      color: colors.textSecondary,
      fontSize: 12,
      fontWeight: '700',
    },

    pinAmount: {
      color: colors.primary,
      fontSize: 23,
      fontWeight: '900',
      marginTop: 6,
    },

    confirmButton: {
      width: '100%',
      height: 54,
      backgroundColor: colors.primary,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 22,
    },

    confirmButtonText: {
      color: colors.white,
      fontWeight: '900',
      fontSize: 14,
    },

    secureNote: {
      fontSize: 11,
      color: colors.textSecondary,
      marginTop: 18,
    },

    processingScreen: {
      flex: 1,
      backgroundColor: colors.background,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: 35,
    },

    processingContent: {
      alignItems: 'center',
    },

    processingBrand: {
      color: colors.primary,
      fontSize: 12,
      fontWeight: '900',
      letterSpacing: 2,
      marginTop: 25,
    },

    processingTitle: {
      color: colors.text,
      fontSize: 20,
      fontWeight: '900',
      marginTop: 15,
    },

    processingSubtitle: {
      color: colors.textSecondary,
      fontSize: 13,
      lineHeight: 21,
      textAlign: 'center',
      marginTop: 10,
    },

    resultContent: {
      padding: 25,
      alignItems: 'center',
      paddingBottom: 45,
    },

    resultBrand: {
      color: colors.primary,
      fontSize: 12,
      fontWeight: '900',
      letterSpacing: 2,
      marginTop: 25,
    },

    resultIndicator: {
      width: 76,
      height: 76,
      borderRadius: 38,
      borderWidth: 2,
      borderColor: colors.primary,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 28,
    },

    resultIconText: {
      color: colors.primary,
      fontSize: 40,
      fontWeight: '900',
    },

    resultTitle: {
      color: colors.text,
      fontSize: 21,
      fontWeight: '900',
      marginTop: 22,
      textAlign: 'center',
    },

    resultMessage: {
      color: colors.textSecondary,
      fontSize: 13,
      lineHeight: 20,
      textAlign: 'center',
      marginTop: 9,
    },

    resultAmountCard: {
      width: '100%',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 15,
      padding: 17,
      alignItems: 'center',
      marginTop: 25,
    },

    resultAmountLabel: {
      color: colors.textSecondary,
      fontSize: 12,
      fontWeight: '700',
    },

    resultAmount: {
      color: colors.primary,
      fontSize: 23,
      fontWeight: '900',
      marginTop: 6,
    },

    referenceCard: {
      width: '100%',
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      borderRadius: 13,
      padding: 14,
      marginTop: 12,
    },

    referenceLabel: {
      color: colors.textSecondary,
      fontSize: 11,
    },

    referenceValue: {
      color: colors.text,
      fontSize: 13,
      fontWeight: '800',
      marginTop: 6,
    },

    pinResultCard: {
      width: '100%',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.primary,
      borderRadius: 14,
      padding: 16,
      marginTop: 15,
    },

    pinResultHeading: {
      color: colors.primary,
      fontSize: 13,
      fontWeight: '900',
      marginBottom: 9,
    },

    credentialItem: {
      paddingVertical: 8,
    },

    credentialDivider: {
      borderTopWidth: 1,
      borderTopColor: colors.border,
      marginTop: 5,
    },

    purchasedCode: {
      color: colors.text,
      fontSize: 16,
      fontWeight: '900',
      marginTop: 5,
    },

    requeryButton: {
      width: '100%',
      height: 52,
      borderRadius: 13,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 22,
    },

    requeryButtonText: {
      color: colors.white,
      fontSize: 13,
      fontWeight: '900',
    },

    unknownNote: {
      color: colors.textSecondary,
      fontSize: 12,
      lineHeight: 19,
      textAlign: 'center',
      marginTop: 18,
    },

    serviceLogo: {
     width: 54,
     height: 54,
     marginRight: 14,
     borderRadius: 8,
     backgroundColor: '#FFFFFF',
   },

    resultDoneButton: {
      width: '100%',
      height: 53,
      borderRadius: 13,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 22,
    },

    resultDoneText: {
      color: colors.white,
      fontSize: 14,
      fontWeight: '900',
    },
  });

export default EducationScreen;
