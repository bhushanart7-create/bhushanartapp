import React, { useState, useCallback } from "react";
import { View, Text, StyleSheet, Pressable, FlatList, ActivityIndicator, Modal, TextInput, KeyboardAvoidingView, Platform } from "react-native";
import { Feather } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useFocusEffect } from "expo-router";
import { theme, serifFont } from "@/src/theme";
import { api } from "@/src/api";
import { StatusPill, ScreenHeader } from "@/src/components";

export default function Support() {
  const router = useRouter();
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await api<any[]>("/tickets");
      setItems(data);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const create = async () => {
    setError(null);
    if (!subject.trim() || !message.trim()) { setError("Please add a subject and message."); return; }
    setSubmitting(true);
    try {
      const t = await api<any>("/tickets", { method: "POST", body: JSON.stringify({ subject: subject.trim(), message: message.trim() }) });
      setOpen(false);
      setSubject("");
      setMessage("");
      await load();
      router.push(`/artist/ticket/${t.ticket_id}`);
    } catch (e: any) {
      setError(e.message || "Could not create ticket");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <ScreenHeader title="Support & Queries" onBack={() => router.back()} />

      {loading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={theme.colors.brand} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(i) => i.ticket_id}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <View style={styles.empty} testID="support-empty">
              <Feather name="help-circle" size={30} color={theme.colors.muted} />
              <Text style={styles.emptyTitle}>No queries yet</Text>
              <Text style={styles.emptyText}>Have a question about payments, pickups or approvals? Raise a query and we&apos;ll help.</Text>
            </View>
          }
          renderItem={({ item }) => (
            <Pressable testID={`ticket-${item.ticket_id}`} style={styles.card} onPress={() => router.push(`/artist/ticket/${item.ticket_id}`)}>
              <View style={styles.cardTop}>
                <Text style={styles.subject} numberOfLines={1}>{item.subject}</Text>
                <StatusPill status={item.status} />
              </View>
              <Text style={styles.preview} numberOfLines={1}>
                {item.messages?.[item.messages.length - 1]?.body || ""}
              </Text>
              <Text style={styles.time}>{new Date(item.updated_at).toLocaleString()}</Text>
            </Pressable>
          )}
        />
      )}

      <Pressable testID="new-ticket-fab" style={styles.fab} onPress={() => { setError(null); setOpen(true); }}>
        <Feather name="plus" size={20} color={theme.colors.onBrandPrimary} />
        <Text style={styles.fabText}>New Query</Text>
      </Pressable>

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <KeyboardAvoidingView style={styles.modalRoot} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <Pressable style={styles.backdrop} onPress={() => setOpen(false)} />
          <View style={styles.sheet}>
            <View style={styles.handle} />
            <Text style={styles.sheetTitle}>Raise a Query</Text>
            <Text style={styles.label}>Subject</Text>
            <TextInput testID="ticket-subject" style={styles.input} value={subject} onChangeText={setSubject} placeholder="e.g. Payment not reflected" placeholderTextColor={theme.colors.muted} />
            <Text style={styles.label}>Message</Text>
            <TextInput testID="ticket-message" style={[styles.input, styles.textarea]} value={message} onChangeText={setMessage} placeholder="Describe your issue…" placeholderTextColor={theme.colors.muted} multiline />
            {error && <Text style={styles.error}>{error}</Text>}
            <Pressable testID="submit-ticket" style={styles.submit} onPress={create} disabled={submitting}>
              {submitting ? <ActivityIndicator color="#fff" /> : <Text style={styles.submitText}>Send Query</Text>}
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.surface },
  list: { padding: theme.spacing.lg, paddingBottom: 110 },
  card: { borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radius.md, padding: theme.spacing.lg, marginBottom: theme.spacing.md },
  cardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: theme.spacing.md },
  subject: { flex: 1, fontSize: 15, fontWeight: "600", color: theme.colors.onSurface },
  preview: { color: theme.colors.muted, fontSize: 13, marginTop: 6 },
  time: { color: theme.colors.muted, fontSize: 11, marginTop: 6 },
  empty: { alignItems: "center", paddingVertical: 60, gap: theme.spacing.sm },
  emptyTitle: { fontFamily: serifFont, fontSize: 18, color: theme.colors.onSurface },
  emptyText: { color: theme.colors.muted, fontSize: 13, textAlign: "center", paddingHorizontal: theme.spacing.xl, lineHeight: 19 },
  fab: { position: "absolute", bottom: 24, alignSelf: "center", flexDirection: "row", alignItems: "center", gap: theme.spacing.sm, backgroundColor: theme.colors.brandPrimary, paddingHorizontal: theme.spacing.xl, height: 54, borderRadius: theme.radius.pill },
  fabText: { color: theme.colors.onBrandPrimary, fontWeight: "700", fontSize: 15 },
  modalRoot: { flex: 1, justifyContent: "flex-end" },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.4)" },
  sheet: { backgroundColor: theme.colors.surface, borderTopLeftRadius: theme.radius.lg, borderTopRightRadius: theme.radius.lg, padding: theme.spacing.xl, paddingBottom: theme.spacing.xxl },
  handle: { width: 40, height: 4, borderRadius: 2, backgroundColor: theme.colors.borderStrong, alignSelf: "center", marginBottom: theme.spacing.lg },
  sheetTitle: { fontFamily: serifFont, fontSize: 22, color: theme.colors.onSurface, marginBottom: theme.spacing.md },
  label: { fontSize: 12, color: theme.colors.muted, marginBottom: theme.spacing.xs, marginTop: theme.spacing.sm },
  input: { minHeight: 50, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radius.md, paddingHorizontal: theme.spacing.lg, color: theme.colors.onSurface, fontSize: 15 },
  textarea: { minHeight: 90, paddingTop: theme.spacing.md, textAlignVertical: "top" },
  error: { color: theme.colors.error, fontSize: 13, marginTop: theme.spacing.sm },
  submit: { height: 54, borderRadius: theme.radius.md, backgroundColor: theme.colors.brandPrimary, alignItems: "center", justifyContent: "center", marginTop: theme.spacing.lg },
  submitText: { color: theme.colors.onBrandPrimary, fontWeight: "600", fontSize: 16 },
});
