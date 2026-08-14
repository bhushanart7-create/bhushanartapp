import React, { useState } from "react";
import { View, Text, StyleSheet, Pressable, ActivityIndicator, ScrollView } from "react-native";
import { Feather } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useAuth } from "@/src/auth";
import { theme, serifFont } from "@/src/theme";
import { api } from "@/src/api";

export default function Payment() {
  const router = useRouter();
  const { user, refresh, signOut } = useAuth();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const pay = async () => {
    setLoading(true);
    setError(null);
    try {
      const order = await api<{ order_id: string; amount: number; currency: string }>("/payment/create-order", { method: "POST" });
      // Mocked Razorpay checkout: simulate a short delay then verify
      await new Promise((r) => setTimeout(r, 1200));
      await api("/payment/verify", {
        method: "POST",
        body: JSON.stringify({ order_id: order.order_id, payment_id: `pay_mock_${Date.now()}` }),
      });
      await refresh();
      setSuccess(true);
      setTimeout(() => router.replace("/artist/dashboard"), 900);
    } catch (e: any) {
      setError(e.message || "Payment failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={["top", "bottom"]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.badge}>
          <Feather name="lock" size={13} color={theme.colors.onBrandTertiary} />
          <Text style={styles.badgeText}>SECURE PAYMENT</Text>
        </View>

        <Text style={styles.title}>Registration Fee</Text>
        <Text style={styles.subtitle}>Hi {user?.full_name}, complete your one-time registration.</Text>

        <View style={styles.receipt}>
          <View style={styles.rowBetween}>
            <Text style={styles.rowLabel}>Registration Fee</Text>
            <Text style={styles.rowValue}>₹499.00</Text>
          </View>
          <View style={styles.divider} />
          <View style={styles.rowBetween}>
            <Text style={styles.rowLabel}>GST</Text>
            <Text style={styles.rowValue}>Included</Text>
          </View>
          <View style={styles.divider} />
          <View style={styles.rowBetween}>
            <Text style={styles.totalLabel}>Total</Text>
            <Text style={styles.totalValue}>₹499</Text>
          </View>
        </View>

        <View style={styles.info}>
          <Feather name="info" size={14} color={theme.colors.info} />
          <Text style={styles.infoText}>
            You&apos;ll be charged ₹499 (one-time). Payment is verified securely on our servers before activating your account.
          </Text>
        </View>

        {error && <Text testID="pay-error" style={styles.error}>{error}</Text>}
        {success && (
          <View style={styles.successBox} testID="pay-success">
            <Feather name="check-circle" size={18} color={theme.colors.success} />
            <Text style={styles.successText}>Payment verified. Redirecting…</Text>
          </View>
        )}

        <Pressable
          testID="pay-cta"
          style={({ pressed }) => [styles.cta, (pressed || loading) && { opacity: 0.85 }]}
          onPress={pay}
          disabled={loading}
        >
          {loading ? <ActivityIndicator color="#fff" /> : (
            <>
              <Text style={styles.ctaText}>Pay ₹499 with Razorpay</Text>
              <Feather name="arrow-right" size={18} color={theme.colors.onBrandPrimary} />
            </>
          )}
        </Pressable>

        <Pressable testID="logout-btn" style={styles.logout} onPress={async () => { await signOut(); router.replace("/"); }}>
          <Text style={styles.logoutText}>Sign out</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.surface },
  scroll: { padding: theme.spacing.xl, paddingBottom: theme.spacing.xxl },
  badge: {
    alignSelf: "flex-start",
    backgroundColor: theme.colors.brandTertiary,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: 6,
    borderRadius: theme.radius.pill,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  badgeText: { color: theme.colors.onBrandTertiary, fontSize: 11, fontWeight: "700", letterSpacing: 1 },
  title: { fontFamily: serifFont, fontSize: 36, color: theme.colors.onSurface, marginTop: theme.spacing.lg },
  subtitle: { color: theme.colors.muted, marginTop: theme.spacing.xs, marginBottom: theme.spacing.xl, fontSize: 14 },
  receipt: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.md,
    padding: theme.spacing.xl,
  },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: theme.spacing.sm },
  rowLabel: { color: theme.colors.onSurfaceSecondary, fontSize: 15 },
  rowValue: { color: theme.colors.onSurface, fontSize: 15, fontWeight: "500" },
  divider: { height: 1, backgroundColor: theme.colors.divider },
  totalLabel: { color: theme.colors.onSurface, fontSize: 18, fontWeight: "600" },
  totalValue: { fontFamily: serifFont, color: theme.colors.brand, fontSize: 26 },
  info: { flexDirection: "row", gap: theme.spacing.sm, marginTop: theme.spacing.lg, padding: theme.spacing.md, backgroundColor: "#F0F5F7", borderRadius: theme.radius.sm },
  infoText: { flex: 1, color: theme.colors.info, fontSize: 12, lineHeight: 18 },
  error: { color: theme.colors.error, marginTop: theme.spacing.lg, fontSize: 13 },
  successBox: { flexDirection: "row", gap: theme.spacing.sm, backgroundColor: "#E8F1EC", padding: theme.spacing.md, borderRadius: theme.radius.sm, marginTop: theme.spacing.lg, alignItems: "center" },
  successText: { color: theme.colors.success, fontWeight: "500" },
  cta: {
    height: 56,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.brandPrimary,
    alignItems: "center",
    justifyContent: "center",
    marginTop: theme.spacing.xl,
    flexDirection: "row",
    gap: theme.spacing.sm,
  },
  ctaText: { color: theme.colors.onBrandPrimary, fontWeight: "600", fontSize: 16 },
  logout: { alignItems: "center", padding: theme.spacing.lg },
  logoutText: { color: theme.colors.muted, fontSize: 13 },
});
