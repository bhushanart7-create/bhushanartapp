import React, { useState, useCallback } from "react";
import { View, Text, StyleSheet, Pressable, FlatList, ActivityIndicator, ScrollView } from "react-native";
import { Feather } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useFocusEffect } from "expo-router";
import { theme } from "@/src/theme";
import { api } from "@/src/api";
import { StatusPill, ScreenHeader } from "@/src/components";

const FILTERS = ["", "open", "answered", "closed"];
const LABELS: Record<string, string> = { "": "All", open: "Open", answered: "Answered", closed: "Closed" };

export default function AdminTickets() {
  const router = useRouter();
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("");

  const load = useCallback(async (f = filter) => {
    setLoading(true);
    try {
      const q = f ? `?status=${f}` : "";
      const data = await api<any[]>(`/admin/tickets${q}`);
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
      <ScreenHeader title="Support Tickets" onBack={() => router.back()} />

      <View style={styles.chipWrap}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          {FILTERS.map((f) => (
            <Pressable
              key={f || "all"}
              testID={`ticket-filter-${LABELS[f].toLowerCase()}`}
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
          keyExtractor={(i) => i.ticket_id}
          contentContainerStyle={styles.list}
          ListEmptyComponent={<Text style={styles.empty} testID="admin-tickets-empty">No tickets.</Text>}
          renderItem={({ item }) => (
            <Pressable testID={`admin-ticket-${item.ticket_id}`} style={styles.card} onPress={() => router.push(`/admin/ticket/${item.ticket_id}`)}>
              <View style={styles.cardTop}>
                <Text style={styles.subject} numberOfLines={1}>{item.subject}</Text>
                <StatusPill status={item.status} />
              </View>
              <Text style={styles.who} numberOfLines={1}>{item.artist_name} · {item.artist_email}</Text>
              <Text style={styles.preview} numberOfLines={1}>
                {item.messages?.[item.messages.length - 1]?.body || ""}
              </Text>
              <Text style={styles.time}>{new Date(item.updated_at).toLocaleString()}</Text>
            </Pressable>
          )}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.surface },
  chipWrap: { height: 56, justifyContent: "center", borderBottomWidth: 1, borderBottomColor: theme.colors.divider },
  chipRow: { paddingHorizontal: theme.spacing.lg, gap: theme.spacing.sm, alignItems: "center" },
  chip: { height: 36, paddingHorizontal: theme.spacing.lg, borderRadius: theme.radius.pill, borderWidth: 1, borderColor: theme.colors.border, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  chipActive: { backgroundColor: theme.colors.surfaceInverse, borderColor: theme.colors.surfaceInverse },
  chipText: { fontSize: 13, color: theme.colors.onSurfaceSecondary, fontWeight: "500" },
  chipTextActive: { color: theme.colors.onSurfaceInverse, fontWeight: "600" },
  list: { padding: theme.spacing.lg, paddingBottom: theme.spacing.xxl },
  card: { borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radius.md, padding: theme.spacing.lg, marginBottom: theme.spacing.md },
  cardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: theme.spacing.md },
  subject: { flex: 1, fontSize: 15, fontWeight: "600", color: theme.colors.onSurface },
  who: { color: theme.colors.onSurfaceSecondary, fontSize: 12, marginTop: 4 },
  preview: { color: theme.colors.muted, fontSize: 13, marginTop: 4 },
  time: { color: theme.colors.muted, fontSize: 11, marginTop: 6 },
  empty: { textAlign: "center", color: theme.colors.muted, marginTop: 40 },
});
