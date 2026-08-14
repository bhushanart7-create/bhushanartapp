import React, { useState, useCallback } from "react";
import { View, Text, StyleSheet, Pressable, FlatList, ActivityIndicator, TextInput, ScrollView } from "react-native";
import { Feather } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useFocusEffect } from "expo-router";
import { theme, serifFont } from "@/src/theme";
import { api } from "@/src/api";
import { StatusPill, AuthImage, ScreenHeader } from "@/src/components";

const FILTERS = [
  { key: "", label: "All" },
  { key: "paid", label: "Paid" },
  { key: "pending", label: "Pending" },
] as const;

export default function AdminArtists() {
  const router = useRouter();
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");

  const load = useCallback(async (s = search, f = filter) => {
    setLoading(true);
    try {
      const q = new URLSearchParams();
      if (s) q.set("search", s);
      if (f) q.set("payment_status", f);
      const data = await api<any[]>(`/admin/artists?${q.toString()}`);
      setItems(data);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [search, filter]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <ScreenHeader title="Artists" onBack={() => router.back()} />

      <View style={styles.searchWrap}>
        <View style={styles.searchBox}>
          <Feather name="search" size={16} color={theme.colors.muted} />
          <TextInput
            testID="artist-search"
            style={styles.searchInput}
            placeholder="Search name, email or mobile"
            placeholderTextColor={theme.colors.muted}
            value={search}
            onChangeText={setSearch}
            onSubmitEditing={() => load(search, filter)}
            returnKeyType="search"
          />
          {search ? (
            <Pressable testID="clear-search" onPress={() => { setSearch(""); load("", filter); }}>
              <Feather name="x" size={16} color={theme.colors.muted} />
            </Pressable>
          ) : null}
        </View>
      </View>

      <View style={styles.chipWrap}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          {FILTERS.map((f) => (
            <Pressable
              key={f.key || "all"}
              testID={`artist-filter-${f.label.toLowerCase()}`}
              onPress={() => { setFilter(f.key); load(search, f.key); }}
              style={[styles.chip, filter === f.key && styles.chipActive]}
            >
              <Text style={[styles.chipText, filter === f.key && styles.chipTextActive]}>{f.label}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      {loading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={theme.colors.brand} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(i) => i.user_id}
          contentContainerStyle={styles.list}
          ListEmptyComponent={<Text style={styles.empty} testID="artists-empty">No artists found.</Text>}
          renderItem={({ item }) => (
            <Pressable testID={`artist-${item.user_id}`} style={styles.card} onPress={() => router.push(`/admin/artist/${item.user_id}`)}>
              {item.profile_photo_path ? (
                <AuthImage path={item.profile_photo_path} style={styles.avatar} />
              ) : (
                <View style={styles.avatar}><Feather name="user" size={20} color={theme.colors.muted} /></View>
              )}
              <View style={styles.info}>
                <Text style={styles.name} numberOfLines={1}>{item.full_name}</Text>
                <Text style={styles.email} numberOfLines={1}>{item.email}</Text>
                <View style={styles.metaRow}>
                  <StatusPill status={item.payment_status === "paid" ? "paid" : "pending"} />
                  <Text style={styles.count}>{item.painting_count} paintings</Text>
                </View>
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
  searchWrap: { paddingHorizontal: theme.spacing.lg, paddingTop: theme.spacing.md },
  searchBox: { flexDirection: "row", alignItems: "center", gap: theme.spacing.sm, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radius.md, paddingHorizontal: theme.spacing.md, height: 48 },
  searchInput: { flex: 1, color: theme.colors.onSurface, fontSize: 14 },
  chipWrap: { height: 56, justifyContent: "center" },
  chipRow: { paddingHorizontal: theme.spacing.lg, gap: theme.spacing.sm, alignItems: "center" },
  chip: { height: 36, paddingHorizontal: theme.spacing.lg, borderRadius: theme.radius.pill, borderWidth: 1, borderColor: theme.colors.border, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  chipActive: { backgroundColor: theme.colors.surfaceInverse, borderColor: theme.colors.surfaceInverse },
  chipText: { fontSize: 13, color: theme.colors.onSurfaceSecondary, fontWeight: "500" },
  chipTextActive: { color: theme.colors.onSurfaceInverse, fontWeight: "600" },
  list: { padding: theme.spacing.lg, paddingBottom: theme.spacing.xxl },
  card: { flexDirection: "row", alignItems: "center", gap: theme.spacing.md, padding: theme.spacing.md, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radius.md, marginBottom: theme.spacing.md },
  avatar: { width: 52, height: 52, borderRadius: 26, backgroundColor: theme.colors.surfaceSecondary, alignItems: "center", justifyContent: "center" },
  info: { flex: 1, gap: 3 },
  name: { fontSize: 15, fontWeight: "600", color: theme.colors.onSurface },
  email: { fontSize: 12, color: theme.colors.muted },
  metaRow: { flexDirection: "row", alignItems: "center", gap: theme.spacing.sm, marginTop: 4 },
  count: { fontSize: 12, color: theme.colors.muted },
  empty: { textAlign: "center", color: theme.colors.muted, marginTop: 40 },
});
