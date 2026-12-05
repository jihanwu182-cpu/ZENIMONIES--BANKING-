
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

// ----------------------------------------------------
// TYPES
// ----------------------------------------------------

type InsuranceType = 'motor' | 'personal';

interface InsurancePlan {
  variation_code: string;
  name: string;
  variation_amount?: string | number;
  amount?: string | number;
  fixedPrice?: boolean | string;
  serviceID?: string;
}

interface SelectOption {
  code: string;
  name: string;
}

interface MotorForm {
  insuredName: string;
  phone: string;
  email: string;
  plateNumber: string;
  chassisNumber: string;
  engineCapacity: string;
  vehicleMake: string;
  vehicleModel: string;
  vehicleColor: string;
  yearOfMake: string;
  state: string;
  lga: string;
}

interface PersonalForm {
  fullName: string;
  phone: string;
  address: string;
  dob: string;
  nextKinName: string;
  nextKinPhone: string;
  occupation: string;
}

type PaymentStatus =
  | 'completed'
  | 'pending'
  | 'failed'
  | 'unknown';

interface PaymentResult {
  status: PaymentStatus;
  reference?: string;
  requestId?: string;
  message: string;
  amount?: number;
}

interface InsuranceScreenProps {
  token: string;
  onBack?: () => void;
  onComplete?: () => void;
}

// ----------------------------------------------------
// API CONFIGURATION
// ----------------------------------------------------

const API =
  'https://zenimonies-banking.onrender.com/api';

const SERVICE_IDS = {
  motor: 'ui-insure',
  personal: 'personal-accident-insurance',
};

const formatNaira = (value: number) => {
  return `₦${Number(value || 0).toLocaleString('en-NG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

const getMessage = (
  data: any,
  fallback: string
): string => {
  return (
    data?.message ||
    data?.error ||
    data?.data?.message ||
    fallback
  );
};

const getArray = (value: any): any[] => {
  if (Array.isArray(value)) return value;

  if (Array.isArray(value?.data)) {
    return value.data;
  }

  if (Array.isArray(value?.content)) {
    return value.content;
  }

  if (Array.isArray(value?.data?.content)) {
    return value.data.content;
  }

  if (Array.isArray(value?.plans)) {
    return value.plans;
  }

  if (Array.isArray(value?.data?.plans)) {
    return value.data.plans;
  }

  return [];
};

const getField = (
  object: any,
  keys: string[]
): string => {
  for (const key of keys) {
    const value = object?.[key];

    if (
      value !== undefined &&
      value !== null &&
      String(value).trim() !== ''
    ) {
      return String(value);
    }
  }

  return '';
};

const normalizeOptions = (
  items: any[],
  codeKeys: string[],
  nameKeys: string[]
): SelectOption[] => {
  return items
    .map((item) => ({
      code: getField(item, codeKeys),
      name: getField(item, nameKeys),
    }))
    .filter((item) => item.code && item.name);
};

const initialMotorForm: MotorForm = {
  insuredName: '',
  phone: '',
  email: '',
  plateNumber: '',
  chassisNumber: '',
  engineCapacity: '',
  vehicleMake: '',
  vehicleModel: '',
  vehicleColor: '',
  yearOfMake: '',
  state: '',
  lga: '',
};

const initialPersonalForm: PersonalForm = {
  fullName: '',
  phone: '',
  address: '',
  dob: '',
  nextKinName: '',
  nextKinPhone: '',
  occupation: '',
};

// ----------------------------------------------------
// MAIN COMPONENT
// ----------------------------------------------------

const InsuranceScreen: React.FC<InsuranceScreenProps> = ({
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

  // --------------------------------------------------
  // GENERAL STATE
  // --------------------------------------------------

  const [insuranceType, setInsuranceType] =
    useState<InsuranceType>('motor');

  const [plans, setPlans] = useState<InsurancePlan[]>([]);
  const [selectedPlan, setSelectedPlan] =
    useState<InsurancePlan | null>(null);

  const [loadingPlans, setLoadingPlans] = useState(false);
  const [plansError, setPlansError] = useState('');

  const [motorForm, setMotorForm] =
    useState<MotorForm>(initialMotorForm);

  const [personalForm, setPersonalForm] =
    useState<PersonalForm>(initialPersonalForm);

  // --------------------------------------------------
  // MOTOR OPTIONS
  // --------------------------------------------------

  const [vehicleColors, setVehicleColors] =
    useState<SelectOption[]>([]);

  const [engineCapacities, setEngineCapacities] =
    useState<SelectOption[]>([]);

  const [states, setStates] =
    useState<SelectOption[]>([]);

  const [vehicleBrands, setVehicleBrands] =
    useState<SelectOption[]>([]);

  const [vehicleModels, setVehicleModels] =
    useState<SelectOption[]>([]);

  const [lgas, setLgas] =
    useState<SelectOption[]>([]);

  const [loadingOptions, setLoadingOptions] =
    useState(false);

  const [loadingModels, setLoadingModels] =
    useState(false);

  const [loadingLgas, setLoadingLgas] =
    useState(false);

  // --------------------------------------------------
  // DROPDOWN STATE
  // --------------------------------------------------

  const [pickerVisible, setPickerVisible] =
    useState(false);

  const [pickerTitle, setPickerTitle] =
    useState('');

  const [pickerOptions, setPickerOptions] =
    useState<SelectOption[]>([]);

  const [pickerValue, setPickerValue] =
    useState('');

  const pickerCallback = useRef<
    ((value: string) => void) | null
  >(null);

  // --------------------------------------------------
  // TRANSACTION PIN
  // --------------------------------------------------

  const [pinVisible, setPinVisible] =
    useState(false);

  const [transactionPin, setTransactionPin] =
    useState('');

  const [pinError, setPinError] = useState('');

  const pinInputRef = useRef<TextInput>(null);

  // --------------------------------------------------
  // PAYMENT RESULT
  // --------------------------------------------------

  const [processingVisible, setProcessingVisible] =
    useState(false);

  const [resultVisible, setResultVisible] =
    useState(false);

  const [paymentResult, setPaymentResult] =
    useState<PaymentResult | null>(null);

  const purchaseInProgress = useRef(false);

  // --------------------------------------------------
  // AUTH HEADERS
  // --------------------------------------------------

  const headers = useMemo(
    () => ({
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    }),
    [token]
  );

  // --------------------------------------------------
  // SELECTED AMOUNT
  // --------------------------------------------------

  const amount = Number(
    selectedPlan?.variation_amount ??
      selectedPlan?.amount ??
      0
  );

  // --------------------------------------------------
  // FORM UPDATE HELPERS
  // --------------------------------------------------

  const updateMotor = (
    key: keyof MotorForm,
    value: string
  ) => {
    setMotorForm((previous) => ({
      ...previous,
      [key]: value,
    }));
  };

  const updatePersonal = (
    key: keyof PersonalForm,
    value: string
  ) => {
    setPersonalForm((previous) => ({
      ...previous,
      [key]: value,
    }));
  };

  // --------------------------------------------------
  // LOAD INSURANCE PLANS
  // --------------------------------------------------

  const loadPlans = useCallback(
    async (type: InsuranceType) => {
      setLoadingPlans(true);
      setPlansError('');
      setPlans([]);
      setSelectedPlan(null);

      const serviceID = SERVICE_IDS[type];

      try {
        const response = await fetch(
          `${API}/insurance/plans?serviceID=${encodeURIComponent(
            serviceID
          )}`,
          {
            method: 'GET',
            headers: {
              Accept: 'application/json',
              Authorization: `Bearer ${token}`,
            },
          }
        );

        const data = await response.json();

        if (!response.ok || data?.success === false) {
          throw new Error(
            getMessage(
              data,
              'Unable to load insurance plans.'
            )
          );
        }

        const rows = getArray(data);

        const formattedPlans: InsurancePlan[] = rows
          .map((item: any) => ({
            ...item,
            variation_code: String(
              item?.variation_code || ''
            ),
            name: String(
              item?.name || 'Insurance plan'
            ),
          }))
          .filter(
            (item: InsurancePlan) =>
              item.variation_code &&
              Number(
                item.variation_amount ?? item.amount
              ) > 0
          );

        setPlans(formattedPlans);

        if (formattedPlans.length === 0) {
          setPlansError(
            'No insurance plans are currently available.'
          );
        }
      } catch (error: any) {
        setPlansError(
          error?.message ||
            'Unable to load insurance plans. Please try again.'
        );
      } finally {
        setLoadingPlans(false);
      }
    },
    [token]
  );

  // --------------------------------------------------
  // LOAD MOTOR INSURANCE OPTIONS
  // --------------------------------------------------

  const loadMotorOptions = useCallback(async () => {
    setLoadingOptions(true);

    try {
      const response = await fetch(
        `${API}/insurance/motor/options`,
        {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${token}`,
          },
        }
      );

      const data = await response.json();

      if (!response.ok || data?.success === false) {
        throw new Error(
          getMessage(
            data,
            'Unable to load vehicle options.'
          )
        );
      }

      const root = data?.data || data;

      setVehicleColors(
        normalizeOptions(
          root?.colors || [],
          [
            'ColourCode',
            'ColorCode',
            'code',
            'id',
          ],
          [
            'ColourName',
            'ColorName',
            'name',
            'label',
          ]
        )
      );

      setEngineCapacities(
        normalizeOptions(
          root?.engineCapacities || [],
          [
            'CapacityCode',
            'EngineCapacityCode',
            'code',
            'id',
          ],
          [
            'CapacityName',
            'EngineCapacityName',
            'name',
            'label',
          ]
        )
      );

      setStates(
        normalizeOptions(
          root?.states || [],
          [
            'StateCode',
            'code',
            'id',
          ],
          [
            'StateName',
            'name',
            'label',
          ]
        )
      );

      setVehicleBrands(
        normalizeOptions(
          root?.brands || [],
          [
            'VehicleMakeCode',
            'MakeCode',
            'code',
            'id',
          ],
          [
            'VehicleMakeName',
            'MakeName',
            'name',
            'label',
          ]
        )
      );
    } catch (error: any) {
      Alert.alert(
        'Vehicle options unavailable',
        error?.message ||
          'Unable to load vehicle options. Please try again.'
      );
    } finally {
      setLoadingOptions(false);
    }
  }, [token]);

  // --------------------------------------------------
  // LOAD VEHICLE MODELS
  // --------------------------------------------------

  const loadVehicleModels = async (makeCode: string) => {
    setVehicleModels([]);

    setMotorForm((previous) => ({
      ...previous,
      vehicleMake: makeCode,
      vehicleModel: '',
    }));

    if (!makeCode) return;

    setLoadingModels(true);

    try {
      const response = await fetch(
        `${API}/insurance/motor/models/${encodeURIComponent(
          makeCode
        )}`,
        {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${token}`,
          },
        }
      );

      const data = await response.json();

      if (!response.ok || data?.success === false) {
        throw new Error(
          getMessage(
            data,
            'Unable to load vehicle models.'
          )
        );
      }

      const rows = getArray(data?.data ?? data);

      setVehicleModels(
        normalizeOptions(
          rows,
          [
            'VehicleModelCode',
            'ModelCode',
            'code',
            'id',
          ],
          [
            'VehicleModelName',
            'ModelName',
            'name',
            'label',
          ]
        )
      );
    } catch (error: any) {
      Alert.alert(
        'Models unavailable',
        error?.message ||
          'Unable to load vehicle models.'
      );
    } finally {
      setLoadingModels(false);
    }
  };

  // --------------------------------------------------
  // LOAD STATE LGAS
  // --------------------------------------------------

  const loadStateLgas = async (stateCode: string) => {
    setLgas([]);

    setMotorForm((previous) => ({
      ...previous,
      state: stateCode,
      lga: '',
    }));

    if (!stateCode) return;

    setLoadingLgas(true);

    try {
      const response = await fetch(
        `${API}/insurance/motor/lga/${encodeURIComponent(
          stateCode
        )}`,
        {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${token}`,
          },
        }
      );

      const data = await response.json();

      if (!response.ok || data?.success === false) {
        throw new Error(
          getMessage(
            data,
            'Unable to load local government areas.'
          )
        );
      }

      let rows: any[] = [];

      if (Array.isArray(data)) {
        rows = data;
      } else if (Array.isArray(data?.data)) {
        rows = data.data;
      } else if (Array.isArray(data?.data?.content)) {
        rows = data.data.content;
      } else if (Array.isArray(data?.content)) {
        rows = data.content;
      }

      setLgas(
        normalizeOptions(
          rows,
          [
            'LGACode',
            'LgaCode',
            'code',
            'id',
          ],
          [
            'LGAName',
            'LgaName',
            'name',
            'label',
          ]
        )
      );
    } catch (error: any) {
      Alert.alert(
        'LGA list unavailable',
        error?.message ||
          'Unable to load local government areas.'
      );
    } finally {
      setLoadingLgas(false);
    }
  };

  // --------------------------------------------------
  // INITIAL LOAD
  // --------------------------------------------------

  useEffect(() => {
    loadPlans(insuranceType);
  }, [insuranceType, loadPlans]);

  useEffect(() => {
    loadMotorOptions();
  }, [loadMotorOptions]);

  // --------------------------------------------------
  // DROPDOWN HELPER
  // --------------------------------------------------

  const openPicker = (
    title: string,
    options: SelectOption[],
    currentValue: string,
    callback: (value: string) => void
  ) => {
    if (!options.length) {
      Alert.alert(
        'Options unavailable',
        'There are no options available. Please refresh and try again.'
      );
      return;
    }

    setPickerTitle(title);
    setPickerOptions(options);
    setPickerValue(currentValue);
    pickerCallback.current = callback;
    setPickerVisible(true);
  };

  const choosePickerOption = (value: string) => {
    pickerCallback.current?.(value);
    setPickerVisible(false);
  };

  const getOptionName = (
    options: SelectOption[],
    code: string
  ) => {
    return (
      options.find((item) => item.code === code)?.name ||
      ''
    );
  };

  // --------------------------------------------------
  // FORM VALIDATION
  // --------------------------------------------------

  const requiredMotorFields: (keyof MotorForm)[] = [
    'insuredName',
    'phone',
    'email',
    'plateNumber',
    'chassisNumber',
    'engineCapacity',
    'vehicleMake',
    'vehicleModel',
    'vehicleColor',
    'yearOfMake',
    'state',
    'lga',
  ];

  const motorFieldsValid = requiredMotorFields.every(
    (key) => String(motorForm[key]).trim().length > 0
  );

  const personalFieldsValid = Object.values(
    personalForm
  ).every((value) => String(value).trim().length > 0);

  const phoneIsValid = (value: string) => {
    const digits = value.replace(/\D/g, '');
    return /^\d{10,11}$/.test(digits);
  };

  const emailIsValid = (value: string) => {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
  };

  const currentFormValid =
    insuranceType === 'motor'
      ? motorFieldsValid &&
        phoneIsValid(motorForm.phone) &&
        emailIsValid(motorForm.email)
      : personalFieldsValid &&
        phoneIsValid(personalForm.phone) &&
        phoneIsValid(personalForm.nextKinPhone);

  const canContinue =
    !!selectedPlan && currentFormValid;

  // --------------------------------------------------
  // OPEN PIN SCREEN
  // --------------------------------------------------

  const openPinScreen = () => {
    if (!selectedPlan) {
      Alert.alert(
        'Select an insurance plan',
        'Please select an insurance plan before continuing.'
      );
      return;
    }

    if (!currentFormValid) {
      Alert.alert(
        'Incomplete information',
        insuranceType === 'motor'
          ? 'Please complete all motor insurance fields and check your phone number and email address.'
          : 'Please complete all personal accident insurance fields and check both phone numbers.'
      );
      return;
    }

    setTransactionPin('');
    setPinError('');
    setPinVisible(true);
  };

  // --------------------------------------------------
  // PURCHASE INSURANCE
  // --------------------------------------------------

  const purchaseInsurance = async () => {
    if (purchaseInProgress.current) return;

    if (!/^\d{4}$/.test(transactionPin)) {
      setPinError(
        'Please enter your four-digit transaction PIN.'
      );
      return;
    }

    if (!selectedPlan) {
      setPinError('Please select an insurance plan.');
      return;
    }

    purchaseInProgress.current = true;

    setPinVisible(false);
    setProcessingVisible(true);
    setPinError('');

    // Keep the website's exact payload keys.
    const payload: Record<string, any> =
      insuranceType === 'motor'
        ? {
            serviceID: 'ui-insure',
            variation_code: selectedPlan.variation_code,
            transaction_pin: transactionPin,

            billersCode: motorForm.plateNumber.trim(),
            phone: motorForm.phone.trim(),
            Insured_Name: motorForm.insuredName.trim(),
            email: motorForm.email.trim(),

            engine_capacity: motorForm.engineCapacity,
            Chasis_Number: motorForm.chassisNumber.trim(),
            Plate_Number: motorForm.plateNumber.trim(),

            vehicle_make: motorForm.vehicleMake,
            vehicle_color: motorForm.vehicleColor,
            vehicle_model: motorForm.vehicleModel,

            YearofMake: motorForm.yearOfMake.trim(),
            state: motorForm.state,
            lga: motorForm.lga,
          }
        : {
            serviceID: 'personal-accident-insurance',
            variation_code: selectedPlan.variation_code,
            transaction_pin: transactionPin,

            billersCode: personalForm.fullName.trim(),
            phone: personalForm.phone.trim(),

            full_name: personalForm.fullName.trim(),
            address: personalForm.address.trim(),
            dob: personalForm.dob,

            next_kin_name:
              personalForm.nextKinName.trim(),

            next_kin_phone:
              personalForm.nextKinPhone.trim(),

            business_occupation:
              personalForm.occupation.trim(),
          };

    try {
      const response = await fetch(`${API}/insurance`, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });

      const data = await response.json();

      const rawStatus = String(
        data?.status ||
          data?.data?.status ||
          ''
      ).toLowerCase();

      const reference =
        data?.reference ||
        data?.transaction_reference ||
        data?.data?.reference ||
        data?.data?.transaction_reference ||
        undefined;

      const requestId =
        data?.requestId ||
        data?.request_id ||
        data?.data?.requestId ||
        data?.data?.request_id ||
        undefined;

      let status: PaymentStatus = 'unknown';

      if (
        data?.success === true &&
        [
          'success',
          'successful',
          'completed',
        ].includes(rawStatus)
      ) {
        status = 'completed';
      } else if (
        [
          'success',
          'successful',
          'completed',
        ].includes(rawStatus)
      ) {
        status = 'completed';
      } else if (
        [
          'pending',
          'processing',
          'queued',
          'initiated',
        ].includes(rawStatus) ||
        response.status === 202
      ) {
        status = 'pending';
      } else if (
        [
          'failed',
          'failure',
          'rejected',
        ].includes(rawStatus)
      ) {
        status = 'failed';
      } else if (
        data?.success === false &&
        response.status >= 400
      ) {
        status = 'failed';
      }

      const message =
        getMessage(
          data,
          status === 'completed'
            ? 'Your insurance payment was successful.'
            : status === 'pending'
            ? 'Your insurance payment is being processed.'
            : status === 'failed'
            ? 'Your insurance payment could not be completed.'
            : 'We could not confirm the payment status. Please check your transaction history.'
        );

      setPaymentResult({
        status,
        reference,
        requestId,
        message,
        amount,
      });

      setProcessingVisible(false);
      setResultVisible(true);

    } catch (error: any) {
      // A network interruption does not prove that the
      // provider did not receive the purchase request.
      // Therefore show UNKNOWN instead of asking the
      // customer to submit another payment immediately.

      setProcessingVisible(false);

      setPaymentResult({
        status: 'unknown',
        amount,
        message:
          'We could not confirm the payment response. Please check your transaction history before trying again. Do not submit another payment until you confirm the status of this transaction.',
      });

      setResultVisible(true);

    } finally {
      setTransactionPin('');
      purchaseInProgress.current = false;
    }
  };

  // --------------------------------------------------
  // CLOSE PAYMENT RESULT
  // --------------------------------------------------

  const closeResult = () => {
    const completed =
      paymentResult?.status === 'completed';

    setResultVisible(false);

    if (completed) {
      onComplete?.();
    }
  };

  // --------------------------------------------------
  // INPUT FIELD COMPONENT
  // --------------------------------------------------

  const renderField = (
    label: string,
    value: string,
    onChangeText: (value: string) => void,
    placeholder = '',
    keyboardType:
      | 'default'
      | 'numeric'
      | 'phone-pad'
      | 'email-address' = 'default',
    autoCapitalize:
      | 'none'
      | 'sentences'
      | 'words'
      | 'characters' = 'sentences'
  ) => {
    return (
      <View style={styles.field}>
        <Text style={styles.label}>{label}</Text>

        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.textMuted}
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize}
          style={styles.input}
        />
      </View>
    );
  };

  // --------------------------------------------------
  // SELECT FIELD COMPONENT
  // --------------------------------------------------

  const renderSelect = (
    label: string,
    value: string,
    options: SelectOption[],
    onSelect: (value: string) => void,
    disabled = false,
    loading = false
  ) => {
    const selectedName = getOptionName(
      options,
      value
    );

    return (
      <View style={styles.field}>
        <Text style={styles.label}>{label}</Text>

        <TouchableOpacity
          activeOpacity={0.7}
          disabled={disabled || loading}
          onPress={() =>
            openPicker(
              label,
              options,
              value,
              onSelect
            )
          }
          style={[
            styles.selectButton,
            (disabled || loading) && styles.disabled,
          ]}
        >
          <Text
            style={[
              styles.selectText,
              !selectedName && styles.placeholderText,
            ]}
          >
            {loading
              ? 'Loading...'
              : selectedName || `Select ${label.toLowerCase()}`}
          </Text>

          {loading ? (
            <ActivityIndicator
              size="small"
              color={colors.primary}
            />
          ) : (
            <Text style={styles.selectArrow}>⌄</Text>
          )}
        </TouchableOpacity>
      </View>
    );
  };

  // --------------------------------------------------
  // RENDER MOTOR FORM
  // --------------------------------------------------

  const renderMotorForm = () => {
    return (
      <>
        <Text style={styles.sectionTitle}>
          Insured person details
        </Text>

        {renderField(
          'Insured full name',
          motorForm.insuredName,
          (value) => updateMotor('insuredName', value),
          'Enter insured full name'
        )}

        {renderField(
          'Phone number',
          motorForm.phone,
          (value) =>
            updateMotor(
              'phone',
              value.replace(/\D/g, '').slice(0, 11)
            ),
          '08012345678',
          'phone-pad'
        )}

        {renderField(
          'Email address',
          motorForm.email,
          (value) => updateMotor('email', value),
          'example@email.com',
          'email-address',
          'none'
        )}

        <Text style={styles.sectionTitle}>
          Vehicle information
        </Text>

        {renderField(
          'Vehicle plate number',
          motorForm.plateNumber,
          (value) =>
            updateMotor(
              'plateNumber',
              value.toUpperCase()
            ),
          'Enter vehicle plate number',
          'default',
          'characters'
        )}

        {renderField(
          'Chassis number',
          motorForm.chassisNumber,
          (value) =>
            updateMotor(
              'chassisNumber',
              value.toUpperCase()
            ),
          'Enter chassis number',
          'default',
          'characters'
        )}

        {renderSelect(
          'Engine capacity',
          motorForm.engineCapacity,
          engineCapacities,
          (value) =>
            updateMotor('engineCapacity', value),
          loadingOptions
        )}

        {renderSelect(
          'Vehicle make',
          motorForm.vehicleMake,
          vehicleBrands,
          loadVehicleModels,
          loadingOptions
        )}

        {renderSelect(
          'Vehicle model',
          motorForm.vehicleModel,
          vehicleModels,
          (value) =>
            updateMotor('vehicleModel', value),
          !motorForm.vehicleMake,
          loadingModels
        )}

        {renderSelect(
          'Vehicle colour',
          motorForm.vehicleColor,
          vehicleColors,
          (value) =>
            updateMotor('vehicleColor', value),
          loadingOptions
        )}

        {renderField(
          'Year of manufacture',
          motorForm.yearOfMake,
          (value) =>
            updateMotor(
              'yearOfMake',
              value.replace(/\D/g, '').slice(0, 4)
            ),
          'e.g. 2022',
          'numeric'
        )}

        <Text style={styles.sectionTitle}>
          Vehicle location
        </Text>

        {renderSelect(
          'State',
          motorForm.state,
          states,
          loadStateLgas,
          loadingOptions
        )}

        {renderSelect(
          'Local government area',
          motorForm.lga,
          lgas,
          (value) => updateMotor('lga', value),
          !motorForm.state,
          loadingLgas
        )}

        <TouchableOpacity
          onPress={loadMotorOptions}
          disabled={loadingOptions}
          style={styles.refreshButton}
        >
          {loadingOptions ? (
            <ActivityIndicator
              color={colors.primary}
              size="small"
            />
          ) : (
            <Text style={styles.refreshText}>
              Refresh vehicle options
            </Text>
          )}
        </TouchableOpacity>
      </>
    );
  };

  // --------------------------------------------------
  // RENDER PERSONAL ACCIDENT FORM
  // --------------------------------------------------

  const renderPersonalForm = () => {
    return (
      <>
        <Text style={styles.sectionTitle}>
          Personal details
        </Text>

        {renderField(
          'Full name',
          personalForm.fullName,
          (value) =>
            updatePersonal('fullName', value),
          'Enter your full name'
        )}

        {renderField(
          'Phone number',
          personalForm.phone,
          (value) =>
            updatePersonal(
              'phone',
              value.replace(/\D/g, '').slice(0, 11)
            ),
          '08012345678',
          'phone-pad'
        )}

        {renderField(
          'Residential address',
          personalForm.address,
          (value) =>
            updatePersonal('address', value),
          'Enter your residential address'
        )}

        {renderField(
          'Date of birth',
          personalForm.dob,
          (value) =>
            updatePersonal('dob', value),
          'YYYY-MM-DD'
        )}

        <Text style={styles.sectionTitle}>
          Next of kin details
        </Text>

        {renderField(
          'Next of kin full name',
          personalForm.nextKinName,
          (value) =>
            updatePersonal('nextKinName', value),
          'Enter next of kin full name'
        )}

        {renderField(
          'Next of kin phone number',
          personalForm.nextKinPhone,
          (value) =>
            updatePersonal(
              'nextKinPhone',
              value.replace(/\D/g, '').slice(0, 11)
            ),
          '08012345678',
          'phone-pad'
        )}

        <Text style={styles.sectionTitle}>
          Employment details
        </Text>

        {renderField(
          'Occupation',
          personalForm.occupation,
          (value) =>
            updatePersonal('occupation', value),
          'Enter your occupation'
        )}
      </>
    );
  };

  // --------------------------------------------------
  // MAIN SCREEN
  // --------------------------------------------------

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
          <Text style={styles.backIcon}>‹</Text>
        </TouchableOpacity>

        <View style={styles.headerText}>
          <Text style={styles.brand}>ZENIMONIES</Text>

          <Text style={styles.heading}>
            Insurance
          </Text>

          <Text style={styles.subheading}>
            Protect what matters to you.
          </Text>
        </View>
      </View>

      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        <View style={styles.introCard}>
          <Text style={styles.introTitle}>
            Insurance services
          </Text>

          <Text style={styles.helper}>
            Choose an insurance product, select your
            preferred plan and complete the required
            information to continue.
          </Text>
        </View>

        {/* INSURANCE TYPE */}

        <Text style={styles.sectionTitle}>
          Select insurance type
        </Text>

        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => setInsuranceType('motor')}
          style={[
            styles.typeCard,
            insuranceType === 'motor' &&
              styles.selectedCard,
          ]}
        >
          <View style={styles.typeIcon}>
            <Text style={styles.typeEmoji}>🚗</Text>
          </View>

          <View style={styles.typeDetails}>
            <Text style={styles.cardTitle}>
              Motor Insurance
            </Text>

            <Text style={styles.helper}>
              Insurance cover for your vehicle.
            </Text>
          </View>

          <Text style={styles.check}>
            {insuranceType === 'motor' ? '✓' : '○'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() =>
            setInsuranceType('personal')
          }
          style={[
            styles.typeCard,
            insuranceType === 'personal' &&
              styles.selectedCard,
          ]}
        >
          <View style={styles.typeIcon}>
            <Text style={styles.typeEmoji}>🛡️</Text>
          </View>

          <View style={styles.typeDetails}>
            <Text style={styles.cardTitle}>
              Personal Accident Insurance
            </Text>

            <Text style={styles.helper}>
              Personal accident insurance protection.
            </Text>
          </View>

          <Text style={styles.check}>
            {insuranceType === 'personal' ? '✓' : '○'}
          </Text>
        </TouchableOpacity>

        {/* PLANS */}

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>
            Available plans
          </Text>

          <TouchableOpacity
            onPress={() => loadPlans(insuranceType)}
            disabled={loadingPlans}
          >
            <Text style={styles.refreshText}>
              Refresh
            </Text>
          </TouchableOpacity>
        </View>

        {loadingPlans ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator
              size="large"
              color={colors.primary}
            />

            <Text style={styles.helper}>
              Loading insurance plans...
            </Text>
          </View>
        ) : plansError ? (
          <View style={styles.errorCard}>
            <Text style={styles.errorText}>
              {plansError}
            </Text>

            <TouchableOpacity
              onPress={() => loadPlans(insuranceType)}
              style={styles.retryButton}
            >
              <Text style={styles.retryText}>
                Try again
              </Text>
            </TouchableOpacity>
          </View>
        ) : (
          plans.map((item) => {
            const isSelected =
              selectedPlan?.variation_code ===
              item.variation_code;

            const planAmount = Number(
              item.variation_amount ??
                item.amount ??
                0
            );

            return (
              <TouchableOpacity
                key={item.variation_code}
                activeOpacity={0.8}
                onPress={() => setSelectedPlan(item)}
                style={[
                  styles.planCard,
                  isSelected && styles.selectedCard,
                ]}
              >
                <View style={styles.planDetails}>
                  <Text style={styles.cardTitle}>
                    {item.name}
                  </Text>

                  <Text style={styles.planPrice}>
                    {formatNaira(planAmount)}
                  </Text>
                </View>

                <Text style={styles.check}>
                  {isSelected ? '✓' : '○'}
                </Text>
              </TouchableOpacity>
            );
          })
        )}

        {/* FORM */}

        {!!selectedPlan && (
          <View style={styles.formSection}>
            <Text style={styles.sectionTitle}>
              {insuranceType === 'motor'
                ? 'Motor insurance information'
                : 'Personal accident information'}
            </Text>

            {insuranceType === 'motor'
              ? renderMotorForm()
              : renderPersonalForm()}

            {/* PAYMENT SUMMARY */}

            <View style={styles.summaryCard}>
              <Text style={styles.summaryTitle}>
                Payment summary
              </Text>

              <View style={styles.summaryRow}>
                <Text style={styles.helper}>
                  Insurance type
                </Text>

                <Text style={styles.summaryValue}>
                  {insuranceType === 'motor'
                    ? 'Motor Insurance'
                    : 'Personal Accident'}
                </Text>
              </View>

              <View style={styles.summaryRow}>
                <Text style={styles.helper}>
                  Selected plan
                </Text>

                <Text style={styles.summaryValue}>
                  {selectedPlan.name}
                </Text>
              </View>

              <View style={styles.summaryDivider} />

              <View style={styles.summaryRow}>
                <Text style={styles.totalLabel}>
                  Total amount
                </Text>

                <Text style={styles.totalAmount}>
                  {formatNaira(amount)}
                </Text>
              </View>
            </View>

            <TouchableOpacity
              activeOpacity={0.85}
              onPress={openPinScreen}
              disabled={!canContinue}
              style={[
                styles.primaryButton,
                !canContinue && styles.disabledButton,
              ]}
            >
              <Text style={styles.primaryButtonText}>
                Continue to payment
              </Text>
            </TouchableOpacity>

            <Text style={styles.securityNote}>
              Your transaction will be processed securely.
            </Text>
          </View>
        )}
      </ScrollView>

      {/* ------------------------------------------------
          DROPDOWN MODAL
      ------------------------------------------------ */}

      <Modal
        visible={pickerVisible}
        transparent
        animationType="slide"
        onRequestClose={() =>
          setPickerVisible(false)
        }
      >
        <View style={styles.pickerOverlay}>
          <View style={styles.pickerModal}>
            <View style={styles.pickerHeader}>
              <Text style={styles.pickerTitle}>
                Select {pickerTitle}
              </Text>

              <TouchableOpacity
                onPress={() =>
                  setPickerVisible(false)
                }
              >
                <Text style={styles.closeText}>
                  ✕
                </Text>
              </TouchableOpacity>
            </View>

            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {pickerOptions.map((item) => (
                <TouchableOpacity
                  key={item.code}
                  onPress={() =>
                    choosePickerOption(item.code)
                  }
                  style={[
                    styles.pickerOption,
                    pickerValue === item.code &&
                      styles.pickerOptionActive,
                  ]}
                >
                  <Text style={styles.pickerOptionText}>
                    {item.name}
                  </Text>

                  {pickerValue === item.code && (
                    <Text style={styles.check}>
                      ✓
                    </Text>
                  )}
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ------------------------------------------------
          FULL SCREEN TRANSACTION PIN
      ------------------------------------------------ */}

      <Modal
        visible={pinVisible}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={() =>
          setPinVisible(false)
        }
      >
        <SafeAreaView style={styles.modalScreen}>
          <View style={styles.modalHeader}>
            <TouchableOpacity
              onPress={() => setPinVisible(false)}
              style={styles.modalBackButton}
            >
              <Text style={styles.backIcon}>‹</Text>
            </TouchableOpacity>

            <Text style={styles.modalHeaderTitle}>
              Transaction PIN
            </Text>

            <View style={styles.headerSpacer} />
          </View>

          <KeyboardAvoidingView
            style={styles.pinContent}
            behavior={
              Platform.OS === 'ios'
                ? 'padding'
                : undefined
            }
          >
            <Text style={styles.brand}>
              ZENIMONIES
            </Text>

            <Text style={styles.pinHeading}>
              Enter your transaction PIN
            </Text>

            <Text style={styles.helper}>
              Confirm your insurance payment securely.
            </Text>

            <TouchableOpacity
              activeOpacity={1}
              style={styles.pinBoxes}
              onPress={() =>
                pinInputRef.current?.focus()
              }
            >
              {[0, 1, 2, 3].map((index) => (
                <View
                  key={index}
                  style={[
                    styles.pinBox,
                    index === transactionPin.length &&
                      styles.pinBoxActive,
                  ]}
                >
                  <Text style={styles.pinDot}>
                    {transactionPin.length > index
                      ? '•'
                      : ''}
                  </Text>
                </View>
              ))}

              <TextInput
                ref={pinInputRef}
                value={transactionPin}
                onChangeText={(value) => {
                  setTransactionPin(
                    value
                      .replace(/\D/g, '')
                      .slice(0, 4)
                  );

                  setPinError('');
                }}
                keyboardType="number-pad"
                secureTextEntry
                maxLength={4}
                autoFocus
                caretHidden
                contextMenuHidden
                style={styles.hiddenPinInput}
              />
            </TouchableOpacity>

            {!!pinError && (
              <Text style={styles.errorText}>
                {pinError}
              </Text>
            )}

            <View style={styles.pinAmountCard}>
              <Text style={styles.helper}>
                Amount to pay
              </Text>

              <Text style={styles.pinAmount}>
                {formatNaira(amount)}
              </Text>
            </View>

            <TouchableOpacity
              activeOpacity={0.85}
              onPress={purchaseInsurance}
              disabled={transactionPin.length !== 4}
              style={[
                styles.primaryButton,
                transactionPin.length !== 4 &&
                  styles.disabledButton,
              ]}
            >
              <Text style={styles.primaryButtonText}>
                Confirm payment
              </Text>
            </TouchableOpacity>

            <Text style={styles.securityNote}>
              Your transaction PIN is protected.
            </Text>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>

      {/* ------------------------------------------------
          FULL SCREEN PROCESSING
      ------------------------------------------------ */}

      <Modal
        visible={processingVisible}
        animationType="fade"
        presentationStyle="fullScreen"
      >
        <SafeAreaView style={styles.processingScreen}>
          <ActivityIndicator
            size="large"
            color={colors.primary}
          />

          <Text style={styles.brand}>
            ZENIMONIES
          </Text>

          <Text style={styles.pinHeading}>
            Processing payment
          </Text>

          <Text style={styles.processingMessage}>
            Please wait while we process your insurance
            payment. Do not close the app.
          </Text>
        </SafeAreaView>
      </Modal>

      {/* ------------------------------------------------
          FULL SCREEN PAYMENT RESULT
      ------------------------------------------------ */}

      <Modal
        visible={resultVisible}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={() =>
          setResultVisible(false)
        }
      >
        <SafeAreaView style={styles.modalScreen}>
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
            <Text style={styles.brand}>
              ZENIMONIES
            </Text>

            <View
              style={[
                styles.resultIcon,
                paymentResult?.status === 'failed' &&
                  styles.failedResultIcon,
              ]}
            >
              <Text style={styles.resultIconText}>
                {paymentResult?.status === 'completed'
                  ? '✓'
                  : paymentResult?.status === 'failed'
                  ? '×'
                  : '…'}
              </Text>
            </View>

            <Text style={styles.resultHeading}>
              {paymentResult?.status === 'completed'
                ? 'Payment successful'
                : paymentResult?.status === 'failed'
                ? 'Payment failed'
                : paymentResult?.status === 'pending'
                ? 'Payment processing'
                : 'Payment status unavailable'}
            </Text>

            <Text style={styles.resultMessage}>
              {paymentResult?.message}
            </Text>

            {paymentResult?.amount !== undefined && (
              <View style={styles.resultInfoCard}>
                <Text style={styles.helper}>
                  Amount
                </Text>

                <Text style={styles.resultAmount}>
                  {formatNaira(
                    paymentResult.amount
                  )}
                </Text>
              </View>
            )}

            {!!paymentResult?.reference && (
              <View style={styles.resultInfoCard}>
                <Text style={styles.helper}>
                  Transaction reference
                </Text>

                <Text
                  selectable
                  style={styles.referenceText}
                >
                  {paymentResult.reference}
                </Text>
              </View>
            )}

            {!!paymentResult?.requestId && (
              <View style={styles.resultInfoCard}>
                <Text style={styles.helper}>
                  Request ID
                </Text>

                <Text
                  selectable
                  style={styles.referenceText}
                >
                  {paymentResult.requestId}
                </Text>
              </View>
            )}

            {paymentResult?.status === 'pending' && (
              <View style={styles.noticeCard}>
                <Text style={styles.noticeText}>
                  Your payment is still being processed.
                  Please check your transaction history
                  for updates. Do not submit another
                  payment while this transaction is pending.
                </Text>
              </View>
            )}

            {paymentResult?.status === 'unknown' && (
              <View style={styles.noticeCard}>
                <Text style={styles.noticeText}>
                  We could not confirm the payment status.
                  Check your transaction history before
                  attempting another payment.
                </Text>
              </View>
            )}

            <TouchableOpacity
              activeOpacity={0.85}
              onPress={closeResult}
              style={styles.primaryButton}
            >
              <Text style={styles.primaryButtonText}>
                {paymentResult?.status === 'completed'
                  ? 'Done'
                  : 'Close'}
              </Text>
            </TouchableOpacity>
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
};

// ----------------------------------------------------
// STYLES
// ----------------------------------------------------

const createStyles = (
  c: any,
  dark: boolean
) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: c.background,
    },

    header: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingVertical: 14,
      gap: 12,
    },

    backButton: {
      width: 42,
      height: 42,
      borderRadius: 13,
      backgroundColor: c.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },

    backIcon: {
      fontSize: 32,
      lineHeight: 36,
      color: c.text,
    },

    headerText: {
      flex: 1,
    },

    brand: {
      fontSize: 12,
      fontWeight: '900',
      letterSpacing: 1.5,
      color: c.primary,
    },

    heading: {
      fontSize: 24,
      fontWeight: '900',
      color: c.text,
      marginTop: 3,
    },

    subheading: {
      fontSize: 13,
      color: c.textMuted,
      marginTop: 3,
    },

    content: {
      paddingHorizontal: 16,
      paddingTop: 5,
      paddingBottom: 45,
    },

    introCard: {
      backgroundColor: c.surface,
      borderRadius: 16,
      padding: 17,
      marginBottom: 18,
      borderWidth: 1,
      borderColor: c.border,
    },

    introTitle: {
      fontSize: 17,
      fontWeight: '900',
      color: c.text,
      marginBottom: 7,
    },

    helper: {
      fontSize: 13,
      lineHeight: 20,
      color: c.textMuted,
    },

    sectionTitle: {
      fontSize: 16,
      fontWeight: '900',
      color: c.text,
      marginTop: 19,
      marginBottom: 11,
    },

    sectionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 10,
    },

    refreshButton: {
      alignSelf: 'flex-start',
      paddingVertical: 12,
    },

    refreshText: {
      color: c.primary,
      fontSize: 13,
      fontWeight: '800',
    },

    typeCard: {
      flexDirection: 'row',
      alignItems: 'center',
      padding: 14,
      borderRadius: 15,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface,
      marginBottom: 10,
    },

    selectedCard: {
      borderColor: c.primary,
      borderWidth: 1.7,
      backgroundColor: dark
        ? '#173729'
        : '#F0F8F2',
    },

    typeIcon: {
      width: 44,
      height: 44,
      borderRadius: 13,
      backgroundColor: dark
        ? '#203D30'
        : '#EAF5EE',
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: 12,
    },

    typeEmoji: {
      fontSize: 23,
    },

    typeDetails: {
      flex: 1,
    },

    cardTitle: {
      fontSize: 14,
      fontWeight: '800',
      color: c.text,
    },

    check: {
      fontSize: 21,
      fontWeight: '900',
      color: c.primary,
      marginLeft: 10,
    },

    planCard: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: c.surface,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: c.border,
      padding: 15,
      marginBottom: 9,
    },

    planDetails: {
      flex: 1,
    },

    planPrice: {
      color: c.primary,
      fontSize: 15,
      fontWeight: '900',
      marginTop: 7,
    },

    loadingBox: {
      padding: 25,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 12,
    },

    errorCard: {
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 13,
      padding: 15,
      gap: 12,
    },

    errorText: {
      color: c.error || '#C0392B',
      fontSize: 13,
      lineHeight: 20,
    },

    retryButton: {
      alignSelf: 'flex-start',
      paddingVertical: 8,
      paddingHorizontal: 14,
      backgroundColor: c.primary,
      borderRadius: 9,
    },

    retryText: {
      color: c.white || '#FFFFFF',
      fontWeight: '800',
    },

    formSection: {
      marginTop: 10,
    },

    field: {
      marginBottom: 4,
      marginTop: 10,
    },

    label: {
      fontSize: 13,
      fontWeight: '800',
      color: c.text,
      marginBottom: 7,
    },

    input: {
      minHeight: 50,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 12,
      paddingHorizontal: 14,
      backgroundColor: c.surface,
      color: c.text,
      fontSize: 14,
    },

    selectButton: {
      minHeight: 50,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 12,
      paddingHorizontal: 14,
      backgroundColor: c.surface,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },

    selectText: {
      color: c.text,
      fontSize: 14,
      flex: 1,
    },

    placeholderText: {
      color: c.textMuted,
    },

    selectArrow: {
      fontSize: 21,
      color: c.textMuted,
      marginLeft: 10,
    },

    disabled: {
      opacity: 0.5,
    },

    summaryCard: {
      backgroundColor: c.surface,
      borderRadius: 15,
      padding: 16,
      marginTop: 24,
      borderWidth: 1,
      borderColor: c.border,
    },

    summaryTitle: {
      fontSize: 16,
      fontWeight: '900',
      color: c.text,
      marginBottom: 12,
    },

    summaryRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
      marginTop: 10,
    },

    summaryValue: {
      fontSize: 13,
      fontWeight: '800',
      color: c.text,
      textAlign: 'right',
      flexShrink: 1,
    },

    summaryDivider: {
      height: 1,
      backgroundColor: c.border,
      marginTop: 15,
      marginBottom: 5,
    },

    totalLabel: {
      fontSize: 14,
      fontWeight: '900',
      color: c.text,
    },

    totalAmount: {
      fontSize: 19,
      fontWeight: '900',
      color: c.primary,
    },

    primaryButton: {
      minHeight: 53,
      borderRadius: 13,
      backgroundColor: c.primary,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 18,
      marginTop: 20,
    },

    primaryButtonText: {
      fontSize: 15,
      fontWeight: '900',
      color: c.white || '#FFFFFF',
    },

    disabledButton: {
      opacity: 0.45,
    },

    securityNote: {
      fontSize: 12,
      color: c.textMuted,
      textAlign: 'center',
      marginTop: 13,
      lineHeight: 19,
    },

    // Dropdown modal

    pickerOverlay: {
      flex: 1,
      justifyContent: 'flex-end',
      backgroundColor: 'rgba(0,0,0,0.48)',
    },

    pickerModal: {
      maxHeight: '75%',
      backgroundColor: c.background,
      borderTopLeftRadius: 22,
      borderTopRightRadius: 22,
      paddingHorizontal: 17,
      paddingTop: 18,
      paddingBottom: 25,
    },

    pickerHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingBottom: 15,
    },

    pickerTitle: {
      fontSize: 17,
      fontWeight: '900',
      color: c.text,
    },

    closeText: {
      fontSize: 20,
      fontWeight: '800',
      color: c.textMuted,
      padding: 5,
    },

    pickerOption: {
      minHeight: 48,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.border,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 10,
    },

    pickerOptionActive: {
      backgroundColor: dark
        ? '#173729'
        : '#EAF5EE',
    },

    pickerOptionText: {
      fontSize: 14,
      color: c.text,
    },

    // PIN modal

    modalScreen: {
      flex: 1,
      backgroundColor: c.background,
    },

    modalHeader: {
      height: 58,
      paddingHorizontal: 17,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.border,
    },

    modalBackButton: {
      width: 35,
      height: 40,
      justifyContent: 'center',
    },

    modalHeaderTitle: {
      fontSize: 16,
      fontWeight: '900',
      color: c.text,
    },

    headerSpacer: {
      width: 35,
    },

    pinContent: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 25,
    },

    pinHeading: {
      fontSize: 21,
      fontWeight: '900',
      color: c.text,
      textAlign: 'center',
      marginTop: 13,
      marginBottom: 8,
    },

    pinBoxes: {
      flexDirection: 'row',
      justifyContent: 'center',
      gap: 13,
      marginTop: 30,
      marginBottom: 10,
      position: 'relative',
    },

    pinBox: {
      width: 55,
      height: 61,
      borderRadius: 13,
      borderWidth: 1.5,
      borderColor: c.border,
      backgroundColor: c.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },

    pinBoxActive: {
      borderColor: c.primary,
      borderWidth: 2,
    },

    pinDot: {
      fontSize: 29,
      fontWeight: '800',
      color: c.text,
    },

    hiddenPinInput: {
      position: 'absolute',
      width: 1,
      height: 1,
      opacity: 0,
    },

    pinAmountCard: {
      width: '100%',
      backgroundColor: c.surface,
      borderRadius: 15,
      padding: 18,
      alignItems: 'center',
      marginTop: 25,
      borderWidth: 1,
      borderColor: c.border,
    },

    pinAmount: {
      fontSize: 22,
      fontWeight: '900',
      color: c.primary,
      marginTop: 8,
    },

    // Processing modal

    processingScreen: {
      flex: 1,
      backgroundColor: c.background,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 30,
      gap: 15,
    },

    processingMessage: {
      color: c.textMuted,
      fontSize: 14,
      lineHeight: 22,
      textAlign: 'center',
      marginTop: 3,
    },

    // Result modal

    resultContent: {
      flexGrow: 1,
      alignItems: 'center',
      paddingHorizontal: 24,
      paddingTop: 35,
      paddingBottom: 45,
    },

    resultIcon: {
      width: 82,
      height: 82,
      borderRadius: 41,
      backgroundColor: dark
        ? '#173729'
        : '#EAF5EE',
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 28,
      marginBottom: 15,
    },

    failedResultIcon: {
      backgroundColor: dark
        ? '#492626'
        : '#FCECEC',
    },

    resultIconText: {
      fontSize: 40,
      fontWeight: '900',
      color: c.primary,
    },

    resultHeading: {
      fontSize: 22,
      fontWeight: '900',
      color: c.text,
      textAlign: 'center',
      marginTop: 8,
    },

    resultMessage: {
      fontSize: 14,
      lineHeight: 22,
      color: c.textMuted,
      textAlign: 'center',
      marginTop: 10,
    },

    resultInfoCard: {
      width: '100%',
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 14,
      padding: 16,
      marginTop: 16,
    },

    resultAmount: {
      fontSize: 20,
      fontWeight: '900',
      color: c.primary,
      marginTop: 7,
    },

    referenceText: {
      fontSize: 13,
      fontWeight: '800',
      color: c.text,
      marginTop: 7,
    },

    noticeCard: {
      width: '100%',
      backgroundColor: dark
        ? '#3B3320'
        : '#FFF7E5',
      borderRadius: 13,
      padding: 15,
      marginTop: 18,
    },

    noticeText: {
      color: dark ? '#F2D99A' : '#765817',
      fontSize: 13,
      lineHeight: 21,
    },
  });

export default InsuranceScreen;
