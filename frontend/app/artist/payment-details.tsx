import React, { useState, useEffect } from "react";
import { View, Text, StyleSheet, ScrollView, ActivityIndicator } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { theme, serifFont } from "@/src/theme";
import { api } from "@/src/api";
import { StatusPill, ScreenHeader } from "@/src/components";

export default function PaymentDetails() {
  const router = useRouter();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api<any>("/payment/status").then(setData).catch(() => {}).finally(() => setLoading(false));
  }, []);

  const latest = data?.payments?.find((p: any) => p.status === "success") || data?.payments?.[0];

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <ScreenHeader title="Payment Details" onBack={() => router.back()} />
      {loading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={theme.colors.brand} />
      ) : (
        <ScrollView contentContainerStyle={styles.scroll}>
          <View style={styles.amountCard}>
            <Text style={styles.amountLabel}>Registration Fee Paid</Text>
            <Text style={styles.amount}>₹499</Text>
            <StatusPill status={data?.payment_status === "paid" ? "paid" : "pending"} />
          </View>

          {latest ? (
            <View style={styles.section}>
              <Detail label="Payment ID" value={latest.payment_id || "–"} />
              <Detail label="Order ID" value={latest.order_id || "–"} />
              <Detail label="Amount" value={`₹${latest.amount}`} />
              <Detail label="Currency" value={latest.currency || "INR"} />
              <Detail label="Status" value={latest.status} />
              <Detail label="Paid At" value={latest.paid_at ? new Date(latest.paid_at).toLocaleString() : "–"} />
            </View>
          ) : (
            <Text style={styles.noData}>No payment records found.</Text>
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.detail}>
      <Text style={styles.dLabel}>{label}</Text>
      <Text style={styles.dValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.surface },
  scroll: { padding: theme.spacing.lg },
  amountCard: { alignItems: "center", backgroundColor: theme.colors.surfaceSecondary, borderRadius: theme.radius.md, padding: theme.spacing.xl, gap: theme.spacing.sm },
  amountLabel: { color: theme.colors.muted, fontSize: 13 },
  amount: { fontFamily: serifFont, fontSize: 44, color: theme.colors.brand },
  section: { marginTop: theme.spacing.xl },
  detail: { paddingVertical: theme.spacing.md, borderBottomWidth: 1, borderBottomColor: theme.colors.divider },
  dLabel: { fontSize: 12, color: theme.colors.muted, marginBottom: 4 },
  dValue: { fontSize: 15, color: theme.colors.onSurface },
  noData: { textAlign: "center", color: theme.colors.muted, marginTop: 40 },
});
