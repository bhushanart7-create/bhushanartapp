import React, { useState, useCallback, useRef } from "react";
import { View, Text, StyleSheet, TextInput, Pressable, ScrollView, ActivityIndicator, KeyboardAvoidingView, Platform } from "react-native";
import { Feather } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useLocalSearchParams, useFocusEffect } from "expo-router";
import { useAuth } from "@/src/auth";
import { theme, serifFont } from "@/src/theme";
import { api } from "@/src/api";
import { StatusPill, ScreenHeader } from "@/src/components";

export default function TicketChat() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const [ticket, setTicket] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<ScrollView>(null);

  const load = useCallback(async () => {
    try {
      const t = await api<any>(`/tickets/${id}`);
      setTicket(t);
    } catch {
      // ignore
    } finally {
      setLoading(false);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: false }), 100);
    }
  }, [id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const send = async () => {
    const body = text.trim();
    if (!body) return;
    setSending(true);
    setText("");
    try {
      const t = await api<any>(`/tickets/${id}/reply`, { method: "POST", body: JSON.stringify({ body }) });
      setTicket(t);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);
    } catch {
      setText(body);
    } finally {
      setSending(false);
    }
  };

  const closeTicket = async () => {
    try {
      await api(`/tickets/${id}/close`, { method: "POST" });
      await load();
    } catch {
      // ignore
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.root} edges={["top"]}>
        <ScreenHeader title="Conversation" onBack={() => router.back()} />
        <ActivityIndicator style={{ marginTop: 40 }} color={theme.colors.brand} />
      </SafeAreaView>
    );
  }
  if (!ticket) {
    return (
      <SafeAreaView style={styles.root} edges={["top"]}>
        <ScreenHeader title="Conversation" onBack={() => router.back()} />
        <Text style={styles.empty}>Ticket not found.</Text>
      </SafeAreaView>
    );
  }

  const closed = ticket.status === "closed";
  const role = user?.role;

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <ScreenHeader
        title="Conversation"
        onBack={() => router.back()}
        right={!closed ? (
          <Pressable testID="close-ticket" onPress={closeTicket} hitSlop={8}>
            <Feather name="check-circle" size={20} color={theme.colors.success} />
          </Pressable>
        ) : undefined}
      />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={Platform.OS === "ios" ? 8 : 0}>
        <View style={styles.subjectBar}>
          <View style={{ flex: 1 }}>
            <Text style={styles.subject} numberOfLines={1}>{ticket.subject}</Text>
            {role === "admin" && <Text style={styles.who}>{ticket.artist_name} · {ticket.artist_email}</Text>}
          </View>
          <StatusPill status={ticket.status} />
        </View>

        <ScrollView ref={scrollRef} contentContainerStyle={styles.messages}>
          {(ticket.messages || []).map((m: any, i: number) => {
            const mine = m.sender === role;
            return (
              <View key={i} style={[styles.bubbleRow, mine ? styles.rowRight : styles.rowLeft]} testID={`msg-${i}`}>
                <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleTheirs]}>
                  <Text style={styles.senderLabel}>{m.sender === "admin" ? "Bhushan Art" : (role === "admin" ? ticket.artist_name : "You")}</Text>
                  <Text style={[styles.bubbleText, mine && styles.bubbleTextMine]}>{m.body}</Text>
                  <Text style={[styles.bubbleTime, mine && styles.bubbleTimeMine]}>{new Date(m.created_at).toLocaleString()}</Text>
                </View>
              </View>
            );
          })}
        </ScrollView>

        {closed ? (
          <View style={styles.closedBar}><Text style={styles.closedText}>This conversation is closed.</Text></View>
        ) : (
          <View style={styles.inputBar}>
            <TextInput
              testID="ticket-input"
              style={styles.input}
              value={text}
              onChangeText={setText}
              placeholder="Type your message…"
              placeholderTextColor={theme.colors.muted}
              multiline
            />
            <Pressable testID="ticket-send" style={styles.sendBtn} onPress={send} disabled={sending || !text.trim()}>
              {sending ? <ActivityIndicator color="#fff" size="small" /> : <Feather name="send" size={18} color="#fff" />}
            </Pressable>
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.surface },
  empty: { textAlign: "center", color: theme.colors.muted, marginTop: 40 },
  subjectBar: { flexDirection: "row", alignItems: "center", gap: theme.spacing.md, padding: theme.spacing.lg, borderBottomWidth: 1, borderBottomColor: theme.colors.divider },
  subject: { fontFamily: serifFont, fontSize: 18, color: theme.colors.onSurface },
  who: { fontSize: 12, color: theme.colors.muted, marginTop: 2 },
  messages: { padding: theme.spacing.lg, gap: theme.spacing.md },
  bubbleRow: { flexDirection: "row" },
  rowRight: { justifyContent: "flex-end" },
  rowLeft: { justifyContent: "flex-start" },
  bubble: { maxWidth: "82%", borderRadius: theme.radius.md, padding: theme.spacing.md },
  bubbleMine: { backgroundColor: theme.colors.brandPrimary, borderBottomRightRadius: 4 },
  bubbleTheirs: { backgroundColor: theme.colors.surfaceSecondary, borderBottomLeftRadius: 4 },
  senderLabel: { fontSize: 10, fontWeight: "700", color: theme.colors.muted, marginBottom: 3, letterSpacing: 0.3 },
  bubbleText: { fontSize: 15, color: theme.colors.onSurface, lineHeight: 21 },
  bubbleTextMine: { color: theme.colors.onBrandPrimary },
  bubbleTime: { fontSize: 10, color: theme.colors.muted, marginTop: 5 },
  bubbleTimeMine: { color: "rgba(255,255,255,0.75)" },
  closedBar: { padding: theme.spacing.lg, alignItems: "center", borderTopWidth: 1, borderTopColor: theme.colors.divider },
  closedText: { color: theme.colors.muted, fontSize: 13 },
  inputBar: { flexDirection: "row", alignItems: "flex-end", gap: theme.spacing.sm, padding: theme.spacing.md, borderTopWidth: 1, borderTopColor: theme.colors.divider, backgroundColor: theme.colors.surface },
  input: { flex: 1, maxHeight: 120, minHeight: 44, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radius.lg, paddingHorizontal: theme.spacing.lg, paddingTop: theme.spacing.md, color: theme.colors.onSurface, fontSize: 15 },
  sendBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: theme.colors.brandPrimary, alignItems: "center", justifyContent: "center" },
});
