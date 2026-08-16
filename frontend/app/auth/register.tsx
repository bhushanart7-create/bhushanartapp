import React, { useState } from "react";
import { View, Text, TextInput, StyleSheet, Pressable, ScrollView, KeyboardAvoidingView, Platform, ActivityIndicator } from "react-native";
import { Feather } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useAuth } from "@/src/auth";
import { theme, serifFont } from "@/src/theme";

export default function Register() {
  const router = useRouter();
  const { register } = useAuth();
  const [full_name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [mobile, setMobile] = useState("");
  const [password, setPassword] = useState("");
  const [bio, setBio] = useState("");
  const [pickup_address, setAddr] = useState("");
  const [city, setCity] = useState("");
  const [state, setState] = useState("");
  const [pincode, setPin] = useState("");
  const [amount, setAmount] = useState("499");
  const [agree, setAgree] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const onSubmit = async () => {
    setError(null);
    if (!full_name || !email || !mobile || !password || !pickup_address || !city || !state || !pincode) {
      setError("Please fill all required fields.");
      return;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    const amt = parseInt(amount, 10);
    if (isNaN(amt) || amt < 1) {
      setError("Enter a valid registration amount.");
      return;
    }
    if (!agree) {
      setError("Please agree to the selling terms (30% commission) to continue.");
      return;
    }
    setLoading(true);
    try {
      await register({
        full_name: full_name.trim(),
        email: email.trim().toLowerCase(),
        mobile: mobile.trim(),
        password,
        bio,
        pickup_address,
        city,
        state,
        pincode,
        registration_amount: amt,
        agree_to_sell: true,
      });
      router.replace("/auth/payment");
    } catch (e: any) {
      setError(e.message || "Registration failed");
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

          <Text style={styles.title}>Create Your Account</Text>
          <Text style={styles.subtitle}>A one-time ₹499 registration fee applies.</Text>

          {[
            ["Full name", full_name, setName, "default"],
            ["Email address", email, setEmail, "email-address"],
            ["Mobile number", mobile, setMobile, "phone-pad"],
            ["Password", password, setPassword, "password"],
          ].map(([lbl, val, setter, kb]: any) => (
            <View style={styles.field} key={lbl}>
              <Text style={styles.label}>{lbl}</Text>
              <TextInput
                testID={`register-${lbl.toString().toLowerCase().split(" ")[0]}`}
                autoCapitalize={kb === "email-address" ? "none" : lbl === "Full name" ? "words" : "none"}
                autoCorrect={false}
                secureTextEntry={kb === "password"}
                keyboardType={kb === "password" ? "default" : kb}
                value={val}
                onChangeText={setter}
                style={styles.input}
                placeholderTextColor={theme.colors.muted}
              />
            </View>
          ))}

          <View style={styles.field}>
            <Text style={styles.label}>Artist bio (optional)</Text>
            <TextInput
              testID="register-bio"
              multiline
              numberOfLines={3}
              value={bio}
              onChangeText={setBio}
              style={[styles.input, styles.textarea]}
              placeholder="Tell us about your practice..."
              placeholderTextColor={theme.colors.muted}
            />
          </View>

          <Text style={styles.sectionHead}>Pickup Details</Text>

          <View style={styles.field}>
            <Text style={styles.label}>Pickup address</Text>
            <TextInput
              testID="register-address"
              multiline
              numberOfLines={2}
              value={pickup_address}
              onChangeText={setAddr}
              style={[styles.input, styles.textarea]}
              placeholderTextColor={theme.colors.muted}
            />
          </View>

          <View style={styles.row}>
            <View style={[styles.field, { flex: 1 }]}>
              <Text style={styles.label}>City</Text>
              <TextInput testID="register-city" value={city} onChangeText={setCity} style={styles.input} />
            </View>
            <View style={[styles.field, { flex: 1 }]}>
              <Text style={styles.label}>State</Text>
              <TextInput testID="register-state" value={state} onChangeText={setState} style={styles.input} />
            </View>
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Pincode</Text>
            <TextInput
              testID="register-pincode"
              keyboardType="number-pad"
              value={pincode}
              onChangeText={setPin}
              style={styles.input}
            />
          </View>

          <Text style={styles.sectionHead}>Registration Fee</Text>
          <View style={styles.field}>
            <Text style={styles.label}>Amount you wish to pay (₹)</Text>
            <TextInput
              testID="register-amount"
              keyboardType="number-pad"
              value={amount}
              onChangeText={setAmount}
              style={styles.input}
              placeholder="499"
              placeholderTextColor={theme.colors.muted}
            />
            <Text style={styles.hint}>Minimum ₹1. You can pay any amount you wish to register.</Text>
          </View>

          <Pressable testID="agree-checkbox" style={styles.consentRow} onPress={() => setAgree((v) => !v)}>
            <View style={[styles.checkbox, agree && styles.checkboxOn]}>
              {agree && <Feather name="check" size={14} color="#fff" />}
            </View>
            <Text style={styles.consentText}>
              I authorise Bhushan Art to list and sell my approved paintings, and I agree to a{" "}
              <Text style={styles.consentBold}>30% commission</Text> on each sale (my price + 30% shown to buyers).
            </Text>
          </Pressable>

          {error && <Text testID="register-error" style={styles.error}>{error}</Text>}

          <Pressable
            testID="register-submit"
            style={({ pressed }) => [styles.cta, (pressed || loading) && { opacity: 0.85 }]}
            onPress={onSubmit}
            disabled={loading}
          >
            {loading ? <ActivityIndicator color="#fff" /> : (
              <>
                <Text style={styles.ctaText}>Proceed to Payment</Text>
                <Feather name="arrow-right" size={18} color={theme.colors.onBrandPrimary} />
              </>
            )}
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.surface },
  scroll: { padding: theme.spacing.xl, paddingBottom: theme.spacing.xxl },
  back: { alignSelf: "flex-start", marginBottom: theme.spacing.md },
  title: { fontFamily: serifFont, fontSize: 32, color: theme.colors.onSurface, marginTop: theme.spacing.md },
  subtitle: { color: theme.colors.muted, marginTop: theme.spacing.xs, marginBottom: theme.spacing.xl, fontSize: 14 },
  sectionHead: { fontSize: 13, fontWeight: "700", color: theme.colors.onSurfaceSecondary, letterSpacing: 1, marginVertical: theme.spacing.md },
  field: { marginBottom: theme.spacing.md },
  row: { flexDirection: "row", gap: theme.spacing.md },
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
  textarea: { height: 88, paddingTop: theme.spacing.md, textAlignVertical: "top" },
  error: { color: theme.colors.error, marginBottom: theme.spacing.md, fontSize: 13 },
  hint: { color: theme.colors.muted, fontSize: 11, marginTop: 4 },
  consentRow: { flexDirection: "row", alignItems: "flex-start", gap: theme.spacing.md, marginBottom: theme.spacing.lg, paddingVertical: theme.spacing.sm },
  checkbox: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: theme.colors.borderStrong, alignItems: "center", justifyContent: "center", marginTop: 1 },
  checkboxOn: { backgroundColor: theme.colors.brandPrimary, borderColor: theme.colors.brandPrimary },
  consentText: { flex: 1, color: theme.colors.onSurfaceSecondary, fontSize: 13, lineHeight: 19 },
  consentBold: { fontWeight: "700", color: theme.colors.onSurface },
  cta: {
    height: 56,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.brandPrimary,
    alignItems: "center",
    justifyContent: "center",
    marginTop: theme.spacing.md,
    flexDirection: "row",
    gap: theme.spacing.sm,
  },
  ctaText: { color: theme.colors.onBrandPrimary, fontWeight: "600", fontSize: 16 },
});
