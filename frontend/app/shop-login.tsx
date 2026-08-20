import React, { useState } from "react";
import { View, Text, StyleSheet, TextInput, Pressable, ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView } from "react-native";
import { Feather } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { theme, serifFont } from "@/src/theme";
import { useShop } from "@/src/shop";

export default function ShopLogin() {
  const router = useRouter();
  const { login, register } = useShop();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [mobile, setMobile] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const submit = async () => {
    setErr(null);
    if (!email.trim() || !password) { setErr("Enter email and password."); return; }
    if (mode === "register" && !name.trim()) { setErr("Enter your name."); return; }
    setBusy(true);
    try {
      if (mode === "login") await login(email.trim(), password);
      else await register(name.trim(), email.trim(), password, mobile.trim());
      router.back();
    } catch (e: any) { setErr(e.message || "Something went wrong"); } finally { setBusy(false); }
  };

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <Pressable onPress={() => router.back()} style={styles.back} hitSlop={8}><Feather name="chevron-left" size={26} color={theme.colors.onSurface} /></Pressable>
          <Text style={styles.brand}>BHUSHAN ART</Text>
          <Text style={styles.h1}>{mode === "login" ? "Welcome back" : "Create your account"}</Text>
          <Text style={styles.sub}>{mode === "login" ? "Sign in to track orders & save favourites." : "Join to shop, wishlist and track orders."}</Text>

          {mode === "register" ? (
            <Field label="Full Name" value={name} onChangeText={setName} testID="c-name" />
          ) : null}
          <Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" testID="c-email" />
          {mode === "register" ? (
            <Field label="Mobile (optional)" value={mobile} onChangeText={setMobile} keyboardType="phone-pad" testID="c-mobile" />
          ) : null}
          <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry testID="c-password" />

          {err ? <Text style={styles.err}>{err}</Text> : null}

          <Pressable testID="c-submit" style={styles.btn} onPress={submit} disabled={busy}>
            {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>{mode === "login" ? "Sign In" : "Create Account"}</Text>}
          </Pressable>

          <Pressable onPress={() => { setMode(mode === "login" ? "register" : "login"); setErr(null); }} style={{ marginTop: theme.spacing.lg }}>
            <Text style={styles.switch}>
              {mode === "login" ? "New here? " : "Already have an account? "}
              <Text style={{ color: theme.colors.brand, fontWeight: "700" }}>{mode === "login" ? "Create account" : "Sign in"}</Text>
            </Text>
          </Pressable>

          <Pressable onPress={() => router.push("/marketplace")} style={{ marginTop: theme.spacing.md }}>
            <Text style={styles.guest}>Continue browsing as guest</Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Field(props: any) {
  return (
    <View style={{ marginBottom: theme.spacing.md }}>
      <Text style={styles.label}>{props.label}</Text>
      <TextInput {...props} style={styles.input} placeholderTextColor={theme.colors.muted} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.surface },
  scroll: { padding: theme.spacing.xl, paddingTop: theme.spacing.lg },
  back: { width: 40, height: 40, justifyContent: "center", marginBottom: theme.spacing.sm },
  brand: { fontFamily: serifFont, fontSize: 18, color: theme.colors.brand, letterSpacing: 1 },
  h1: { fontFamily: serifFont, fontSize: 28, color: theme.colors.onSurface, marginTop: theme.spacing.md },
  sub: { fontSize: 14, color: theme.colors.muted, marginTop: 4, marginBottom: theme.spacing.xl },
  label: { fontSize: 12, color: theme.colors.muted, marginBottom: theme.spacing.xs },
  input: { minHeight: 52, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radius.md, paddingHorizontal: theme.spacing.lg, color: theme.colors.onSurface, fontSize: 15 },
  err: { color: theme.colors.error, fontSize: 13, marginBottom: theme.spacing.sm },
  btn: { height: 54, borderRadius: theme.radius.md, backgroundColor: theme.colors.brandPrimary, alignItems: "center", justifyContent: "center", marginTop: theme.spacing.sm },
  btnText: { color: theme.colors.onBrandPrimary, fontWeight: "700", fontSize: 16 },
  switch: { textAlign: "center", color: theme.colors.onSurfaceSecondary },
  guest: { textAlign: "center", color: theme.colors.muted, textDecorationLine: "underline" },
});
