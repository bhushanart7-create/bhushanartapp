import React, { useState, useEffect, useCallback } from "react";
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, Pressable } from "react-native";
import { Feather } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useLocalSearchParams, useFocusEffect } from "expo-router";
import { theme, serifFont } from "@/src/theme";
import { api, fileUrl } from "@/src/api";
import { storage } from "@/src/utils/storage";
import * as FileSystem from "expo-file-system/legacy";
import { StatusPill, AuthImage, ScreenHeader } from "@/src/components";

export default function AdminArtistDetail() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [a, setA] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const doDelete = async () => {
    setDeleting(true);
    try {
      await api(`/admin/artists/${id}`, { method: "DELETE" });
      router.back();
    } catch {
      setDeleting(false);
    }
  };

  const load = useCallback(async () => {
    try {
      const data = await api<any>(`/admin/artists/${id}`);
      setA(data);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const exportReport = async () => {
    setExporting(true);
    try {
      const t = await storage.secureGet<string>("artis_auth_token", "");
      const base = (process.env.EXPO_PUBLIC_BACKEND_URL || "").replace(/\/$/, "");
      const url = `${base}/api/admin/export?artist_id=${id}&public_base=${encodeURIComponent(base)}`;
      const target = `${FileSystem.cacheDirectory}artist_${id}.xlsx`;
      const res = await FileSystem.downloadAsync(url, target, { headers: { Authorization: `Bearer ${t}` } });
      const Sharing = await import("expo-sharing").catch(() => null as any);
      if (Sharing && (await Sharing.isAvailableAsync())) {
        await Sharing.shareAsync(res.uri);
      }
    } catch {
      // ignore
    } finally {
      setExporting(false);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.root} edges={["top"]}>
        <ScreenHeader title="Artist" onBack={() => router.back()} />
        <ActivityIndicator style={{ marginTop: 40 }} color={theme.colors.brand} />
      </SafeAreaView>
    );
  }
  if (!a) {
    return (
      <SafeAreaView style={styles.root} edges={["top"]}>
        <ScreenHeader title="Artist" onBack={() => router.back()} />
        <Text style={styles.empty}>Artist not found.</Text>
      </SafeAreaView>
    );
  }

  const pay = a.payments?.find((p: any) => p.status === "success") || a.payments?.[0];

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <ScreenHeader title="Artist Profile" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.header}>
          {a.profile_photo_path ? (
            <AuthImage path={a.profile_photo_path} style={styles.avatar} />
          ) : (
            <View style={styles.avatar}><Feather name="user" size={30} color={theme.colors.muted} /></View>
          )}
          <Text style={styles.name}>{a.full_name}</Text>
          <StatusPill status={a.payment_status === "paid" ? "paid" : "pending"} />
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Contact & Registration</Text>
          <Row label="Email" value={a.email} />
          <Row label="Mobile" value={a.mobile} />
          <Row label="Registered" value={new Date(a.created_at).toLocaleDateString()} />
          <Row label="Account" value={a.is_active ? "Active" : "Inactive"} />
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Pickup Address</Text>
          <Text style={styles.addr}>{[a.pickup_address, a.city, a.state, a.pincode].filter(Boolean).join(", ") || "–"}</Text>
        </View>

        {a.bio ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Bio</Text>
            <Text style={styles.addr}>{a.bio}</Text>
          </View>
        ) : null}

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Payment</Text>
          <Row label="Status" value={a.payment_status} />
          <Row label="Payment ID" value={pay?.payment_id || "–"} />
          <Row label="Order ID" value={pay?.order_id || "–"} />
          <Row label="Amount" value={pay ? `₹${pay.amount}` : "–"} />
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Paintings ({a.paintings?.length || 0})</Text>
          {(a.paintings || []).length === 0 ? (
            <Text style={styles.addr}>No paintings submitted.</Text>
          ) : (
            a.paintings.map((p: any) => (
              <Pressable key={p.painting_id} testID={`admin-artist-painting-${p.painting_id}`} style={styles.pRow} onPress={() => router.push(`/admin/painting/${p.painting_id}`)}>
                <AuthImage path={p.image_path} style={styles.pThumb} />
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={styles.pTitle} numberOfLines={1}>{p.title}</Text>
                  <StatusPill status={p.status} />
                </View>
                <Feather name="chevron-right" size={18} color={theme.colors.muted} />
              </Pressable>
            ))
          )}
        </View>

        <Pressable testID="export-artist" style={styles.exportBtn} onPress={exportReport} disabled={exporting}>
          {exporting ? <ActivityIndicator color={theme.colors.brand} /> : (
            <>
              <Feather name="download" size={16} color={theme.colors.brand} />
              <Text style={styles.exportText}>Export this artist to Excel</Text>
            </>
          )}
        </Pressable>

        {!confirmDelete ? (
          <Pressable testID="delete-artist" style={styles.deleteBtn} onPress={() => setConfirmDelete(true)}>
            <Feather name="trash-2" size={16} color={theme.colors.error} />
            <Text style={styles.deleteText}>Delete this artist</Text>
          </Pressable>
        ) : (
          <View style={styles.confirmBox}>
            <Text style={styles.confirmText}>Permanently delete this artist and all their data?</Text>
            <View style={styles.confirmRow}>
              <Pressable testID="cancel-delete-artist" style={styles.cancelBtn} onPress={() => setConfirmDelete(false)} disabled={deleting}>
                <Text style={styles.cancelText}>Cancel</Text>
              </Pressable>
              <Pressable testID="confirm-delete-artist" style={styles.confirmDeleteBtn} onPress={doDelete} disabled={deleting}>
                {deleting ? <ActivityIndicator color="#fff" /> : <Text style={styles.confirmDeleteText}>Delete</Text>}
              </Pressable>
            </View>
          </View>
        )}
      </ScrollView>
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
  scroll: { padding: theme.spacing.lg, paddingBottom: theme.spacing.xxl },
  header: { alignItems: "center", gap: theme.spacing.sm, marginBottom: theme.spacing.lg },
  avatar: { width: 88, height: 88, borderRadius: 44, backgroundColor: theme.colors.surfaceSecondary, alignItems: "center", justifyContent: "center" },
  name: { fontFamily: serifFont, fontSize: 24, color: theme.colors.onSurface },
  section: { marginTop: theme.spacing.lg },
  sectionTitle: { fontSize: 13, fontWeight: "700", color: theme.colors.onSurfaceSecondary, letterSpacing: 0.8, marginBottom: theme.spacing.md },
  row: { flexDirection: "row", justifyContent: "space-between", paddingVertical: theme.spacing.md, borderBottomWidth: 1, borderBottomColor: theme.colors.divider, gap: theme.spacing.md },
  rLabel: { color: theme.colors.muted, fontSize: 14 },
  rValue: { color: theme.colors.onSurface, fontSize: 14, fontWeight: "500", flex: 1, textAlign: "right" },
  addr: { color: theme.colors.onSurfaceSecondary, fontSize: 14, lineHeight: 21 },
  pRow: { flexDirection: "row", alignItems: "center", gap: theme.spacing.md, paddingVertical: theme.spacing.md, borderBottomWidth: 1, borderBottomColor: theme.colors.divider },
  pThumb: { width: 52, height: 52, borderRadius: theme.radius.sm },
  pTitle: { fontSize: 14, fontWeight: "600", color: theme.colors.onSurface },
  exportBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: theme.spacing.sm, marginTop: theme.spacing.xl, height: 52, borderRadius: theme.radius.md, borderWidth: 1, borderColor: theme.colors.brand },
  exportText: { color: theme.colors.brand, fontWeight: "600", fontSize: 14 },
  deleteBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: theme.spacing.sm, marginTop: theme.spacing.md, height: 52, borderRadius: theme.radius.md, borderWidth: 1, borderColor: theme.colors.error },
  deleteText: { color: theme.colors.error, fontWeight: "600", fontSize: 14 },
  confirmBox: { marginTop: theme.spacing.md, padding: theme.spacing.lg, borderRadius: theme.radius.md, backgroundColor: "#F5E6E6" },
  confirmText: { color: theme.colors.error, fontSize: 14, marginBottom: theme.spacing.md, textAlign: "center" },
  confirmRow: { flexDirection: "row", gap: theme.spacing.md },
  cancelBtn: { flex: 1, height: 48, borderRadius: theme.radius.md, borderWidth: 1, borderColor: theme.colors.border, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surface },
  cancelText: { color: theme.colors.onSurface, fontWeight: "600" },
  confirmDeleteBtn: { flex: 1, height: 48, borderRadius: theme.radius.md, backgroundColor: theme.colors.error, alignItems: "center", justifyContent: "center" },
  confirmDeleteText: { color: "#fff", fontWeight: "700" },
  empty: { textAlign: "center", color: theme.colors.muted, marginTop: 40 },
});
