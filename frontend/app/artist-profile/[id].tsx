import React, { useState, useEffect } from "react";
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, Pressable, FlatList, Linking } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Feather } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useLocalSearchParams } from "expo-router";
import { theme, serifFont } from "@/src/theme";
import { publicApi } from "@/src/api";
import { PaintingCard } from "@/src/PaintingCard";

const SOCIALS = [
  { key: "website", icon: "globe" },
  { key: "instagram", icon: "instagram" },
  { key: "facebook", icon: "facebook" },
  { key: "youtube", icon: "youtube" },
] as const;

export default function ArtistProfile() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [a, setA] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    publicApi<any>(`/public/artists/${id}`).then(setA).catch(() => setA(null)).finally(() => setLoading(false));
  }, [id]);

  if (loading) {
    return (
      <SafeAreaView style={styles.root} edges={["top"]}>
        <ActivityIndicator style={{ marginTop: 60 }} color={theme.colors.brand} />
      </SafeAreaView>
    );
  }
  if (!a) {
    return (
      <SafeAreaView style={styles.root} edges={["top"]}>
        <View style={styles.emptyBox}>
          <Feather name="user-x" size={40} color={theme.colors.borderStrong} />
          <Text style={styles.emptyTitle}>Artist not found</Text>
          <Pressable onPress={() => router.back()}><Text style={styles.backLink}>Go back</Text></Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const paintings: any[] = a.paintings || [];

  return (
    <View style={styles.root}>
      <FlatList
        data={paintings}
        keyExtractor={(i) => i.painting_id}
        numColumns={2}
        columnWrapperStyle={{ gap: theme.spacing.md, paddingHorizontal: theme.spacing.lg }}
        contentContainerStyle={{ paddingBottom: theme.spacing.xxl }}
        ListHeaderComponent={
          <View>
            <View style={styles.coverWrap}>
              {a.cover_photo ? (
                <Image source={{ uri: a.cover_photo }} style={styles.cover} contentFit="cover" />
              ) : (
                <LinearGradient colors={[theme.colors.brandSecondary, theme.colors.brand]} style={styles.cover} />
              )}
              <SafeAreaView edges={["top"]} style={styles.coverBar}>
                <Pressable testID="artist-back" onPress={() => router.back()} style={styles.iconBtn} hitSlop={10}>
                  <Feather name="chevron-left" size={26} color={theme.colors.onSurface} />
                </Pressable>
              </SafeAreaView>
            </View>

            <View style={styles.headerBody}>
              {a.profile_photo ? (
                <Image source={{ uri: a.profile_photo }} style={styles.avatar} contentFit="cover" />
              ) : (
                <View style={[styles.avatar, styles.avatarFallback]}><Feather name="user" size={30} color={theme.colors.muted} /></View>
              )}
              <Text style={styles.name}>{a.display_name}</Text>
              {(a.city || a.state) ? (
                <Text style={styles.location}>
                  <Feather name="map-pin" size={12} color={theme.colors.muted} /> {[a.city, a.state].filter(Boolean).join(", ")}
                </Text>
              ) : null}

              <View style={styles.statsRow}>
                <View style={styles.stat}><Text style={styles.statValue}>{a.published_count ?? paintings.length}</Text><Text style={styles.statLabel}>Artworks</Text></View>
                {a.art_style ? <View style={styles.stat}><Text style={styles.statValue}>{a.art_style}</Text><Text style={styles.statLabel}>Style</Text></View> : null}
              </View>

              {a.bio ? <Text style={styles.bio}>{a.bio}</Text> : null}
              {a.artist_statement ? <Text style={styles.bio}>{a.artist_statement}</Text> : null}

              <View style={styles.socialRow}>
                {SOCIALS.filter((s) => a[s.key]).map((s) => (
                  <Pressable key={s.key} style={styles.socialBtn} onPress={() => Linking.openURL(a[s.key])}>
                    <Feather name={s.icon as any} size={18} color={theme.colors.onSurface} />
                  </Pressable>
                ))}
              </View>

              <Text style={styles.worksTitle}>Artworks by {a.display_name}</Text>
            </View>
          </View>
        }
        renderItem={({ item }) => (
          <PaintingCard item={item} onPress={() => router.push(`/painting/${item.painting_id}`)} />
        )}
        ListEmptyComponent={
          <View style={styles.noWorks}>
            <Feather name="image" size={32} color={theme.colors.borderStrong} />
            <Text style={styles.noWorksText}>No published artworks yet.</Text>
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.surface },
  coverWrap: { height: 180 },
  cover: { width: "100%", height: "100%" },
  coverBar: { position: "absolute", top: 0, left: 8 },
  iconBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: "rgba(255,255,255,0.9)", alignItems: "center", justifyContent: "center", marginTop: 4 },
  headerBody: { alignItems: "center", paddingHorizontal: theme.spacing.lg, marginTop: -40 },
  avatar: { width: 88, height: 88, borderRadius: 44, borderWidth: 3, borderColor: theme.colors.surface, backgroundColor: theme.colors.surfaceSecondary },
  avatarFallback: { alignItems: "center", justifyContent: "center" },
  name: { fontFamily: serifFont, fontSize: 26, color: theme.colors.onSurface, marginTop: theme.spacing.md },
  location: { fontSize: 13, color: theme.colors.muted, marginTop: 4 },
  statsRow: { flexDirection: "row", gap: theme.spacing.xxl, marginTop: theme.spacing.lg },
  stat: { alignItems: "center" },
  statValue: { fontSize: 18, fontWeight: "700", color: theme.colors.onSurface },
  statLabel: { fontSize: 11, color: theme.colors.muted, marginTop: 2, textTransform: "uppercase", letterSpacing: 0.5 },
  bio: { fontSize: 14, color: theme.colors.onSurfaceSecondary, lineHeight: 22, textAlign: "center", marginTop: theme.spacing.lg },
  socialRow: { flexDirection: "row", gap: theme.spacing.md, marginTop: theme.spacing.lg },
  socialBtn: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: theme.colors.border, alignItems: "center", justifyContent: "center" },
  worksTitle: { alignSelf: "flex-start", fontFamily: serifFont, fontSize: 20, color: theme.colors.onSurface, marginTop: theme.spacing.xxl, marginBottom: theme.spacing.lg },
  noWorks: { alignItems: "center", marginTop: 20, gap: 8, paddingHorizontal: theme.spacing.lg },
  noWorksText: { color: theme.colors.muted, fontSize: 14 },
  emptyBox: { flex: 1, alignItems: "center", justifyContent: "center", gap: 8 },
  emptyTitle: { fontFamily: serifFont, fontSize: 18, color: theme.colors.onSurface },
  backLink: { color: theme.colors.brand, fontWeight: "600", marginTop: 8 },
});
