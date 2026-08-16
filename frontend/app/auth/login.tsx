import React, { useState } from "react";
import { View, Text, TextInput, StyleSheet, Pressable, ScrollView, KeyboardAvoidingView, Platform, ActivityIndicator } from "react-native";
import { Feather } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useAuth } from "@/src/auth";
import { theme, serifFont } from "@/src/theme";

export default function Login() {
  const router = useRouter();
  const { signIn } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const onSubmit = async () => {
    setError(null);
    if (!email || !password) {
      setError("Please enter email and password.");
      return;
    }
    setLoading(true);
    try {
      const u = await signIn(email.trim().toLowerCase(), password, false);
      if (u.payment_status === "paid" && u.is_active) {
        router.replace("/artist/dashboard");
      } else {
        router.replace("/auth/payment");
      }
    } catch (e: any) {
      setError(e.message || "Login failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={["top", "bottom"]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <Pressable testID="back-btn" style={styles.back} onPress={() => router.back()}>
            <Feather name="chevron-left" size={26} color={theme.colors.onSurface} />
          </Pressable>

          <Text style={styles.title}>Welcome back</Text>
          <Text style={styles.subtitle}>Sign in to your artist account.</Text>

          <View style={styles.field}>
            <Text style={styles.label}>Email</Text>
            <TextInput
              testID="login-email"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              value={email}
              onChangeText={setEmail}
              placeholder="you@example.com"
              placeholderTextColor={theme.colors.muted}
              style={styles.input}
            />
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Password</Text>
            <TextInput
              testID="login-password"
              secureTextEntry
              value={password}
              onChangeText={setPassword}
              placeholder="********"
              placeholderTextColor={theme.colors.muted}
              style={styles.input}
            />
          </View>

          {error && <Text testID="login-error" style={styles.error}>{error}</Text>}

          <Pressable testID="forgot-password-link" onPress={() => router.push("/auth/forgot-password")} style={{ alignSelf: "flex-end", marginBottom: theme.spacing.md }}>
            <Text style={styles.linkStrong}>Forgot password?</Text>
          </Pressable>

          <Pressable
            testID="login-submit"
            style={({ pressed }) => [styles.cta, (pressed || loading) && { opacity: 0.85 }]}
            onPress={onSubmit}
            disabled={loading}
          >
            {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.ctaText}>Sign In</Text>}
          </Pressable>

          <Pressable testID="go-register" onPress={() => router.replace("/auth/register")} style={styles.linkRow}>
            <Text style={styles.linkMuted}>New here? </Text>
            <Text style={styles.linkStrong}>Create an account</Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.surface },
  scroll: { padding: theme.spacing.xl, paddingBottom: theme.spacing.xxl },
  back: { alignSelf: "flex-start", marginBottom: theme.spacing.lg },
  title: { fontFamily: serifFont, fontSize: 34, color: theme.colors.onSurface, marginTop: theme.spacing.md },
  subtitle: { color: theme.colors.muted, marginTop: theme.spacing.xs, marginBottom: theme.spacing.xl, fontSize: 14 },
  field: { marginBottom: theme.spacing.lg },
  label: { fontSize: 12, color: theme.colors.muted, marginBottom: theme.spacing.xs, letterSpacing: 0.5 },
  input: {
    height: 52,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    paddingHorizontal: theme.spacing.lg,
    color: theme.colors.onSurface,
    backgroundColor: theme.colors.surface,
    fontSize: 15,
  },
  error: { color: theme.colors.error, marginBottom: theme.spacing.md, fontSize: 13 },
  cta: {
    height: 56,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.brandPrimary,
    alignItems: "center",
    justifyContent: "center",
    marginTop: theme.spacing.sm,
  },
  ctaText: { color: theme.colors.onBrandPrimary, fontWeight: "600", fontSize: 16 },
  linkRow: { flexDirection: "row", justifyContent: "center", marginTop: theme.spacing.xl },
  linkMuted: { color: theme.colors.muted },
  linkStrong: { color: theme.colors.brand, fontWeight: "600" },
});
