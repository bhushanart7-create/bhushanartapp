import React, { useState, useCallback } from "react";
import { View, Text, StyleSheet, ScrollView, TextInput, Pressable, ActivityIndicator, Modal, KeyboardAvoidingView, Platform } from "react-native";
import { Feather } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useLocalSearchParams, useFocusEffect } from "expo-router";
import { theme, serifFont } from "@/src/theme";
import { capi } from "@/src/api";
import { useShop } from "@/src/shop";
import { ShopHeader } from "@/src/ShopHeader";

export default function SupportShop() {
  const router = useRouter();
  const { order } = useLocalSearchParams<{ order?: string }>();
  const { customer } = useShop();
  const [tickets, setTickets] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [subject, setSubject] = useState(order ? `Help with order ${order}` : "");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [active, setActive] = useState<any>(null);
  const [reply, setReply] = useState("");

  const load = useCallback(() => {
    if (!customer) { setLoading(false); return; }
    setLoading(true);
    capi<any[]>("/customer/tickets").then(setTickets).catch(() => setTickets([])).finally(() => setLoading(false));
  }, [customer]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const create = async () => {
    if (!subject.trim() || !message.trim()) return;
    setBusy(true);
    try {
      await capi("/customer/tickets", { method: "POST", body: JSON.stringify({ subject, message, order_id: order || undefined }) });
      setCreating(false); setMessage(""); setSubject(""); load();
    } catch {} finally { setBusy(false); }
  };

  const openTicket = async (t: any) => {
    const full = await capi<any>(`/tickets/${t.ticket_id}`);
    setActive(full);
  };
  const sendReply = async () => {
    if (!reply.trim()) return;
    const updated = await capi<any>(`/tickets/${active.ticket_id}/reply`, { method: "POST", body: JSON.stringify({ body: reply }) });
    setActive(updated); setReply(""); load();
  };

  if (!customer) {
    return (
      <SafeAreaView style={styles.root} edges={["top"]}>
        <ShopHeader showNav={false} />
        <View style={styles.empty}>
          <Feather name="headphones" size={44} color={theme.colors.borderStrong} />
          <Text style={styles.emptyTitle}>Sign in for support</Text>
          <Text style={styles.emptySub}>Or reach us on WhatsApp from the Contact page.</Text>
          <Pressable style={styles.btn} onPress={() => router.push("/shop-login")}><Text style={styles.btnText}>Sign In</Text></Pressable>
          <Pressable onPress={() => router.push("/contact")}><Text style={styles.link}>Go to Contact</Text></Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <ShopHeader showNav={false} />
      <View style={styles.head}>
        <Text style={styles.h1}>Support</Text>
        <Pressable testID="new-ticket" style={styles.newBtn} onPress={() => setCreating(true)}>
          <Feather name="plus" size={16} color={theme.colors.onBrandPrimary} /><Text style={styles.newText}>New</Text>
        </Pressable>
      </View>

      {loading ? <ActivityIndicator color={theme.colors.brand} style={{ marginTop: 30 }} /> : (
        <ScrollView contentContainerStyle={styles.scroll}>
          {tickets.length === 0 ? <Text style={styles.none}>No support conversations yet.</Text> :
            tickets.map((t) => (
              <Pressable key={t.ticket_id} testID={`ticket-${t.ticket_id}`} style={styles.tCard} onPress={() => openTicket(t)}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.tSubject} numberOfLines={1}>{t.subject}</Text>
                  <Text style={styles.tMeta}>{t.messages?.length || 0} messages · {t.status}</Text>
                </View>
                <Feather name="chevron-right" size={20} color={theme.colors.muted} />
              </Pressable>
            ))}
        </ScrollView>
      )}

      {/* New ticket modal */}
      <Modal visible={creating} transparent animationType="slide" onRequestClose={() => setCreating(false)}>
        <KeyboardAvoidingView style={styles.modalRoot} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <Pressable style={styles.backdrop} onPress={() => setCreating(false)} />
          <View style={styles.sheet}>
            <Text style={styles.sheetTitle}>New Support Request</Text>
            <Text style={styles.label}>Subject</Text>
            <TextInput testID="t-subject" style={styles.input} value={subject} onChangeText={setSubject} placeholder="What's it about?" placeholderTextColor={theme.colors.muted} />
            <Text style={styles.label}>Message</Text>
            <TextInput testID="t-message" style={[styles.input, styles.textarea]} value={message} onChangeText={setMessage} multiline placeholder="Describe your issue" placeholderTextColor={theme.colors.muted} />
            <Pressable testID="t-send" style={styles.sendBtn} onPress={create} disabled={busy}>
              {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.sendText}>Submit</Text>}
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Chat modal */}
      <Modal visible={!!active} animationType="slide" onRequestClose={() => setActive(null)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.surface }} edges={["top"]}>
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
            <View style={styles.chatHead}>
              <Pressable onPress={() => setActive(null)} hitSlop={8}><Feather name="x" size={24} color={theme.colors.onSurface} /></Pressable>
              <Text style={styles.chatTitle} numberOfLines={1}>{active?.subject}</Text>
              <View style={{ width: 24 }} />
            </View>
            <ScrollView contentContainerStyle={styles.chatScroll}>
              {active?.messages?.map((m: any, i: number) => {
                const mine = m.sender !== "admin";
                return (
                  <View key={i} style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleThem]}>
                    <Text style={[styles.bubbleText, mine && { color: "#fff" }]}>{m.body}</Text>
                  </View>
                );
              })}
            </ScrollView>
            {active?.status !== "closed" ? (
              <View style={styles.replyRow}>
                <TextInput testID="reply-input" style={styles.replyInput} value={reply} onChangeText={setReply} placeholder="Type a message…" placeholderTextColor={theme.colors.muted} />
                <Pressable testID="reply-send" style={styles.replySend} onPress={sendReply}><Feather name="send" size={18} color="#fff" /></Pressable>
              </View>
            ) : <Text style={styles.closed}>This conversation is closed.</Text>}
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.surface },
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: theme.spacing.lg, paddingTop: theme.spacing.md },
  h1: { fontFamily: serifFont, fontSize: 26, color: theme.colors.onSurface },
  newBtn: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: theme.colors.brandPrimary, paddingHorizontal: 14, paddingVertical: 8, borderRadius: theme.radius.pill },
  newText: { color: theme.colors.onBrandPrimary, fontWeight: "700", fontSize: 13 },
  scroll: { padding: theme.spacing.lg, gap: theme.spacing.md },
  none: { textAlign: "center", color: theme.colors.muted, marginTop: 40 },
  tCard: { flexDirection: "row", alignItems: "center", padding: theme.spacing.md, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radius.md },
  tSubject: { fontSize: 15, fontWeight: "600", color: theme.colors.onSurface },
  tMeta: { fontSize: 12, color: theme.colors.muted, marginTop: 2 },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", gap: theme.spacing.sm },
  emptyTitle: { fontFamily: serifFont, fontSize: 18, color: theme.colors.onSurface },
  emptySub: { fontSize: 13, color: theme.colors.muted },
  btn: { paddingHorizontal: theme.spacing.xl, paddingVertical: theme.spacing.md, borderRadius: theme.radius.pill, backgroundColor: theme.colors.brandPrimary, marginTop: theme.spacing.sm },
  btnText: { color: theme.colors.onBrandPrimary, fontWeight: "700" },
  link: { color: theme.colors.brand, fontWeight: "600", marginTop: theme.spacing.sm },
  modalRoot: { flex: 1, justifyContent: "flex-end" },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.4)" },
  sheet: { backgroundColor: theme.colors.surface, borderTopLeftRadius: theme.radius.lg, borderTopRightRadius: theme.radius.lg, padding: theme.spacing.xl, paddingBottom: theme.spacing.xxl },
  sheetTitle: { fontFamily: serifFont, fontSize: 22, color: theme.colors.onSurface, marginBottom: theme.spacing.md },
  label: { fontSize: 12, color: theme.colors.muted, marginBottom: theme.spacing.xs, marginTop: theme.spacing.sm },
  input: { minHeight: 50, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radius.md, paddingHorizontal: theme.spacing.lg, color: theme.colors.onSurface, fontSize: 15 },
  textarea: { minHeight: 90, paddingTop: theme.spacing.md, textAlignVertical: "top" },
  sendBtn: { height: 52, borderRadius: theme.radius.md, backgroundColor: theme.colors.brandPrimary, alignItems: "center", justifyContent: "center", marginTop: theme.spacing.lg },
  sendText: { color: theme.colors.onBrandPrimary, fontWeight: "700", fontSize: 16 },
  chatHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: theme.spacing.lg, borderBottomWidth: 1, borderBottomColor: theme.colors.divider },
  chatTitle: { fontSize: 16, fontWeight: "700", color: theme.colors.onSurface, flex: 1, textAlign: "center", marginHorizontal: 8 },
  chatScroll: { padding: theme.spacing.lg, gap: theme.spacing.sm },
  bubble: { maxWidth: "80%", padding: theme.spacing.md, borderRadius: theme.radius.md },
  bubbleMine: { alignSelf: "flex-end", backgroundColor: theme.colors.brand },
  bubbleThem: { alignSelf: "flex-start", backgroundColor: theme.colors.surfaceSecondary },
  bubbleText: { fontSize: 14, color: theme.colors.onSurface, lineHeight: 20 },
  replyRow: { flexDirection: "row", gap: theme.spacing.sm, padding: theme.spacing.md, borderTopWidth: 1, borderTopColor: theme.colors.divider },
  replyInput: { flex: 1, minHeight: 46, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radius.pill, paddingHorizontal: theme.spacing.lg, color: theme.colors.onSurface },
  replySend: { width: 46, height: 46, borderRadius: 23, backgroundColor: theme.colors.brandPrimary, alignItems: "center", justifyContent: "center" },
  closed: { textAlign: "center", color: theme.colors.muted, padding: theme.spacing.lg },
});
