import React, { useEffect, useState } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator } from "react-native";
import { Image } from "expo-image";
import { Feather } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { theme, serifFont } from "@/src/theme";
import { publicApi } from "@/src/api";
import { ShopHeader } from "@/src/ShopHeader";

export default function CategoriesScreen() {
  const router = useRouter();
  const [cats, setCats] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    publicApi<any[]>("/public/categories").then(setCats).finally(() => setLoading(false));
  }, []);

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <ShopHeader />
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.h1}>Browse Categories</Text>
        {loading ? <ActivityIndicator color={theme.colors.brand} style={{ marginTop: 30 }} /> :
          cats.map((c) => {
            const expanded = open === c.category_id;
            const hasSubs = (c.subcategories || []).length > 0;
            return (
              <View key={c.category_id} style={styles.card}>
                <Pressable testID={`cat-${c.category_id}`} style={styles.row}
                  onPress={() => hasSubs ? setOpen(expanded ? null : c.category_id) : router.push(`/marketplace?category_id=${c.category_id}`)}>
                  {c.image ? <Image source={{ uri: c.image }} style={styles.thumb} contentFit="cover" /> :
                    <View style={[styles.thumb, styles.thumbFallback]}><Feather name="image" size={18} color={theme.colors.brand} /></View>}
                  <View style={{ flex: 1 }}>
                    <Text style={styles.name}>{c.name}</Text>
                    <Text style={styles.count}>{c.painting_count} artworks</Text>
                  </View>
                  <Pressable hitSlop={8} onPress={() => router.push(`/marketplace?category_id=${c.category_id}`)} style={styles.viewBtn}>
                    <Text style={styles.viewText}>View</Text>
                  </Pressable>
                  {hasSubs ? <Feather name={expanded ? "chevron-up" : "chevron-down"} size={20} color={theme.colors.muted} /> : null}
                </Pressable>
                {expanded ? (
                  <View style={styles.subs}>
                    {c.subcategories.map((s: any) => (
                      <Pressable key={s.subcategory_id} testID={`sub-${s.subcategory_id}`} style={styles.subItem}
                        onPress={() => router.push(`/marketplace?category_id=${c.category_id}&subcategory_id=${s.subcategory_id}`)}>
                        <Feather name="corner-down-right" size={14} color={theme.colors.muted} />
                        <Text style={styles.subName}>{s.name}</Text>
                      </Pressable>
                    ))}
                  </View>
                ) : null}
              </View>
            );
          })}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.surface },
  scroll: { padding: theme.spacing.lg, paddingBottom: theme.spacing.xxl },
  h1: { fontFamily: serifFont, fontSize: 26, color: theme.colors.onSurface, marginBottom: theme.spacing.lg },
  card: { borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radius.md, marginBottom: theme.spacing.md, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: theme.spacing.md, padding: theme.spacing.md },
  thumb: { width: 54, height: 54, borderRadius: theme.radius.sm, backgroundColor: theme.colors.surfaceSecondary },
  thumbFallback: { alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.brandTertiary },
  name: { fontSize: 16, fontWeight: "700", color: theme.colors.onSurface },
  count: { fontSize: 12, color: theme.colors.muted, marginTop: 2 },
  viewBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: theme.radius.pill, borderWidth: 1, borderColor: theme.colors.border },
  viewText: { fontSize: 12, color: theme.colors.brand, fontWeight: "600" },
  subs: { paddingHorizontal: theme.spacing.md, paddingBottom: theme.spacing.md, gap: theme.spacing.xs },
  subItem: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: theme.spacing.sm, paddingLeft: 60, borderTopWidth: 1, borderTopColor: theme.colors.divider },
  subName: { fontSize: 14, color: theme.colors.onSurfaceSecondary },
});
