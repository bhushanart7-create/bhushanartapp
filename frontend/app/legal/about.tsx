import React from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, Linking } from "react-native";
import { Feather } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { theme, serifFont } from "@/src/theme";
import { ScreenHeader } from "@/src/components";
import { Logo } from "@/src/Logo";

export default function About() {
  const router = useRouter();
  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <ScreenHeader title="About & Contact" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.logoWrap}><Logo width={96} /></View>
        <Text style={styles.title}>Bhushan Art</Text>
        <Text style={styles.tagline}>An artist registration & painting submission platform.</Text>

        <Text style={styles.body}>
          Bhushan Art helps artists register, submit their paintings, and track approval status, while our team reviews
          and curates every submission. Register once, pay the ₹499 registration fee, and start showcasing your work.
        </Text>

        <View style={styles.card}>
          <Text style={styles.cardHead}>Get in touch</Text>
          <Pressable testID="contact-email" style={styles.row} onPress={() => Linking.openURL("mailto:bhushanart7@gmail.com")}>
            <Feather name="mail" size={18} color={theme.colors.brand} />
            <Text style={styles.rowText}>bhushanart7@gmail.com</Text>
            <Feather name="external-link" size={16} color={theme.colors.muted} />
          </Pressable>
          <View style={styles.divider} />
          <Pressable testID="link-privacy" style={styles.row} onPress={() => router.push("/legal/privacy")}>
            <Feather name="shield" size={18} color={theme.colors.brand} />
            <Text style={styles.rowText}>Privacy Policy</Text>
            <Feather name="chevron-right" size={18} color={theme.colors.muted} />
          </Pressable>
          <View style={styles.divider} />
          <Pressable testID="link-terms" style={styles.row} onPress={() => router.push("/legal/terms")}>
            <Feather name="file-text" size={18} color={theme.colors.brand} />
            <Text style={styles.rowText}>Terms of Service</Text>
            <Feather name="chevron-right" size={18} color={theme.colors.muted} />
          </Pressable>
        </View>

        <Text style={styles.version}>Version 1.0.0</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.surface },
  scroll: { padding: theme.spacing.lg, paddingBottom: theme.spacing.xxl },
  logoWrap: { alignItems: "center", marginTop: theme.spacing.md, marginBottom: theme.spacing.md },
  title: { fontFamily: serifFont, fontSize: 28, color: theme.colors.onSurface, textAlign: "center" },
  tagline: { color: theme.colors.muted, fontSize: 13, textAlign: "center", marginTop: 4 },
  body: { color: theme.colors.onSurfaceSecondary, fontSize: 14, lineHeight: 21, marginTop: theme.spacing.xl },
  card: { borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radius.md, marginTop: theme.spacing.xl, paddingHorizontal: theme.spacing.lg },
  cardHead: { fontSize: 12, fontWeight: "700", color: theme.colors.muted, letterSpacing: 0.8, marginTop: theme.spacing.lg, marginBottom: theme.spacing.sm, textTransform: "uppercase" },
  row: { flexDirection: "row", alignItems: "center", gap: theme.spacing.md, paddingVertical: theme.spacing.lg },
  rowText: { flex: 1, fontSize: 15, color: theme.colors.onSurface },
  divider: { height: 1, backgroundColor: theme.colors.divider },
  version: { textAlign: "center", color: theme.colors.muted, fontSize: 12, marginTop: theme.spacing.xxl },
});
