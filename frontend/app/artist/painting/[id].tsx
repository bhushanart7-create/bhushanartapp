import React, { useState, useEffect } from "react";
import { View, Text, StyleSheet, ScrollView, ActivityIndicator } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useLocalSearchParams } from "expo-router";
import { theme, serifFont } from "@/src/theme";
import { api } from "@/src/api";
import { StatusPill, AuthImage, ScreenHeader } from "@/src/components";

export default function PaintingDetail() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [p, setP] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api<any>(`/paintings/${id}`).then(setP).catch(() => {}).finally(() => setLoading(false));
  }, [id]);

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <ScreenHeader title="Painting Details" onBack={() => router.back()} />
      {loading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={theme.colors.brand} />
      ) : !p ? (
        <Text style={styles.notFound}>Painting not found.</Text>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll}>
          <AuthImage path={p.image_path} style={styles.hero} testID="detail-image" />
          <View style={styles.body}>
            <View style={styles.titleRow}>
              <Text style={styles.title}>{p.title}</Text>
              <StatusPill status={p.status} />
            </View>

            {p.status === "rejected" && p.rejection_reason ? (
              <View style={styles.rejectBox} testID="reject-reason">
                <Text style={styles.rejectLabel}>Rejection Reason</Text>
                <Text style={styles.rejectText}>{p.rejection_reason}</Text>
              </View>
            ) : null}

            <Detail label="Medium" value={p.medium} />
            <Detail label="Size" value={p.size} />
            <Detail label="Year of Creation" value={String(p.year)} />
            {p.art_style ? <Detail label="Art Style" value={p.art_style} /> : null}
            <Detail label="Your Price" value={p.artist_price != null ? `₹${Number(p.artist_price).toLocaleString("en-IN")}` : "—"} />
            <Detail label="Customer Price (+30%)" value={p.customer_price != null ? `₹${Number(p.customer_price).toLocaleString("en-IN")}` : "—"} />
            <Detail label="Available for Sale" value={p.is_available ? "Yes" : "No"} />
            <Detail label="Published (Live)" value={p.is_published ? "Yes" : "No"} />
            <Detail label="Description" value={p.description} />
            <Detail label="Pickup Address" value={p.pickup_address} />
            <Detail label="Submitted" value={new Date(p.created_at).toLocaleString()} />
          </View>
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
  scroll: { paddingBottom: theme.spacing.xxl },
  hero: { width: "100%", height: 300, backgroundColor: theme.colors.surfaceSecondary },
  body: { padding: theme.spacing.lg },
  titleRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: theme.spacing.lg },
  title: { fontFamily: serifFont, fontSize: 26, color: theme.colors.onSurface, flex: 1, marginRight: theme.spacing.md },
  rejectBox: { backgroundColor: "#F5E6E6", padding: theme.spacing.md, borderRadius: theme.radius.sm, marginBottom: theme.spacing.lg },
  rejectLabel: { color: theme.colors.error, fontSize: 12, fontWeight: "700", letterSpacing: 0.5, marginBottom: 4 },
  rejectText: { color: theme.colors.error, fontSize: 14, lineHeight: 20 },
  detail: { paddingVertical: theme.spacing.md, borderBottomWidth: 1, borderBottomColor: theme.colors.divider },
  dLabel: { fontSize: 12, color: theme.colors.muted, marginBottom: 4, letterSpacing: 0.5 },
  dValue: { fontSize: 15, color: theme.colors.onSurface, lineHeight: 21 },
  notFound: { textAlign: "center", marginTop: 40, color: theme.colors.muted },
});
