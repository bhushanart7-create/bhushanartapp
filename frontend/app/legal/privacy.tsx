import React from "react";
import { View, Text, StyleSheet, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { theme, serifFont } from "@/src/theme";
import { ScreenHeader } from "@/src/components";

export const PRIVACY_TITLE = "Privacy Policy";
export const PRIVACY_UPDATED = "Last updated: June 2026";

export const PRIVACY_SECTIONS: { h: string; p: string[] }[] = [
  {
    h: "Introduction",
    p: [
      "Bhushan Art (\"we\", \"us\", \"our\") operates the Bhushan Art mobile application (the \"App\"), a platform where artists register, pay a one-time registration fee, submit paintings for review, and track approval status. This Privacy Policy explains what information we collect and how we use it.",
      "By creating an account and using the App, you agree to this Privacy Policy.",
    ],
  },
  {
    h: "Information We Collect",
    p: [
      "Account details: full name, email address, mobile number, and password (stored securely as a one-way hash).",
      "Profile details: artist bio, profile photo, pickup address, city, state and pincode.",
      "Artwork details: painting images and optional videos, title, size, medium, year, description, A.S.Q.A. number, SKU, pricing, packaging, GST/HSN and related catalog information you choose to provide.",
      "Payment details: we process the ₹499 registration fee via Razorpay. We store the payment ID, order ID, amount, status and date. We do NOT store your card, UPI or bank credentials — these are handled entirely by Razorpay.",
      "Support messages: the content of any queries you raise through in-app support.",
    ],
  },
  {
    h: "How We Use Your Information",
    p: [
      "To create and manage your artist account and process your registration payment.",
      "To review, approve or reject your submitted paintings and notify you of the outcome.",
      "To send transactional emails and in-app notifications about your account, payments, submissions and support queries.",
      "To respond to your support queries.",
      "To generate internal management and catalog reports for the administrator.",
    ],
  },
  {
    h: "Sharing of Information",
    p: [
      "We do not sell your personal data. We share information only with service providers that help us run the App: Razorpay (payment processing), our email provider (transactional emails), and secure cloud storage (for your images and videos).",
      "We may disclose information if required by law or to protect our rights and users.",
    ],
  },
  {
    h: "Data Retention & Deletion",
    p: [
      "We retain your data while your account is active. You can permanently delete your account and all associated data at any time from the App: Profile → Delete Account.",
      "Deleting your account removes your profile, paintings, media, notifications, support tickets and payment records from our active systems.",
    ],
  },
  {
    h: "Security",
    p: [
      "Passwords are hashed with bcrypt. Access to your data requires authentication, and admin features are protected by role-based access control. Files are served through signed, access-controlled links.",
    ],
  },
  {
    h: "Children's Privacy",
    p: [
      "The App is intended for adults (18+) registering as artists. We do not knowingly collect data from children.",
    ],
  },
  {
    h: "Contact Us",
    p: [
      "For any privacy questions or data requests, contact us at bhushanart7@gmail.com.",
    ],
  },
];

export default function Privacy() {
  const router = useRouter();
  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <ScreenHeader title={PRIVACY_TITLE} onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.updated}>{PRIVACY_UPDATED}</Text>
        {PRIVACY_SECTIONS.map((s) => (
          <View key={s.h} style={styles.section}>
            <Text style={styles.h}>{s.h}</Text>
            {s.p.map((line, i) => (
              <Text key={i} style={styles.p}>{line}</Text>
            ))}
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.surface },
  scroll: { padding: theme.spacing.lg, paddingBottom: theme.spacing.xxl },
  updated: { color: theme.colors.muted, fontSize: 12, marginBottom: theme.spacing.lg },
  section: { marginBottom: theme.spacing.xl },
  h: { fontFamily: serifFont, fontSize: 18, color: theme.colors.onSurface, marginBottom: theme.spacing.sm },
  p: { color: theme.colors.onSurfaceSecondary, fontSize: 14, lineHeight: 21, marginBottom: theme.spacing.sm },
});
