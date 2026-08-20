import React, { useState, useEffect } from "react";
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, Pressable } from "react-native";
import { Image } from "expo-image";
import { Feather } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useLocalSearchParams } from "expo-router";
import { theme, serifFont } from "@/src/theme";
import { capi } from "@/src/api";
import { formatINR } from "@/src/components";
import { OrderStatusBadge } from "@/src/OrderStatusBadge";

const STEPS = ["confirmed", "packed", "shipped", "delivered"];

export default function OrderDetail() {
  const router = useRouter();
  const { id, new: isNew } = useLocalSearchParams<{ id: string; new?: string }>();
  const [o, setO] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    capi<any>(`/orders/${id}`).then(setO).catch(() => setO(null)).finally(() => setLoading(false));
  }, [id]);

  if (loading) return <SafeAreaView style={styles.root} edges={["top"]}><ActivityIndicator style={{ marginTop: 60 }} color={theme.colors.brand} /></SafeAreaView>;
  if (!o) return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <View style={styles.empty}><Feather name="alert-circle" size={40} color={theme.colors.borderStrong} /><Text style={styles.emptyTitle}>Order not found</Text>
        <Pressable onPress={() => router.replace("/shop")}><Text style={styles.link}>Go to Home</Text></Pressable></View>
    </SafeAreaView>
  );

  const paid = o.status === "paid" || o.status === "delivered";
  const curStep = STEPS.indexOf(o.status);

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <View style={styles.topbar}>
        <Pressable onPress={() => router.replace("/orders")} hitSlop={8}><Feather name="chevron-left" size={26} color={theme.colors.onSurface} /></Pressable>
        <Text style={styles.topTitle}>Order Details</Text>
        <View style={{ width: 26 }} />
      </View>
      <ScrollView contentContainerStyle={styles.scroll}>
        {isNew === "1" ? (
          <View style={styles.successBox}>
            <Feather name="check-circle" size={40} color={theme.colors.success} />
            <Text style={styles.successTitle}>Order placed!</Text>
            <Text style={styles.successSub}>{o.payment_method === "whatsapp" ? "Please confirm your order on WhatsApp." : "We've emailed you the details."}</Text>
          </View>
        ) : null}

        <View style={styles.headerRow}>
          <Text style={styles.orderId}>{o.order_id}</Text>
          <OrderStatusBadge status={o.status} />
        </View>

        {curStep >= 0 ? (
          <View style={styles.tracker}>
            {STEPS.map((s, i) => (
              <View key={s} style={styles.step}>
                <View style={[styles.dot, i <= curStep && styles.dotOn]}>{i <= curStep ? <Feather name="check" size={12} color="#fff" /> : null}</View>
                <Text style={[styles.stepLabel, i <= curStep && styles.stepLabelOn]}>{s[0].toUpperCase() + s.slice(1)}</Text>
              </View>
            ))}
          </View>
        ) : null}

        <Text style={styles.section}>Items</Text>
        {o.items.map((it: any, idx: number) => (
          <View key={idx} style={styles.item}>
            {it.image ? <Image source={{ uri: it.image }} style={styles.img} contentFit="cover" /> :
              <View style={[styles.img, styles.imgF]}><Feather name="image" size={18} color={theme.colors.muted} /></View>}
            <View style={{ flex: 1 }}>
              <Text style={styles.itemTitle} numberOfLines={1}>{it.title}</Text>
              <Text style={styles.itemArtist}>{it.artist_name} · Qty {it.quantity}</Text>
            </View>
            <Text style={styles.itemPrice}>{formatINR(it.line_total)}</Text>
          </View>
        ))}

        <View style={styles.summary}>
          <Row label="Subtotal" value={formatINR(o.subtotal)} />
          <Row label="Shipping" value="FREE" green />
          <View style={styles.div} />
          <Row label="Total" value={formatINR(o.total)} bold />
          <Row label="Payment" value={o.payment_method.toUpperCase()} />
        </View>

        <Text style={styles.section}>Delivery Address</Text>
        <View style={styles.addr}>
          <Text style={styles.addrName}>{o.shipping_address?.name} · {o.shipping_address?.phone}</Text>
          <Text style={styles.addrLine}>{[o.shipping_address?.line1, o.shipping_address?.line2, o.shipping_address?.city, o.shipping_address?.state, o.shipping_address?.pincode].filter(Boolean).join(", ")}</Text>
        </View>

        <Pressable style={styles.supportBtn} onPress={() => router.push(`/support-shop?order=${o.order_id}`)}>
          <Feather name="help-circle" size={18} color={theme.colors.brand} />
          <Text style={styles.supportText}>Need help with this order?</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

function Row({ label, value, bold, green }: any) {
  return (
    <View style={styles.sRow}>
      <Text style={[styles.sLabel, bold && { fontWeight: "700", color: theme.colors.onSurface, fontSize: 16 }]}>{label}</Text>
      <Text style={[styles.sVal, bold && styles.sTotal, green && { color: theme.colors.success }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.surface },
  topbar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: theme.spacing.md, paddingVertical: theme.spacing.sm, borderBottomWidth: 1, borderBottomColor: theme.colors.divider },
  topTitle: { fontSize: 16, fontWeight: "700", color: theme.colors.onSurface },
  scroll: { padding: theme.spacing.lg, paddingBottom: theme.spacing.xxl },
  successBox: { alignItems: "center", gap: 6, backgroundColor: "#E8F1EC", borderRadius: theme.radius.md, padding: theme.spacing.xl, marginBottom: theme.spacing.lg },
  successTitle: { fontFamily: serifFont, fontSize: 22, color: theme.colors.success },
  successSub: { fontSize: 13, color: theme.colors.onSurfaceSecondary, textAlign: "center" },
  headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  orderId: { fontSize: 16, fontWeight: "800", color: theme.colors.onSurface },
  tracker: { flexDirection: "row", justifyContent: "space-between", marginTop: theme.spacing.xl },
  step: { alignItems: "center", flex: 1 },
  dot: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: theme.colors.border, alignItems: "center", justifyContent: "center" },
  dotOn: { backgroundColor: theme.colors.success, borderColor: theme.colors.success },
  stepLabel: { fontSize: 10, color: theme.colors.muted, marginTop: 4 },
  stepLabelOn: { color: theme.colors.success, fontWeight: "700" },
  section: { fontSize: 12, fontWeight: "800", letterSpacing: 1, color: theme.colors.onSurfaceSecondary, textTransform: "uppercase", marginTop: theme.spacing.xl, marginBottom: theme.spacing.md },
  item: { flexDirection: "row", alignItems: "center", gap: theme.spacing.md, paddingVertical: theme.spacing.sm },
  img: { width: 54, height: 54, borderRadius: theme.radius.sm, backgroundColor: theme.colors.surfaceSecondary },
  imgF: { alignItems: "center", justifyContent: "center" },
  itemTitle: { fontSize: 14, fontWeight: "600", color: theme.colors.onSurface },
  itemArtist: { fontSize: 12, color: theme.colors.muted },
  itemPrice: { fontSize: 14, fontWeight: "700", color: theme.colors.onSurface },
  summary: { backgroundColor: theme.colors.surfaceSecondary, borderRadius: theme.radius.md, padding: theme.spacing.lg, marginTop: theme.spacing.md },
  sRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 3 },
  sLabel: { color: theme.colors.muted, fontSize: 14 },
  sVal: { color: theme.colors.onSurface, fontSize: 14, fontWeight: "600" },
  sTotal: { color: theme.colors.brand, fontSize: 18, fontWeight: "800" },
  div: { height: 1, backgroundColor: theme.colors.border, marginVertical: theme.spacing.sm },
  addr: { borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radius.md, padding: theme.spacing.md },
  addrName: { fontSize: 14, fontWeight: "700", color: theme.colors.onSurface },
  addrLine: { fontSize: 13, color: theme.colors.muted, marginTop: 4, lineHeight: 19 },
  supportBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, marginTop: theme.spacing.xl, padding: theme.spacing.md, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radius.md },
  supportText: { color: theme.colors.brand, fontWeight: "600" },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", gap: 8 },
  emptyTitle: { fontFamily: serifFont, fontSize: 18, color: theme.colors.onSurface },
  link: { color: theme.colors.brand, fontWeight: "600", marginTop: 8 },
});
