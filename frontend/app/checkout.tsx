import React, { useState } from "react";
import { View, Text, StyleSheet, ScrollView, TextInput, Pressable, ActivityIndicator, Platform, Modal, Linking, Alert } from "react-native";
import { Feather } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { WebView } from "react-native-webview";
import { theme, serifFont } from "@/src/theme";
import { useShop } from "@/src/shop";
import { capi, api, API_BASE, BACKEND_BASE } from "@/src/api";
import { formatINR } from "@/src/components";
import { ShopHeader } from "@/src/ShopHeader";

const METHODS = [
  { key: "razorpay", label: "Pay Online", icon: "credit-card", desc: "Cards, UPI, Netbanking (Razorpay)" },
  { key: "cod", label: "Cash on Delivery", icon: "package", desc: "Pay when you receive" },
  { key: "whatsapp", label: "Order via WhatsApp", icon: "message-circle", desc: "Confirm your order on WhatsApp" },
];

declare global { interface Window { Razorpay: any } }
function loadRazorpayWeb(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (typeof window !== "undefined" && (window as any).Razorpay) return resolve();
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => resolve(); s.onerror = () => reject(new Error("Failed to load Razorpay"));
    document.body.appendChild(s);
  });
}

export default function Checkout() {
  const router = useRouter();
  const { cart, cartTotal, clearCart, customer } = useShop();
  const [addr, setAddr] = useState({
    name: customer?.full_name || "", phone: (customer as any)?.mobile || "",
    email: customer?.email || "", line1: "", line2: "", city: "", state: "", pincode: "",
  });
  const [method, setMethod] = useState("razorpay");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [webOrder, setWebOrder] = useState<any>(null); // native razorpay webview

  const set = (k: string, v: string) => setAddr((p) => ({ ...p, [k]: v }));

  const validate = () => {
    for (const f of ["name", "phone", "line1", "city", "state", "pincode"]) {
      if (!(addr as any)[f]?.trim()) { setErr("Please fill all required address fields."); return false; }
    }
    return true;
  };

  const finalizeSuccess = (orderId: string) => { clearCart(); router.replace(`/order/${orderId}?new=1`); };

  const verifyPayment = async (resp: any) => {
    await api("/orders/verify", { method: "POST", auth: false, body: JSON.stringify({
      razorpay_order_id: resp.razorpay_order_id, razorpay_payment_id: resp.razorpay_payment_id, razorpay_signature: resp.razorpay_signature,
    }) });
  };

  const placeOrder = async () => {
    setErr(null);
    if (cart.length === 0) { setErr("Your cart is empty."); return; }
    if (!validate()) return;
    setBusy(true);
    try {
      const body = {
        items: cart.map((c) => ({ painting_id: c.painting_id, quantity: c.quantity })),
        shipping_address: addr,
        payment_method: method,
      };
      const res = await capi<any>("/orders", { method: "POST", body: JSON.stringify(body) });

      if (method === "cod") { finalizeSuccess(res.order_id); return; }
      if (method === "whatsapp") { if (res.whatsapp_url) Linking.openURL(res.whatsapp_url); finalizeSuccess(res.order_id); return; }

      // razorpay
      if (Platform.OS === "web") {
        await loadRazorpayWeb();
        const rzp = new (window as any).Razorpay({
          key: res.key_id, amount: res.amount, currency: res.currency,
          name: "Bhushan Art", description: `Order ${res.order_id}`, order_id: res.razorpay_order_id,
          prefill: { name: addr.name, email: addr.email, contact: addr.phone },
          theme: { color: "#B35B47" },
          handler: async (response: any) => {
            try { await verifyPayment(response); finalizeSuccess(res.order_id); }
            catch (e: any) { Alert.alert("Payment verification failed", e.message); setBusy(false); }
          },
          modal: { ondismiss: () => setBusy(false) },
        });
        rzp.on("payment.failed", () => { Alert.alert("Payment failed", "Please try again."); setBusy(false); });
        rzp.open();
      } else {
        setWebOrder(res);
      }
    } catch (e: any) { setErr(e.message || "Could not place order"); setBusy(false); }
  };

  const onWebViewMessage = async (e: any) => {
    let data: any = {};
    try { data = JSON.parse(e.nativeEvent.data); } catch { return; }
    if (data.event === "success") {
      setWebOrder(null);
      try { await verifyPayment(data); finalizeSuccess(webOrder.order_id); }
      catch (err: any) { Alert.alert("Verification failed", err.message); setBusy(false); }
    } else if (data.event === "dismiss" || data.event === "failed") {
      setWebOrder(null); setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <ShopHeader showNav={false} />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Text style={styles.h1}>Checkout</Text>

        <Text style={styles.section}>Delivery Address</Text>
        <Row><Field label="Full Name *" v={addr.name} k="name" set={set} /></Row>
        <Row><Field label="Phone *" v={addr.phone} k="phone" set={set} keyboardType="phone-pad" /><Field label="Email" v={addr.email} k="email" set={set} keyboardType="email-address" /></Row>
        <Field label="Address Line 1 *" v={addr.line1} k="line1" set={set} full />
        <Field label="Address Line 2" v={addr.line2} k="line2" set={set} full />
        <Row><Field label="City *" v={addr.city} k="city" set={set} /><Field label="State *" v={addr.state} k="state" set={set} /></Row>
        <Field label="Pincode *" v={addr.pincode} k="pincode" set={set} keyboardType="number-pad" />

        <Text style={styles.section}>Payment Method</Text>
        {METHODS.map((m) => (
          <Pressable key={m.key} testID={`method-${m.key}`} style={[styles.method, method === m.key && styles.methodActive]} onPress={() => setMethod(m.key)}>
            <Feather name={m.icon as any} size={20} color={method === m.key ? theme.colors.brand : theme.colors.muted} />
            <View style={{ flex: 1 }}>
              <Text style={styles.methodLabel}>{m.label}</Text>
              <Text style={styles.methodDesc}>{m.desc}</Text>
            </View>
            <View style={[styles.radio, method === m.key && styles.radioOn]}>{method === m.key ? <View style={styles.radioDot} /> : null}</View>
          </Pressable>
        ))}

        <View style={styles.summary}>
          <View style={styles.sumRow}><Text style={styles.sumLabel}>Subtotal</Text><Text style={styles.sumVal}>{formatINR(cartTotal)}</Text></View>
          <View style={styles.sumRow}><Text style={styles.sumLabel}>Shipping</Text><Text style={[styles.sumVal, { color: theme.colors.success }]}>FREE</Text></View>
          <View style={styles.sumDivider} />
          <View style={styles.sumRow}><Text style={styles.sumTotalLabel}>Total</Text><Text style={styles.sumTotal}>{formatINR(cartTotal)}</Text></View>
        </View>

        {err ? <Text style={styles.err}>{err}</Text> : null}

        <Pressable testID="place-order" style={styles.placeBtn} onPress={placeOrder} disabled={busy}>
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.placeText}>{method === "cod" ? "Place COD Order" : method === "whatsapp" ? "Send WhatsApp Order" : `Pay ${formatINR(cartTotal)}`}</Text>}
        </Pressable>
      </ScrollView>

      <Modal visible={!!webOrder} animationType="slide" onRequestClose={() => { setWebOrder(null); setBusy(false); }}>
        <SafeAreaView style={{ flex: 1 }} edges={["top"]}>
          <View style={styles.webHead}>
            <Pressable onPress={() => { setWebOrder(null); setBusy(false); }} hitSlop={8}><Feather name="x" size={24} color={theme.colors.onSurface} /></Pressable>
            <Text style={styles.webTitle}>Secure Payment</Text>
            <View style={{ width: 24 }} />
          </View>
          {webOrder ? (
            <WebView
              source={{ uri: `${API_BASE}/orders/checkout?order=${encodeURIComponent(webOrder.order_id)}` }}
              onMessage={onWebViewMessage}
              startInLoadingState renderLoading={() => <ActivityIndicator style={{ marginTop: 40 }} color={theme.colors.brand} />}
              javaScriptEnabled originWhitelist={["https://*", "http://*"]}
            />
          ) : null}
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

function Row({ children }: any) { return <View style={styles.fieldRow}>{children}</View>; }
function Field({ label, v, k, set, keyboardType, full }: any) {
  return (
    <View style={[{ marginBottom: theme.spacing.md }, full ? { width: "100%" } : { flex: 1 }]}>
      <Text style={styles.label}>{label}</Text>
      <TextInput value={v} onChangeText={(t) => set(k, t)} keyboardType={keyboardType} style={styles.input}
        placeholderTextColor={theme.colors.muted} testID={`addr-${k}`} autoCapitalize={k === "email" ? "none" : "sentences"} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.surface },
  scroll: { padding: theme.spacing.lg, paddingBottom: theme.spacing.xxl },
  h1: { fontFamily: serifFont, fontSize: 26, color: theme.colors.onSurface, marginBottom: theme.spacing.md },
  section: { fontSize: 12, fontWeight: "800", letterSpacing: 1, color: theme.colors.onSurfaceSecondary, textTransform: "uppercase", marginTop: theme.spacing.lg, marginBottom: theme.spacing.md },
  fieldRow: { flexDirection: "row", gap: theme.spacing.md },
  label: { fontSize: 12, color: theme.colors.muted, marginBottom: theme.spacing.xs },
  input: { minHeight: 50, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radius.md, paddingHorizontal: theme.spacing.lg, color: theme.colors.onSurface, fontSize: 15 },
  method: { flexDirection: "row", alignItems: "center", gap: theme.spacing.md, padding: theme.spacing.md, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radius.md, marginBottom: theme.spacing.md },
  methodActive: { borderColor: theme.colors.brand, backgroundColor: theme.colors.brandTertiary },
  methodLabel: { fontSize: 15, fontWeight: "700", color: theme.colors.onSurface },
  methodDesc: { fontSize: 12, color: theme.colors.muted },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: theme.colors.border, alignItems: "center", justifyContent: "center" },
  radioOn: { borderColor: theme.colors.brand },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: theme.colors.brand },
  summary: { backgroundColor: theme.colors.surfaceSecondary, borderRadius: theme.radius.md, padding: theme.spacing.lg, marginTop: theme.spacing.lg },
  sumRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 3 },
  sumLabel: { color: theme.colors.muted, fontSize: 14 },
  sumVal: { color: theme.colors.onSurface, fontSize: 14, fontWeight: "600" },
  sumDivider: { height: 1, backgroundColor: theme.colors.border, marginVertical: theme.spacing.sm },
  sumTotalLabel: { fontSize: 16, fontWeight: "700", color: theme.colors.onSurface },
  sumTotal: { fontSize: 20, fontWeight: "800", color: theme.colors.brand, fontFamily: serifFont },
  err: { color: theme.colors.error, fontSize: 13, marginTop: theme.spacing.md },
  placeBtn: { height: 56, borderRadius: theme.radius.md, backgroundColor: theme.colors.brandPrimary, alignItems: "center", justifyContent: "center", marginTop: theme.spacing.lg },
  placeText: { color: theme.colors.onBrandPrimary, fontWeight: "700", fontSize: 16 },
  webHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: theme.spacing.lg, borderBottomWidth: 1, borderBottomColor: theme.colors.divider },
  webTitle: { fontSize: 16, fontWeight: "700", color: theme.colors.onSurface },
});
