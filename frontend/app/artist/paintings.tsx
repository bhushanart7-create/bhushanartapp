import React, { useState, useCallback } from "react";
import { View, Text, StyleSheet, Pressable, FlatList, ActivityIndicator, ScrollView } from "react-native";
import { Feather } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useFocusEffect } from "expo-router";
import { theme, serifFont } from "@/src/theme";
import { api } from "@/src/api";
import { StatusPill, AuthImage, ScreenHeader } from "@/src/components";

const FILTERS = ["all", "pending", "approved", "rejected"] as const;

export default function MyPaintings() {
  const router = useRouter();
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("all");

  const load = useCallback(async () => {
    try {
      const data = await api<any[]>("/paintings");
      setItems(data);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const filtered = filter === "all" ? items : items.filter((i) => i.status === filter);

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <ScreenHeader
        title="My Paintings"
        onBack={() => router.back()}
        right={<Pressable testID="add-painting" onPress={() => router.push("/artist/upload")}><Feather name="plus" size={22} color={theme.colors.brand} /></Pressable>}
      />

      <View style={styles.chipWrap}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          {FILTERS.map((f) => (
            <Pressable
              key={f}
              testID={`filter-${f}`}
              onPress={() => setFilter(f)}
              style={[styles.chip, filter === f && styles.chipActive]}
            >
              <Text style={[styles.chipText, filter === f && styles.chipTextActive]}>
                {f.charAt(0).toUpperCase() + f.slice(1)}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      {loading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={theme.colors.brand} />
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(i) => i.painting_id}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <View style={styles.empty} testID="paintings-empty">
              <Feather name="image" size={30} color={theme.colors.muted} />
              <Text style={styles.emptyText}>No {filter !== "all" ? filter : ""} paintings.</Text>
            </View>
          }
          renderItem={({ item }) => (
            <Pressable testID={`painting-card-${item.painting_id}`} style={styles.card} onPress={() => router.push(`/artist/painting/${item.painting_id}`)}>
              <AuthImage path={item.image_path} style={styles.thumb} />
              <View style={styles.info}>
                <Text style={styles.title} numberOfLines={1}>{item.title}</Text>
                <Text style={styles.meta} numberOfLines={1}>{item.medium} · {item.size} · {item.year}</Text>
                <StatusPill status={item.status} />
                {item.status === "rejected" && item.rejection_reason ? (
                  <Text style={styles.reason} numberOfLines={2}>Reason: {item.rejection_reason}</Text>
                ) : null}
              </View>
              <Feather name="chevron-right" size={20} color={theme.colors.muted} />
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
  card: { flexDirection: "row", gap: theme.spacing.md, padding: theme.spacing.md, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radius.md, marginBottom: theme.spacing.md, alignItems: "center" },
  thumb: { width: 72, height: 72, borderRadius: theme.radius.sm },
  info: { flex: 1, gap: 5 },
  title: { fontSize: 15, fontWeight: "600", color: theme.colors.onSurface },
  meta: { fontSize: 12, color: theme.colors.muted },
  reason: { fontSize: 11, color: theme.colors.error, marginTop: 2 },
  empty: { alignItems: "center", paddingVertical: 60, gap: theme.spacing.md },
  emptyText: { color: theme.colors.muted, fontSize: 14 },
});
