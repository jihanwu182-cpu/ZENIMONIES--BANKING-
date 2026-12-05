
import React, { useMemo, useState } from 'react';
import {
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

type CategoryId =
  | 'getting-started'
  | 'transfers'
  | 'bills'
  | 'wallet'
  | 'cards'
  | 'business'
  | 'security'
  | 'kyc';

type FAQ = {
  question: string;
  answer: string;
};

type Category = {
  id: CategoryId;
  title: string;
  description: string;
  icon: string;
  faqs: FAQ[];
};

interface HelpCenterScreenProps {
  onBack: () => void;
  onSupportPress: (type: string) => void;
}

const categories: Category[] = [
  {
    id: 'getting-started',
    title: 'Getting Started',
    description: 'Learn the basics of using your ZENIMONIES account.',
    icon: '🚀',
    faqs: [
      {
        question: 'How do I create a ZENIMONIES account?',
        answer:
          'Create your account using the registration page and provide the required personal information. After registration, complete the verification steps requested by ZENIMONIES.',
      },
      {
        question: 'Where can I find my account number?',
        answer:
          'Your ZENIMONIES account number is displayed in your account and dashboard information after your account has been created.',
      },
      {
        question: 'How do I add money to my account?',
        answer:
          'Open Deposit from your dashboard and choose one of the available funding methods. Always confirm the payment details shown inside the ZENIMONIES app before making a transfer.',
      },
      {
        question: 'Why do I need to verify my account?',
        answer:
          'Verification helps ZENIMONIES confirm your identity and protect your account and financial activities.',
      },
    ],
  },
  {
    id: 'transfers',
    title: 'Transfers & Transactions',
    description: 'Get help with sending, receiving and tracking money.',
    icon: '💸',
    faqs: [
      {
        question: 'How do I send money?',
        answer:
          'Open Transfer, enter the recipient information and amount, review the transaction carefully, then authorize the transfer with your transaction security method.',
      },
      {
        question: 'How do I know if my transfer was successful?',
        answer:
          'Check your transaction history or transaction receipt. A completed transaction will show its current status and transaction details.',
      },
      {
        question: 'Why is my transfer pending?',
        answer:
          'A transfer can remain pending while the payment provider or banking network is processing it. Check the transaction status before attempting the same payment again.',
      },
      {
        question: 'What should I do if a transfer fails?',
        answer:
          'Check the transaction status and failure message. If money was deducted and the transaction did not complete, do not send the payment again until the original transaction has been resolved.',
      },
      {
        question: 'Where can I find my transaction receipt?',
        answer:
          'Open your transaction history and select the relevant transaction to view its available transaction details and receipt.',
      },
    ],
  },
  {
    id: 'bills',
    title: 'Bills & Payments',
    description: 'Help with airtime, data, bills and other services.',
    icon: '🧾',
    faqs: [
      {
        question: 'Can I buy airtime?',
        answer:
          'Yes. Use the Airtime service available in the ZENIMONIES app and carefully confirm the phone number, network and amount before completing the payment.',
      },
      {
        question: 'Can I buy mobile data?',
        answer:
          'Yes. Select Data, choose the network and available data plan, confirm the recipient number and authorize the payment.',
      },
      {
        question: 'Can I pay electricity bills?',
        answer:
          'Electricity payments can be made through the available electricity service. Always confirm the meter details and payment information before authorizing a transaction.',
      },
      {
        question: 'Which education services are available?',
        answer:
          'Available education services are displayed inside the Education section. Availability may change depending on the connected service provider.',
      },
      {
        question: 'What happens when a bill payment is unsuccessful?',
        answer:
          'Check the payment status in your transaction history. If the payment is unsuccessful but your account was debited, wait for the transaction to be resolved before attempting another payment.',
      },
    ],
  },
  {
    id: 'wallet',
    title: 'Wallet & Savings',
    description: 'Learn how your main wallet and Save Wallet work.',
    icon: '💰',
    faqs: [
      {
        question: 'What is Save Wallet?',
        answer:
          'Save Wallet is a separate savings balance within ZENIMONIES that allows you to move money from your main account into savings.',
      },
      {
        question: 'How do I manually save money?',
        answer:
          'Open Save Wallet and choose the option to save money. Enter the amount and confirm the transaction.',
      },
      {
        question: 'Can I withdraw money from Save Wallet?',
        answer:
          'Yes. Available savings can be moved from Save Wallet back to your main account using the withdrawal option.',
      },
      {
        question: 'What is Spend + Save?',
        answer:
          'Spend + Save allows an eligible successful transfer to automatically move your configured savings amount into Save Wallet.',
      },
      {
        question: 'Will a failed transfer trigger Spend + Save?',
        answer:
          'No. Spend + Save is designed to apply only when the eligible transfer is successfully completed.',
      },
    ],
  },
  {
    id: 'cards',
    title: 'Cards',
    description: 'Information about ZENIMONIES card services.',
    icon: '💳',
    faqs: [
      {
        question: 'Where can I find my card information?',
        answer:
          'When card services are available for your account, the relevant card information will be displayed in the Cards section of the app.',
      },
      {
        question: 'What should I do if I suspect unauthorized card activity?',
        answer:
          'Secure your account immediately and contact ZENIMONIES Support through the Help Center. Do not share your PIN, password, OTP or other security credentials.',
      },
      {
        question: 'Can I use my ZENIMONIES card for online payments?',
        answer:
          'Card functionality depends on the card product and services available to your account. Check the Cards section for the services currently enabled.',
      },
    ],
  },
  {
    id: 'business',
    title: 'Business',
    description: 'Help for ZENIMONIES business customers and POS services.',
    icon: '🏢',
    faqs: [
      {
        question: 'How do I open a business account?',
        answer:
          'Use the Business section of ZENIMONIES and complete the business registration and verification process applicable to your account.',
      },
      {
        question: 'Do I need CAC documents immediately?',
        answer:
          'CAC documentation is required when upgrading a business account to the applicable Level 4 verification stage. It is not required for initial business registration or Levels 1–3 under the current ZENIMONIES business verification flow.',
      },
      {
        question: 'Can I access my business dashboard before POS approval?',
        answer:
          'Yes. Business account access and POS approval are separate processes. A business customer can access the business dashboard without waiting for POS approval.',
      },
      {
        question: 'What is the business POS?',
        answer:
          'The ZENIMONIES business POS service is intended to provide businesses with payment acceptance functionality. POS application and approval are handled separately from the business account.',
      },
    ],
  },
  {
    id: 'security',
    title: 'Security',
    description: 'Protect your account and financial information.',
    icon: '🔐',
    faqs: [
      {
        question: 'What should I do if my account is locked?',
        answer:
          'Use the account recovery options available in the app or contact ZENIMONIES Support if you cannot regain access.',
      },
      {
        question: 'What should I do if I lose my phone?',
        answer:
          'Contact ZENIMONIES Support as soon as possible and secure access to your account. Never share your password, transaction PIN, OTP or passkey with anyone.',
      },
      {
        question: 'What should I do if I see a transaction I did not make?',
        answer:
          'Report the transaction immediately through the Help Center and contact ZENIMONIES Support. Do not attempt to make another transaction while investigating the issue.',
      },
      {
        question: 'Will ZENIMONIES ask for my password or transaction PIN?',
        answer:
          'Do not disclose your password, transaction PIN, OTP or passkey to another person. If someone asks for these credentials claiming to represent ZENIMONIES, treat the request as suspicious and contact official support.',
      },
    ],
  },
  {
    id: 'kyc',
    title: 'KYC & Verification',
    description: 'Understand identity verification and account levels.',
    icon: '🪪',
    faqs: [
      {
        question: 'What is KYC?',
        answer:
          'KYC means Know Your Customer. It is the identity verification process used to confirm customer information and support secure financial services.',
      },
      {
        question: 'Why is my KYC still pending?',
        answer:
          'Verification may remain pending while the submitted information is being reviewed or processed by the verification service.',
      },
      {
        question: 'Why was my KYC rejected?',
        answer:
          'A verification submission may be rejected if the submitted information or documents cannot be successfully verified. Check the reason displayed in your account and follow the instructions provided.',
      },
      {
        question: 'Do I need facial verification?',
        answer:
          'ZENIMONIES may require facial or liveness verification as part of the applicable identity verification process.',
      },
    ],
  },
];

const supportOptions = [
  {
    type: 'general',
    icon: '💬',
    title: 'Contact Support',
    description: 'Get help with your account or services.',
  },
  {
    type: 'transaction',
    icon: '🧾',
    title: 'Report a Transaction',
    description: 'Report a problem with a payment or transfer.',
  },
  {
    type: 'security',
    icon: '🔐',
    title: 'Suspicious Activity',
    description: 'Report activity you do not recognize.',
  },
  {
    type: 'account-access',
    icon: '🔑',
    title: 'Account Access',
    description: 'Get help if you cannot access your account.',
  },
];

export default function HelpCenterScreen({
  onBack,
  onSupportPress,
}: HelpCenterScreenProps) {
  const { colors, mode } = useTheme();
  const isDark = mode === 'dark';

  const styles = createStyles(colors, isDark);

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] =
    useState<CategoryId | 'all'>('all');
  const [openQuestion, setOpenQuestion] = useState<string | null>(null);

  const filteredCategories = useMemo(() => {
    const term = search.trim().toLowerCase();

    return categories
      .filter(
        category =>
          selectedCategory === 'all' ||
          category.id === selectedCategory,
      )
      .map(category => {
        if (!term) return category;

        const matchingFaqs = category.faqs.filter(
          faq =>
            faq.question.toLowerCase().includes(term) ||
            faq.answer.toLowerCase().includes(term),
        );

        const categoryMatches =
          category.title.toLowerCase().includes(term) ||
          category.description.toLowerCase().includes(term);

        return {
          ...category,
          faqs: categoryMatches
            ? category.faqs
            : matchingFaqs,
        };
      })
      .filter(category => category.faqs.length > 0);
  }, [search, selectedCategory]);

  const totalResults = filteredCategories.reduce(
    (total, category) => total + category.faqs.length,
    0,
  );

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
          activeOpacity={0.7}
          accessibilityLabel="Go back"
        >
          <Text style={styles.backText}>‹</Text>
        </TouchableOpacity>

        <View style={styles.headerCopy}>
          <Text style={styles.eyebrow}>ZENIMONIES</Text>
          <Text style={styles.title}>Help Center</Text>
          <Text style={styles.subtitle}>
            Find answers and get help with your ZENIMONIES account.
          </Text>
        </View>
      </View>

      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        {/* Search */}
        <View style={styles.searchBox}>
          <Text style={styles.searchIcon}>⌕</Text>

          <TextInput
            value={search}
            onChangeText={value => {
              setSearch(value);
              setOpenQuestion(null);
            }}
            placeholder="Search for help..."
            placeholderTextColor={colors.textMuted}
            style={styles.searchInput}
            returnKeyType="search"
          />

          {!!search && (
            <TouchableOpacity
              onPress={() => {
                setSearch('');
                setOpenQuestion(null);
              }}
              style={styles.clearButton}
            >
              <Text style={styles.clearText}>×</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Category filters */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.filterScroll}
          contentContainerStyle={styles.filterContent}
        >
          <TouchableOpacity
            onPress={() => {
              setSelectedCategory('all');
              setOpenQuestion(null);
            }}
            style={[
              styles.filterButton,
              selectedCategory === 'all' && styles.filterActive,
            ]}
          >
            <Text
              style={[
                styles.filterText,
                selectedCategory === 'all' &&
                  styles.filterTextActive,
              ]}
            >
              All
            </Text>
          </TouchableOpacity>

          {categories.map(category => {
            const active = selectedCategory === category.id;

            return (
              <TouchableOpacity
                key={category.id}
                onPress={() => {
                  setSelectedCategory(category.id);
                  setOpenQuestion(null);
                }}
                style={[
                  styles.filterButton,
                  active && styles.filterActive,
                ]}
              >
                <Text
                  style={[
                    styles.filterText,
                    active && styles.filterTextActive,
                  ]}
                >
                  {category.title}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Search results */}
        {!!search.trim() && (
          <Text style={styles.resultText}>
            {totalResults === 0
              ? 'No help articles found.'
              : `${totalResults} help ${
                  totalResults === 1 ? 'article' : 'articles'
                } found`}
          </Text>
        )}

        {/* FAQ categories */}
        {filteredCategories.map(category => (
          <View key={category.id} style={styles.categoryCard}>
            <View style={styles.categoryHeader}>
              <View style={styles.categoryIconBox}>
                <Text style={styles.categoryIcon}>
                  {category.icon}
                </Text>
              </View>

              <View style={styles.categoryHeading}>
                <Text style={styles.categoryTitle}>
                  {category.title}
                </Text>

                <Text style={styles.categoryDescription}>
                  {category.description}
                </Text>
              </View>
            </View>

            {category.faqs.map((faq, index) => {
              const questionId = `${category.id}-${index}`;
              const expanded = openQuestion === questionId;

              return (
                <View
                  key={questionId}
                  style={[
                    styles.question,
                    expanded && styles.questionOpen,
                  ]}
                >
                  <TouchableOpacity
                    onPress={() =>
                      setOpenQuestion(
                        expanded ? null : questionId,
                      )
                    }
                    style={styles.questionButton}
                    activeOpacity={0.7}
                  >
                    <Text style={styles.questionText}>
                      {faq.question}
                    </Text>

                    <Text style={styles.chevron}>
                      {expanded ? '⌃' : '⌄'}
                    </Text>
                  </TouchableOpacity>

                  {expanded && (
                    <Text style={styles.answer}>
                      {faq.answer}
                    </Text>
                  )}
                </View>
              );
            })}
          </View>
        ))}

        {/* Empty search result */}
        {filteredCategories.length === 0 && (
          <View style={styles.emptyState}>
            <Text style={styles.emptyIcon}>?</Text>

            <Text style={styles.emptyTitle}>
              We couldn't find that
            </Text>

            <Text style={styles.emptyText}>
              Try another search term or browse one of the help
              categories.
            </Text>

            <TouchableOpacity
              onPress={() => {
                setSearch('');
                setSelectedCategory('all');
                setOpenQuestion(null);
              }}
              style={styles.primaryButton}
            >
              <Text style={styles.primaryButtonText}>
                Browse Help Center
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Contact support */}
        <View style={styles.supportSection}>
          <View style={styles.supportHeader}>
            <View style={styles.supportIconBox}>
              <Text style={styles.supportIcon}>💬</Text>
            </View>

            <View style={styles.supportHeading}>
              <Text style={styles.supportTitle}>
                Still need help?
              </Text>

              <Text style={styles.supportText}>
                Our support options can help with account,
                transaction and security issues.
              </Text>
            </View>
          </View>

          {supportOptions.map(option => (
            <TouchableOpacity
              key={option.type}
              onPress={() => onSupportPress(option.type)}
              style={styles.supportCard}
              activeOpacity={0.8}
            >
              <Text style={styles.supportCardIcon}>
                {option.icon}
              </Text>

              <View style={styles.supportCardCopy}>
                <Text style={styles.supportCardTitle}>
                  {option.title}
                </Text>

                <Text style={styles.supportCardText}>
                  {option.description}
                </Text>
              </View>

              <Text style={styles.supportChevron}>›</Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Footer */}
        <View style={styles.footer}>
          <Text style={styles.footerLogo}>ZENIMONIES</Text>
          <Text style={styles.footerText}>
            Secure. made. simple.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (colors: any, isDark: boolean) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },

    header: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      paddingHorizontal: 18,
      paddingTop: 12,
      paddingBottom: 12,
      gap: 12,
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
      color: colors.primary,
      fontSize: 34,
      lineHeight: 38,
      marginTop: -3,
    },

    headerCopy: {
      flex: 1,
    },

    eyebrow: {
      color: colors.primary,
      fontSize: 12,
      fontWeight: '800',
      letterSpacing: 1.3,
      marginBottom: 4,
    },

    title: {
      color: colors.text,
      fontSize: 30,
      lineHeight: 36,
      fontWeight: '900',
    },

    subtitle: {
      color: colors.textMuted,
      fontSize: 14,
      lineHeight: 21,
      marginTop: 6,
    },

    content: {
      paddingHorizontal: 18,
      paddingTop: 8,
      paddingBottom: 34,
    },

    searchBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 9,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 16,
      paddingHorizontal: 13,
      minHeight: 54,
      marginBottom: 14,
    },

    searchIcon: {
      color: colors.primary,
      fontSize: 27,
    },

    searchInput: {
      flex: 1,
      color: colors.text,
      fontSize: 15,
      paddingVertical: 10,
    },

    clearButton: {
      width: 32,
      height: 32,
      borderRadius: 10,
      backgroundColor: isDark ? '#243A2D' : '#EDF7F1',
      alignItems: 'center',
      justifyContent: 'center',
    },

    clearText: {
      color: colors.primary,
      fontSize: 23,
      lineHeight: 26,
    },

    filterScroll: {
      marginHorizontal: -18,
      marginBottom: 10,
    },

    filterContent: {
      paddingHorizontal: 18,
      gap: 8,
    },

    filterButton: {
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      borderRadius: 999,
      paddingHorizontal: 14,
      paddingVertical: 9,
    },

    filterActive: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },

    filterText: {
      color: colors.textMuted,
      fontSize: 12,
      fontWeight: '700',
    },

    filterTextActive: {
      color: '#FFFFFF',
    },

    resultText: {
      color: colors.textMuted,
      fontSize: 13,
      marginVertical: 8,
    },

    categoryCard: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 18,
      overflow: 'hidden',
      marginBottom: 14,
    },

    categoryHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      padding: 15,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },

    categoryIconBox: {
      width: 45,
      height: 45,
      borderRadius: 14,
      backgroundColor: isDark ? '#243A2D' : '#EDF8F2',
      alignItems: 'center',
      justifyContent: 'center',
    },

    categoryIcon: {
      fontSize: 23,
    },

    categoryHeading: {
      flex: 1,
    },

    categoryTitle: {
      color: colors.text,
      fontSize: 16,
      fontWeight: '800',
    },

    categoryDescription: {
      color: colors.textMuted,
      fontSize: 12,
      lineHeight: 18,
      marginTop: 3,
    },

    question: {
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },

    questionOpen: {
      backgroundColor: isDark ? '#18271F' : '#FBFEFC',
    },

    questionButton: {
      minHeight: 54,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
      paddingHorizontal: 15,
      paddingVertical: 14,
    },

    questionText: {
      flex: 1,
      color: colors.text,
      fontSize: 13,
      fontWeight: '700',
      lineHeight: 20,
    },

    chevron: {
      color: colors.primary,
      fontSize: 21,
      fontWeight: '700',
    },

    answer: {
      color: colors.textMuted,
      fontSize: 13,
      lineHeight: 21,
      paddingHorizontal: 15,
      paddingBottom: 16,
    },

    emptyState: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 18,
      padding: 25,
      alignItems: 'center',
      marginBottom: 14,
    },

    emptyIcon: {
      width: 50,
      height: 50,
      borderRadius: 15,
      overflow: 'hidden',
      textAlign: 'center',
      textAlignVertical: 'center',
      backgroundColor: isDark ? '#243A2D' : '#EDF8F2',
      color: colors.primary,
      fontSize: 26,
      fontWeight: '800',
      marginBottom: 12,
    },

    emptyTitle: {
      color: colors.text,
      fontSize: 18,
      fontWeight: '800',
    },

    emptyText: {
      color: colors.textMuted,
      fontSize: 13,
      lineHeight: 20,
      textAlign: 'center',
      marginTop: 7,
      marginBottom: 16,
    },

    primaryButton: {
      backgroundColor: colors.primary,
      borderRadius: 12,
      paddingHorizontal: 17,
      paddingVertical: 11,
    },

    primaryButtonText: {
      color: '#FFFFFF',
      fontSize: 13,
      fontWeight: '800',
    },

    supportSection: {
      backgroundColor: colors.primary,
      borderRadius: 20,
      padding: 16,
      marginTop: 4,
    },

    supportHeader: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 12,
      marginBottom: 14,
    },

    supportIconBox: {
      width: 43,
      height: 43,
      borderRadius: 13,
      backgroundColor: 'rgba(255,255,255,0.15)',
      alignItems: 'center',
      justifyContent: 'center',
    },

    supportIcon: {
      fontSize: 21,
    },

    supportHeading: {
      flex: 1,
    },

    supportTitle: {
      color: '#FFFFFF',
      fontSize: 19,
      fontWeight: '800',
    },

    supportText: {
      color: 'rgba(255,255,255,0.82)',
      fontSize: 12,
      lineHeight: 18,
      marginTop: 4,
    },

    supportCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 11,
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.18)',
      backgroundColor: 'rgba(255,255,255,0.09)',
      borderRadius: 14,
      padding: 13,
      marginTop: 8,
    },

    supportCardIcon: {
      fontSize: 21,
    },

    supportCardCopy: {
      flex: 1,
    },

    supportCardTitle: {
      color: '#FFFFFF',
      fontSize: 13,
      fontWeight: '800',
    },

    supportCardText: {
      color: 'rgba(255,255,255,0.78)',
      fontSize: 11,
      lineHeight: 16,
      marginTop: 3,
    },

    supportChevron: {
      color: '#FFFFFF',
      fontSize: 25,
    },

    footer: {
      alignItems: 'center',
      paddingTop: 25,
    },

    footerLogo: {
      color: colors.primary,
      fontSize: 13,
      fontWeight: '900',
      letterSpacing: 1,
    },

    footerText: {
      color: colors.textMuted,
      fontSize: 11,
      marginTop: 4,
    },
  });
