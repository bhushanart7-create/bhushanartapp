import React, { useEffect } from "react";
import { View, Text, StyleSheet, Pressable, ActivityIndicator, ScrollView } from "react-native";
import { useRouter } from "expo-router";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";
import { theme, serifFont } from "@/src/theme";
import { useAuth } from "@/src/auth";
import { Logo } from "@/src/Logo";

export default function Landing() {
  const router = useRouter();
  const { user, loading } = useAuth();

  useEffect(() => {
    if (loading) return;
    if (user) {
      if (user.role === "admin") router.replace("/admin/dashboard");
      else if (user.payment_status === "paid" && user.is_active) router.replace("/artist/dashboard");
      else router.replace("/auth/payment");
    }
  }, [user, loading, router]);

  if (loading || user) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={theme.colors.brand} />
      </View>
    );
  }

  return (
    <View style={styles.root} testID="landing-screen">
      <Image
        source={{ uri: theme.images.auth_bg }}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
      />
      <LinearGradient
        colors={["rgba(20,20,20,0.15)", "rgba(20,20,20,0.85)"]}
        style={StyleSheet.absoluteFill}
      />
      <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
        <ScrollView contentContainerStyle={styles.scroll}>
          <View style={styles.header}>
            <Text style={styles.brandTop}>INDIA&apos;S NO. 1</Text>
            <Text style={styles.brandTagline}>Painting Submission Platform</Text>
          </View>

          <View style={styles.card}>
            <View style={styles.cardLogo}><Logo width={72} testID="landing-logo" /></View>
            <Text style={styles.title}>Where{"\n"}Artists Belong.</Text>
            <Text style={styles.subtitle}>
              Register, submit your paintings, and let curators discover your work.
            </Text>

            <Pressable
              testID="cta-browse"
              style={({ pressed }) => [styles.ctaPrimary, pressed && { opacity: 0.85 }]}
              onPress={() => router.push("/marketplace")}
            >
              <Feather name="grid" size={18} color={theme.colors.onBrandPrimary} />
              <Text style={styles.ctaPrimaryText}>Browse Art</Text>
            </Pressable>

            <Pressable
              testID="cta-register"
              style={({ pressed }) => [styles.ctaSecondary, pressed && { opacity: 0.75 }]}
              onPress={() => router.push("/auth/register")}
            >
              <Text style={styles.ctaSecondaryText}>Create Artist Account</Text>
            </Pressable>

            <Pressable
              testID="cta-login"
              style={({ pressed }) => [styles.ctaSecondary, pressed && { opacity: 0.75 }]}
              onPress={() => router.push("/auth/login")}
            >
              <Text style={styles.ctaSecondaryText}>I already have an account</Text>
            </Pressable>

            <View style={styles.divider} />

            <Pressable
              testID="cta-admin"
              style={({ pressed }) => [styles.adminLink, pressed && { opacity: 0.6 }]}
              onPress={() => router.push("/auth/admin-login")}
            >
              <Feather name="shield" size={14} color={theme.colors.muted} />
              <Text style={styles.adminLinkText}>Admin Sign In</Text>
            </Pressable>

            <View style={styles.legalRow}>
              <Pressable testID="landing-privacy" onPress={() => router.push("/legal/privacy")}>
                <Text style={styles.legalText}>Privacy Policy</Text>
              </Pressable>
              <Text style={styles.legalDot}>·</Text>
              <Pressable testID="landing-terms" onPress={() => router.push("/legal/terms")}>
                <Text style={styles.legalText}>Terms</Text>
              </Pressable>
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000" },
  safe: { flex: 1 },
  scroll: { flexGrow: 1, justifyContent: "space-between", padding: theme.spacing.xl },
  center: { flex: 1, backgroundColor: theme.colors.surface, alignItems: "center", justifyContent: "center" },
  header: { marginTop: theme.spacing.xxl },
  brandTop: {
    color: "#FAFAFA",
    fontSize: 14,
    letterSpacing: 6,
    fontWeight: "600",
  },
  brandTagline: {
    color: "rgba(250,250,250,0.7)",
    fontSize: 12,
    marginTop: theme.spacing.xs,
    letterSpacing: 1,
  },
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    padding: theme.spacing.xl,
    marginTop: theme.spacing.xxl,
  },
  cardLogo: { marginBottom: theme.spacing.md },
  title: {
    fontFamily: serifFont,
    fontSize: 40,
    lineHeight: 46,
    color: theme.colors.onSurface,
    fontWeight: "500",
  },
  subtitle: {
    color: theme.colors.muted,
    fontSize: 14,
    marginTop: theme.spacing.md,
    lineHeight: 20,
  },
  ctaPrimary: {
    marginTop: theme.spacing.xl,
    backgroundColor: theme.colors.brandPrimary,
    height: 56,
    borderRadius: theme.radius.md,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: theme.spacing.sm,
  },
  ctaPrimaryText: {
    color: theme.colors.onBrandPrimary,
    fontSize: 16,
    fontWeight: "600",
  },
  ctaSecondary: {
    marginTop: theme.spacing.md,
    height: 52,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  ctaSecondaryText: { color: theme.colors.onSurface, fontSize: 15, fontWeight: "500" },
  divider: { height: 1, backgroundColor: theme.colors.divider, marginVertical: theme.spacing.lg },
  adminLink: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  adminLinkText: { color: theme.colors.muted, fontSize: 13 },
  legalRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, marginTop: theme.spacing.lg },
  legalText: { color: theme.colors.muted, fontSize: 12, textDecorationLine: "underline" },
  legalDot: { color: theme.colors.muted, fontSize: 12 },
});
