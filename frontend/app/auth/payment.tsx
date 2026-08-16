import React, { useState, useEffect, useRef } from "react";
import { View, Text, StyleSheet, Pressable, ActivityIndicator, ScrollView, Modal } from "react-native";
import { Feather } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { WebView } from "react-native-webview";
import { useRouter } from "expo-router";
import { useAuth } from "@/src/auth";
import { theme, serifFont } from "@/src/theme";
import { api } from "@/src/api";
import { Logo } from "@/src/Logo";

export default function Payment() {
  const router = useRouter();
  const { user, refresh, signOut } = useAuth();
  const amt = (user as any)?.registration_amount || 499;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checkoutUrl, setCheckoutUrl] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [success, setSuccess] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopPolling = () => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  };

  useEffect(() => () => stopPolling(), []);

  const onPaid = async () => {
    stopPolling();
    setCheckoutUrl(null);
    setVerifying(false);
    setSuccess(true);
    await refresh();
    setTimeout(() => router.replace("/artist/dashboard"), 900);
  };

  const checkStatus = async () => {
    try {
      const res = await api<{ status: string }>("/payment/link-status");
      if (res.status === "paid") {
        await onPaid();
      }
    } catch {
      // keep polling
    }
  };

  const startPayment = async () => {
    setLoading(true);
    setError(null);
    try {
      const base = (process.env.EXPO_PUBLIC_BACKEND_URL || "").replace(/\/$/, "");
      const res = await api<{ status: string; short_url: string }>(
        `/payment/create-link?public_base=${encodeURIComponent(base)}`,
        { method: "POST" },
      );
      if (res.status === "paid") {
        await onPaid();
        return;
      }
      setCheckoutUrl(res.short_url);
      // Poll backend which verifies with Razorpay server-side
      stopPolling();
      pollRef.current = setInterval(checkStatus, 4000);
    } catch (e: any) {
      setError(e.message || "Could not start payment");
    } finally {
      setLoading(false);
    }
  };

  const handleMessage = async (raw: string) => {
    let data: any = null;
    try { data = JSON.parse(raw); } catch { return; }
    if (data.event === "success") {
      setVerifying(true);
      await checkStatus();
    }
  };

  const closeCheckout = async () => {
    setCheckoutUrl(null);
    setVerifying(true);
    // One final check in case payment completed just before closing
    await checkStatus();
    setVerifying(false);
  };

  return (
    <SafeAreaView style={styles.root} edges={["top", "bottom"]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.logoWrap}><Logo width={90} testID="pay-logo" /></View>

        <View style={styles.badge}>
          <Feather name="lock" size={13} color={theme.colors.onBrandTertiary} />
          <Text style={styles.badgeText}>SECURE PAYMENT</Text>
        </View>

        <Text style={styles.title}>Registration Fee</Text>
        <Text style={styles.subtitle}>Hi {user?.full_name}, complete your one-time registration.</Text>

        <View style={styles.receipt}>
          <View style={styles.rowBetween}>
            <Text style={styles.rowLabel}>Registration Fee</Text>
            <Text style={styles.rowValue}>₹{amt}.00</Text>
          </View>
          <View style={styles.divider} />
          <View style={styles.rowBetween}>
            <Text style={styles.totalLabel}>Total Payable</Text>
            <Text style={styles.totalValue}>₹{amt}</Text>
          </View>
        </View>

        <View style={styles.info}>
          <Feather name="shield" size={14} color={theme.colors.info} />
          <Text style={styles.infoText}>
            Payment is processed on Razorpay&apos;s secure page and verified on our servers before your account is activated.
          </Text>
        </View>

        {error && <Text testID="pay-error" style={styles.error}>{error}</Text>}
        {verifying && !success && (
          <View style={styles.verifyBox} testID="pay-verifying">
            <ActivityIndicator color={theme.colors.info} />
            <Text style={styles.verifyText}>Confirming your payment…</Text>
          </View>
        )}
        {success && (
          <View style={styles.successBox} testID="pay-success">
            <Feather name="check-circle" size={18} color={theme.colors.success} />
            <Text style={styles.successText}>Payment verified. Redirecting…</Text>
          </View>
        )}

        <Pressable
          testID="pay-cta"
          style={({ pressed }) => [styles.cta, (pressed || loading || verifying) && { opacity: 0.85 }]}
          onPress={startPayment}
          disabled={loading || verifying}
        >
          {loading || verifying ? <ActivityIndicator color="#fff" /> : (
            <>
              <Text style={styles.ctaText}>Pay ₹{amt} with Razorpay</Text>
              <Feather name="arrow-right" size={18} color={theme.colors.onBrandPrimary} />
            </>
          )}
        </Pressable>

        <Pressable testID="logout-btn" style={styles.logout} onPress={async () => { await signOut(); router.replace("/"); }}>
          <Text style={styles.logoutText}>Sign out</Text>
        </Pressable>
      </ScrollView>

      <Modal visible={!!checkoutUrl} animationType="slide" onRequestClose={closeCheckout}>
        <SafeAreaView style={styles.webRoot} edges={["top", "bottom"]}>
          <View style={styles.webHeader}>
            <Pressable testID="close-checkout" onPress={closeCheckout} hitSlop={10}>
              <Feather name="x" size={24} color={theme.colors.onSurface} />
            </Pressable>
            <Text style={styles.webTitle}>Secure Checkout</Text>
            <View style={{ width: 24 }} />
          </View>
          {checkoutUrl && (
            <WebView
              testID="razorpay-webview"
              source={{ uri: checkoutUrl }}
              onMessage={(e) => handleMessage(e.nativeEvent.data)}
              onNavigationStateChange={(nav) => {
                if (nav.url && nav.url.includes("/api/payment/link-callback")) {
                  checkStatus();
                }
              }}
              javaScriptEnabled
              domStorageEnabled
              startInLoadingState
              renderLoading={() => (
                <View style={styles.webLoading}><ActivityIndicator color={theme.colors.brand} size="large" /></View>
              )}
              style={{ flex: 1 }}
            />
          )}
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.surface },
  scroll: { padding: theme.spacing.xl, paddingBottom: theme.spacing.xxl },
  logoWrap: { alignItems: "center", marginBottom: theme.spacing.md },
  badge: { alignSelf: "flex-start", backgroundColor: theme.colors.brandTertiary, paddingHorizontal: theme.spacing.md, paddingVertical: 6, borderRadius: theme.radius.pill, flexDirection: "row", alignItems: "center", gap: 6 },
  badgeText: { color: theme.colors.onBrandTertiary, fontSize: 11, fontWeight: "700", letterSpacing: 1 },
  title: { fontFamily: serifFont, fontSize: 36, color: theme.colors.onSurface, marginTop: theme.spacing.lg },
  subtitle: { color: theme.colors.muted, marginTop: theme.spacing.xs, marginBottom: theme.spacing.xl, fontSize: 14 },
  receipt: { backgroundColor: theme.colors.surfaceSecondary, borderRadius: theme.radius.md, padding: theme.spacing.xl },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: theme.spacing.sm },
  rowLabel: { color: theme.colors.onSurfaceSecondary, fontSize: 15 },
  rowValue: { color: theme.colors.onSurface, fontSize: 15, fontWeight: "500" },
  divider: { height: 1, backgroundColor: theme.colors.divider, marginVertical: theme.spacing.sm },
  totalLabel: { color: theme.colors.onSurface, fontSize: 18, fontWeight: "600" },
  totalValue: { fontFamily: serifFont, color: theme.colors.brand, fontSize: 26 },
  info: { flexDirection: "row", gap: theme.spacing.sm, marginTop: theme.spacing.lg, padding: theme.spacing.md, backgroundColor: "#F0F5F7", borderRadius: theme.radius.sm },
  infoText: { flex: 1, color: theme.colors.info, fontSize: 12, lineHeight: 18 },
  error: { color: theme.colors.error, marginTop: theme.spacing.lg, fontSize: 13 },
  verifyBox: { flexDirection: "row", gap: theme.spacing.sm, backgroundColor: "#F0F5F7", padding: theme.spacing.md, borderRadius: theme.radius.sm, marginTop: theme.spacing.lg, alignItems: "center" },
  verifyText: { color: theme.colors.info, fontWeight: "500" },
  successBox: { flexDirection: "row", gap: theme.spacing.sm, backgroundColor: "#E8F1EC", padding: theme.spacing.md, borderRadius: theme.radius.sm, marginTop: theme.spacing.lg, alignItems: "center" },
  successText: { color: theme.colors.success, fontWeight: "500" },
  cta: { height: 56, borderRadius: theme.radius.md, backgroundColor: theme.colors.brandPrimary, alignItems: "center", justifyContent: "center", marginTop: theme.spacing.xl, flexDirection: "row", gap: theme.spacing.sm },
  ctaText: { color: theme.colors.onBrandPrimary, fontWeight: "600", fontSize: 16 },
  logout: { alignItems: "center", padding: theme.spacing.lg },
  logoutText: { color: theme.colors.muted, fontSize: 13 },
  webRoot: { flex: 1, backgroundColor: theme.colors.surface },
  webHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: theme.spacing.lg, paddingVertical: theme.spacing.md, borderBottomWidth: 1, borderBottomColor: theme.colors.divider },
  webTitle: { fontSize: 16, fontWeight: "600", color: theme.colors.onSurface },
  webLoading: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surface },
});
