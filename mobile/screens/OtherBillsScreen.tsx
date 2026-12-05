
import React from 'react';
import {
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

import { useTheme } from '../theme/ThemeContext';

type OtherBillsScreenProps = {
  onBack: () => void;
  onEducationPress: () => void;
  onInsurancePress: () => void;
};

export default function OtherBillsScreen({
  onBack,
  onEducationPress,
  onInsurancePress,
}: OtherBillsScreenProps) {
  const { colors, mode } = useTheme();
  const isDark = mode === 'dark';

  const styles = createStyles(colors, isDark);

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar
        barStyle={isDark ? 'light-content' : 'dark-content'}
        backgroundColor={colors.background}
      />

      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={onBack}
          activeOpacity={0.7}
        >
          <Text style={styles.backIcon}>‹</Text>
        </TouchableOpacity>

        <Text style={styles.headerTitle}>Other Bills</Text>

        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        <View style={styles.sectionBadge}>
          <Text style={styles.sectionBadgeText}>
            MORE SERVICES
          </Text>
        </View>

        <Text style={styles.title}>
          Other Payments
        </Text>

        <Text style={styles.subtitle}>
          Access education and insurance services conveniently with ZENIMONIES.
        </Text>

        <View style={styles.categoryContainer}>
          <TouchableOpacity
            style={styles.categoryCard}
            onPress={onEducationPress}
            activeOpacity={0.75}
          >
            <View style={styles.iconBox}>
              <Text style={styles.categoryIcon}>🎓</Text>
            </View>

            <View style={styles.categoryContent}>
              <Text style={styles.categoryTitle}>
                Education
              </Text>

              <Text style={styles.categoryDescription}>
                WAEC registration, WAEC result checking and JAMB services
              </Text>
            </View>

            <Text style={styles.chevron}>›</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.categoryCard, styles.lastCategoryCard]}
            onPress={onInsurancePress}
            activeOpacity={0.75}
          >
            <View style={styles.iconBox}>
              <Text style={styles.categoryIcon}>🛡️</Text>
            </View>

            <View style={styles.categoryContent}>
              <Text style={styles.categoryTitle}>
                Insurance
              </Text>

              <Text style={styles.categoryDescription}>
                Third-Party Motor Insurance and Personal Accident Insurance
              </Text>
            </View>

            <Text style={styles.chevron}>›</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.securityNotice}>
          <Text style={styles.securityIcon}>🔒</Text>

          <Text style={styles.securityText}>
            Your payments are processed securely through ZENIMONIES.
            Always confirm your details before completing a transaction.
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
      height: 62,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 18,
      backgroundColor: colors.background,
    },

    backButton: {
      width: 42,
      height: 42,
      justifyContent: 'center',
    },

    backIcon: {
      fontSize: 35,
      color: colors.text,
      fontWeight: '400',
      marginTop: -4,
    },

    headerTitle: {
      fontSize: 20,
      fontWeight: '800',
      color: colors.text,
    },

    headerSpacer: {
      width: 42,
    },

    content: {
      paddingHorizontal: 22,
      paddingTop: 30,
      paddingBottom: 30,
    },

    sectionBadge: {
      alignSelf: 'flex-start',
      backgroundColor: isDark ? '#243A2D' : '#E8F3D9',
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 20,
      marginBottom: 24,
    },

    sectionBadgeText: {
      color: colors.primary,
      fontSize: 11,
      fontWeight: '900',
      letterSpacing: 1.2,
    },

    title: {
      fontSize: 31,
      fontWeight: '900',
      color: colors.text,
      letterSpacing: -0.7,
    },

    subtitle: {
      fontSize: 15,
      color: colors.textMuted,
      lineHeight: 23,
      marginTop: 10,
      marginBottom: 32,
    },

    categoryContainer: {
      backgroundColor: colors.surface,
      borderRadius: 24,
      borderWidth: 1,
      borderColor: colors.border,
      overflow: 'hidden',
    },

    categoryCard: {
      minHeight: 150,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 18,
      paddingVertical: 22,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
      backgroundColor: colors.surface,
    },

    lastCategoryCard: {
      borderBottomWidth: 0,
    },

    iconBox: {
      width: 60,
      height: 60,
      borderRadius: 18,
      backgroundColor: isDark ? '#243A2D' : '#E8F3D9',
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: 18,
    },

    categoryIcon: {
      fontSize: 25,
    },

    categoryContent: {
      flex: 1,
    },

    categoryTitle: {
      fontSize: 18,
      fontWeight: '900',
      color: colors.primary,
      marginBottom: 7,
    },

    categoryDescription: {
      fontSize: 14,
      color: colors.textMuted,
      lineHeight: 22,
      maxWidth: 225,
    },

    chevron: {
      fontSize: 28,
      fontWeight: '500',
      color: colors.primary,
      marginLeft: 8,
    },

    securityNotice: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      marginTop: 34,
      paddingHorizontal: 8,
      paddingVertical: 5,
    },

    securityIcon: {
      fontSize: 16,
      marginRight: 12,
      marginTop: 2,
    },

    securityText: {
      flex: 1,
      fontSize: 13,
      color: colors.textMuted,
      lineHeight: 23,
    },
  });
