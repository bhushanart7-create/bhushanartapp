import React, { useState, useCallback } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator, Modal } from "react-native";
import { Feather } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useFocusEffect } from "expo-router";
import { theme, serifFont } from "@/src/theme";
import { api } from "@/src/api";
import { ScreenHeader } from "@/src/components";
import { OrderStatusBadge } from "@/src/OrderStatusBadge";

const FILTERS = ["all", "pending", "paid", "cod_pending", "enquiry", "confirmed", "packed", "shipped", "delivered", "cancelled"];
const NEXT_STATUS = ["confirmed", "packed", "shipped", "delivered", "cancelled"];

export default function AdminOrders() {
  const router = useRouter();
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("all");
  const [sel, setSel] = useState<any>(null);

  const load = useCallback(() => {
    setLoading(true);
    api<any[]>(`/admin/orders${filter !== "all" ? `?status=${filter}` : ""}`).then(setOrders).catch(() => setOrders([])).finally(() => setLoading(false));
  }, [filter]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const updateStatus = async (status: string) => {
    await api(`/admin/orders/${sel.order_id}`, { method: "PATCH", body: JSON.stringify({ status }) });
    setSel(null); load();
  };

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <ScreenHeader title="Orders" onBack={() => router.back()} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
        {FILTERS.map((f) => (
          <Pressable key={f} onPress={() => setFilter(f)} style={[styles.chip, filter === f && styles.chipActive]}>
            <Text style={[styles.chipText, filter === f && styles.chipTextActive]}>{f.replace("_", " ")}</Text>
          </Pressable>
        ))}
      </ScrollView>
      {loading ? <ActivityIndicator color={theme.colors.brand} style={{ marginTop: 30 }} /> : (
        <ScrollView contentContainerStyle={styles.list}>
          {orders.length === 0 ? <Text style={styles.none}>No orders.</Text> :
            orders.map((o) => (
              <Pressable key={o.order_id} testID={`ao-${o.order_id}`} style={styles.card} onPress={() => setSel(o)}>
                <View style={styles.cardTop}>
                  <Text style={styles.orderId}>{o.order_id}</Text>
                  <OrderStatusBadge status={o.status} />
                </View>
                <Text style={styles.cust}>{o.customer_name} · {o.shipping_address?.phone}</Text>
                <Text style={styles.items} numberOfLines={1}>{o.items.map((i: any) => `${i.title} x${i.quantity}`).join(", ")}</Text>
                <View style={styles.cardBot}>
                  <Text style={styles.total}>₹{Math.round(o.total).toLocaleString("en-IN")}</Text>
                  <Text style={styles.pay}>{o.payment_method.toUpperCase()}</Text>
                </View>
              </Pressable>
            ))}
        </ScrollView>
      )}

      <Modal visible={!!sel} transparent animationType="slide" onRequestClose={() => setSel(null)}>
        <View style={styles.modalRoot}>
          <Pressable style={styles.backdrop} onPress={() => setSel(null)} />
          <View style={styles.sheet}>
            <Text style={styles.sheetTitle}>{sel?.order_id}</Text>
            <Text style={styles.sheetSub}>{sel?.customer_name} · {sel?.customer_email}</Text>
            <Text style={styles.sheetAddr}>{[sel?.shipping_address?.line1, sel?.shipping_address?.city, sel?.shipping_address?.state, sel?.shipping_address?.pincode].filter(Boolean).join(", ")}</Text>
            <Text style={styles.sheetLabel}>Update status</Text>
            <View style={styles.statusGrid}>
              {NEXT_STATUS.map((s) => (
                <Pressable key={s} testID={`set-${s}`} style={styles.statusBtn} onPress={() => updateStatus(s)}>
                  <Text style={styles.statusBtnText}>{s}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.surface },
  filters: { paddingHorizontal: theme.spacing.lg, gap: theme.spacing.sm, paddingVertical: theme.spacing.md },
  chip: { height: 34, paddingHorizontal: theme.spacing.md, borderRadius: theme.radius.pill, borderWidth: 1, borderColor: theme.colors.border, alignItems: "center", justifyContent: "center" },
  chipActive: { backgroundColor: theme.colors.surfaceInverse, borderColor: theme.colors.surfaceInverse },
  chipText: { fontSize: 12, color: theme.colors.onSurfaceSecondary, textTransform: "capitalize" },
  chipTextActive: { color: theme.colors.onSurfaceInverse, fontWeight: "700" },
  list: { padding: theme.spacing.lg, gap: theme.spacing.md, paddingBottom: theme.spacing.xxl },
  none: { textAlign: "center", color: theme.colors.muted, marginTop: 40 },
  card: { borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radius.md, padding: theme.spacing.md, gap: 4 },
  cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  orderId: { fontSize: 13, fontWeight: "800", color: theme.colors.onSurface },
  cust: { fontSize: 13, color: theme.colors.onSurfaceSecondary },
  items: { fontSize: 12, color: theme.colors.muted },
  cardBot: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 2 },
  total: { fontSize: 15, fontWeight: "800", color: theme.colors.brand },
  pay: { fontSize: 11, color: theme.colors.muted, fontWeight: "700" },
  modalRoot: { flex: 1, justifyContent: "flex-end" },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.4)" },
  sheet: { backgroundColor: theme.colors.surface, borderTopLeftRadius: theme.radius.lg, borderTopRightRadius: theme.radius.lg, padding: theme.spacing.xl, paddingBottom: theme.spacing.xxl },
  sheetTitle: { fontFamily: serifFont, fontSize: 20, color: theme.colors.onSurface },
  sheetSub: { fontSize: 13, color: theme.colors.onSurfaceSecondary, marginTop: 4 },
  sheetAddr: { fontSize: 12, color: theme.colors.muted, marginTop: 2 },
  sheetLabel: { fontSize: 12, fontWeight: "800", letterSpacing: 0.5, color: theme.colors.onSurfaceSecondary, textTransform: "uppercase", marginTop: theme.spacing.lg, marginBottom: theme.spacing.md },
  statusGrid: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.sm },
  statusBtn: { paddingHorizontal: theme.spacing.lg, paddingVertical: theme.spacing.md, borderRadius: theme.radius.md, borderWidth: 1, borderColor: theme.colors.brand },
  statusBtnText: { color: theme.colors.brand, fontWeight: "700", textTransform: "capitalize" },
});
