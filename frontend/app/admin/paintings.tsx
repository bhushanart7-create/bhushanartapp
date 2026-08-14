import React, { useState, useCallback } from "react";
import { View, Text, StyleSheet, Pressable, FlatList, ActivityIndicator, ScrollView } from "react-native";
import { Feather } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useFocusEffect } from "expo-router";
import { theme, serifFont } from "@/src/theme";
import { api } from "@/src/api";
import { StatusPill, AuthImage, ScreenHeader } from "@/src/components";

const FILTERS = ["", "pending", "approved", "rejected"];
const LABELS: Record<string, string> = { "": "All", pending: "Pending", approved: "Approved", rejected: "Rejected" };

export default function AdminPaintings() {
  const router = useRouter();
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("");

  const load = useCallback(async (f = filter) => {
    setLoading(true);
    try {
      const q = f ? `?status=${f}` : "";
      const data = await api<any[]>(`/admin/paintings${q}`);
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
      <ScreenHeader title="Paintings" onBack={() => router.back()} />

      <View style={styles.chipWrap}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          {FILTERS.map((f) => (
            <Pressable
              key={f || "all"}
              testID={`painting-filter-${LABELS[f].toLowerCase()}`}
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
          keyExtractor={(i) => i.painting_id}
          numColumns={2}
          columnWrapperStyle={{ gap: theme.spacing.md }}
          contentContainerStyle={styles.list}
          ListEmptyComponent={<Text style={styles.empty} testID="admin-paintings-empty">No paintings.</Text>}
          renderItem={({ item }) => (
            <Pressable testID={`admin-painting-${item.painting_id}`} style={styles.card} onPress={() => router.push(`/admin/painting/${item.painting_id}`)}>
              <AuthImage path={item.image_path} style={styles.img} />
              <View style={styles.cardBody}>
                <Text style={styles.title} numberOfLines={1}>{item.title}</Text>
                <Text style={styles.artist} numberOfLines={1}>{item.artist_name}</Text>
                <StatusPill status={item.status} />
              </View>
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
  list: { padding: theme.spacing.lg, gap: theme.spacing.md, paddingBottom: theme.spacing.xxl },
  card: { flex: 1, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radius.md, overflow: "hidden", marginBottom: theme.spacing.md },
  img: { width: "100%", height: 140, backgroundColor: theme.colors.surfaceSecondary },
  cardBody: { padding: theme.spacing.md, gap: 5 },
  title: { fontSize: 14, fontWeight: "600", color: theme.colors.onSurface },
  artist: { fontSize: 12, color: theme.colors.muted },
  empty: { textAlign: "center", color: theme.colors.muted, marginTop: 40 },
});
