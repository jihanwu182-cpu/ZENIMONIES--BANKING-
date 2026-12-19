Here is the complete, updated `App.tsx` fixing both **the TV plans issue** and **all the Lock Screen failures**.

### What Was Making the Lock Screen Fail
1. **`useEffect` Re-Run Loop on `passcodeConfigured`:** `tryBiometric` depended on `passcodeConfigured`, which caused the AppState `useEffect` to tear down and immediately re-run `checkAndLock()` every time `loadLockMethods` updated `passcodeConfigured`.
2. **Locking on `AppState === 'inactive'`:** On iOS, the Face ID / Touch ID prompt itself triggers `'inactive'` → `'active'`, creating an infinite biometric/lock race. App lock now only locks on `'background'`.
3. **`identifier` Missing When Session Expires:** If `/auth/me` returned `401` after session expiry, `identifier` stayed empty (`''`), making **Login** fail with *"Your registered login details could not be loaded"* and trapping the user with no way to sign out. `App.tsx` now persists the last login identifier in secure storage (`zenimonies_last_identifier`), allows manual phone/email entry if needed, and adds a **Sign Out / Switch Account** escape button.
4. **Biometric Prompt Not Triggering on Cold Start + No Retry Button:** When `biometricEnabled` was `true`, cold-launching the app set `locked = true` without triggering `tryBiometric()`, and there was no button to retry biometrics after cancelling.
5. **`TOKEN_EXPIRED` Not Handled in `unlockWithPasscode`:** `unlockWithPasscode` only checked `data?.code === 'SESSION_EXPIRED'`, missing `TOKEN_EXPIRED` / `TOKEN_INVALID` (which now trigger `/passcode/unlock` to renew the session).
6. **Missing `KeyboardAvoidingView` / `ScrollView` on Lock Modal:** Keyboard could cover the passcode/password input and buttons on smaller screens.

### TV Plans Fix Also Included
- Added `provider` to `TVPackage` and `setTVPlans(...)` inside `loadTVPlans`.
- Switched `loadTVPlans` to `Promise.allSettled` so one failing provider doesn't clear the others.
- Changed `subscription_type` in `handleTVSubscribe` to `'change'` when subscribing with a selected `variation_code` package.

---

### Complete Updated `App.tsx`

```tsx
import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';

import {
  ActivityIndicator,
  Alert,
  AppState,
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

import * as LocalAuthentication from 'expo-local-authentication';
import { getBiometricAppLockEnabled } from './services/biometricPreference';

import {
  getAuthToken,
  setAuthToken,
  deleteAuthToken,
} from './services/authTokenStorage';

import colors from './theme/colors';

import LoginScreen from './screens/LoginScreen';
import RegisterScreen from './screens/RegisterScreen';
import Dashboard from './screens/Dashboard';
import NotificationsScreen from './screens/NotificationsScreen';
import TransactionHistoryScreen from './screens/TransactionHistoryScreen';
import TransactionDetailsScreen from './screens/TransactionDetailsScreen';
import ProfileScreen from './screens/ProfileScreen';
import SettingsScreen from './screens/SettingsScreen';
import AirtimeScreen from './screens/AirtimeScreen';
import DataScreen from './screens/DataScreen';
import AddMoneyScreen from './screens/AddMoneyScreen';
import ElectricityScreen from './screens/ElectricityScreen';
import InternetScreen from './screens/InternetScreen';
import TVScreen from './screens/TVScreen';
import BillsScreen from './screens/BillsScreen';
import OtherBillsScreen from './screens/OtherBillsScreen';
import EducationScreen from './screens/EducationScreen';
import InsuranceScreen from './screens/InsuranceScreen';
import InternalTransferScreen from './screens/InternalTransferScreen';
import TransferReviewScreen from './screens/TransferReviewScreen';
import TransferSuccessScreen from './screens/TransferSuccessScreen';
import TransferPinScreen from './screens/TransferPinScreen';
import ToBankScreen from './screens/ToBankScreen';
import ExternalBankTransferReviewScreen from './screens/ExternalBankTransferReviewScreen';
import ExternalBankTransferPinScreen from './screens/ExternalBankTransferPinScreen';
import ExternalBankTransferSuccessScreen from './screens/ExternalBankTransferSuccessScreen';
import KYCScreen from './screens/KYCScreen';
import HelpCenterScreen from './screens/HelpCenterScreen';

import {
  registerPushNotifications,
  unregisterPushNotifications,
} from './services/pushNotificationService';

// ======================================================
// ZENIMONIES — MOBILE APPLICATION
// File: mobile/App.tsx
// ======================================================

const API_BASE = 'https://zenimonies-banking.onrender.com/api';

const AUTH_URL = `${API_BASE}/auth`;
const PROFILE_URL = `${API_BASE}/profile`;
const ACCOUNT_URL = `${API_BASE}/account`;
const TRANSACTIONS_URL = `${API_BASE}/account/transactions`;

const AUTH_TOKEN_KEY = 'zenimonies_auth_token';
const LAST_IDENTIFIER_KEY = 'zenimonies_last_identifier';

type Screen =
  | 'welcome'
  | 'login'
  | 'register'
  | 'home'
  | 'kyc'
  | 'help'
  | 'add-money'
  | 'profile'
  | 'settings'
  | 'history'
  | 'notifications'
  | 'transaction-details'
  | 'airtime'
  | 'data'
  | 'bills'
  | 'electricity'
  | 'internet'
  | 'other-bills'
  | 'education'
  | 'insurance'
  | 'tv'
  | 'internal-transfer'
  | 'to-bank'
  | 'external-bank-review'
  | 'external-bank-pin'
  | 'external-transfer-processing'
  | 'external-transfer-success'
  | 'transfer-review'
  | 'transfer-pin'
  | 'transfer-processing'
  | 'transfer-success';

type Account = {
  id?: string;
  account_number?: string | null;
  account_type?: string;
  currency?: string;
  balance?: number | string;
  status?: string;
  kyc_status?: string;
  kyc_tier?: number | string;
};

type AuthUser = {
  id?: string;
  full_name?: string;
  first_name?: string;
  surname?: string;
  name?: string;
  email?: string;
  phone?: string;
  role?: string;
  status?: string;
  date_of_birth?: string;
  gender?: string;
  address?: string;
  city?: string;
  state?: string;
  country?: string;
  bvn_verified?: boolean;
  verification_level?: number | string;
  verification_status?: string;
  kyc_level?: number | string;
  kyc_tier?: number | string;
  kyc_status?: string;
  profile_photo?: string | null;
};

type AuthSession = {
  success: boolean;
  token: string;
  user?: AuthUser;
  account?: Account;
  accounts?: Account[];
};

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

type AccountResponse = {
  success: boolean;
  account?: Account;
  message?: string;
};

type TransactionsResponse = {
  success: boolean;
  transactions?: any[];
  message?: string;
};

type ProfileResponse = {
  success: boolean;
  user?: AuthUser;
};

type ElectricityCustomer = {
  customerName: string;
  meterNumber: string;
  address?: string;
  minimumPurchaseAmount?: number | null;
};

type ElectricityResult = {
  success?: boolean;
  status?: string;
  message?: string;
  reference?: string;
  provider_reference?: string;
  electricity_token?: string;
  token?: string;
  units?: string | number;
  customer_name?: string;
  customer_address?: string;
  meter_number?: string;
  meter_type?: string;
  provider?: string;
  [key: string]: any;
};

type TVPackage = {
  id: string;
  name: string;
  amount: number;
  description?: string;
  provider: string;
};

type TVCustomer = {
  customerName: string;
  customerNumber: string;
};

type TVPlanRecord = {
  provider: string;
  variation_code: string;
  name: string;
  amount: number;
  description?: string;
};

// ======================================================
// CURRENCY FORMATTER
// ======================================================

const formatNaira = (
  value: number | string | undefined
): string | undefined => {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }

  const amount = Number(value);

  if (!Number.isFinite(amount)) {
    return undefined;
  }

  return amount.toLocaleString('en-NG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
};

// ======================================================
// TRANSACTION TITLE
// ======================================================

const getTransactionTitle = (transaction: any): string => {
  const type = String(transaction.type || '').toLowerCase();

  if (type.includes('internal_transfer_received')) {
    return 'Money received';
  }
  if (type.includes('transfer')) {
    return 'Bank transfer';
  }
  if (type.includes('airtime')) {
    return 'Airtime purchase';
  }
  if (type.includes('data')) {
    return 'Data purchase';
  }
  if (type.includes('electricity')) {
    return 'Electricity payment';
  }
  if (type.includes('tv') || type.includes('cable')) {
    return 'TV subscription';
  }
  if (type.includes('bill')) {
    return 'Bill payment';
  }
  if (type.includes('deposit')) {
    return 'Money deposited';
  }
  if (type.includes('withdraw')) {
    return 'Withdrawal';
  }

  return transaction.description || 'Account transaction';
};

// ======================================================
// TRANSACTION NORMALIZER
// ======================================================

const normalizeTransaction = (item: any): Transaction => {
  const rawType = String(item.type || '').toLowerCase();

  const isCredit =
    rawType.includes('received') ||
    rawType.includes('credit') ||
    rawType.includes('incoming') ||
    rawType.includes('refund') ||
    rawType.includes('deposit');

  const numericAmount = Number(item.amount || 0);
  const amount = Number.isFinite(numericAmount)
    ? Math.abs(numericAmount)
    : 0;

  const dateValue = item.created_at ? new Date(item.created_at) : null;

  const date =
    dateValue && !Number.isNaN(dateValue.getTime())
      ? dateValue.toLocaleString('en-NG', {
          dateStyle: 'medium',
          timeStyle: 'short',
        })
      : 'Date unavailable';

  return {
    id: String(
      item.id || item.reference || `${item.type}-${item.created_at}`
    ),
    title: getTransactionTitle(item),
    description:
      item.description ||
      item.recipient_name ||
      item.provider ||
      item.reference ||
      '',
    amount: `₦${amount.toLocaleString('en-NG', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`,
    type: isCredit ? 'credit' : 'debit',
    date,
    status: String(item.status || 'Unknown'),
    reference: item.reference ? String(item.reference) : undefined,
    currency: item.currency ? String(item.currency) : 'NGN',
    transactionType: rawType ? rawType.replace(/_/g, ' ') : undefined,
    fee:
      Number(item.transaction_fee || item.fee || 0) > 0
        ? `₦${Number(
            item.transaction_fee || item.fee
          ).toLocaleString('en-NG', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })}`
        : undefined,
    totalDebit:
      Number(item.total_debit || 0) > 0
        ? `₦${Number(item.total_debit).toLocaleString('en-NG', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })}`
        : undefined,
    recipientName: item.recipient_name
      ? String(item.recipient_name)
      : undefined,
    recipientAccount: item.recipient_account
      ? String(item.recipient_account)
      : undefined,
    recipientBank: item.recipient_bank
      ? String(item.recipient_bank)
      : undefined,
    senderName: item.sender_name ? String(item.sender_name) : undefined,
    senderAccount: item.sender_account
      ? String(item.sender_account)
      : undefined,
    provider: item.provider ? String(item.provider) : undefined,
    phone: item.phone ? String(item.phone) : undefined,
    customerNumber: item.customer_number
      ? String(item.customer_number)
      : undefined,
    electricityToken:
      item.electricity_token || item.token
        ? String(item.electricity_token || item.token)
        : undefined,
  };
};

// ======================================================
// JSON RESPONSE HANDLER
// ======================================================

async function readJson(response: Response): Promise<any> {
  try {
    return await response.json();
  } catch {
    throw new Error('The server returned an invalid response.');
  }
}

// ======================================================
// API ERROR HANDLER
// ======================================================

const getApiErrorMessage = (data: any, fallback: string): string => {
  return data?.message || data?.error || data?.details || fallback;
};

// ======================================================
// MAIN APPLICATION
// ======================================================

function AppContent({
  onSessionCleared,
  replacementAuthSession,
  onUserIdentifierChange,
  forceLogoutNonce,
}: {
  onSessionCleared: () => void;
  replacementAuthSession: AuthSession | null;
  onUserIdentifierChange: (identifier: string) => void;
  forceLogoutNonce: number;
}) {
  const [screen, setScreen] = useState<Screen>('welcome');

  useEffect(() => {
    if (screen !== 'external-transfer-processing') return;

    const timer = setTimeout(() => {
      setScreen('external-transfer-success');
    }, 2500);

    return () => clearTimeout(timer);
  }, [screen]);

  const [profileReturnScreen, setProfileReturnScreen] = useState<
    'home' | 'settings'
  >('home');

  const [session, setSession] = useState<AuthSession | null>(null);

  useEffect(() => {
    const identifier =
      session?.user?.phone || session?.user?.email || '';
    onUserIdentifierChange(identifier);
  }, [
    session?.user?.phone,
    session?.user?.email,
    onUserIdentifierChange,
  ]);

  const [checkingSession, setCheckingSession] = useState(true);
  const [account, setAccount] = useState<Account | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [selectedTransaction, setSelectedTransaction] =
    useState<Transaction | null>(null);

  // ====================================================
  // INTERNAL TRANSFER DRAFT
  // ====================================================

  const [transferDraft, setTransferDraft] = useState<{
    recipient: {
      name: string;
      phone: string;
    };
    amount: number;
    narration: string;
  } | null>(null);

  const [transferReceipt, setTransferReceipt] = useState<{
    amount: number;
    reference: string;
    transactionDate: string;
    initiatedAt: string;
    processedAt: string;
    receivedAt: string;
  } | null>(null);

  const [externalBankTransferDraft, setExternalBankTransferDraft] =
    useState<{
      bankCode: string;
      bankName: string;
      accountNumber: string;
      accountName: string;
      amount: number;
      narration: string;
    } | null>(null);

  const [dashboardLoading, setDashboardLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const refreshLock = useRef(false);
  const electricityRequeryLock = useRef(false);
  const lastForceLogoutNonce = useRef(forceLogoutNonce);

  // ====================================================
  // PROFILE PHOTO
  // ====================================================

  const [profilePhotoUri, setProfilePhotoUri] = useState<string | null>(
    null
  );

  const handleProfilePhotoChange = useCallback((uri: string) => {
    setProfilePhotoUri(uri);
  }, []);

  // ====================================================
  // TV PLANS
  // ====================================================

  const [tvPlans, setTVPlans] = useState<TVPackage[]>([]);
  const [tvPlanRecords, setTVPlanRecords] = useState<TVPlanRecord[]>(
    []
  );
  const [loadingTVPlans, setLoadingTVPlans] = useState(false);

  // ====================================================
  // PUSH NOTIFICATION OFFER
  // ====================================================

  const offerPushNotifications = useCallback((token: string) => {
    Alert.alert(
      'Stay updated',
      'Would you like ZENIMONIES to send important account and service announcements to this device?',
      [
        {
          text: 'Not now',
          style: 'cancel',
        },
        {
          text: 'Enable notifications',
          onPress: () => {
            registerPushNotifications(token)
              .then((result) => {
                if (!result.success && !result.permissionDenied) {
                  Alert.alert(
                    'Notifications',
                    'We could not enable notifications right now. Please try again later.'
                  );
                }
              })
              .catch(() => {
                Alert.alert(
                  'Notifications',
                  'We could not enable notifications right now. Please try again later.'
                );
              });
          },
        },
      ]
    );
  }, []);

  // ====================================================
  // CLEAR SESSION
  // ====================================================

  const clearSession = useCallback(() => {
    setSession(null);
    onSessionCleared();
    setAccount(null);
    setTransactions([]);
    setSelectedTransaction(null);
    setProfilePhotoUri(null);
    setTVPlans([]);
    setTVPlanRecords([]);
    setRefreshing(false);
    setDashboardLoading(false);
    refreshLock.current = false;
    setScreen('welcome');

    void (async () => {
      try {
        await deleteAuthToken(AUTH_TOKEN_KEY);
      } catch (error) {
        console.error('Auth token deletion failed:', error);

        try {
          await setAuthToken(AUTH_TOKEN_KEY, '');
        } catch (fallbackError) {
          console.error(
            'Auth token invalidation failed:',
            fallbackError
          );
        }
      }
    })();
  }, [onSessionCleared]);

  useEffect(() => {
    if (forceLogoutNonce !== lastForceLogoutNonce.current) {
      lastForceLogoutNonce.current = forceLogoutNonce;
      clearSession();
    }
  }, [forceLogoutNonce, clearSession]);

  // ====================================================
  // AUTHENTICATED GET REQUEST
  // ====================================================

  const authenticatedFetch = useCallback(
    async (url: string, token: string): Promise<Response> => {
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });

      if (response.status === 401) {
        const data = await readJson(response);

        if (
          data.code === 'TOKEN_EXPIRED' ||
          data.code === 'TOKEN_INVALID' ||
          data.code === 'AUTH_REQUIRED' ||
          data.code === 'SESSION_EXPIRED'
        ) {
          throw new Error('SESSION_EXPIRED');
        }

        throw new Error(data.message || 'Authentication failed.');
      }

      return response;
    },
    []
  );

  // ====================================================
  // AUTHENTICATED POST REQUEST
  // ====================================================

  const authenticatedPost = useCallback(
    async (
      url: string,
      token: string,
      body: Record<string, any>
    ) => {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
      });

      const data = await readJson(response);

      if (!response.ok) {
        const error: any = new Error(
          getApiErrorMessage(
            data,
            'The request could not be completed.'
          )
        );

        error.status = response.status;
        error.code = data?.code;
        error.data = data;

        throw error;
      }

      return {
        data,
        status: response.status,
      };
    },
    []
  );

  // ====================================================
  // LOAD ACCOUNT AND TRANSACTIONS
  // ====================================================

  const loadDashboardData = useCallback(
    async (token: string, showLoader = true): Promise<boolean> => {
      if (showLoader) {
        setDashboardLoading(true);
      }

      try {
        const [accountResponse, transactionResponse] =
          await Promise.all([
            authenticatedFetch(ACCOUNT_URL, token),
            authenticatedFetch(TRANSACTIONS_URL, token),
          ]);

        const accountData: AccountResponse =
          await readJson(accountResponse);

        const transactionData: TransactionsResponse =
          await readJson(transactionResponse);

        if (!accountResponse.ok || accountData.success !== true) {
          throw new Error(
            accountData.message || 'Unable to retrieve your account.'
          );
        }

        if (
          !transactionResponse.ok ||
          transactionData.success !== true
        ) {
          throw new Error(
            transactionData.message ||
              'Unable to retrieve your transactions.'
          );
        }

        if (!accountData.account) {
          throw new Error('Your account details are unavailable.');
        }

        setAccount(accountData.account);

        const rows = Array.isArray(transactionData.transactions)
          ? transactionData.transactions
          : [];

        setTransactions(rows.map(normalizeTransaction));

        return true;
      } catch (error: any) {
        if (error.message === 'SESSION_EXPIRED') {
          Alert.alert(
            'Session expired',
            'Please sign in again to protect your account.',
            [
              {
                text: 'Sign in',
                onPress: clearSession,
              },
            ]
          );

          return false;
        }

        throw error;
      } finally {
        setDashboardLoading(false);
      }
    },
    [authenticatedFetch, clearSession]
  );

  // ====================================================
  // LOAD CUSTOMER PROFILE
  // ====================================================

  const loadProfile = useCallback(
    async (token: string): Promise<AuthUser | undefined> => {
      try {
        const response = await authenticatedFetch(PROFILE_URL, token);
        const data: ProfileResponse = await readJson(response);

        if (response.ok && data.success && data.user) {
          setProfilePhotoUri(data.user.profile_photo || null);
          return data.user;
        }
      } catch (error) {
        console.warn('Profile loading failed:', error);
      }

      return undefined;
    },
    [authenticatedFetch]
  );

  // Apply a newly issued token from passcode/password unlock
  // without resetting the customer's current screen or drafts.
  useEffect(() => {
    if (!replacementAuthSession?.token) return;
    setSession((previous) =>
      previous
        ? {
            ...previous,
            ...replacementAuthSession,
            user: {
              ...(previous.user || {}),
              ...(replacementAuthSession.user || {}),
            },
          }
        : replacementAuthSession
    );
    void loadProfile(replacementAuthSession.token).then(
      (profileUser) => {
        if (!profileUser) return;
        setSession((previous) =>
          previous &&
          previous.token === replacementAuthSession.token
            ? {
                ...previous,
                user: { ...(previous.user || {}), ...profileUser },
              }
            : previous
        );
      }
    );
  }, [replacementAuthSession, loadProfile]);

  // ====================================================
  // LOAD TV PLANS
  // ====================================================

  const loadTVPlans = useCallback(
    async (token: string) => {
      setLoadingTVPlans(true);

      try {
        const providers = ['DSTV', 'GOTV', 'STARTIMES'];

        const settled = await Promise.allSettled(
          providers.map(async (provider) => {
            const response = await authenticatedFetch(
              `${API_BASE}/tv/plans?provider=${encodeURIComponent(
                provider
              )}`,
              token
            );

            const data = await readJson(response);

            if (!response.ok || data.success !== true) {
              throw new Error(
                data.message || `Unable to load ${provider} plans.`
              );
            }

            return {
              provider,
              plans: Array.isArray(data.plans) ? data.plans : [],
            };
          })
        );

        const records: TVPlanRecord[] = [];
        const errors: string[] = [];

        settled.forEach((result) => {
          if (result.status === 'rejected') {
            errors.push(
              result.reason?.message ||
                'Unable to load provider plans.'
            );
            return;
          }

          const { provider, plans } = result.value;

          plans.forEach((plan: any) => {
            const variationCode =
              plan.variation_code || plan.variationCode || plan.id;

            const name =
              plan.name || plan.description || variationCode;

            const amount = Number(plan.amount || plan.price || 0);

            if (variationCode && Number.isFinite(amount) && amount > 0) {
              records.push({
                provider,
                variation_code: String(variationCode),
                name: String(name),
                amount,
                description: plan.description
                  ? String(plan.description)
                  : undefined,
              });
            }
          });
        });

        setTVPlanRecords(records);

        setTVPlans(
          records.map((plan) => ({
            id: plan.variation_code,
            name: plan.name,
            amount: plan.amount,
            description: plan.description,
            provider: plan.provider,
          }))
        );

        if (records.length === 0 && errors.length > 0) {
          Alert.alert('TV Plans', errors[0]);
        }
      } catch (error: any) {
        console.error('TV plans loading error:', error);

        setTVPlans([]);
        setTVPlanRecords([]);

        Alert.alert(
          'TV Plans',
          error?.message ||
            'Unable to load TV subscription plans. Please try again.'
        );
      } finally {
        setLoadingTVPlans(false);
      }
    },
    [authenticatedFetch]
  );

  // ====================================================
  // ELECTRICITY METER VERIFICATION
  // ====================================================

  const handleElectricityValidate = useCallback(
    async (
      provider: string,
      meterNumber: string,
      meterType: 'prepaid' | 'postpaid'
    ): Promise<ElectricityCustomer> => {
      if (!session?.token) {
        throw new Error(
          'Your session has expired. Please sign in again.'
        );
      }

      const result = await authenticatedPost(
        `${API_BASE}/bills/electricity/verify`,
        session.token,
        {
          provider,
          meter_number: meterNumber,
          meter_type: meterType,
        }
      );

      const data = result.data;
      const customerData = data.data || data.customer || {};

      const customerName =
        customerData.customer_name ||
        customerData.customerName ||
        customerData.name ||
        data.customer_name ||
        data.customerName ||
        data.name;

      if (
        data.success !== true ||
        typeof customerName !== 'string' ||
        !customerName.trim()
      ) {
        throw new Error(
          data.message ||
            'The electricity provider could not verify this meter. Please check the meter details and try again.'
        );
      }

      const rawMinimumAmount =
        customerData.minimum_purchase_amount ??
        customerData.minimumPurchaseAmount ??
        data.minimum_purchase_amount ??
        data.minimumPurchaseAmount ??
        null;

      const parsedMinimumAmount =
        rawMinimumAmount === null ||
        rawMinimumAmount === undefined ||
        rawMinimumAmount === ''
          ? null
          : Number(rawMinimumAmount);

      const minimumPurchaseAmount =
        parsedMinimumAmount !== null &&
        Number.isFinite(parsedMinimumAmount) &&
        parsedMinimumAmount > 0
          ? parsedMinimumAmount
          : null;

      return {
        customerName: customerName.trim(),
        meterNumber:
          customerData.meter_number ||
          customerData.meterNumber ||
          data.meter_number ||
          meterNumber,
        address:
          customerData.address ||
          customerData.customer_address ||
          data.address ||
          data.customer_address ||
          undefined,
        minimumPurchaseAmount,
      };
    },
    [session?.token, authenticatedPost]
  );

  // ====================================================
  // ELECTRICITY PAYMENT
  // ====================================================

  const handleElectricityPay = useCallback(
    async (
      provider: string,
      meterNumber: string,
      meterType: 'prepaid' | 'postpaid',
      amount: number,
      transactionPin: string
    ): Promise<ElectricityResult> => {
      if (!session?.token) {
        throw new Error(
          'Your session has expired. Please sign in again.'
        );
      }

      const result = await authenticatedPost(
        `${API_BASE}/bills/electricity/pay`,
        session.token,
        {
          provider,
          meter_number: meterNumber,
          meter_type: meterType,
          amount,
          transaction_pin: transactionPin,
        }
      );

      const data = result.data;

      if (result.status === 202) {
        return {
          ...data,
          status: data.status || 'processing',
          success: false,
        };
      }

      return {
        ...data,
        status: data.status || 'completed',
        success: data.success === true,
      };
    },
    [session?.token, authenticatedPost]
  );

  // ====================================================
  // ELECTRICITY PAYMENT REQUERY
  // ====================================================

  const handleElectricityRequery = useCallback(
    async (reference: string): Promise<ElectricityResult> => {
      if (!session?.token) {
        throw new Error(
          'Your session has expired. Please sign in again.'
        );
      }

      if (!reference?.trim()) {
        throw new Error(
          'Electricity transaction reference is missing.'
        );
      }

      const result = await authenticatedPost(
        `${API_BASE}/bills/electricity/requery/${encodeURIComponent(
          reference
        )}`,
        session.token,
        {}
      );

      const data = result.data || {};
      const status = String(data.status || '').toLowerCase();

      const token =
        data.electricity_token ||
        data.token ||
        data.purchased_code ||
        null;

      const tokenRecoveryStopped =
        data.token_recovery_stopped === true;

      const paymentCompleted = [
        'completed',
        'success',
        'successful',
      ].includes(status);

      const confirmedSuccess =
        paymentCompleted && Boolean(token) && !tokenRecoveryStopped;

      return {
        ...data,
        status: confirmedSuccess
          ? 'completed'
          : status || 'processing',
        success: confirmedSuccess,
        electricity_token: token,
        token_recovery_stopped: tokenRecoveryStopped,
      };
    },
    [session?.token, authenticatedPost]
  );

  // ====================================================
  // AUTOMATIC RECONCILIATION OF PENDING ELECTRICITY
  // ====================================================

  const reconcilePendingElectricityTransactions = useCallback(
    async (token: string): Promise<void> => {
      if (!token || electricityRequeryLock.current) {
        return;
      }

      electricityRequeryLock.current = true;
      let hasFinalUpdate = false;

      try {
        const response = await authenticatedFetch(
          TRANSACTIONS_URL,
          token
        );

        const data: TransactionsResponse = await readJson(response);

        if (!response.ok || data.success !== true) {
          throw new Error(
            data.message || 'Unable to check electricity transactions.'
          );
        }

        const rows = Array.isArray(data.transactions)
          ? data.transactions
          : [];

        const checkedReferences = new Set<string>();

        const pendingStatuses = new Set([
          'pending',
          'processing',
          'under_review',
          'initiated',
          'queued',
        ]);

        const finalStatuses = new Set([
          'completed',
          'success',
          'successful',
          'failed',
          'refunded',
          'reversed',
        ]);

        for (const item of rows) {
          const rawType = String(item?.type || '').toLowerCase();
          const title = String(item?.title || '').toLowerCase();
          const description = String(
            item?.description || ''
          ).toLowerCase();
          const category = String(
            item?.category ||
              item?.bill_category ||
              item?.service_type ||
              item?.product ||
              ''
          ).toLowerCase();

          const isElectricity =
            rawType.includes('electricity') ||
            title.includes('electricity') ||
            description.includes('electricity') ||
            category.includes('electricity');

          if (!isElectricity) continue;

          const reference = String(item?.reference || '').trim();
          if (!reference || checkedReferences.has(reference)) {
            continue;
          }

          const status = String(item?.status || '')
            .toLowerCase()
            .replace(/[\s-]+/g, '_');

          let providerResponse =
            item?.bill_provider_response ??
            item?.provider_response ??
            {};

          if (typeof providerResponse === 'string') {
            try {
              providerResponse = JSON.parse(providerResponse);
            } catch {
              providerResponse = {};
            }
          }

          const tokenRecoveryStopped =
            item?.token_recovery_stopped === true ||
            providerResponse?.token_recovery?.stopped === true;

          if (tokenRecoveryStopped) continue;

          const meterType = String(
            item?.meter_type || item?.bill_meter_type || ''
          )
            .toLowerCase()
            .trim();

          const savedToken = String(
            item?.electricity_token ||
              item?.bill_electricity_token ||
              item?.token ||
              ''
          ).trim();

          const isCompletedPrepaidMissingToken =
            status === 'completed' &&
            meterType === 'prepaid' &&
            !savedToken;

          const shouldRequery =
            pendingStatuses.has(status) ||
            isCompletedPrepaidMissingToken;

          if (!shouldRequery) continue;

          checkedReferences.add(reference);

          try {
            const result = await authenticatedPost(
              `${API_BASE}/bills/electricity/requery/${encodeURIComponent(
                reference
              )}`,
              token,
              {}
            );

            const resultData = result.data || {};
            const returnedStatus = String(
              resultData.status ||
                resultData.transaction?.status ||
                resultData.data?.status ||
                ''
            )
              .toLowerCase()
              .replace(/[\s-]+/g, '_');

            if (
              result.status !== 202 &&
              finalStatuses.has(returnedStatus)
            ) {
              hasFinalUpdate = true;
            }

            if (
              resultData.token_recovery_stopped === true ||
              String(resultData.provider_code || '') === '019'
            ) {
              console.log(
                '[ELECTRICITY TOKEN RECOVERY STOPPED]',
                reference
              );
            }
          } catch (error: any) {
            console.warn(
              `Electricity requery failed for ${reference}:`,
              error?.message || error
            );

            if (error?.code === 'TOKEN_EXPIRED') {
              throw error;
            }
          }
        }

        if (hasFinalUpdate) {
          await loadDashboardData(token, false);
        }
      } catch (error: any) {
        if (error?.message === 'SESSION_EXPIRED') {
          throw error;
        }

        console.warn(
          'Automatic electricity reconciliation failed:',
          error?.message || error
        );
      } finally {
        electricityRequeryLock.current = false;
      }
    },
    [authenticatedFetch, authenticatedPost, loadDashboardData]
  );

  // ====================================================
  // TV CUSTOMER VERIFICATION
  // ====================================================

  const handleTVValidate = useCallback(
    async (
      provider: string,
      customerNumber: string
    ): Promise<TVCustomer> => {
      if (!session?.token) {
        throw new Error(
          'Your session has expired. Please sign in again.'
        );
      }

      const normalizedProvider = provider.toUpperCase();

      const result = await authenticatedPost(
        `${API_BASE}/tv/verify`,
        session.token,
        {
          provider: normalizedProvider,
          billersCode: customerNumber,
        }
      );

      const data = result.data;
      const customerData = data.customer || data.data || {};

      return {
        customerName:
          customerData.name ||
          customerData.customer_name ||
          customerData.customerName ||
          data.customer_name ||
          'Verified Customer',
        customerNumber:
          data.billersCode ||
          customerData.billersCode ||
          customerNumber,
      };
    },
    [session?.token, authenticatedPost]
  );

  // ====================================================
  // TV SUBSCRIPTION
  // ====================================================

  const handleTVSubscribe = useCallback(
    async (
      provider: string,
      customerNumber: string,
      packageId: string,
      transactionPin: string
    ) => {
      if (!session?.token) {
        throw new Error(
          'Your session has expired. Please sign in again.'
        );
      }

      const normalizedProvider = provider.toUpperCase();

      const selectedPlan = tvPlanRecords.find(
        (plan) =>
          plan.variation_code === packageId &&
          plan.provider === normalizedProvider
      );

      if (!selectedPlan) {
        throw new Error(
          'The selected TV package is unavailable for this provider. Please select a valid package.'
        );
      }

      const phone = session.user?.phone;

      if (!phone) {
        throw new Error(
          'Your registered phone number is missing from your account. Please update your profile before purchasing a TV subscription.'
        );
      }

      const result = await authenticatedPost(
        `${API_BASE}/tv`,
        session.token,
        {
          provider: normalizedProvider,
          billersCode: customerNumber,
          variation_code: selectedPlan.variation_code,
          phone,
          subscription_type: 'change',
          transaction_pin: transactionPin,
        }
      );

      const data = result.data;

      if (result.status === 202) {
        return {
          ...data,
          status: data.status || 'pending',
          success: false,
        };
      }

      return {
        ...data,
        status: data.status || 'completed',
        success: data.success === true,
      };
    },
    [
      session?.token,
      session?.user?.phone,
      tvPlanRecords,
      authenticatedPost,
    ]
  );

  // ====================================================
  // RESTORE SAVED LOGIN SESSION
  // ====================================================

  useEffect(() => {
    let mounted = true;

    const restoreSession = async () => {
      try {
        const savedToken = await getAuthToken(AUTH_TOKEN_KEY);

        if (!savedToken) {
          return;
        }

        const response = await authenticatedFetch(
          `${AUTH_URL}/me`,
          savedToken
        );

        const data = await readJson(response);

        if (!response.ok || data.success !== true || !data.user) {
          await deleteAuthToken(AUTH_TOKEN_KEY);
          onSessionCleared();
          return;
        }

        if (!mounted) return;

        setSession({
          success: true,
          token: savedToken,
          user: data.user,
          account: data.account,
          accounts: data.accounts,
        });

        setAccount(data.account || data.accounts?.[0] || null);
        setScreen('home');
        setCheckingSession(false);

        void loadProfile(savedToken).then((profileUser) => {
          if (!mounted || !profileUser) return;

          setSession((previous) => {
            if (!previous || previous.token !== savedToken) {
              return previous;
            }

            return {
              ...previous,
              user: {
                ...(previous.user || {}),
                ...profileUser,
              },
            };
          });
        });

        const dashboardSuccess = await loadDashboardData(savedToken);

        if (mounted && dashboardSuccess) {
          await reconcilePendingElectricityTransactions(savedToken);
        }
      } catch (error: any) {
        if (error.message === 'SESSION_EXPIRED') {
          await deleteAuthToken(AUTH_TOKEN_KEY);
          onSessionCleared();
          return;
        }

        if (mounted) {
          Alert.alert(
            'Connection unavailable',
            'We could not verify your saved session. Check your internet connection and try again.'
          );
        }
      } finally {
        if (mounted) {
          setCheckingSession(false);
        }
      }
    };

    void restoreSession();

    return () => {
      mounted = false;
    };
  }, [
    authenticatedFetch,
    loadDashboardData,
    loadProfile,
    onSessionCleared,
    reconcilePendingElectricityTransactions,
  ]);

  // ====================================================
  // LOGIN SUCCESS
  // ====================================================

  const handleLoginSuccess = async (authData: AuthSession) => {
    if (!authData?.token) {
      Alert.alert(
        'Sign in incomplete',
        'The server did not return a valid login token.'
      );
      return;
    }

    try {
      await setAuthToken(AUTH_TOKEN_KEY, authData.token);

      const loginId = String(
        authData.user?.phone || authData.user?.email || ''
      ).trim();
      if (loginId) {
        await setAuthToken(LAST_IDENTIFIER_KEY, loginId).catch(
          () => {}
        );
      }

      const initialAccount =
        authData.account || authData.accounts?.[0] || null;

      setSession(authData);
      setAccount(initialAccount);
      setTransactions([]);
      setScreen('home');

      offerPushNotifications(authData.token);

      void loadProfile(authData.token).then((profileUser) => {
        if (!profileUser) return;

        setSession((previous) => {
          if (!previous || previous.token !== authData.token) {
            return previous;
          }

          return {
            ...previous,
            user: {
              ...(previous.user || {}),
              ...profileUser,
            },
          };
        });
      });

      void (async () => {
        try {
          const dashboardSuccess = await loadDashboardData(
            authData.token
          );

          if (dashboardSuccess) {
            await reconcilePendingElectricityTransactions(
              authData.token
            );
          }
        } catch (error: any) {
          Alert.alert(
            'Account information',
            error.message ||
              'Your account details could not be loaded. Please refresh the dashboard.'
          );
        }
      })();
    } catch {
      Alert.alert(
        'Secure storage unavailable',
        'Your login was accepted, but this device could not securely save your session.'
      );
    }
  };

  // ====================================================
  // REGISTRATION SUCCESS
  // ====================================================

  const handleRegistrationSuccess = async (
    registrationSession: AuthSession | null
  ) => {
    if (!registrationSession?.token) {
      setScreen('login');
      return;
    }

    await handleLoginSuccess(registrationSession);
  };

  // ====================================================
  // DASHBOARD REFRESH
  // ====================================================

  const handleRefresh = useCallback(async () => {
    if (!session?.token || refreshLock.current) {
      return;
    }

    refreshLock.current = true;
    setRefreshing(true);

    try {
      const dashboardSuccess = await loadDashboardData(
        session.token,
        false
      );

      if (!dashboardSuccess) return;

      await reconcilePendingElectricityTransactions(session.token);

      const refreshedProfile = await loadProfile(session.token);

      if (refreshedProfile) {
        setSession((previous) => {
          if (!previous || previous.token !== session.token) {
            return previous;
          }

          return {
            ...previous,
            user: {
              ...(previous.user || {}),
              ...refreshedProfile,
            },
          };
        });
      }
    } catch (error: any) {
      Alert.alert(
        'Refresh failed',
        error?.message ||
          'Unable to refresh your account information. Please check your internet connection and try again.'
      );
    } finally {
      refreshLock.current = false;
      setRefreshing(false);
    }
  }, [
    session?.token,
    loadDashboardData,
    loadProfile,
    reconcilePendingElectricityTransactions,
  ]);

  // ====================================================
  // LOGOUT
  // ====================================================

  const handleLogout = useCallback(() => {
    const token = session?.token;

    clearSession();

    if (token) {
      void unregisterPushNotifications(token).catch((error) => {
        console.warn(
          'Push notification unregistration failed:',
          error
        );
      });
    }
  }, [session?.token, clearSession]);

  // ====================================================
  // SELECT TRANSACTION
  // ====================================================

  const handleSelectTransaction = (transaction: Transaction) => {
    setSelectedTransaction(transaction);
    setScreen('transaction-details');
  };

  // ====================================================
  // OPEN NOTIFICATION TRANSACTION
  // ====================================================

  const handleOpenNotificationTransaction = (
    transactionId: string
  ) => {
    const matchingTransaction = transactions.find(
      (transaction) =>
        transaction.id === transactionId ||
        transaction.reference === transactionId
    );

    if (!matchingTransaction) {
      Alert.alert(
        'Transaction unavailable',
        'We could not find the transaction linked to this notification. Please check your transaction history.'
      );
      return;
    }

    handleSelectTransaction(matchingTransaction);
  };

  // ====================================================
  // DASHBOARD ACTIONS
  // ====================================================

  const handleDashboardAction = (action: string) => {
    if (action === 'kyc' || action === 'verification') {
      setScreen('kyc');
      return;
    }

    if (action === 'transfer') {
      setScreen('to-bank');
      return;
    }

    if (action === 'internal-transfer') {
      setScreen('internal-transfer');
      return;
    }

    if (action === 'add-money') {
      setScreen('add-money');
      return;
    }

    if (action === 'airtime') {
      setScreen('airtime');
      return;
    }

    if (action === 'data') {
      setScreen('data');
      return;
    }

    if (action === 'bills') {
      setScreen('bills');
      return;
    }

    if (
      action === 'electricity' ||
      action === 'electricity-bills'
    ) {
      setScreen('electricity');
      return;
    }

    if (
      action === 'tv' ||
      action === 'television' ||
      action === 'tv-subscription'
    ) {
      setTVPlans([]);
      setTVPlanRecords([]);
      setScreen('tv');

      if (session?.token) {
        void loadTVPlans(session.token);
      }

      return;
    }

    const serviceNames: Record<string, string> = {
      transfer: 'Bank transfers',
      'add-money': 'Add money',
      withdraw: 'Withdrawals',
      cards: 'Cards',
      savings: 'ZENIMONIES Save',
    };

    Alert.alert(
      serviceNames[action] || 'ZENIMONIES',
      'This service screen will be connected in the next development stage. No transaction has been initiated.'
    );
  };

  // ====================================================
  // DASHBOARD NAVIGATION
  // ====================================================

  const handleDashboardNavigation = (tab: string) => {
    if (tab === 'Home') {
      setScreen('home');
      return;
    }

    if (tab === 'Profile') {
      setProfileReturnScreen('home');
      setScreen('profile');
      return;
    }

    if (tab === 'History' || tab === 'Transactions') {
      setScreen('history');
      return;
    }

    if (tab === 'Notifications') {
      setScreen('notifications');
      return;
    }

    if (tab === 'Help') {
      setScreen('help');
      return;
    }

    if (tab === 'Settings') {
      setScreen('settings');
      return;
    }

    if (tab === 'KYC') {
      setScreen('kyc');
      return;
    }

    Alert.alert(
      tab,
      `${tab} screen will be connected in the next development stage.`
    );
  };

  // ====================================================
  // SESSION CHECK LOADING SCREEN
  // ====================================================

  if (checkingSession) {
    return (
      <SafeAreaView style={styles.loadingContainer}>
        <StatusBar barStyle="dark-content" />

        <View style={styles.loadingContent}>
          <View style={styles.premiumLogo}>
            <Text style={styles.premiumLogoText}>Z</Text>
          </View>

          <Text style={styles.loadingBrand}>ZENIMONIES</Text>

          <ActivityIndicator
            size="large"
            color={colors.primary}
            style={styles.loadingIndicator}
          />

          <Text style={styles.loadingText}>
            Securing your session...
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  // ====================================================
  // LOGIN SCREEN
  // ====================================================

  if (screen === 'login') {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="dark-content" />

        <TouchableOpacity
          style={styles.backButton}
          onPress={() => setScreen('welcome')}
        >
          <Text style={styles.backText}>‹ Back</Text>
        </TouchableOpacity>

        <LoginScreen
          onLoginSuccess={handleLoginSuccess}
          onRegisterPress={() => setScreen('register')}
        />
      </SafeAreaView>
    );
  }

  // ====================================================
  // REGISTRATION SCREEN
  // ====================================================

  if (screen === 'register') {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="dark-content" />

        <TouchableOpacity
          style={styles.backButton}
          onPress={() => setScreen('welcome')}
        >
          <Text style={styles.backText}>‹ Back</Text>
        </TouchableOpacity>

        <RegisterScreen
          onRegistrationSuccess={handleRegistrationSuccess}
        />
      </SafeAreaView>
    );
  }

  // ====================================================
  // NOTIFICATIONS
  // ====================================================

  if (screen === 'notifications' && session) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="dark-content" />

        <NotificationsScreen
          token={session.token}
          onBack={() => setScreen('home')}
          onOpenTransaction={handleOpenNotificationTransaction}
        />
      </SafeAreaView>
    );
  }

  // ====================================================
  // CUSTOMER PROFILE
  // ====================================================

  if (screen === 'profile' && session) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="dark-content" />

        <ProfileScreen
          user={session.user}
          account={account}
          onBack={() => setScreen(profileReturnScreen)}
        />
      </SafeAreaView>
    );
  }

  // ====================================================
  // CUSTOMER SETTINGS
  // ====================================================

  if (screen === 'settings' && session) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="dark-content" />

        <SettingsScreen
          token={session.token}
          onBack={() => setScreen('home')}
          onLogout={handleLogout}
          onOpenProfile={() => {
            setProfileReturnScreen('settings');
            setScreen('profile');
          }}
        />
      </SafeAreaView>
    );
  }

  // ====================================================
  // TRANSACTION HISTORY
  // ====================================================

  if (screen === 'history' && session) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="dark-content" />

        <TransactionHistoryScreen
          transactions={transactions}
          onBack={() => setScreen('home')}
          onSelectTransaction={handleSelectTransaction}
          onRefresh={handleRefresh}
          refreshing={refreshing}
        />
      </SafeAreaView>
    );
  }

  // ====================================================
  // TRANSACTION DETAILS
  // ====================================================

  if (
    screen === 'transaction-details' &&
    session &&
    selectedTransaction
  ) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="dark-content" />

        <TransactionDetailsScreen
          transaction={selectedTransaction}
          onBack={() => setScreen('history')}
        />
      </SafeAreaView>
    );
  }

  // ====================================================
  // AIRTIME PURCHASE
  // ====================================================

  if (screen === 'airtime' && session) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="dark-content" />

        <AirtimeScreen
          token={session.token}
          onBack={() => setScreen('home')}
          onComplete={() => {
            void loadDashboardData(session.token, false).catch(
              (error: any) => {
                console.warn(
                  'Airtime dashboard refresh failed:',
                  error
                );
              }
            );
          }}
        />
      </SafeAreaView>
    );
  }

  // ====================================================
  // EXTERNAL BANK TRANSFER — SELECT BANK
  // ====================================================

  if (screen === 'to-bank' && session) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="dark-content" />

        <ToBankScreen
          onContinue={(transfer) => {
            setExternalBankTransferDraft(transfer);
            setScreen('external-bank-review');
          }}
        />
      </SafeAreaView>
    );
  }

  // ====================================================
  // EXTERNAL BANK TRANSFER — REVIEW
  // ====================================================

  if (
    screen === 'external-bank-review' &&
    session &&
    externalBankTransferDraft
  ) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="dark-content" />

        <ExternalBankTransferReviewScreen
          bankName={externalBankTransferDraft.bankName}
          accountNumber={externalBankTransferDraft.accountNumber}
          accountName={externalBankTransferDraft.accountName}
          amount={externalBankTransferDraft.amount}
          narration={externalBankTransferDraft.narration}
          onBack={() => setScreen('to-bank')}
          onContinue={() => setScreen('external-bank-pin')}
        />
      </SafeAreaView>
    );
  }

  // ====================================================
  // EXTERNAL BANK TRANSFER — PIN
  // ====================================================

  if (
    screen === 'external-bank-pin' &&
    session &&
    externalBankTransferDraft
  ) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="dark-content" />
        <ExternalBankTransferPinScreen
          amount={externalBankTransferDraft.amount}
          accountName={externalBankTransferDraft.accountName}
          accountNumber={externalBankTransferDraft.accountNumber}
          bankName={externalBankTransferDraft.bankName}
          onBack={() => setScreen('external-bank-review')}
          onConfirm={async () => {
            setScreen('external-transfer-processing');
          }}
        />
      </SafeAreaView>
    );
  }

  // ====================================================
  // INTERNAL TRANSFER
  // ====================================================

  if (screen === 'internal-transfer' && session) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="dark-content" />

        <InternalTransferScreen
          onVerifyRecipient={async (phone) => {
            const response = await authenticatedFetch(
              `${API_BASE}/internal-transfers/user?phone=${encodeURIComponent(
                phone
              )}`,
              session.token
            );

            const data = await readJson(response);
            const user = data?.user;

            if (!response.ok || !data?.success || !user) {
              throw new Error(
                data?.message || 'Unable to verify recipient.'
              );
            }

            return {
              name: user.full_name,
              phone: user.phone,
            };
          }}
          onContinue={(payload) => {
            setTransferDraft(payload);
            setScreen('transfer-review');
          }}
          onBack={() => setScreen('home')}
        />
      </SafeAreaView>
    );
  }

  // ====================================================
  // INTERNAL TRANSFER PROCESSING
  // ====================================================

  if (screen === 'transfer-processing' && session && transferDraft) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="dark-content" />

        <View style={styles.transferProcessingContainer}>
          <View style={styles.transferProcessingIcon}>
            <ActivityIndicator size="large" color="#78A900" />
          </View>

          <Text style={styles.transferProcessingTitle}>
            Processing Transfer
          </Text>

          <Text style={styles.transferProcessingMessage}>
            Please wait while we securely process your transfer. Do
            not close the app.
          </Text>

          <View style={styles.transferProcessingAmountCard}>
            <Text style={styles.transferProcessingLabel}>
              Transfer amount
            </Text>

            <Text style={styles.transferProcessingAmount}>
              ₦
              {transferDraft.amount.toLocaleString('en-NG', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}
            </Text>

            <Text style={styles.transferProcessingRecipient}>
              To {transferDraft.recipient.name}
            </Text>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  // ====================================================
  // EXTERNAL TRANSFER PROCESSING
  // ====================================================

  if (
    screen === 'external-transfer-processing' &&
    session &&
    externalBankTransferDraft
  ) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="dark-content" />

        <View style={styles.transferProcessingContainer}>
          <View style={styles.transferProcessingIcon}>
            <ActivityIndicator size="large" color="#78A900" />
          </View>

          <Text style={styles.transferProcessingTitle}>
            Processing Transfer
          </Text>

          <Text style={styles.transferProcessingMessage}>
            Please wait while we securely process your transfer. Do
            not close the app.
          </Text>

          <View style={styles.transferProcessingAmountCard}>
            <Text style={styles.transferProcessingLabel}>
              Transfer amount
            </Text>

            <Text style={styles.transferProcessingAmount}>
              ₦
              {externalBankTransferDraft.amount.toLocaleString(
                'en-NG',
                {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                }
              )}
            </Text>

            <Text style={styles.transferProcessingRecipient}>
              To {externalBankTransferDraft.accountName}
            </Text>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  // ====================================================
  // INTERNAL TRANSFER SUCCESS
  // ====================================================

  if (
    screen === 'transfer-success' &&
    session &&
    transferDraft &&
    transferReceipt
  ) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="dark-content" />

        <TransferSuccessScreen
          amount={transferReceipt.amount}
          receivingInstitution="ZENIMONIES"
          transferType="internal"
          transactionReference={transferReceipt.reference}
          transactionDate={transferReceipt.transactionDate}
          initiatedAt={transferReceipt.initiatedAt}
          processedAt={transferReceipt.processedAt}
          receivedAt={transferReceipt.receivedAt}
          onDone={() => {
            setTransferDraft(null);
            setTransferReceipt(null);
            setScreen('home');
          }}
        />
      </SafeAreaView>
    );
  }

  // ====================================================
  // EXTERNAL TRANSFER SUCCESS
  // ====================================================

  if (
    screen === 'external-transfer-success' &&
    session &&
    externalBankTransferDraft
  ) {
    return (
      <TransferSuccessScreen
        amount={externalBankTransferDraft.amount}
        receivingInstitution={externalBankTransferDraft.bankName}
        transferType="external"
        transactionReference={`EXT-${Date.now()}`}
        transactionDate={new Date().toLocaleDateString('en-NG')}
        initiatedAt={new Date().toISOString()}
        processedAt={new Date().toISOString()}
        receivedAt={new Date().toISOString()}
        onDone={() => {
          setExternalBankTransferDraft(null);
          setScreen('home');
        }}
      />
    );
  }

  // ====================================================
  // INTERNAL TRANSFER PIN
  // ====================================================

  if (screen === 'transfer-pin' && session && transferDraft) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="dark-content" />

        <TransferPinScreen
          amount={transferDraft.amount}
          recipientName={transferDraft.recipient.name}
          recipientPhone={transferDraft.recipient.phone}
          onBack={() => setScreen('transfer-review')}
          onConfirm={async (pin) => {
            setScreen('transfer-processing');

            try {
              const result = await authenticatedPost(
                `${API_BASE}/internal-transfers`,
                session.token,
                {
                  recipient_phone: transferDraft.recipient.phone,
                  amount: transferDraft.amount,
                  narration: transferDraft.narration,
                  transaction_pin: pin,
                }
              );

              const transfer = result.data?.transfer;

              if (
                result.data?.success !== true ||
                transfer?.status !== 'completed'
              ) {
                throw new Error(
                  result.data?.message ||
                    'Transfer could not be confirmed.'
                );
              }

              setTransferReceipt({
                amount: Number(transfer.amount),
                reference: transfer.reference || '',
                transactionDate: transfer.created_at || '',
                initiatedAt: transfer.initiated_at || '',
                processedAt: transfer.processed_at || '',
                receivedAt: transfer.received_at || '',
              });

              setScreen('transfer-success');
            } catch (error: any) {
              console.error('Internal transfer failed:', error);

              const errorMessage =
                error?.data?.message ||
                error?.message ||
                'Unable to complete transfer. Please try again.';

              Alert.alert(
                'Transfer Failed',
                errorMessage,
                [
                  {
                    text: 'OK',
                    onPress: () => setScreen('transfer-pin'),
                  },
                ],
                { cancelable: false }
              );
            }
          }}
        />
      </SafeAreaView>
    );
  }

  // ====================================================
  // INTERNAL TRANSFER REVIEW
  // ====================================================

  if (screen === 'transfer-review' && session && transferDraft) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="dark-content" />

        <TransferReviewScreen
          recipient={transferDraft.recipient}
          amount={transferDraft.amount}
          narration={transferDraft.narration}
          onContinue={() => setScreen('transfer-pin')}
          onBack={() => setScreen('internal-transfer')}
        />
      </SafeAreaView>
    );
  }

  // ====================================================
  // DATA PURCHASE
  // ====================================================

  if (screen === 'data' && session) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="dark-content" />

        <DataScreen
          token={session.token}
          onBack={() => setScreen('home')}
          onComplete={() => {
            void loadDashboardData(session.token, false).catch(
              (error: any) => {
                console.warn(
                  'Data dashboard refresh failed:',
                  error
                );
              }
            );
          }}
        />
      </SafeAreaView>
    );
  }

  // ====================================================
  // BILLS
  // ====================================================

  if (screen === 'bills' && session) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="dark-content" />

        <BillsScreen
          onBack={() => setScreen('home')}
          onElectricityPress={() => setScreen('electricity')}
          onInternetPress={() => setScreen('internet')}
          onOtherBillsPress={() => setScreen('other-bills')}
        />
      </SafeAreaView>
    );
  }

  // ====================================================
  // OTHER BILLS
  // ====================================================

  if (screen === 'other-bills' && session) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="dark-content" />

        <OtherBillsScreen
          onBack={() => setScreen('bills')}
          onEducationPress={() => setScreen('education')}
          onInsurancePress={() => setScreen('insurance')}
        />
      </SafeAreaView>
    );
  }

  if (screen === 'education' && session) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="dark-content" />
        <EducationScreen
          token={session.token}
          onBack={() => setScreen('other-bills')}
        />
      </SafeAreaView>
    );
  }

  if (screen === 'insurance' && session) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="dark-content" />
        <InsuranceScreen
          token={session.token}
          onBack={() => setScreen('other-bills')}
          onComplete={() => {
            void loadDashboardData(session.token, false);
          }}
        />
      </SafeAreaView>
    );
  }

  // ====================================================
  // INTERNET SUBSCRIPTIONS
  // ====================================================

  if (screen === 'internet' && session) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="dark-content" />

        <InternetScreen
          token={session.token}
          onBack={() => setScreen('bills')}
          onComplete={() => {
            void loadDashboardData(session.token, false).catch(
              (error: any) => {
                console.warn(
                  'Internet dashboard refresh failed:',
                  error
                );
              }
            );

            setScreen('home');
          }}
        />
      </SafeAreaView>
    );
  }

  // ====================================================
  // ELECTRICITY
  // ====================================================

  if (screen === 'electricity' && session) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="dark-content" />
        <ElectricityScreen
          onBack={() => setScreen('home')}
          onValidate={handleElectricityValidate}
          onPay={handleElectricityPay}
          onRequery={handleElectricityRequery}
        />
      </SafeAreaView>
    );
  }

  // ====================================================
  // TV SUBSCRIPTIONS
  // ====================================================

  if (screen === 'tv' && session) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="dark-content" />

        {loadingTVPlans && tvPlans.length === 0 ? (
          <View style={styles.dashboardLoading}>
            <ActivityIndicator size="large" color={colors.primary} />

            <Text style={styles.loadingText}>
              Loading TV packages...
            </Text>
          </View>
        ) : (
          <TVScreen
            packages={tvPlans}
            onValidate={handleTVValidate}
            onSubscribe={handleTVSubscribe}
          />
        )}
      </SafeAreaView>
    );
  }

  // ====================================================
  // CUSTOMER KYC VERIFICATION
  // ====================================================

  if (screen === 'kyc' && session) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="dark-content" />

        <KYCScreen
          token={session.token}
          onBack={() => setScreen('home')}
        />
      </SafeAreaView>
    );
  }

  // ====================================================
  // HELP CENTER
  // ====================================================

  if (screen === 'help' && session) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="dark-content" />

        <HelpCenterScreen
          onBack={() => setScreen('home')}
          onSupportPress={(type) => {
            const supportTitles: Record<string, string> = {
              general: 'Contact Support',
              transaction: 'Report a Transaction',
              security: 'Suspicious Activity',
              'account-access': 'Account Access',
            };

            Alert.alert(
              supportTitles[type] || 'ZENIMONIES Support',
              'This support request flow has not been connected yet. Please contact the official ZENIMONIES support channel while this feature is being completed.'
            );
          }}
        />
      </SafeAreaView>
    );
  }

  // ====================================================
  // PERSONAL DASHBOARD
  // ====================================================

  if (screen === 'home' && session) {
    const userName =
      session.user?.full_name ||
      session.user?.name ||
      session.user?.first_name ||
      'Customer';

    const verificationLevel =
      account?.kyc_tier ??
      session.user?.verification_level ??
      session.user?.kyc_level;

    const verificationStatus =
      account?.kyc_status ||
      session.user?.verification_status ||
      session.user?.kyc_status ||
      'Pending';

    const balance = formatNaira(account?.balance);

    return (
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="dark-content" />

        {dashboardLoading && !account ? (
          <View style={styles.dashboardLoading}>
            <ActivityIndicator size="large" color={colors.primary} />

            <Text style={styles.loadingText}>
              Loading your account...
            </Text>
          </View>
        ) : (
          <Dashboard
            userName={userName}
            token={session.token}
            currency="NGN"
            balance={balance}
            profilePhotoUri={profilePhotoUri}
            onProfilePhotoChange={handleProfilePhotoChange}
            accountNumber={account?.account_number || undefined}
            bankName="ZENIMONIES"
            verificationLevel={
              verificationLevel !== undefined
                ? String(verificationLevel)
                : undefined
            }
            verificationStatus={verificationStatus}
            transactions={transactions}
            onAction={handleDashboardAction}
            onNavigate={handleDashboardNavigation}
            refreshing={refreshing}
            onRefresh={handleRefresh}
          />
        )}
      </SafeAreaView>
    );
  }

  // ====================================================
  // ADD MONEY SCREEN
  // ====================================================

  if (screen === 'add-money') {
    return <AddMoneyScreen onBack={() => setScreen('home')} />;
  }

  // ====================================================
  // PREMIUM WELCOME SCREEN
  // ====================================================

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" />

      <View style={styles.premiumWelcome}>
        <View style={styles.premiumBrand}>
          <View style={styles.premiumLogo}>
            <Text style={styles.premiumLogoText}>Z</Text>
          </View>

          <Text style={styles.premiumBrandName}>ZENIMONIES</Text>

          <Text style={styles.premiumBrandSubtitle}>
            YOUR PAYMENT PARTNER
          </Text>
        </View>

        <View style={styles.premiumHero}>
          <View style={styles.premiumBadge}>
            <View style={styles.premiumBadgeDot} />

            <Text style={styles.premiumBadgeText}>
              YOUR EVERYDAY PAYMENT PARTNER
            </Text>
          </View>

          <Text style={styles.premiumHeading}>
            Partner that moves{' \n'}
            <Text style={styles.premiumHeadingGreen}>with you.</Text>
          </Text>

          <Text style={styles.premiumDescription}>
            Manage your money, make payments and stay in control of
            your finances with ZENIMONIES.
          </Text>

          <View style={styles.premiumFeatureRow}>
            <View style={styles.premiumFeature}>
              <Text style={styles.premiumFeatureIcon}>₦</Text>
              <Text style={styles.premiumFeatureText}>Payments</Text>
            </View>

            <View style={styles.premiumFeature}>
              <Text style={styles.premiumFeatureIcon}>↗</Text>
              <Text style={styles.premiumFeatureText}>Transfers</Text>
            </View>

            <View style={styles.premiumFeature}>
              <Text style={styles.premiumFeatureIcon}>✓</Text>
              <Text style={styles.premiumFeatureText}>Control</Text>
            </View>
          </View>
        </View>

        <View style={styles.premiumActions}>
          <TouchableOpacity
            style={styles.premiumPrimaryButton}
            onPress={() => setScreen('register')}
            activeOpacity={0.85}
          >
            <Text style={styles.premiumPrimaryText}>Get Started</Text>
            <Text style={styles.premiumButtonArrow}>→</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.premiumSecondaryButton}
            onPress={() => setScreen('login')}
            activeOpacity={0.85}
          >
            <Text style={styles.premiumSecondaryText}>
              I already have an account
            </Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.premiumFooter}>
          SECURE • SIMPLE • SMART
        </Text>
      </View>
    </SafeAreaView>
  );
}

// ======================================================
// ZENIMONIES APP LOCK
// Keeps the customer's current screen mounted while locked.
// ======================================================

export default function App() {
  const [locked, setLocked] = useState(false);
  const [unlockError, setUnlockError] = useState('');
  const [authenticating, setAuthenticating] = useState(false);
  const [passcodeConfigured, setPasscodeConfigured] = useState(false);
  const [passcodeLocked, setPasscodeLocked] = useState(false);
  const [passcode, setPasscode] = useState('');
  const [password, setPassword] = useState('');
  const [manualIdentifier, setManualIdentifier] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [usePassword, setUsePassword] = useState(false);
  const [replacementAuthSession, setReplacementAuthSession] =
    useState<AuthSession | null>(null);
  const [identifier, setIdentifier] = useState('');
  const [biometricEnabled, setBiometricEnabled] = useState(false);
  const [forceLogoutNonce, setForceLogoutNonce] = useState(0);

  const lockedRef = useRef(false);
  const authenticatingRef = useRef(false);
  const mountedRef = useRef(true);
  const backgroundCheckRef = useRef(0);
  const biometricAttemptedRef = useRef(false);
  const biometricEnabledRef = useRef(false);
  const passcodeConfiguredRef = useRef(false);
  const passcodeLockedRef = useRef(false);

  const onUserIdentifierChange = useCallback((value: string) => {
    const normalized = String(value || '').trim();
    if (normalized) {
      setIdentifier(normalized);
      void setAuthToken(LAST_IDENTIFIER_KEY, normalized).catch(
        () => {}
      );
    }
  }, []);

  const setLockState = useCallback((value: boolean) => {
    lockedRef.current = value;
    if (mountedRef.current) {
      setLocked(value);
      if (!value) {
        setUnlockError('');
        setPasscode('');
        setPassword('');
        setManualIdentifier('');
        setShowPassword(false);
        setUsePassword(false);
      }
    }
  }, []);

  const loadLockMethods = useCallback(async (token: string) => {
    try {
      const response = await fetch(`${API_BASE}/passcode/status`, {
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });
      const data = await response.json().catch(() => ({}));
      const status =
        data?.passcode || data?.data?.passcode || data?.data || data;
      const exists = Boolean(status?.exists);
      const isLocked = Boolean(status?.locked);

      passcodeConfiguredRef.current = exists;
      passcodeLockedRef.current = isLocked;

      if (mountedRef.current) {
        setPasscodeConfigured(exists);
        setPasscodeLocked(isLocked);
        if (isLocked) setUsePassword(true);
      }

      return exists;
    } catch (error) {
      console.warn('Unable to load app-lock passcode status:', error);
      passcodeConfiguredRef.current = false;
      passcodeLockedRef.current = false;
      if (mountedRef.current) {
        setPasscodeConfigured(false);
        setPasscodeLocked(false);
      }
      return false;
    }
  }, []);

  const loadRegisteredIdentifier = useCallback(
    async (token: string) => {
      try {
        const response = await fetch(`${AUTH_URL}/me`, {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${token}`,
          },
        });

        if (response.ok) {
          const data = await response.json().catch(() => ({}));
          const user =
            data?.user || data?.data?.user || data?.data || {};
          const loginIdentifier = String(
            user?.phone || user?.email || ''
          ).trim();
          if (loginIdentifier) {
            setIdentifier(loginIdentifier);
            await setAuthToken(
              LAST_IDENTIFIER_KEY,
              loginIdentifier
            ).catch(() => {});
            return loginIdentifier;
          }
        }
      } catch (error) {
        console.warn(
          'Unable to load registered login identifier:',
          error
        );
      }

      // Fallback to persisted identifier when session token expired.
      try {
        const cached = await getAuthToken(LAST_IDENTIFIER_KEY);
        const cleanCached = String(cached || '').trim();
        if (cleanCached) {
          setIdentifier(cleanCached);
          return cleanCached;
        }
      } catch {
        // Ignore storage fallback error.
      }

      return '';
    },
    []
  );

  const tryBiometric = useCallback(async () => {
    if (
      Platform.OS === 'web' ||
      !lockedRef.current ||
      authenticatingRef.current
    ) {
      return false;
    }

    authenticatingRef.current = true;
    setAuthenticating(true);
    setUnlockError('');

    try {
      const [hasHardware, isEnrolled] = await Promise.all([
        LocalAuthentication.hasHardwareAsync(),
        LocalAuthentication.isEnrolledAsync(),
      ]);

      if (!hasHardware || !isEnrolled) {
        setUnlockError(
          'Biometrics are unavailable. Use your Account Unlock Passcode or password.'
        );
        if (!passcodeConfiguredRef.current || passcodeLockedRef.current) {
          setUsePassword(true);
        }
        return false;
      }

      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Unlock ZENIMONIES',
        cancelLabel: 'Cancel',
        disableDeviceFallback: true,
      });

      if (result.success) {
        const token = await getAuthToken(AUTH_TOKEN_KEY);
        if (!token) {
          setUnlockError(
            'Your saved session is unavailable. Please sign in with your password.'
          );
          setUsePassword(true);
          return false;
        }

        const sessionCheck = await fetch(`${AUTH_URL}/me`, {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${token}`,
          },
        });

        if (sessionCheck.ok) {
          setLockState(false);
          return true;
        }

        const sessionData = await sessionCheck.json().catch(() => ({}));
        if (
          sessionData?.code === 'SESSION_EXPIRED' ||
          sessionData?.code === 'TOKEN_EXPIRED' ||
          sessionData?.code === 'TOKEN_INVALID' ||
          sessionCheck.status === 401
        ) {
          setUnlockError(
            'Your secure session expired. Enter your Account Unlock Passcode or password to continue.'
          );
          setUsePassword(
            !passcodeConfiguredRef.current || passcodeLockedRef.current
          );
          return false;
        }

        setUnlockError(
          sessionData?.message ||
            'We could not validate your secure session. Use your Account Unlock Passcode or password.'
        );
        return false;
      }

      setUnlockError(
        result.error === 'user_cancel'
          ? 'Biometric authentication was cancelled. Enter your passcode or choose password instead.'
          : 'Biometric authentication failed. Enter your passcode or choose password instead.'
      );
      if (!passcodeConfiguredRef.current || passcodeLockedRef.current) {
        setUsePassword(true);
      }
      return false;
    } catch (error) {
      console.warn('Biometric authentication failed:', error);
      setUnlockError(
        'Biometric authentication is unavailable. Use your passcode or password.'
      );
      if (!passcodeConfiguredRef.current || passcodeLockedRef.current) {
        setUsePassword(true);
      }
      return false;
    } finally {
      authenticatingRef.current = false;
      if (mountedRef.current) setAuthenticating(false);
    }
  }, [setLockState]);

  const unlockWithPasscode = useCallback(async () => {
    if (passcode.length !== 6 || authenticatingRef.current) return;
    authenticatingRef.current = true;
    setAuthenticating(true);
    setUnlockError('');

    try {
      const token = await getAuthToken(AUTH_TOKEN_KEY);
      if (!token) {
        throw new Error(
          'Your saved session is unavailable. Please use your password.'
        );
      }

      let response = await fetch(`${API_BASE}/passcode/verify`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ passcode }),
      });

      let data = await response.json().catch(() => ({}));

      if (
        response.ok &&
        data?.success !== false &&
        data?.verified !== false
      ) {
        setLockState(false);
        return;
      }

      if (
        data?.code === 'PASSCODE_LOCKED' ||
        response.status === 429
      ) {
        passcodeLockedRef.current = true;
        setPasscodeLocked(true);
        setUsePassword(true);
        setPasscode('');
        setUnlockError(
          data?.message ||
            'Your Account Unlock Passcode is temporarily locked. Please use your account password.'
        );
        return;
      }

      if (
        data?.code === 'SESSION_EXPIRED' ||
        data?.code === 'TOKEN_EXPIRED' ||
        data?.code === 'TOKEN_INVALID' ||
        response.status === 401
      ) {
        response = await fetch(`${API_BASE}/passcode/unlock`, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ passcode }),
        });

        data = await response.json().catch(() => ({}));

        if (response.ok && data?.success === true && data?.token) {
          const nextSession = data as AuthSession;
          await setAuthToken(AUTH_TOKEN_KEY, nextSession.token);
          setReplacementAuthSession(nextSession);
          setLockState(false);
          return;
        }
      }

      throw new Error(
        data?.message ||
          'Incorrect Account Unlock Passcode. Please try again.'
      );
    } catch (error: any) {
      setUnlockError(
        error?.message ||
          'Unable to verify your passcode. Please try again.'
      );
    } finally {
      authenticatingRef.current = false;
      if (mountedRef.current) setAuthenticating(false);
    }
  }, [passcode, setLockState]);

  const unlockWithPassword = useCallback(async () => {
    const activeIdentifier = (identifier || manualIdentifier).trim();

    if (!activeIdentifier || !password || authenticatingRef.current) {
      setUnlockError(
        !activeIdentifier
          ? 'Enter your registered phone number or email address.'
          : 'Enter your account password to continue.'
      );
      return;
    }

    authenticatingRef.current = true;
    setAuthenticating(true);
    setUnlockError('');

    try {
      const response = await fetch(`${AUTH_URL}/login`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          identifier: activeIdentifier,
          password,
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok || data?.success !== true || !data?.token) {
        throw new Error(
          data?.message || 'Incorrect password. Please try again.'
        );
      }

      const nextSession = data as AuthSession;
      await setAuthToken(AUTH_TOKEN_KEY, nextSession.token);
      setReplacementAuthSession(nextSession);

      const returnedIdentifier = String(
        nextSession.user?.phone ||
          nextSession.user?.email ||
          activeIdentifier
      ).trim();

      if (returnedIdentifier) {
        setIdentifier(returnedIdentifier);
        await setAuthToken(
          LAST_IDENTIFIER_KEY,
          returnedIdentifier
        ).catch(() => {});
      }

      setLockState(false);
    } catch (error: any) {
      setUnlockError(
        error?.message ||
          'Password verification failed. Please try again.'
      );
    } finally {
      authenticatingRef.current = false;
      if (mountedRef.current) setAuthenticating(false);
    }
  }, [identifier, manualIdentifier, password, setLockState]);

  const handleLockScreenSignOut = useCallback(() => {
    setLockState(false);
    setForceLogoutNonce((n) => n + 1);
  }, [setLockState]);

  useEffect(() => {
    mountedRef.current = true;

    if (Platform.OS === 'web') {
      let webCheckInProgress = false;

      const handleVisibilityChange = async () => {
        if (
          document.visibilityState === 'hidden' ||
          webCheckInProgress
        ) {
          return;
        }
        webCheckInProgress = true;
        try {
          const token = await getAuthToken(AUTH_TOKEN_KEY);
          if (!mountedRef.current || !token) return;
          const [hasPasscode] = await Promise.all([
            loadLockMethods(token),
            loadRegisteredIdentifier(token),
          ]);
          if (!mountedRef.current) return;
          setBiometricEnabled(false);
          setUsePassword(!hasPasscode || passcodeLockedRef.current);
          setLockState(true);
        } catch (error) {
          console.warn('Unable to restore browser app lock:', error);
        } finally {
          webCheckInProgress = false;
        }
      };

      document.addEventListener(
        'visibilitychange',
        handleVisibilityChange
      );
      return () => {
        mountedRef.current = false;
        document.removeEventListener(
          'visibilitychange',
          handleVisibilityChange
        );
      };
    }

    const checkAndLock = async (checkId?: number) => {
      try {
        const [token, biometricPref] = await Promise.all([
          getAuthToken(AUTH_TOKEN_KEY),
          getBiometricAppLockEnabled(),
        ]);

        if (!mountedRef.current) return;
        if (
          checkId !== undefined &&
          checkId !== backgroundCheckRef.current
        ) {
          return;
        }

        if (!token) {
          setLockState(false);
          return;
        }

        setBiometricEnabled(biometricPref);
        biometricEnabledRef.current = biometricPref;

        const hasPasscode = await loadLockMethods(token);
        await loadRegisteredIdentifier(token);

        if (!mountedRef.current) return;
        if (
          checkId !== undefined &&
          checkId !== backgroundCheckRef.current
        ) {
          return;
        }

        setUsePassword(
          !biometricPref && (!hasPasscode || passcodeLockedRef.current)
        );
        setLockState(true);
        biometricAttemptedRef.current = false;

        // Trigger biometrics immediately on cold start when app is active
        if (
          checkId === undefined &&
          biometricPref &&
          AppState.currentState === 'active'
        ) {
          biometricAttemptedRef.current = true;
          setTimeout(() => {
            void tryBiometric();
          }, 200);
        }
      } catch (error) {
        console.warn('Unable to initialize ZENIMONIES app lock:', error);
      }
    };

    void checkAndLock();

    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background') {
        const id = ++backgroundCheckRef.current;
        void checkAndLock(id);
        return;
      }

      if (state === 'active') {
        backgroundCheckRef.current += 1;
        if (
          lockedRef.current &&
          biometricEnabledRef.current &&
          !biometricAttemptedRef.current
        ) {
          biometricAttemptedRef.current = true;
          setTimeout(() => {
            void tryBiometric();
          }, 150);
        }
      }
    });

    return () => {
      mountedRef.current = false;
      backgroundCheckRef.current += 1;
      subscription.remove();
    };
  }, [
    loadLockMethods,
    loadRegisteredIdentifier,
    setLockState,
    tryBiometric,
  ]);

  const handleSessionCleared = useCallback(
    () => setLockState(false),
    [setLockState]
  );

  if (Platform.OS === 'web') {
    return (
      <AppContent
        onSessionCleared={handleSessionCleared}
        replacementAuthSession={replacementAuthSession}
        onUserIdentifierChange={onUserIdentifierChange}
        forceLogoutNonce={forceLogoutNonce}
      />
    );
  }

  const maskedIdentifier = identifier
    ? identifier.includes('@')
      ? `${identifier.slice(0, 2)}••••${identifier.slice(
          identifier.indexOf('@')
        )}`
      : `${identifier.slice(0, 4)}••••${identifier.slice(-3)}`
    : '';

  return (
    <View style={styles.appRoot}>
      <AppContent
        onSessionCleared={handleSessionCleared}
        replacementAuthSession={replacementAuthSession}
        onUserIdentifierChange={onUserIdentifierChange}
        forceLogoutNonce={forceLogoutNonce}
      />

      <Modal
        visible={locked}
        animationType="fade"
        presentationStyle="fullScreen"
        onRequestClose={() => {}}
        statusBarTranslucent={false}
      >
        <SafeAreaView style={styles.biometricContainer}>
          <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />

          <KeyboardAvoidingView
            style={styles.appRoot}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <ScrollView
              contentContainerStyle={styles.biometricScroll}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <View style={styles.biometricContent}>
                <View style={styles.biometricLogo}>
                  <Text style={styles.biometricLogoText}>Z</Text>
                </View>

                <Text style={styles.biometricBrand}>ZENIMONIES</Text>

                {usePassword ? (
                  <>
                    <Text style={styles.biometricTitle}>
                      Welcome back!
                    </Text>

                    {maskedIdentifier ? (
                      <Text style={styles.biometricDescription}>
                        {maskedIdentifier}
                      </Text>
                    ) : (
                      <TextInput
                        style={styles.lockInput}
                        value={manualIdentifier}
                        onChangeText={(value) => {
                          setManualIdentifier(value);
                          setUnlockError('');
                        }}
                        placeholder="Phone number or email"
                        placeholderTextColor="#858B83"
                        autoCapitalize="none"
                        autoCorrect={false}
                        editable={!authenticating}
                      />
                    )}

                    <TextInput
                      style={styles.lockInput}
                      value={password}
                      onChangeText={(value) => {
                        setPassword(value);
                        setUnlockError('');
                      }}
                      placeholder="Enter your account password"
                      placeholderTextColor="#858B83"
                      secureTextEntry={!showPassword}
                      autoCapitalize="none"
                      autoCorrect={false}
                      editable={!authenticating}
                    />

                    <TouchableOpacity
                      onPress={() =>
                        setShowPassword((value) => !value)
                      }
                      style={styles.lockTextAction}
                    >
                      <Text style={styles.lockActionText}>
                        {showPassword
                          ? 'Hide password'
                          : 'Show password'}
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[
                        styles.biometricButton,
                        authenticating && styles.disabledButton,
                      ]}
                      onPress={() => void unlockWithPassword()}
                      disabled={authenticating}
                    >
                      {authenticating ? (
                        <ActivityIndicator color="#FFFFFF" />
                      ) : (
                        <Text style={styles.biometricButtonText}>
                          Login
                        </Text>
                      )}
                    </TouchableOpacity>

                    {passcodeConfigured && !passcodeLocked && (
                      <TouchableOpacity
                        style={styles.lockTextAction}
                        onPress={() => {
                          setUsePassword(false);
                          setPassword('');
                          setUnlockError('');
                        }}
                      >
                        <Text style={styles.lockActionText}>
                          Use Account Unlock Passcode
                        </Text>
                      </TouchableOpacity>
                    )}

                    {biometricEnabled && (
                      <TouchableOpacity
                        style={styles.lockTextAction}
                        disabled={authenticating}
                        onPress={() => {
                          setUsePassword(false);
                          setPassword('');
                          setUnlockError('');
                          void tryBiometric();
                        }}
                      >
                        <Text style={styles.lockActionText}>
                          Unlock with Face ID / Fingerprint
                        </Text>
                      </TouchableOpacity>
                    )}
                  </>
                ) : (
                  <>
                    <Text style={styles.biometricTitle}>
                      Unlock your account
                    </Text>

                    <Text style={styles.biometricDescription}>
                      {passcodeConfigured
                        ? 'Enter your six-digit Account Unlock Passcode to continue.'
                        : 'Authenticate to unlock ZENIMONIES.'}
                    </Text>

                    {passcodeConfigured && (
                      <>
                        <TextInput
                          style={styles.lockInput}
                          value={passcode}
                          onChangeText={(value) => {
                            setPasscode(
                              value.replace(/\D/g, '').slice(0, 6)
                            );
                            setUnlockError('');
                          }}
                          placeholder="6-digit Account Unlock Passcode"
                          placeholderTextColor="#858B83"
                          keyboardType="number-pad"
                          secureTextEntry
                          maxLength={6}
                          editable={!authenticating}
                        />

                        <TouchableOpacity
                          style={[
                            styles.biometricButton,
                            (authenticating ||
                              passcode.length !== 6) &&
                              styles.disabledButton,
                          ]}
                          onPress={() => void unlockWithPasscode()}
                          disabled={
                            authenticating || passcode.length !== 6
                          }
                        >
                          {authenticating ? (
                            <ActivityIndicator color="#FFFFFF" />
                          ) : (
                            <Text style={styles.biometricButtonText}>
                              Unlock ZENIMONIES
                            </Text>
                          )}
                        </TouchableOpacity>
                      </>
                    )}

                    {biometricEnabled && (
                      <TouchableOpacity
                        style={styles.secondaryBiometricButton}
                        onPress={() => void tryBiometric()}
                        disabled={authenticating}
                      >
                        <Text
                          style={styles.secondaryBiometricButtonText}
                        >
                          Unlock with Face ID / Fingerprint
                        </Text>
                      </TouchableOpacity>
                    )}

                    <TouchableOpacity
                      style={styles.lockPasswordFooter}
                      onPress={() => {
                        setUsePassword(true);
                        setPasscode('');
                        setUnlockError('');
                      }}
                    >
                      <Text style={styles.lockActionText}>
                        Use Password Instead
                      </Text>
                    </TouchableOpacity>
                  </>
                )}

                {!!unlockError && (
                  <Text style={styles.biometricError}>
                    {unlockError}
                  </Text>
                )}

                <TouchableOpacity
                  style={styles.lockSignOutAction}
                  onPress={handleLockScreenSignOut}
                  disabled={authenticating}
                >
                  <Text style={styles.lockSignOutText}>
                    Sign Out / Use Another Account
                  </Text>
                </TouchableOpacity>

                <Text style={styles.biometricFooter}>
                  SECURE • SIMPLE • SMART
                </Text>
              </View>
            </ScrollView>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>
    </View>
  );
}

// ======================================================
// STYLES
// ======================================================

const styles = StyleSheet.create({
  appRoot: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },

  biometricContainer: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },

  biometricScroll: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 24,
  },

  biometricContent: {
    width: '100%',
    alignItems: 'center',
    paddingHorizontal: 30,
  },

  biometricLogo: {
    width: 68,
    height: 68,
    borderRadius: 20,
    backgroundColor: '#087A45',
    alignItems: 'center',
    justifyContent: 'center',
  },

  biometricLogoText: {
    color: '#FFFFFF',
    fontSize: 43,
    fontWeight: '900',
  },

  biometricBrand: {
    marginTop: 14,
    fontSize: 23,
    fontWeight: '900',
    letterSpacing: 3,
    color: '#075C36',
  },

  biometricTitle: {
    marginTop: 40,
    fontSize: 23,
    fontWeight: '900',
    color: '#172018',
    textAlign: 'center',
  },

  biometricDescription: {
    marginTop: 12,
    fontSize: 14,
    lineHeight: 22,
    color: '#858B83',
    textAlign: 'center',
    maxWidth: 290,
  },

  biometricError: {
    marginTop: 14,
    color: '#B42318',
    fontSize: 13,
    lineHeight: 21,
    textAlign: 'center',
    maxWidth: 290,
  },

  biometricButton: {
    width: '100%',
    minHeight: 56,
    borderRadius: 14,
    backgroundColor: '#087A45',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 24,
  },

  disabledButton: {
    opacity: 0.55,
  },

  biometricButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '900',
  },

  secondaryBiometricButton: {
    width: '100%',
    minHeight: 50,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#087A45',
    backgroundColor: '#F3F8F5',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 14,
  },

  secondaryBiometricButtonText: {
    color: '#087A45',
    fontSize: 14,
    fontWeight: '800',
  },

  biometricFooter: {
    marginTop: 38,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 2,
    color: '#98A69D',
  },

  lockInput: {
    width: '100%',
    minHeight: 56,
    borderWidth: 1,
    borderColor: '#DDE5DE',
    borderRadius: 14,
    paddingHorizontal: 16,
    marginTop: 20,
    color: '#172018',
    backgroundColor: '#FFFFFF',
    fontSize: 16,
    textAlign: 'center',
  },

  lockTextAction: { marginTop: 14, padding: 8 },
  lockPasswordFooter: { marginTop: 22, padding: 10 },
  lockActionText: { color: '#087A45', fontSize: 14, fontWeight: '700' },

  lockSignOutAction: { marginTop: 12, padding: 8 },
  lockSignOutText: {
    color: '#858B83',
    fontSize: 13,
    fontWeight: '700',
  },

  container: {
    flex: 1,
    backgroundColor: colors.background,
  },

  loadingContainer: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
  },

  loadingContent: {
    alignItems: 'center',
    paddingHorizontal: 30,
  },

  loadingBrand: {
    marginTop: 14,
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: 3,
    color: colors.primaryDark,
  },

  loadingIndicator: {
    marginTop: 35,
  },

  loadingText: {
    marginTop: 15,
    fontSize: 14,
    color: colors.textSecondary,
  },

  dashboardLoading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },

  backButton: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    alignSelf: 'flex-start',
  },

  backText: {
    color: colors.primary,
    fontSize: 16,
    fontWeight: '700',
  },

  premiumWelcome: {
    flex: 1,
    paddingHorizontal: 27,
    paddingTop: 25,
    paddingBottom: 24,
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
  },

  premiumBrand: {
    alignItems: 'center',
    marginTop: 8,
  },

  premiumLogo: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: '#087A45',
    alignItems: 'center',
    justifyContent: 'center',
  },

  premiumLogoText: {
    color: '#FFFFFF',
    fontSize: 34,
    fontWeight: '900',
  },

  premiumBrandName: {
    marginTop: 9,
    fontSize: 21,
    fontWeight: '900',
    letterSpacing: 2.5,
    color: '#075C36',
  },

  premiumBrandSubtitle: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 4,
    color: '#718078',
    marginTop: 2,
  },

  premiumHero: {
    alignItems: 'flex-start',
    paddingVertical: 20,
  },

  premiumBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E8F5ED',
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 23,
  },

  premiumBadgeDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#087A45',
    marginRight: 8,
  },

  premiumBadgeText: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1,
    color: '#087A45',
  },

  premiumHeading: {
    fontSize: 39,
    lineHeight: 47,
    fontWeight: '900',
    letterSpacing: -1.3,
    color: '#14251C',
  },

  premiumHeadingGreen: {
    color: '#087A45',
  },

  premiumDescription: {
    fontSize: 15,
    lineHeight: 25,
    color: '#718078',
    marginTop: 17,
    maxWidth: 315,
  },

  premiumFeatureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 29,
    gap: 10,
  },

  premiumFeature: {
    flex: 1,
    minHeight: 68,
    backgroundColor: '#F1F6F3',
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
  },

  premiumFeatureIcon: {
    color: '#087A45',
    fontSize: 19,
    fontWeight: '900',
  },

  premiumFeatureText: {
    color: '#43574B',
    fontSize: 10,
    fontWeight: '700',
    marginTop: 4,
  },

  premiumActions: {
    gap: 12,
  },

  premiumPrimaryButton: {
    minHeight: 59,
    borderRadius: 14,
    backgroundColor: '#087A45',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },

  premiumPrimaryText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '900',
  },

  premiumButtonArrow: {
    position: 'absolute',
    right: 20,
    color: '#FFFFFF',
    fontSize: 23,
    fontWeight: '700',
  },

  premiumSecondaryButton: {
    minHeight: 56,
    borderRadius: 14,
    borderWidth: 1.4,
    borderColor: '#DCE8E0',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },

  premiumSecondaryText: {
    color: '#075C36',
    fontSize: 14,
    fontWeight: '800',
  },

  // INTERNAL TRANSFER PROCESSING
  transferProcessingContainer: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },

  transferProcessingIcon: {
    width: 90,
    height: 90,
    borderRadius: 45,
    backgroundColor: '#FFFFFF',
    borderWidth: 4,
    borderColor: '#07803F',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 28,
  },

  transferProcessingTitle: {
    color: '#172018',
    fontSize: 24,
    fontWeight: '900',
    textAlign: 'center',
  },

  transferProcessingMessage: {
    color: '#858B83',
    fontSize: 14,
    lineHeight: 22,
    textAlign: 'center',
    marginTop: 12,
    marginBottom: 30,
  },

  transferProcessingAmountCard: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#07803F',
    borderRadius: 18,
    padding: 22,
    alignItems: 'center',
  },

  transferProcessingLabel: {
    color: '#858B83',
    fontSize: 13,
    marginBottom: 8,
  },

  transferProcessingAmount: {
    color: '#07803F',
    fontSize: 29,
    fontWeight: '900',
  },

  transferProcessingRecipient: {
    color: '#172018',
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
    marginTop: 12,
  },

  premiumFooter: {
    textAlign: 'center',
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 2.5,
    color: '#98A69D',
    marginTop: 14,
  },
});
```