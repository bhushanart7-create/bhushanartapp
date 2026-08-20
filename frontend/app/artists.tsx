import React, { useEffect, useState } from "react";
import { View, Text, StyleSheet, FlatList, Pressable, ActivityIndicator } from "react-native";
import { Image } from "expo-image";
import { Feather } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { theme, serifFont } from "@/src/theme";
import { publicApi } from "@/src/api";
import { ShopHeader } from "@/src/ShopHeader";

export default function ArtistsScreen() {
  const router = useRouter();
  const [artists, setArtists] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Derive artist list from the marketplace (unique published artists)
    publicApi<any>("/public/marketplace", { limit: 60, sort: "newest" }).then((res) => {
      const map: Record<string, any> = {};
      (res.items || []).forEach((p: any) => {
        if (!map[p.artist_id]) map[p.artist_id] = { artist_id: p.artist_id, artist_name: p.artist_name, image: p.image, count: 0 };
        map[p.artist_id].count += 1;
      });
      setArtists(Object.values(map));
    }).finally(() => setLoading(false));
  }, []);

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <ShopHeader />
      <FlatList
        data={artists}
        keyExtractor={(a) => a.artist_id}
        numColumns={2}
        columnWrapperStyle={{ gap: theme.spacing.md, paddingHorizontal: theme.spacing.lg }}
        contentContainerStyle={{ paddingVertical: theme.spacing.lg, gap: theme.spacing.md }}
        ListHeaderComponent={<Text style={styles.h1}>Our Artists</Text>}
        ListEmptyComponent={loading ? <ActivityIndicator color={theme.colors.brand} style={{ marginTop: 30 }} /> :
          <Text style={styles.empty}>No artists yet.</Text>}
        renderItem={({ item }) => (
          <Pressable testID={`artist-${item.artist_id}`} style={styles.card} onPress={() => router.push(`/artist-profile/${item.artist_id}`)}>
            {item.image ? <Image source={{ uri: item.image }} style={styles.img} contentFit="cover" /> :
              <View style={[styles.img, styles.imgFallback]}><Feather name="user" size={28} color={theme.colors.muted} /></View>}
            <Text style={styles.name} numberOfLines={1}>{item.artist_name}</Text>
            <Text style={styles.count}>{item.count} artwork{item.count === 1 ? "" : "s"}</Text>
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.surface },
  h1: { fontFamily: serifFont, fontSize: 26, color: theme.colors.onSurface, paddingHorizontal: theme.spacing.lg, marginBottom: theme.spacing.md },
  card: { flex: 1, alignItems: "center", padding: theme.spacing.md, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radius.md },
  img: { width: 80, height: 80, borderRadius: 40, backgroundColor: theme.colors.surfaceSecondary },
  imgFallback: { alignItems: "center", justifyContent: "center" },
  name: { fontSize: 15, fontWeight: "700", color: theme.colors.onSurface, marginTop: theme.spacing.sm },
  count: { fontSize: 12, color: theme.colors.muted },
  empty: { textAlign: "center", color: theme.colors.muted, marginTop: 40 },
});
