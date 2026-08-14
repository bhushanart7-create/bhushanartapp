import React, { useState, useCallback } from "react";
import { View, Text, StyleSheet, Pressable, FlatList, ActivityIndicator, ScrollView } from "react-native";
import { Feather } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useFocusEffect } from "expo-router";
import { theme, serifFont } from "@/src/theme";
import { api } from "@/src/api";
import { StatusPill, ScreenHeader } from "@/src/components";

const FILTERS = ["", "success", "pending", "failed"];
const LABELS: Record<string, string> = { "": "All", success: "Successful", pending: "Pending", failed: "Failed" };

export default function AdminPayments() {
  const router = useRouter();
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("");

  const load = useCallback(async (f = filter) => {
    setLoading(true);
    try {
      const q = f ? `?status=${f}` : "";
      const data = await api<any[]>(`/admin/payments${q}`);
      setItems(data);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <ScreenHeader title="Payments" onBack={() => router.back()} />

      <View style={styles.feeBanner}>
        <Text style={styles.feeText}>Registration Fee</Text>
        <Text style={styles.feeAmount}>₹499</Text>
      </View>

      <View style={styles.chipWrap}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          {FILTERS.map((f) => (
            <Pressable
              key={f || "all"}
              testID={`payment-filter-${LABELS[f].toLowerCase()}`}
              onPress={() => { setFilter(f); load(f); }}
              style={[styles.chip, filter === f && styles.chipActive]}
            >
              <Text style={[styles.chipText, filter === f && styles.chipTextActive]}>{LABELS[f]}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      {loading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={theme.colors.brand} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(i) => i.order_id}
          contentContainerStyle={styles.list}
          ListEmptyComponent={<Text style={styles.empty} testID="payments-empty">No payments.</Text>}
          renderItem={({ item }) => (
            <View style={styles.card} testID={`payment-${item.order_id}`}>
              <View style={styles.cardTop}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>{item.artist?.full_name || "Unknown"}</Text>
                  <Text style={styles.email}>{item.artist?.email}</Text>
                </View>
                <StatusPill status={item.status} />
              </View>
              <View style={styles.divider} />
              <Row label="Amount" value={`₹${item.amount}`} />
              <Row label="Payment ID" value={item.payment_id || "–"} />
              <Row label="Order ID" value={item.order_id} />
              <Row label="Date" value={item.paid_at ? new Date(item.paid_at).toLocaleString() : new Date(item.created_at).toLocaleString()} />
            </View>
          )}
        />
      )}
    </SafeAreaView>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rLabel}>{label}</Text>
      <Text style={styles.rValue} numberOfLines={1}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.surface },
  feeBanner: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", margin: theme.spacing.lg, marginBottom: 0, padding: theme.spacing.lg, backgroundColor: theme.colors.brandTertiary, borderRadius: theme.radius.md },
  feeText: { color: theme.colors.onBrandTertiary, fontSize: 14, fontWeight: "600" },
  feeAmount: { fontFamily: serifFont, fontSize: 24, color: theme.colors.onBrandTertiary },
  chipWrap: { height: 56, justifyContent: "center" },
  chipRow: { paddingHorizontal: theme.spacing.lg, gap: theme.spacing.sm, alignItems: "center" },
  chip: { height: 36, paddingHorizontal: theme.spacing.lg, borderRadius: theme.radius.pill, borderWidth: 1, borderColor: theme.colors.border, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  chipActive: { backgroundColor: theme.colors.surfaceInverse, borderColor: theme.colors.surfaceInverse },
  chipText: { fontSize: 13, color: theme.colors.onSurfaceSecondary, fontWeight: "500" },
  chipTextActive: { color: theme.colors.onSurfaceInverse, fontWeight: "600" },
  list: { padding: theme.spacing.lg, paddingBottom: theme.spacing.xxl },
  card: { borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radius.md, padding: theme.spacing.lg, marginBottom: theme.spacing.md },
  cardTop: { flexDirection: "row", alignItems: "center", gap: theme.spacing.md },
  name: { fontSize: 15, fontWeight: "600", color: theme.colors.onSurface },
  email: { fontSize: 12, color: theme.colors.muted, marginTop: 2 },
  divider: { height: 1, backgroundColor: theme.colors.divider, marginVertical: theme.spacing.md },
  row: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 5, gap: theme.spacing.md },
  rLabel: { color: theme.colors.muted, fontSize: 13 },
  rValue: { color: theme.colors.onSurface, fontSize: 13, fontWeight: "500", flex: 1, textAlign: "right" },
  empty: { textAlign: "center", color: theme.colors.muted, marginTop: 40 },
});
