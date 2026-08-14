import React, { useState, useEffect } from "react";
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, Pressable, Modal, TextInput, KeyboardAvoidingView, Platform } from "react-native";
import { Feather } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useLocalSearchParams } from "expo-router";
import { theme, serifFont } from "@/src/theme";
import { api } from "@/src/api";
import { StatusPill, AuthImage, ScreenHeader } from "@/src/components";

export default function AdminPaintingDetail() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [p, setP] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [acting, setActing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = () => api<any>(`/paintings/${id}`).then(setP).catch(() => {}).finally(() => setLoading(false));
  useEffect(() => { load(); }, [id]);

  const approve = async () => {
    setActing(true);
    try {
      await api(`/admin/paintings/${id}/approve`, { method: "POST" });
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setActing(false);
    }
  };

  const reject = async () => {
    if (!reason.trim()) { setError("Please enter a rejection reason."); return; }
    setActing(true);
    try {
      await api(`/admin/paintings/${id}/reject`, { method: "POST", body: JSON.stringify({ reason: reason.trim() }) });
      setRejectOpen(false);
      setReason("");
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setActing(false);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.root} edges={["top"]}>
        <ScreenHeader title="Review Painting" onBack={() => router.back()} />
        <ActivityIndicator style={{ marginTop: 40 }} color={theme.colors.brand} />
      </SafeAreaView>
    );
  }
  if (!p) {
    return (
      <SafeAreaView style={styles.root} edges={["top"]}>
        <ScreenHeader title="Review Painting" onBack={() => router.back()} />
        <Text style={styles.empty}>Not found.</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <ScreenHeader title="Review Painting" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <AuthImage path={p.image_path} style={styles.hero} testID="admin-detail-image" />
        <View style={styles.body}>
          <View style={styles.titleRow}>
            <Text style={styles.title}>{p.title}</Text>
            <StatusPill status={p.status} />
          </View>
          <Text style={styles.artist}>by {p.artist_name}</Text>

          {p.status === "rejected" && p.rejection_reason ? (
            <View style={styles.rejectBox}>
              <Text style={styles.rejectLabel}>Rejection Reason</Text>
              <Text style={styles.rejectText}>{p.rejection_reason}</Text>
            </View>
          ) : null}

          <Detail label="Medium" value={p.medium} />
          <Detail label="Size" value={p.size} />
          <Detail label="Year" value={String(p.year)} />
          <Detail label="A.S.Q.A. Number" value={p.asqa_number} />
          <Detail label="Description" value={p.description} />
          <Detail label="Pickup Address" value={p.pickup_address} />
          <Detail label="Submitted" value={new Date(p.created_at).toLocaleString()} />
        </View>
      </ScrollView>

      {p.status === "pending" && (
        <View style={styles.footer}>
          <Pressable testID="reject-btn" style={styles.rejectBtn} onPress={() => { setError(null); setRejectOpen(true); }}>
            <Feather name="x" size={18} color={theme.colors.error} />
            <Text style={styles.rejectBtnText}>Reject</Text>
          </Pressable>
          <Pressable testID="approve-btn" style={styles.approveBtn} onPress={approve} disabled={acting}>
            {acting ? <ActivityIndicator color="#fff" /> : (
              <>
                <Feather name="check" size={18} color="#fff" />
                <Text style={styles.approveBtnText}>Approve</Text>
              </>
            )}
          </Pressable>
        </View>
      )}

      <Modal visible={rejectOpen} transparent animationType="slide" onRequestClose={() => setRejectOpen(false)}>
        <KeyboardAvoidingView style={styles.modalRoot} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <Pressable style={styles.backdrop} onPress={() => setRejectOpen(false)} />
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Reject Painting</Text>
            <Text style={styles.sheetSub}>Provide a reason. The artist will be notified.</Text>
            <TextInput
              testID="reject-reason-input"
              style={styles.reasonInput}
              placeholder="e.g. Image quality too low, does not meet guidelines..."
              placeholderTextColor={theme.colors.muted}
              value={reason}
              onChangeText={setReason}
              multiline
              numberOfLines={4}
            />
            {error && <Text style={styles.modalError}>{error}</Text>}
            <View style={styles.sheetActions}>
              <Pressable testID="cancel-reject" style={styles.cancelBtn} onPress={() => setRejectOpen(false)}>
                <Text style={styles.cancelText}>Cancel</Text>
              </Pressable>
              <Pressable testID="confirm-reject" style={styles.confirmRejectBtn} onPress={reject} disabled={acting}>
                {acting ? <ActivityIndicator color="#fff" /> : <Text style={styles.confirmRejectText}>Confirm Reject</Text>}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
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
  titleRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  title: { fontFamily: serifFont, fontSize: 26, color: theme.colors.onSurface, flex: 1, marginRight: theme.spacing.md },
  artist: { color: theme.colors.muted, fontSize: 14, marginTop: 2, marginBottom: theme.spacing.md },
  rejectBox: { backgroundColor: "#F5E6E6", padding: theme.spacing.md, borderRadius: theme.radius.sm, marginBottom: theme.spacing.md },
  rejectLabel: { color: theme.colors.error, fontSize: 12, fontWeight: "700", marginBottom: 4 },
  rejectText: { color: theme.colors.error, fontSize: 14, lineHeight: 20 },
  detail: { paddingVertical: theme.spacing.md, borderBottomWidth: 1, borderBottomColor: theme.colors.divider },
  dLabel: { fontSize: 12, color: theme.colors.muted, marginBottom: 4 },
  dValue: { fontSize: 15, color: theme.colors.onSurface, lineHeight: 21 },
  footer: { flexDirection: "row", gap: theme.spacing.md, padding: theme.spacing.lg, borderTopWidth: 1, borderTopColor: theme.colors.divider, backgroundColor: theme.colors.surface },
  rejectBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, height: 54, borderRadius: theme.radius.md, borderWidth: 1, borderColor: theme.colors.error },
  rejectBtnText: { color: theme.colors.error, fontWeight: "700", fontSize: 15 },
  approveBtn: { flex: 2, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, height: 54, borderRadius: theme.radius.md, backgroundColor: theme.colors.success },
  approveBtnText: { color: "#fff", fontWeight: "700", fontSize: 15 },
  modalRoot: { flex: 1, justifyContent: "flex-end" },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.4)" },
  sheet: { backgroundColor: theme.colors.surface, borderTopLeftRadius: theme.radius.lg, borderTopRightRadius: theme.radius.lg, padding: theme.spacing.xl, paddingBottom: theme.spacing.xxl },
  sheetHandle: { width: 40, height: 4, borderRadius: 2, backgroundColor: theme.colors.borderStrong, alignSelf: "center", marginBottom: theme.spacing.lg },
  sheetTitle: { fontFamily: serifFont, fontSize: 22, color: theme.colors.onSurface },
  sheetSub: { color: theme.colors.muted, fontSize: 13, marginTop: 4, marginBottom: theme.spacing.lg },
  reasonInput: { minHeight: 100, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radius.md, padding: theme.spacing.md, textAlignVertical: "top", color: theme.colors.onSurface, fontSize: 15 },
  modalError: { color: theme.colors.error, fontSize: 13, marginTop: theme.spacing.sm },
  sheetActions: { flexDirection: "row", gap: theme.spacing.md, marginTop: theme.spacing.lg },
  cancelBtn: { flex: 1, height: 52, borderRadius: theme.radius.md, borderWidth: 1, borderColor: theme.colors.border, alignItems: "center", justifyContent: "center" },
  cancelText: { color: theme.colors.onSurface, fontWeight: "600" },
  confirmRejectBtn: { flex: 2, height: 52, borderRadius: theme.radius.md, backgroundColor: theme.colors.error, alignItems: "center", justifyContent: "center" },
  confirmRejectText: { color: "#fff", fontWeight: "700" },
  empty: { textAlign: "center", color: theme.colors.muted, marginTop: 40 },
});
