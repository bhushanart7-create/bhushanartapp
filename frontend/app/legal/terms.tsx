import React from "react";
import { View, Text, StyleSheet, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { theme, serifFont } from "@/src/theme";
import { ScreenHeader } from "@/src/components";

const SECTIONS = [
  { h: "1. Acceptance", p: ["By registering for and using Bhushan Art, you agree to these Terms of Service. If you do not agree, please do not use the App."] },
  { h: "2. Registration Fee", p: ["A one-time registration fee of ₹499 applies to activate your artist account. This fee is processed securely via Razorpay and is required before you can submit paintings."] },
  { h: "3. Artwork Submissions", p: ["You confirm that all paintings and media you upload are your original work and that you have the right to submit them. Each submission is reviewed and may be Approved or Rejected. A rejection reason will be provided where applicable."] },
  { h: "4. Prohibited Content", p: ["You must not upload content that is unlawful, infringing, offensive, or that you do not own the rights to. We may remove such content and suspend accounts that violate these terms."] },
  { h: "5. Payments & Refunds", p: ["The ₹499 registration fee is generally non-refundable once your account is activated, except where required by law. For any payment concern, contact bhushanart7@gmail.com."] },
  { h: "6. Account & Data", p: ["You are responsible for keeping your login credentials secure. You may delete your account and data at any time from Profile → Delete Account."] },
  { h: "7. Limitation of Liability", p: ["The App is provided on an \"as is\" basis. To the maximum extent permitted by law, Bhushan Art is not liable for indirect or incidental damages arising from use of the App."] },
  { h: "8. Changes", p: ["We may update these Terms from time to time. Continued use of the App after changes constitutes acceptance of the updated Terms."] },
  { h: "9. Contact", p: ["Questions about these Terms? Email bhushanart7@gmail.com."] },
];

export default function Terms() {
  const router = useRouter();
  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <ScreenHeader title="Terms of Service" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.updated}>Last updated: June 2026</Text>
        {SECTIONS.map((s) => (
          <View key={s.h} style={styles.section}>
            <Text style={styles.h}>{s.h}</Text>
            {s.p.map((line, i) => <Text key={i} style={styles.p}>{line}</Text>)}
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
