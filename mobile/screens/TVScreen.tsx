import React, { useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  Alert,
  SafeAreaView,
  Image,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';

export interface TVProvider {
  id: string;
  name: string;
  shortName: string;
  logo: string;
}

export interface TVPackage {
  id: string;
  name: string;
  amount: number;
  description?: string;
  provider?: string;
}

export interface TVCustomer {
  customerName: string;
  customerNumber: string;
}

export interface TVSubscribeResponse {
  success?: boolean;
  pending?: boolean;
  processing?: boolean;
  status?: string;
  httpStatus?: number;
  message?: string;
  data?: {
    status?: string;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export interface TVScreenProps {
  onValidate?: (
    provider: string,
    customerNumber: string
  ) => Promise<TVCustomer>;

  onSubscribe?: (
    provider: string,
    customerNumber: string,
    packageId: string,
    transactionPin: string
  ) => Promise<TVSubscribeResponse>;

  packages?: TVPackage[];
  loadingPackages?: boolean;
}

// ============================================================
// ZENIMONIES BRAND COLORS
// ============================================================

const GREEN = '#00843D';
const DARK_GREEN = '#006B32';
const BLACK = '#172018';
const MUTED = '#858B83';
const BACKGROUND = '#F6F8F3';
const WHITE = '#FFFFFF';
const BORDER = '#E9EDE5';
const LIGHT_GREEN = '#E8F3D9';
const SUCCESS_BACKGROUND = '#EAF5DE';
const SUCCESS_BORDER = '#D4E8BD';
const PENDING_BACKGROUND = '#F6F8F3';

// ============================================================
// TV PROVIDERS AND LOGOS
// ============================================================

const providers: TVProvider[] = [
  {
    id: 'dstv',
    name: 'DStv',
    shortName: 'DStv',
    logo: 'https://static.africa-press.net/zimbabwe/sites/14/2021/02/img-602a97355367f.jpg',
  },
  {
    id: 'gotv',
    name: 'GOtv',
    shortName: 'GOtv',
    logo: 'https://commons.wikimedia.org/wiki/Special:FilePath/GOtv_Africa_logo.png',
  },
  {
    id: 'startimes',
    name: 'StarTimes',
    shortName: 'StarTimes',
    logo: 'https://shopbeta.com.gh/cdn/shop/files/channels4_profile_19f7066d-9fe9-4f22-91e1-254539afa50b.jpg?v=1773873699&width=700',
  },
];

// ============================================================
// HELPERS
// ============================================================

const formatCurrency = (amount: number): string => {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  return `₦${safeAmount.toLocaleString('en-NG')}`;
};

const normalizeStatus = (result?: TVSubscribeResponse | null): string => {
  return String(
    result?.status ?? result?.data?.status ?? ''
  ).toLowerCase();
};

interface ExtractedError {
  message?: string;
  statusCode?: number;
  code?: string;
  hasResponse: boolean;
}

const extractErrorDetails = (error: unknown): ExtractedError => {
  if (typeof error !== 'object' || error === null) {
    return {
      message: typeof error === 'string' ? error : undefined,
      hasResponse: false,
    };
  }

  const err = error as {
    message?: unknown;
    status?: unknown;
    code?: unknown;
    response?: { status?: unknown };
  };

  const statusCode =
    typeof err.status === 'number'
      ? err.status
      : typeof err.response?.status === 'number'
      ? err.response.status
      : undefined;

  return {
    message: typeof err.message === 'string' ? err.message : undefined,
    statusCode,
    code: typeof err.code === 'string' ? err.code : undefined,
    hasResponse: Boolean(err.response),
  };
};

// ============================================================
// TV SUBSCRIPTION SCREEN
// ============================================================

export default function TVScreen({
  onValidate,
  onSubscribe,
  packages = [],
  loadingPackages = false,
}: TVScreenProps) {
  const [selectedProvider, setSelectedProvider] = useState<string>('dstv');
  const [customerNumber, setCustomerNumber] = useState('');
  const [customer, setCustomer] = useState<TVCustomer | null>(null);
  const [selectedPackage, setSelectedPackage] = useState<TVPackage | null>(
    null
  );
  const [transactionPin, setTransactionPin] = useState('');
  const [loadingValidation, setLoadingValidation] = useState(false);
  const [loadingSubscription, setLoadingSubscription] = useState(false);
  const [validated, setValidated] = useState(false);
  const [showPin, setShowPin] = useState(false);
  const [paymentProcessing, setPaymentProcessing] = useState(false);
  const [failedLogos, setFailedLogos] = useState<Record<string, boolean>>({});

  // Guards against stale validation responses & rapid double-submit
  const validationRequestIdRef = useRef(0);
  const isSubmittingRef = useRef(false);

  const selectedProviderObj = providers.find(
    p => p.id === selectedProvider
  );

  // ============================================================
  // RESET FORM
  // ============================================================

  const resetForm = () => {
    validationRequestIdRef.current += 1;
    setCustomerNumber('');
    setTransactionPin('');
    setShowPin(false);
    setCustomer(null);
    setSelectedPackage(null);
    setValidated(false);
    setPaymentProcessing(false);
  };

  const handleConfirmResetPending = () => {
    Alert.alert(
      'Reset Transaction',
      'Only start a new transaction if you have verified your previous payment status in your transaction history.',
      [
        { text: 'Stay Here', style: 'cancel' },
        { text: 'Start New', onPress: resetForm },
      ]
    );
  };

  // ============================================================
  // PROVIDER CHANGE
  // ============================================================

  const handleProviderChange = (provider: string) => {
    if (
      loadingValidation ||
      loadingSubscription ||
      paymentProcessing ||
      provider === selectedProvider
    ) {
      return;
    }

    validationRequestIdRef.current += 1;
    setSelectedProvider(provider);
    setCustomerNumber('');
    setCustomer(null);
    setSelectedPackage(null);
    setTransactionPin('');
    setShowPin(false);
    setValidated(false);
  };

  // ============================================================
  // FILTER PACKAGES
  // ============================================================

  const filteredPackages = packages.filter(item => {
    if (!item.provider) {
      return false;
    }

    return (
      item.provider.toLowerCase() === selectedProvider.toLowerCase()
    );
  });

  // ============================================================
  // CUSTOMER VALIDATION
  // ============================================================

  const handleValidateCustomer = async () => {
    if (loadingValidation || loadingSubscription || paymentProcessing) {
      return;
    }

    const sanitizedNumber = customerNumber.trim();

    if (!sanitizedNumber) {
      Alert.alert(
        'Required',
        'Please enter your Smart Card or IUC number.'
      );
      return;
    }

    if (!onValidate) {
      Alert.alert(
        'Not Connected',
        'Customer validation has not yet been connected to the backend.'
      );
      return;
    }

    const requestId = ++validationRequestIdRef.current;

    try {
      setLoadingValidation(true);
      setCustomer(null);
      setValidated(false);
      setSelectedPackage(null);
      setTransactionPin('');
      setShowPin(false);

      const result = await onValidate(selectedProvider, sanitizedNumber);

      // Ignore stale response if provider changed or form was reset
      if (requestId !== validationRequestIdRef.current) {
        return;
      }

      if (!result?.customerName) {
        throw new Error(
          'Customer verification did not return a valid customer name.'
        );
      }

      const normalizedCustomer: TVCustomer = {
        customerName: result.customerName,
        customerNumber: result.customerNumber || sanitizedNumber,
      };

      setCustomer(normalizedCustomer);
      setValidated(true);

      Alert.alert(
        'Customer Verified',
        `Customer: ${normalizedCustomer.customerName}`
      );
    } catch (error: unknown) {
      if (requestId !== validationRequestIdRef.current) {
        return;
      }

      const { message } = extractErrorDetails(error);
      setCustomer(null);
      setValidated(false);
      setSelectedPackage(null);

      Alert.alert(
        'Validation Failed',
        message ||
          'Unable to validate this customer. Please check the number and try again.'
      );
    } finally {
      if (requestId === validationRequestIdRef.current) {
        setLoadingValidation(false);
      }
    }
  };

  // ============================================================
  // PACKAGE SELECTION
  // ============================================================

  const handleSelectPackage = (item: TVPackage) => {
    if (paymentProcessing || loadingSubscription) {
      return;
    }

    setSelectedPackage(item);
    setTransactionPin('');
    setShowPin(false);
  };

  // ============================================================
  // PAYMENT CONFIRMATION
  // ============================================================

  const handleSubscribe = () => {
    if (loadingSubscription || isSubmittingRef.current) {
      return;
    }

    if (paymentProcessing) {
      Alert.alert(
        'Transaction Processing',
        'Your previous payment is still processing. Please check your transaction history before starting another payment.'
      );
      return;
    }

    if (!customer) {
      Alert.alert(
        'Customer Required',
        'Please validate your customer number first.'
      );
      return;
    }

    if (!selectedPackage) {
      Alert.alert(
        'Package Required',
        'Please select a TV package.'
      );
      return;
    }

    if (!transactionPin || transactionPin.length !== 4) {
      Alert.alert(
        'Invalid PIN',
        'Enter your 4-digit transaction PIN.'
      );
      return;
    }

    if (!onSubscribe) {
      Alert.alert(
        'Not Connected',
        'TV subscription payment has not yet been connected to the backend.'
      );
      return;
    }

    Alert.alert(
      'Confirm Subscription',
      `Provider: ${selectedProviderObj?.name ?? selectedProvider}\n\nCustomer: ${customer.customerName}\n\nCustomer Number: ${customer.customerNumber}\n\nPackage: ${selectedPackage.name}\n\nAmount: ${formatCurrency(selectedPackage.amount)}`,
      [
        {
          text: 'Cancel',
          style: 'cancel',
        },
        {
          text: 'Pay Now',
          onPress: executeSubscription,
        },
      ]
    );
  };

  // ============================================================
  // EXECUTE SUBSCRIPTION
  // ============================================================

  const executeSubscription = async () => {
    if (
      !onSubscribe ||
      !customer ||
      !selectedPackage ||
      isSubmittingRef.current ||
      paymentProcessing
    ) {
      return;
    }

    isSubmittingRef.current = true;
    setLoadingSubscription(true);

    try {
      const targetCustomerNumber =
        customer.customerNumber || customerNumber.trim();

      const result = await onSubscribe(
        selectedProvider,
        targetCustomerNumber,
        selectedPackage.id,
        transactionPin
      );

      const status = normalizeStatus(result);

      const isPending =
        result?.pending === true ||
        result?.processing === true ||
        status === 'pending' ||
        status === 'processing' ||
        result?.httpStatus === 202;

      const isCompleted =
        result?.success === true &&
        (status === 'completed' || status === 'success' || status === '') &&
        !isPending;

      setTransactionPin('');
      setShowPin(false);

      if (isPending) {
        setPaymentProcessing(true);

        Alert.alert(
          'Payment Processing',
          result?.message ||
            'Your TV subscription payment is being processed. Please do not pay again. Check your transaction history for updates.'
        );
        return;
      }

      if (isCompleted) {
        Alert.alert(
          'Subscription Successful',
          result?.message ||
            'Your TV subscription has been completed successfully.',
          [
            {
              text: 'OK',
              onPress: resetForm,
            },
          ]
        );
        return;
      }

      Alert.alert(
        'Transaction Failed',
        result?.message ||
          'Your TV subscription could not be completed. Check your transaction history before trying again.'
      );
    } catch (error: unknown) {
      const { message, statusCode, code, hasResponse } =
        extractErrorDetails(error);

      const isAmbiguous =
        statusCode === 202 ||
        code === 'ECONNABORTED' ||
        code === 'ETIMEDOUT' ||
        code === 'ECONNRESET' ||
        code === 'ERR_NETWORK' ||
        !hasResponse;

      setTransactionPin('');
      setShowPin(false);

      if (isAmbiguous) {
        setPaymentProcessing(true);

        Alert.alert(
          'Transaction Status Unknown',
          'We could not confirm the final status of your TV subscription. Please check your transaction history before attempting another payment.'
        );
        return;
      }

      Alert.alert(
        'Transaction Failed',
        message || 'Your subscription could not be completed.'
      );
    } finally {
      isSubmittingRef.current = false;
      setLoadingSubscription(false);
    }
  };

  // ============================================================
  // RENDER
  // ============================================================

  const interactionsLocked =
    loadingValidation || loadingSubscription || paymentProcessing;

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          style={styles.container}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* HEADER */}

          <View style={styles.header}>
            <View style={styles.headerTextContainer}>
              <Text style={styles.headerTitle}>TV Subscription</Text>
              <Text style={styles.headerSubtitle}>
                Renew your favourite TV channels
              </Text>
            </View>

            <View style={styles.headerIcon}>
              <Text style={styles.headerIconText}>TV</Text>
            </View>
          </View>

          {/* PROVIDERS */}

          <Text style={styles.sectionTitle}>Select Provider</Text>

          <View style={styles.providerContainer}>
            {providers.map(provider => {
              const selected = selectedProvider === provider.id;
              const logoFailed = Boolean(failedLogos[provider.id]);

              return (
                <TouchableOpacity
                  key={provider.id}
                  style={[
                    styles.providerCard,
                    selected && styles.providerCardSelected,
                    interactionsLocked &&
                      !selected &&
                      styles.providerCardDisabled,
                  ]}
                  onPress={() => handleProviderChange(provider.id)}
                  disabled={interactionsLocked}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel={`Select ${provider.name}`}
                  accessibilityState={{
                    selected,
                    disabled: interactionsLocked,
                  }}
                >
                  <View
                    style={[
                      styles.providerLogoContainer,
                      selected && styles.providerLogoContainerSelected,
                    ]}
                  >
                    {logoFailed ? (
                      <Text style={styles.providerLogoFallback}>
                        {provider.shortName}
                      </Text>
                    ) : (
                      <Image
                        source={{ uri: provider.logo }}
                        style={styles.providerLogo}
                        resizeMode="contain"
                        onError={() =>
                          setFailedLogos(prev => ({
                            ...prev,
                            [provider.id]: true,
                          }))
                        }
                      />
                    )}
                  </View>

                  <Text
                    style={[
                      styles.providerName,
                      selected && styles.providerNameSelected,
                    ]}
                  >
                    {provider.name}
                  </Text>

                  {selected && (
                    <View style={styles.selectedIndicator}>
                      <Text style={styles.selectedIndicatorText}>✓</Text>
                    </View>
                  )}
                </TouchableOpacity>
              );
            })}
          </View>

          {/* CUSTOMER DETAILS */}

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Customer Details</Text>

            <Text style={styles.label}>Smart Card / IUC Number</Text>

            <TextInput
              style={[
                styles.input,
                interactionsLocked && styles.inputDisabled,
              ]}
              placeholder="Enter Smart Card or IUC number"
              placeholderTextColor={MUTED}
              keyboardType="numeric"
              value={customerNumber}
              editable={!interactionsLocked}
              onChangeText={value => {
                const digitsOnly = value.replace(/\D/g, '');
                setCustomerNumber(digitsOnly);
                setCustomer(null);
                setValidated(false);
                setSelectedPackage(null);
                setTransactionPin('');
                setShowPin(false);
              }}
            />

            <TouchableOpacity
              style={[
                styles.validateButton,
                interactionsLocked && styles.validateButtonDisabled,
              ]}
              onPress={handleValidateCustomer}
              disabled={interactionsLocked}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Validate Customer"
              accessibilityState={{ disabled: interactionsLocked }}
            >
              {loadingValidation ? (
                <ActivityIndicator color={WHITE} />
              ) : (
                <Text style={styles.validateButtonText}>
                  Validate Customer
                </Text>
              )}
            </TouchableOpacity>
          </View>

          {/* VERIFIED CUSTOMER */}

          {validated && customer && (
            <View style={styles.customerCard}>
              <View style={styles.verifiedIcon}>
                <Text style={styles.verifiedIconText}>✓</Text>
              </View>

              <View style={styles.customerDetails}>
                <Text style={styles.customerLabel}>VERIFIED CUSTOMER</Text>
                <Text style={styles.customerName}>
                  {customer.customerName}
                </Text>
                <Text style={styles.customerNumber}>
                  {customer.customerNumber}
                </Text>
              </View>
            </View>
          )}

          {/* PACKAGES */}

          {validated && (
            <>
              <Text style={styles.sectionTitle}>Select Package</Text>

              {loadingPackages ? (
                <View style={styles.emptyCard}>
                  <ActivityIndicator color={GREEN} />
                  <Text style={styles.emptyText}>Loading packages...</Text>
                </View>
              ) : filteredPackages.length === 0 ? (
                <View style={styles.emptyCard}>
                  <View style={styles.emptyIcon}>
                    <Text style={styles.emptyIconText}>TV</Text>
                  </View>

                  <Text style={styles.emptyTitle}>
                    No Packages Available
                  </Text>

                  <Text style={styles.emptyText}>
                    No packages are currently available for this provider.
                  </Text>
                </View>
              ) : (
                filteredPackages.map(item => {
                  const selected = selectedPackage?.id === item.id;
                  const packageDisabled =
                    loadingSubscription || paymentProcessing;

                  return (
                    <TouchableOpacity
                      key={`${item.provider}-${item.id}`}
                      style={[
                        styles.packageCard,
                        selected && styles.packageCardSelected,
                        packageDisabled &&
                          !selected &&
                          styles.packageCardDisabled,
                      ]}
                      onPress={() => handleSelectPackage(item)}
                      disabled={packageDisabled}
                      activeOpacity={0.8}
                      accessibilityRole="radio"
                      accessibilityLabel={`${item.name}, ${formatCurrency(item.amount)}`}
                      accessibilityState={{
                        selected,
                        disabled: packageDisabled,
                      }}
                    >
                      <View style={styles.packageInfo}>
                        <Text style={styles.packageName}>{item.name}</Text>

                        {!!item.description && (
                          <Text style={styles.packageDescription}>
                            {item.description}
                          </Text>
                        )}

                        <Text style={styles.packageAmount}>
                          {formatCurrency(item.amount)}
                        </Text>
                      </View>

                      <View
                        style={[
                          styles.radio,
                          selected && styles.radioSelected,
                        ]}
                      >
                        {selected && <View style={styles.radioInner} />}
                      </View>
                    </TouchableOpacity>
                  );
                })
              )}
            </>
          )}

          {/* PAYMENT */}

          {selectedPackage && (
            <View style={styles.paymentCard}>
              <Text style={styles.cardTitle}>Payment Summary</Text>

              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Provider</Text>
                <Text style={styles.summaryValue}>
                  {selectedProviderObj?.name ?? selectedProvider}
                </Text>
              </View>

              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Customer</Text>
                <Text style={styles.summaryValue}>
                  {customer?.customerName}
                </Text>
              </View>

              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Package</Text>
                <Text style={styles.summaryValue}>
                  {selectedPackage.name}
                </Text>
              </View>

              <View style={styles.divider} />

              <View style={styles.totalRow}>
                <Text style={styles.totalLabel}>Total Amount</Text>
                <Text style={styles.totalAmount}>
                  {formatCurrency(selectedPackage.amount)}
                </Text>
              </View>

              {paymentProcessing && (
                <View style={styles.pendingBanner}>
                  <View style={styles.pendingNotice}>
                    <View style={styles.pendingIcon}>
                      <Text style={styles.pendingIconText}>!</Text>
                    </View>

                    <View style={styles.pendingContent}>
                      <Text style={styles.pendingNoticeText}>
                        This transaction is processing or awaiting confirmation.
                        Do not submit another payment until you check your
                        transaction history.
                      </Text>

                      <TouchableOpacity
                        style={styles.resetTransactionButton}
                        onPress={handleConfirmResetPending}
                        activeOpacity={0.8}
                        accessibilityRole="button"
                        accessibilityLabel="Start New Transaction"
                      >
                        <Text style={styles.resetTransactionButtonText}>
                          Start New Transaction
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                </View>
              )}

              {/* TRANSACTION PIN */}

              <Text style={styles.label}>Transaction PIN</Text>

              <View
                style={[
                  styles.pinContainer,
                  (loadingSubscription || paymentProcessing) &&
                    styles.pinContainerDisabled,
                ]}
              >
                <TextInput
                  style={styles.pinInput}
                  placeholder="Enter 4-digit PIN"
                  placeholderTextColor={MUTED}
                  keyboardType="numeric"
                  maxLength={4}
                  secureTextEntry={!showPin}
                  value={transactionPin}
                  editable={!loadingSubscription && !paymentProcessing}
                  onChangeText={value =>
                    setTransactionPin(value.replace(/\D/g, ''))
                  }
                />

                <TouchableOpacity
                  onPress={() => setShowPin(prev => !prev)}
                  disabled={loadingSubscription || paymentProcessing}
                  style={styles.showPinButton}
                  accessibilityRole="button"
                  accessibilityLabel={
                    showPin ? 'Hide transaction PIN' : 'Show transaction PIN'
                  }
                >
                  <Text style={styles.showPin}>
                    {showPin ? 'Hide' : 'Show'}
                  </Text>
                </TouchableOpacity>
              </View>

              {/* PAY BUTTON */}

              <TouchableOpacity
                style={[
                  styles.payButton,
                  (loadingSubscription || paymentProcessing) &&
                    styles.payButtonDisabled,
                ]}
                onPress={handleSubscribe}
                disabled={loadingSubscription || paymentProcessing}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel={`Pay ${formatCurrency(selectedPackage.amount)}`}
                accessibilityState={{
                  disabled: loadingSubscription || paymentProcessing,
                }}
              >
                {loadingSubscription ? (
                  <ActivityIndicator color={WHITE} />
                ) : (
                  <Text style={styles.payButtonText}>
                    {paymentProcessing
                      ? 'Transaction Processing'
                      : `Pay ${formatCurrency(selectedPackage.amount)}`}
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          )}

          {/* SECURITY */}

          <View style={styles.securityNotice}>
            <Text style={styles.securityIcon}>🔒</Text>
            <Text style={styles.securityText}>
              Your transaction is protected by ZENIMONIES security.
            </Text>
          </View>

          {/* BRAND FOOTER */}

          <View style={styles.footer}>
            <View style={styles.footerLogo}>
              <Text style={styles.footerLogoText}>Z</Text>
            </View>

            <Text style={styles.footerText}>ZENIMONIES</Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

// ============================================================
// STYLES
// ============================================================

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: BACKGROUND,
  },

  flex: {
    flex: 1,
  },

  container: {
    flex: 1,
    backgroundColor: BACKGROUND,
  },

  content: {
    padding: 20,
    paddingBottom: 40,
  },

  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 28,
  },

  headerTextContainer: {
    flex: 1,
  },

  headerTitle: {
    fontSize: 25,
    fontWeight: '800',
    color: BLACK,
  },

  headerSubtitle: {
    fontSize: 13,
    color: MUTED,
    marginTop: 5,
  },

  headerIcon: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: '#E8F3D9',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 15,
  },

  headerIconText: {
    color: DARK_GREEN,
    fontWeight: '800',
    fontSize: 17,
  },

  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: BLACK,
    marginBottom: 14,
    marginTop: 10,
  },

  providerContainer: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 24,
  },

  providerCard: {
    flex: 1,
    backgroundColor: WHITE,
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: BORDER,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 110,
    position: 'relative',
  },

  providerCardSelected: {
    borderColor: GREEN,
    borderWidth: 2,
    backgroundColor: LIGHT_GREEN,
  },

  providerCardDisabled: {
    opacity: 0.6,
  },

  providerLogoContainer: {
    width: '100%',
    height: 50,
    borderRadius: 12,
    backgroundColor: WHITE,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
    paddingHorizontal: 5,
    overflow: 'hidden',
  },

  providerLogoContainerSelected: {
    backgroundColor: WHITE,
  },

  providerLogo: {
    width: '100%',
    height: '100%',
  },

  providerLogoFallback: {
    color: DARK_GREEN,
    fontSize: 13,
    fontWeight: '800',
    textAlign: 'center',
  },

  providerName: {
    color: BLACK,
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },

  providerNameSelected: {
    color: DARK_GREEN,
    fontWeight: '800',
  },

  selectedIndicator: {
    position: 'absolute',
    right: 7,
    top: 7,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: GREEN,
    alignItems: 'center',
    justifyContent: 'center',
  },

  selectedIndicatorText: {
    color: WHITE,
    fontWeight: '800',
    fontSize: 12,
  },

  card: {
    backgroundColor: WHITE,
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: BORDER,
    marginBottom: 20,
  },

  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: BLACK,
    marginBottom: 18,
  },

  label: {
    fontSize: 13,
    color: BLACK,
    fontWeight: '600',
    marginBottom: 9,
    marginTop: 10,
  },

  input: {
    height: 52,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 13,
    paddingHorizontal: 15,
    fontSize: 15,
    color: BLACK,
    backgroundColor: WHITE,
  },

  inputDisabled: {
    backgroundColor: BACKGROUND,
    color: MUTED,
  },

  validateButton: {
    height: 50,
    borderRadius: 13,
    backgroundColor: GREEN,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 15,
  },

  validateButtonDisabled: {
    opacity: 0.6,
  },

  validateButtonText: {
    color: WHITE,
    fontSize: 15,
    fontWeight: '700',
  },

  customerCard: {
    backgroundColor: SUCCESS_BACKGROUND,
    borderRadius: 18,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 22,
    borderWidth: 1,
    borderColor: SUCCESS_BORDER,
  },

  verifiedIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: GREEN,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },

  verifiedIconText: {
    color: WHITE,
    fontWeight: '800',
    fontSize: 18,
  },

  customerDetails: {
    flex: 1,
  },

  customerLabel: {
    fontSize: 11,
    color: DARK_GREEN,
    marginBottom: 4,
    fontWeight: '700',
    letterSpacing: 0.5,
  },

  customerName: {
    fontSize: 15,
    color: BLACK,
    fontWeight: '800',
  },

  customerNumber: {
    fontSize: 12,
    color: MUTED,
    marginTop: 4,
  },

  packageCard: {
    backgroundColor: WHITE,
    borderRadius: 16,
    padding: 17,
    borderWidth: 1,
    borderColor: BORDER,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },

  packageCardSelected: {
    borderColor: GREEN,
    borderWidth: 2,
    backgroundColor: LIGHT_GREEN,
  },

  packageCardDisabled: {
    opacity: 0.6,
  },

  packageInfo: {
    flex: 1,
  },

  packageName: {
    fontSize: 15,
    fontWeight: '700',
    color: BLACK,
  },

  packageDescription: {
    fontSize: 12,
    color: MUTED,
    marginTop: 5,
  },

  packageAmount: {
    fontSize: 16,
    fontWeight: '800',
    color: DARK_GREEN,
    marginTop: 9,
  },

  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: BORDER,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 12,
  },

  radioSelected: {
    borderColor: GREEN,
  },

  radioInner: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: GREEN,
  },

  emptyCard: {
    backgroundColor: WHITE,
    borderRadius: 16,
    padding: 22,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: BORDER,
  },

  emptyIcon: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: '#E8F3D9',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },

  emptyIconText: {
    color: DARK_GREEN,
    fontSize: 15,
    fontWeight: '800',
  },

  emptyTitle: {
    color: BLACK,
    fontSize: 15,
    fontWeight: '700',
  },

  emptyText: {
    color: MUTED,
    fontSize: 13,
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 20,
  },

  paymentCard: {
    backgroundColor: WHITE,
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: BORDER,
    marginTop: 15,
  },

  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 13,
  },

  summaryLabel: {
    fontSize: 13,
    color: MUTED,
  },

  summaryValue: {
    fontSize: 13,
    fontWeight: '600',
    color: BLACK,
    maxWidth: '60%',
    textAlign: 'right',
  },

  divider: {
    height: 1,
    backgroundColor: BORDER,
    marginVertical: 14,
  },

  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },

  totalLabel: {
    color: BLACK,
    fontSize: 15,
    fontWeight: '700',
  },

  totalAmount: {
    color: DARK_GREEN,
    fontSize: 20,
    fontWeight: '800',
  },

  pendingBanner: {
    marginBottom: 12,
  },

  pendingNotice: {
    backgroundColor: PENDING_BACKGROUND,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: BORDER,
    flexDirection: 'row',
    alignItems: 'flex-start',
  },

  pendingIcon: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#E8F3D9',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 9,
    marginTop: 2,
  },

  pendingIconText: {
    color: DARK_GREEN,
    fontSize: 14,
    fontWeight: '800',
  },

  pendingContent: {
    flex: 1,
  },

  pendingNoticeText: {
    color: DARK_GREEN,
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '600',
  },

  resetTransactionButton: {
    alignSelf: 'flex-start',
    marginTop: 10,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: LIGHT_GREEN,
    borderWidth: 1,
    borderColor: SUCCESS_BORDER,
  },

  resetTransactionButtonText: {
    color: DARK_GREEN,
    fontSize: 12,
    fontWeight: '700',
  },

  pinContainer: {
    height: 52,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 13,
    paddingHorizontal: 15,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: WHITE,
  },

  pinContainerDisabled: {
    backgroundColor: BACKGROUND,
  },

  pinInput: {
    flex: 1,
    color: BLACK,
    fontSize: 15,
  },

  showPinButton: {
    paddingLeft: 10,
    paddingVertical: 5,
  },

  showPin: {
    color: GREEN,
    fontWeight: '700',
    fontSize: 13,
  },

  payButton: {
    height: 54,
    borderRadius: 14,
    backgroundColor: DARK_GREEN,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 20,
  },

  payButtonDisabled: {
    backgroundColor: MUTED,
  },

  payButtonText: {
    color: WHITE,
    fontSize: 16,
    fontWeight: '800',
  },

  securityNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 24,
    paddingHorizontal: 10,
  },

  securityIcon: {
    fontSize: 14,
    marginRight: 8,
  },

  securityText: {
    color: MUTED,
    fontSize: 11,
    textAlign: 'center',
    flex: 1,
  },

  footer: {
    alignItems: 'center',
    marginTop: 30,
    paddingTop: 20,
    borderTopWidth: 1,
    borderTopColor: BORDER,
  },

  footerLogo: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: GREEN,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },

  footerLogoText: {
    color: WHITE,
    fontSize: 17,
    fontWeight: '900',
  },

  footerText: {
    color: DARK_GREEN,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 2,
  },
});