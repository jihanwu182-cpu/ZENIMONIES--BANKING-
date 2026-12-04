
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import {
  ActivityIndicator,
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
  Alert,
} from 'react-native';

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
  colors?: Record<string, string>;
  isDark?: boolean;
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

const GREEN = '#00843D';
const DARK_GREEN = '#006B32';
const LIGHT_GREEN = '#E8F3D9';
const BLACK = '#172018';
const MUTED = '#858B83';
const BACKGROUND = '#F6F8F3';
const WHITE = '#FFFFFF';
const BORDER = '#E9EDE5';
const RED = '#D93025';

const formatNaira = (value: number) =>
  `₦${Number(value || 0).toLocaleString('en-NG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const getErrorMessage = (
  data: any,
  fallback: string
) =>
  data?.message || data?.error || fallback;

const EducationScreen: React.FC<EducationScreenProps> = ({
  token,
  onBack,
  onComplete,
  colors,
  isDark = false,
}) => {
  const theme = useMemo(() => ({
    background:
      colors?.background || (isDark ? '#101510' : BACKGROUND),
    surface:
      colors?.card || (isDark ? '#1B241C' : WHITE),
    text:
      colors?.text || (isDark ? WHITE : BLACK),
    muted:
      colors?.muted || MUTED,
    border:
      colors?.border || (isDark ? '#303A31' : BORDER),
  }), [colors, isDark]);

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

  // Automatic JAMB verification
  const [verifiedName, setVerifiedName] = useState('');
  const [verifyingJamb, setVerifyingJamb] = useState(false);
  const [jambVerified, setJambVerified] = useState(false);
  const [verificationMessage, setVerificationMessage] =
    useState('');

  // Payment PIN
  const [pinModalVisible, setPinModalVisible] = useState(false);
  const [transactionPin, setTransactionPin] = useState('');
  const [pinError, setPinError] = useState('');

  // Processing and result
  const [processingVisible, setProcessingVisible] = useState(false);
  const [resultModalVisible, setResultModalVisible] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [result, setResult] =
    useState<PaymentResult | null>(null);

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

  const validProfileId =
    /^\d{10}$/.test(profileId.trim());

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

  // ==========================================================
  // LOAD EDUCATION PLANS
  // ==========================================================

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

  // ==========================================================
  // AUTOMATIC JAMB PROFILE VERIFICATION
  // ==========================================================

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

    // Small delay prevents unnecessary requests
    // while the customer is entering the Profile ID.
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

  // ==========================================================
  // SERVICE SELECTION
  // ==========================================================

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

  // ==========================================================
  // PURCHASE VALIDATION
  // ==========================================================

  const validatePurchase = () => {
    if (!selectedPlan) {
      Alert.alert(
        'Select a plan',
        'Please select an education plan.'
      );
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

  // ==========================================================
  // PURCHASE EDUCATION
  // ==========================================================

  const handlePurchase = async () => {
    if (
      purchaseInProgressRef.current ||
      submitting
    ) {
      return;
    }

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
      const response = await fetch(
        `${API_BASE}/education`,
        {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify(requestBody),
        }
      );

      const data = await response.json();

      if (
        data?.status === 'completed' &&
        data?.success
      ) {
        setResult({
          status: 'completed',
          reference: data?.reference,
          requestId: data?.requestId,
          message:
            data?.message || 'Education payment successful.',
          purchasedCode: data?.purchasedCode || null,
          tokens: Array.isArray(data?.tokens)
            ? data.tokens
            : [],
          amount: Number(data?.amount || estimatedTotal),
          customerName:
            data?.customerName || verifiedName || null,
        });

        setProcessingVisible(false);
        setResultModalVisible(true);
        return;
      }

      if (
        data?.status === 'pending' ||
        response.status === 202
      ) {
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

  // ==========================================================
  // REQUERY PENDING TRANSACTION
  // ==========================================================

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

      if (
        data?.status === 'completed' &&
        data?.success
      ) {
        setResult((previous) => ({
          ...previous!,
          status: 'completed',
          reference:
            data?.reference || previous?.reference,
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
          reference:
            data?.reference || previous?.reference,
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
        getErrorMessage(
          data,
          'Unable to confirm the payment status.'
        )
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

  // ==========================================================
  // RESULT ACTIONS
  // ==========================================================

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

  // ==========================================================
  // MAIN SCREEN
  // ==========================================================

  return (
    <SafeAreaView
      style={[
        styles.container,
        { backgroundColor: theme.background },
      ]}
    >
      <StatusBar
        barStyle={isDark ? 'light-content' : 'dark-content'}
        backgroundColor={theme.background}
      />

      <View style={styles.header}>
        <TouchableOpacity
          onPress={onBack}
          style={[
            styles.backButton,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
            },
          ]}
        >
          <Text style={[styles.backText, { color: theme.text }]}>
            ‹
          </Text>
        </TouchableOpacity>

        <View style={styles.headerText}>
          <Text style={[styles.headerTitle, { color: theme.text }]}>
            Education
          </Text>
          <Text
            style={[
              styles.headerSubtitle,
              { color: theme.muted },
            ]}
          >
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
          <View style={styles.introIcon}>
            <Text style={styles.introIconText}>EDU</Text>
          </View>

          <View style={styles.introContent}>
            <Text style={styles.introTitle}>
              Education payments
            </Text>
            <Text style={styles.introDescription}>
              Purchase examination PINs securely with your
              ZENIMONIES wallet.
            </Text>
          </View>
        </View>

        <Text style={[styles.sectionTitle, { color: theme.text }]}>
          Select a service
        </Text>

        {SERVICES.map((service) => {
          const active =
            selectedService === service.id;

          return (
            <TouchableOpacity
              key={service.id}
              onPress={() => changeService(service.id)}
              style={[
                styles.serviceCard,
                {
                  backgroundColor: theme.surface,
                  borderColor: active ? GREEN : theme.border,
                  borderWidth: active ? 1.5 : 1,
                },
              ]}
            >
              <View
                style={[
                  styles.serviceIcon,
                  {
                    backgroundColor: active
                      ? LIGHT_GREEN
                      : theme.background,
                  },
                ]}
              >
                <Text style={styles.serviceIconText}>
                  {service.id === 'jamb' ? 'J' : 'W'}
                </Text>
              </View>

              <View style={styles.serviceDetails}>
                <Text
                  style={[
                    styles.serviceTitle,
                    { color: theme.text },
                  ]}
                >
                  {service.title}
                </Text>
                <Text
                  style={[
                    styles.serviceDescription,
                    { color: theme.muted },
                  ]}
                >
                  {service.description}
                </Text>
              </View>

              <View
                style={[
                  styles.radioOuter,
                  {
                    borderColor: active ? GREEN : theme.muted,
                  },
                ]}
              >
                {active && <View style={styles.radioInner} />}
              </View>
            </TouchableOpacity>
          );
        })}

        <View style={styles.planHeading}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>
            Select a plan
          </Text>

          <TouchableOpacity
            onPress={() => loadPlans(selectedService)}
            disabled={loadingPlans}
          >
            <Text style={styles.refreshText}>Refresh</Text>
          </TouchableOpacity>
        </View>

        {loadingPlans ? (
          <View style={styles.loadingPlans}>
            <ActivityIndicator color={GREEN} size="small" />
            <Text
              style={[
                styles.loadingText,
                { color: theme.muted },
              ]}
            >
              Loading available plans...
            </Text>
          </View>
        ) : plansError ? (
          <View
            style={[
              styles.errorCard,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
              },
            ]}
          >
            <Text style={styles.errorText}>
              {plansError}
            </Text>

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
              selectedPlan?.variation_code ===
              plan.variation_code;

            return (
              <TouchableOpacity
                key={plan.variation_code}
                onPress={() => selectPlan(plan)}
                style={[
                  styles.planCard,
                  {
                    backgroundColor: theme.surface,
                    borderColor: active ? GREEN : theme.border,
                    borderWidth: active ? 1.5 : 1,
                  },
                ]}
              >
                <View style={styles.planDetails}>
                  <Text
                    style={[
                      styles.planName,
                      { color: theme.text },
                    ]}
                  >
                    {plan.name}
                  </Text>

                  <Text style={styles.planAmount}>
                    {formatNaira(plan.amount)}
                  </Text>
                </View>

                <View
                  style={[
                    styles.radioOuter,
                    {
                      borderColor: active ? GREEN : theme.muted,
                    },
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
                <Text style={[styles.label, { color: theme.text }]}>
                  JAMB Profile ID
                </Text>

                <TextInput
                  value={profileId}
                  onChangeText={(value) => {
                    setProfileId(
                      value.replace(/\D/g, '').slice(0, 10)
                    );
                  }}
                  keyboardType="number-pad"
                  placeholder="Enter your JAMB Profile ID"
                  placeholderTextColor={theme.muted}
                  maxLength={10}
                  style={[
                    styles.input,
                    {
                      backgroundColor: theme.surface,
                      borderColor: jambVerified
                        ? GREEN
                        : theme.border,
                      color: theme.text,
                    },
                  ]}
                  autoCapitalize="none"
                  autoCorrect={false}
                />

                {verifyingJamb && (
                  <View style={styles.verificationStatus}>
                    <ActivityIndicator color={GREEN} />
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

                    {verifiedName ? (
                      <Text style={styles.verifiedName}>
                        {verifiedName}
                      </Text>
                    ) : null}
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
                <Text style={[styles.label, { color: theme.text }]}>
                  Quantity
                </Text>

                <TextInput
                  value={quantity}
                  onChangeText={(value) =>
                    setQuantity(value.replace(/[^0-9]/g, ''))
                  }
                  keyboardType="number-pad"
                  placeholder="Enter quantity"
                  placeholderTextColor={theme.muted}
                  style={[
                    styles.input,
                    {
                      backgroundColor: theme.surface,
                      borderColor: theme.border,
                      color: theme.text,
                    },
                  ]}
                />

                <Text
                  style={[
                    styles.helperText,
                    { color: theme.muted },
                  ]}
                >
                  You can purchase between 1 and 100 items.
                </Text>
              </View>
            )}

            <View style={styles.formSection}>
              <Text style={[styles.label, { color: theme.text }]}>
                Phone number
              </Text>

              <TextInput
                value={phone}
                onChangeText={(value) =>
                  setPhone(value.replace(/\D/g, '').slice(0, 11))
                }
                keyboardType="phone-pad"
                placeholder="08012345678"
                placeholderTextColor={theme.muted}
                maxLength={11}
                style={[
                  styles.input,
                  {
                    backgroundColor: theme.surface,
                    borderColor: theme.border,
                    color: theme.text,
                  },
                ]}
              />

              <Text
                style={[
                  styles.helperText,
                  { color: theme.muted },
                ]}
              >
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
                  <Text style={styles.summaryLabel}>
                    Quantity
                  </Text>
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

      {/* =====================================================
          TRANSACTION PIN MODAL
      ===================================================== */}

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

            <View style={{ width: 42 }} />
          </View>

          <KeyboardAvoidingView
            style={styles.pinContent}
            behavior={
              Platform.OS === 'ios' ? 'padding' : undefined
            }
          >
            <View style={styles.pinIcon}>
              <Text style={styles.pinIconText}>•••</Text>
            </View>

            <Text style={styles.pinTitle}>
              Enter your transaction PIN
            </Text>

            <Text style={styles.pinSubtitle}>
              Confirm your education payment securely.
            </Text>

            <TextInput
              value={transactionPin}
              onChangeText={(value) => {
                setTransactionPin(
                  value.replace(/\D/g, '').slice(0, 4)
                );
                setPinError('');
              }}
              keyboardType="number-pad"
              secureTextEntry
              maxLength={4}
              autoFocus
              placeholder="••••"
              placeholderTextColor="#AAB2A8"
              style={styles.pinInput}
            />

            {pinError ? (
              <Text style={styles.pinError}>
                {pinError}
              </Text>
            ) : null}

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
                transactionPin.length !== 4 &&
                  styles.disabledButton,
              ]}
              onPress={handlePurchase}
              disabled={
                transactionPin.length !== 4 || submitting
              }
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

      {/* =====================================================
          FULL-SCREEN PROCESSING
      ===================================================== */}

      <Modal
        visible={processingVisible}
        animationType="fade"
        presentationStyle="fullScreen"
      >
        <SafeAreaView style={styles.processingScreen}>
          <View style={styles.processingContent}>
            <ActivityIndicator size="large" color={GREEN} />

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

      {/* =====================================================
          PAYMENT RESULT
      ===================================================== */}

      <Modal
        visible={resultModalVisible}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={closeResult}
      >
        <SafeAreaView style={styles.fullScreenModal}>
          <View style={styles.modalHeader}>
            <View style={{ width: 42 }} />

            <Text style={styles.modalHeaderTitle}>
              Payment result
            </Text>

            <View style={{ width: 42 }} />
          </View>

          <ScrollView
            contentContainerStyle={styles.resultContent}
            showsVerticalScrollIndicator={false}
          >
            <View
              style={[
                styles.resultIcon,
                {
                  backgroundColor:
                    result?.status === 'completed'
                      ? LIGHT_GREEN
                      : result?.status === 'failed'
                      ? '#FCE8E6'
                      : '#FFF4D6',
                },
              ]}
            >
              <Text
                style={[
                  styles.resultIconText,
                  {
                    color:
                      result?.status === 'completed'
                        ? GREEN
                        : result?.status === 'failed'
                        ? RED
                        : '#A66A00',
                  },
                ]}
              >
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

            {result?.status === 'completed' &&
            result?.purchasedCode ? (
              <View style={styles.pinResultCard}>
                <Text style={styles.pinResultHeading}>
                  Purchased PIN
                </Text>
                <Text
                  selectable
                  style={styles.purchasedCode}
                >
                  {result.purchasedCode}
                </Text>
              </View>
            ) : null}

            {result?.status === 'completed' &&
            result?.tokens &&
            result.tokens.length > 0 ? (
              <View style={styles.pinResultCard}>
                <Text style={styles.pinResultHeading}>
                  Purchased tokens
                </Text>

                {result.tokens.map((item: any, index: number) => (
                  <Text
                    key={`token-${index}`}
                    selectable
                    style={styles.purchasedCode}
                  >
                    {typeof item === 'string'
                      ? item
                      : JSON.stringify(item)}
                  </Text>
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
                  <ActivityIndicator color={WHITE} />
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

// ============================================================
// STYLES
// ============================================================

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
  backButton: {
    width: 42,
    height: 42,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backText: {
    fontSize: 32,
    lineHeight: 35,
    marginTop: -4,
  },
  headerText: {
    marginLeft: 13,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '800',
  },
  headerSubtitle: {
    fontSize: 12,
    marginTop: 3,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  introCard: {
    backgroundColor: LIGHT_GREEN,
    borderRadius: 18,
    padding: 17,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 25,
  },
  introIcon: {
    width: 50,
    height: 50,
    borderRadius: 15,
    backgroundColor: GREEN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  introIconText: {
    color: WHITE,
    fontWeight: '900',
    fontSize: 13,
  },
  introContent: {
    flex: 1,
    marginLeft: 13,
  },
  introTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: DARK_GREEN,
  },
  introDescription: {
    fontSize: 12,
    color: '#48634B',
    lineHeight: 18,
    marginTop: 4,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    marginBottom: 12,
  },
  serviceCard: {
    borderRadius: 15,
    padding: 13,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  serviceIcon: {
    width: 43,
    height: 43,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  serviceIconText: {
    fontSize: 18,
    color: DARK_GREEN,
    fontWeight: '900',
  },
  serviceDetails: {
    flex: 1,
    marginLeft: 12,
  },
  serviceTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  serviceDescription: {
    fontSize: 11,
    color: MUTED,
    marginTop: 4,
  },
  radioOuter: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: GREEN,
  },
  planHeading: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 17,
  },
  refreshText: {
    color: GREEN,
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
  },
  errorCard: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 16,
    marginBottom: 12,
  },
  errorText: {
    color: RED,
    fontSize: 12,
    lineHeight: 18,
  },
  retryButton: {
    alignSelf: 'flex-start',
    marginTop: 12,
  },
  retryText: {
    color: GREEN,
    fontWeight: '800',
  },
  planCard: {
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
  },
  planAmount: {
    fontSize: 13,
    fontWeight: '800',
    color: GREEN,
    marginTop: 6,
  },
  formSection: {
    marginTop: 17,
  },
  label: {
    fontSize: 13,
    fontWeight: '800',
    marginBottom: 9,
  },
  input: {
    height: 52,
    borderRadius: 13,
    borderWidth: 1,
    paddingHorizontal: 15,
    fontSize: 14,
  },
  helperText: {
    fontSize: 11,
    marginTop: 7,
  },
  verificationStatus: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 14,
    padding: 14,
    backgroundColor: LIGHT_GREEN,
    borderRadius: 12,
  },
  verificationPending: {
    color: DARK_GREEN,
    fontSize: 13,
    fontWeight: '700',
    marginLeft: 10,
  },
  verificationError: {
    color: RED,
    fontSize: 12,
    marginTop: 12,
    lineHeight: 18,
  },
  verifiedCard: {
    marginTop: 12,
    padding: 13,
    borderRadius: 12,
    backgroundColor: LIGHT_GREEN,
  },
  verifiedTitle: {
    color: DARK_GREEN,
    fontWeight: '800',
    fontSize: 12,
  },
  verifiedName: {
    color: DARK_GREEN,
    fontWeight: '700',
    fontSize: 14,
    marginTop: 5,
  },
  summaryCard: {
    backgroundColor: LIGHT_GREEN,
    padding: 16,
    borderRadius: 15,
    marginTop: 22,
  },
  summaryHeading: {
    fontSize: 14,
    fontWeight: '900',
    color: DARK_GREEN,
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
    color: '#58705A',
    flex: 1,
  },
  summaryValue: {
    fontSize: 12,
    color: DARK_GREEN,
    fontWeight: '700',
    flex: 1,
    textAlign: 'right',
  },
  summaryDivider: {
    height: 1,
    backgroundColor: '#C9DDBB',
    marginVertical: 5,
  },
  totalLabel: {
    color: DARK_GREEN,
    fontSize: 13,
    fontWeight: '800',
  },
  totalAmount: {
    color: DARK_GREEN,
    fontSize: 17,
    fontWeight: '900',
  },
  continueButton: {
    height: 54,
    borderRadius: 14,
    backgroundColor: GREEN,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 20,
  },
  continueButtonText: {
    color: WHITE,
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
    backgroundColor: WHITE,
  },
  modalHeader: {
    minHeight: 58,
    paddingHorizontal: 20,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  modalBackButton: {
    width: 42,
    height: 42,
    justifyContent: 'center',
  },
  modalBackText: {
    fontSize: 32,
    color: BLACK,
    lineHeight: 35,
  },
  modalHeaderTitle: {
    color: BLACK,
    fontSize: 16,
    fontWeight: '900',
  },
  pinContent: {
    flex: 1,
    paddingHorizontal: 25,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinIcon: {
    width: 68,
    height: 68,
    borderRadius: 22,
    backgroundColor: LIGHT_GREEN,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 22,
  },
  pinIconText: {
    color: GREEN,
    fontSize: 19,
    fontWeight: '900',
  },
  pinTitle: {
    fontSize: 20,
    fontWeight: '900',
    color: BLACK,
    textAlign: 'center',
  },
  pinSubtitle: {
    color: MUTED,
    fontSize: 13,
    textAlign: 'center',
    marginTop: 8,
  },
  pinInput: {
    width: '75%',
    height: 62,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 15,
    marginTop: 28,
    textAlign: 'center',
    fontSize: 25,
    letterSpacing: 12,
    color: BLACK,
  },
  pinError: {
    color: RED,
    fontSize: 12,
    marginTop: 10,
  },
  pinAmountCard: {
    width: '100%',
    backgroundColor: LIGHT_GREEN,
    borderRadius: 15,
    padding: 17,
    marginTop: 28,
    alignItems: 'center',
  },
  pinAmountLabel: {
    color: DARK_GREEN,
    fontSize: 12,
    fontWeight: '700',
  },
  pinAmount: {
    color: DARK_GREEN,
    fontSize: 23,
    fontWeight: '900',
    marginTop: 6,
  },
  confirmButton: {
    width: '100%',
    height: 54,
    backgroundColor: GREEN,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 22,
  },
  confirmButtonText: {
    color: WHITE,
    fontWeight: '900',
    fontSize: 14,
  },
  secureNote: {
    fontSize: 11,
    color: MUTED,
    marginTop: 18,
  },
  processingScreen: {
    flex: 1,
    backgroundColor: WHITE,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 35,
  },
  processingContent: {
    alignItems: 'center',
  },
  processingTitle: {
    color: BLACK,
    fontSize: 20,
    fontWeight: '900',
    marginTop: 24,
  },
  processingSubtitle: {
    color: MUTED,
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
  resultIcon: {
    width: 82,
    height: 82,
    borderRadius: 41,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 35,
  },
  resultIconText: {
    fontSize: 43,
    fontWeight: '900',
  },
  resultTitle: {
    color: BLACK,
    fontSize: 21,
    fontWeight: '900',
    marginTop: 22,
    textAlign: 'center',
  },
  resultMessage: {
    color: MUTED,
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
    marginTop: 9,
  },
  resultAmountCard: {
    width: '100%',
    backgroundColor: LIGHT_GREEN,
    borderRadius: 15,
    padding: 17,
    alignItems: 'center',
    marginTop: 25,
  },
  resultAmountLabel: {
    color: DARK_GREEN,
    fontSize: 12,
    fontWeight: '700',
  },
  resultAmount: {
    color: DARK_GREEN,
    fontSize: 23,
    fontWeight: '900',
    marginTop: 6,
  },
  referenceCard: {
    width: '100%',
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 13,
    padding: 14,
    marginTop: 12,
  },
  referenceLabel: {
    color: MUTED,
    fontSize: 11,
  },
  referenceValue: {
    color: BLACK,
    fontSize: 13,
    fontWeight: '800',
    marginTop: 6,
  },
  pinResultCard: {
    width: '100%',
    backgroundColor: LIGHT_GREEN,
    borderRadius: 14,
    padding: 16,
    marginTop: 15,
  },
  pinResultHeading: {
    color: DARK_GREEN,
    fontSize: 13,
    fontWeight: '900',
    marginBottom: 9,
  },
  purchasedCode: {
    color: DARK_GREEN,
    fontSize: 16,
    fontWeight: '900',
    marginTop: 5,
  },
  requeryButton: {
    width: '100%',
    height: 52,
    borderRadius: 13,
    backgroundColor: GREEN,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 22,
  },
  requeryButtonText: {
    color: WHITE,
    fontSize: 13,
    fontWeight: '900',
  },
  unknownNote: {
    color: MUTED,
    fontSize: 12,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: 18,
  },
  resultDoneButton: {
    width: '100%',
    height: 53,
    borderRadius: 13,
    backgroundColor: GREEN,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 22,
  },
  resultDoneText: {
    color: WHITE,
    fontSize: 14,
    fontWeight: '900',
  },
});

export default EducationScreen;
