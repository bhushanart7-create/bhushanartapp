import React, { useState } from "react";
import { View, Text, TextInput, StyleSheet, Pressable, ScrollView, KeyboardAvoidingView, Platform, ActivityIndicator } from "react-native";
import { Feather } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useAuth } from "@/src/auth";
import { theme, serifFont } from "@/src/theme";

export default function AdminLogin() {
  const router = useRouter();
  const { signIn } = useAuth();
  const [email, setEmail] = useState("admin@artis.com");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const onSubmit = async () => {
    setError(null);
    if (!email || !password) {
      setError("Please enter admin credentials.");
      return;
    }
    setLoading(true);
    try {
      await signIn(email.trim().toLowerCase(), password, true);
      router.replace("/admin/dashboard");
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

          <View style={styles.badge}>
            <Feather name="shield" size={14} color={theme.colors.onBrandTertiary} />
            <Text style={styles.badgeText}>ADMIN</Text>
          </View>

          <Text style={styles.title}>Gallery Administration</Text>
          <Text style={styles.subtitle}>Sign in with your admin credentials.</Text>

          <View style={styles.field}>
            <Text style={styles.label}>Email</Text>
            <TextInput
              testID="admin-email"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              value={email}
              onChangeText={setEmail}
              style={styles.input}
              placeholderTextColor={theme.colors.muted}
            />
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Password</Text>
            <TextInput
              testID="admin-password"
              secureTextEntry
              value={password}
              onChangeText={setPassword}
              placeholder="********"
              placeholderTextColor={theme.colors.muted}
              style={styles.input}
            />
          </View>

          {error && <Text testID="admin-error" style={styles.error}>{error}</Text>}

          <Pressable
            testID="admin-submit"
            style={({ pressed }) => [styles.cta, (pressed || loading) && { opacity: 0.85 }]}
            onPress={onSubmit}
            disabled={loading}
          >
            {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.ctaText}>Enter Admin Console</Text>}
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
  title: { fontFamily: serifFont, fontSize: 30, color: theme.colors.onSurface, marginTop: theme.spacing.md },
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
    backgroundColor: theme.colors.surfaceInverse,
    alignItems: "center",
    justifyContent: "center",
    marginTop: theme.spacing.sm,
  },
  ctaText: { color: theme.colors.onSurfaceInverse, fontWeight: "600", fontSize: 16 },
});
