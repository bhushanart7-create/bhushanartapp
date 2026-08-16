import React, { useState } from "react";
import { View, Text, TextInput, StyleSheet, Pressable, ScrollView, KeyboardAvoidingView, Platform, ActivityIndicator } from "react-native";
import { Feather } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { theme, serifFont } from "@/src/theme";
import { api } from "@/src/api";

export default function ForgotPassword() {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2>(1);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const sendCode = async () => {
    setError(null); setMsg(null);
    if (!email) { setError("Enter your email."); return; }
    setLoading(true);
    try {
      await api("/auth/forgot-password", { method: "POST", body: JSON.stringify({ email: email.trim().toLowerCase() }), auth: false });
      setMsg("If an account exists, a 6-digit code has been emailed to you.");
      setStep(2);
    } catch (e: any) {
      setError(e.message || "Something went wrong");
    } finally { setLoading(false); }
  };

  const reset = async () => {
    setError(null); setMsg(null);
    if (!code || !password) { setError("Enter the code and a new password."); return; }
    if (password.length < 6) { setError("Password must be at least 6 characters."); return; }
    setLoading(true);
    try {
      await api("/auth/reset-password", { method: "POST", body: JSON.stringify({ email: email.trim().toLowerCase(), code: code.trim(), new_password: password }), auth: false });
      router.replace("/auth/login");
    } catch (e: any) {
      setError(e.message || "Reset failed");
    } finally { setLoading(false); }
  };

  return (
    <SafeAreaView style={styles.root} edges={["top", "bottom"]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <Pressable testID="back-btn" style={styles.back} onPress={() => router.back()}>
            <Feather name="chevron-left" size={26} color={theme.colors.onSurface} />
          </Pressable>
          <Text style={styles.title}>Reset Password</Text>
          <Text style={styles.subtitle}>
            {step === 1 ? "Enter your email and we'll send a reset code." : "Enter the code from your email and a new password."}
          </Text>

          {step === 1 ? (
            <View style={styles.field}>
              <Text style={styles.label}>Email</Text>
              <TextInput testID="fp-email" autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} style={styles.input} placeholderTextColor={theme.colors.muted} />
            </View>
          ) : (
            <>
              <View style={styles.field}>
                <Text style={styles.label}>6-digit code</Text>
                <TextInput testID="fp-code" keyboardType="number-pad" value={code} onChangeText={setCode} style={styles.input} maxLength={6} />
              </View>
              <View style={styles.field}>
                <Text style={styles.label}>New password</Text>
                <TextInput testID="fp-password" secureTextEntry value={password} onChangeText={setPassword} style={styles.input} />
              </View>
            </>
          )}

          {msg && <Text testID="fp-msg" style={styles.msg}>{msg}</Text>}
          {error && <Text testID="fp-error" style={styles.error}>{error}</Text>}

          <Pressable testID="fp-submit" style={({ pressed }) => [styles.cta, (pressed || loading) && { opacity: 0.85 }]} onPress={step === 1 ? sendCode : reset} disabled={loading}>
            {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.ctaText}>{step === 1 ? "Send Code" : "Reset Password"}</Text>}
          </Pressable>

          {step === 2 && (
            <Pressable testID="fp-resend" onPress={sendCode} style={styles.resend}>
              <Text style={styles.resendText}>Resend code</Text>
            </Pressable>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.surface },
  scroll: { padding: theme.spacing.xl },
  back: { alignSelf: "flex-start", marginBottom: theme.spacing.lg },
  title: { fontFamily: serifFont, fontSize: 32, color: theme.colors.onSurface, marginTop: theme.spacing.md },
  subtitle: { color: theme.colors.muted, marginTop: theme.spacing.xs, marginBottom: theme.spacing.xl, fontSize: 14, lineHeight: 20 },
  field: { marginBottom: theme.spacing.lg },
  label: { fontSize: 12, color: theme.colors.muted, marginBottom: theme.spacing.xs },
  input: { height: 52, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radius.md, paddingHorizontal: theme.spacing.lg, color: theme.colors.onSurface, fontSize: 15 },
  msg: { color: theme.colors.success, fontSize: 13, marginBottom: theme.spacing.md },
  error: { color: theme.colors.error, fontSize: 13, marginBottom: theme.spacing.md },
  cta: { height: 56, borderRadius: theme.radius.md, backgroundColor: theme.colors.brandPrimary, alignItems: "center", justifyContent: "center", marginTop: theme.spacing.sm },
  ctaText: { color: theme.colors.onBrandPrimary, fontWeight: "600", fontSize: 16 },
  resend: { alignItems: "center", padding: theme.spacing.lg },
  resendText: { color: theme.colors.brand, fontWeight: "600" },
});
