import React, { useEffect, useState } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator, useWindowDimensions } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Feather } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { theme, serifFont } from "@/src/theme";
import { publicApi } from "@/src/api";
import { ShopHeader } from "@/src/ShopHeader";
import { PaintingCard } from "@/src/PaintingCard";

export default function ShopHome() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const [cats, setCats] = useState<any[]>([]);
  const [featured, setFeatured] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      publicApi<any[]>("/public/categories"),
      publicApi<any>("/public/marketplace", { limit: 6, sort: "popularity" }),
    ]).then(([c, m]) => { setCats(c); setFeatured(m.items || []); }).finally(() => setLoading(false));
  }, []);

  const numCols = width >= 700 ? 4 : 2;

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <ScrollView stickyHeaderIndices={[0]} showsVerticalScrollIndicator={false}>
        <ShopHeader />

        <LinearGradient colors={["#2A2A2A", "#4A2C22"]} style={styles.hero}>
          <Text style={styles.heroEyebrow}>ORIGINAL INDIAN ART</Text>
          <Text style={styles.heroTitle}>Discover & Own{"\n"}Handcrafted Paintings</Text>
          <Text style={styles.heroSub}>Curated original artworks from India's finest artists — delivered to your door.</Text>
          <Pressable testID="hero-shop" style={styles.heroBtn} onPress={() => router.push("/marketplace")}>
            <Text style={styles.heroBtnText}>Shop All Paintings</Text>
            <Feather name="arrow-right" size={18} color={theme.colors.onSurface} />
          </Pressable>
        </LinearGradient>

        {loading ? (
          <ActivityIndicator style={{ marginTop: 40 }} color={theme.colors.brand} />
        ) : (
          <>
            <SectionHead title="Shop by Category" onSeeAll={() => router.push("/categories")} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.catRow}>
              {cats.map((c) => (
                <Pressable key={c.category_id} testID={`home-cat-${c.category_id}`} style={styles.catChip}
                  onPress={() => router.push(`/marketplace?category_id=${c.category_id}`)}>
                  {c.image ? <Image source={{ uri: c.image }} style={styles.catImg} contentFit="cover" /> :
                    <View style={[styles.catImg, styles.catImgFallback]}><Feather name="image" size={20} color={theme.colors.brand} /></View>}
                  <Text style={styles.catName}>{c.name}</Text>
                  <Text style={styles.catCount}>{c.painting_count} works</Text>
                </Pressable>
              ))}
            </ScrollView>

            <SectionHead title="Featured Artworks" onSeeAll={() => router.push("/marketplace")} />
            <View style={[styles.grid, { paddingHorizontal: theme.spacing.lg }]}>
              {featured.map((p, i) => (
                <View key={p.painting_id} style={{ width: `${100 / numCols}%`, paddingHorizontal: 6 }}>
                  <PaintingCard item={p} onPress={() => router.push(`/painting/${p.painting_id}`)} />
                </View>
              ))}
            </View>

            <View style={styles.trustRow}>
              <Trust icon="truck" title="Free Shipping" sub="On all orders" />
              <Trust icon="shield" title="Authentic" sub="Artist-verified" />
              <Trust icon="credit-card" title="Secure Pay" sub="Razorpay / COD" />
            </View>
            <View style={{ height: 40 }} />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function SectionHead({ title, onSeeAll }: { title: string; onSeeAll: () => void }) {
  return (
    <View style={styles.sectionHead}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <Pressable onPress={onSeeAll}><Text style={styles.seeAll}>See all ›</Text></Pressable>
    </View>
  );
}
function Trust({ icon, title, sub }: { icon: any; title: string; sub: string }) {
  return (
    <View style={styles.trust}>
      <Feather name={icon} size={20} color={theme.colors.brand} />
      <Text style={styles.trustTitle}>{title}</Text>
      <Text style={styles.trustSub}>{sub}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.surface },
  hero: { padding: theme.spacing.xl, paddingVertical: theme.spacing.xxl, gap: theme.spacing.sm },
  heroEyebrow: { color: "rgba(255,255,255,0.7)", fontSize: 11, letterSpacing: 2, fontWeight: "700" },
  heroTitle: { color: "#fff", fontFamily: serifFont, fontSize: 32, lineHeight: 38 },
  heroSub: { color: "rgba(255,255,255,0.8)", fontSize: 14, lineHeight: 20, marginTop: 4 },
  heroBtn: { flexDirection: "row", alignItems: "center", gap: 8, alignSelf: "flex-start", backgroundColor: "#fff", paddingHorizontal: theme.spacing.lg, paddingVertical: theme.spacing.md, borderRadius: theme.radius.pill, marginTop: theme.spacing.md },
  heroBtnText: { fontWeight: "700", color: theme.colors.onSurface },
  sectionHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: theme.spacing.lg, marginTop: theme.spacing.xl, marginBottom: theme.spacing.md },
  sectionTitle: { fontFamily: serifFont, fontSize: 22, color: theme.colors.onSurface },
  seeAll: { color: theme.colors.brand, fontWeight: "600" },
  catRow: { paddingHorizontal: theme.spacing.lg, gap: theme.spacing.md },
  catChip: { width: 110, alignItems: "center" },
  catImg: { width: 110, height: 90, borderRadius: theme.radius.md, backgroundColor: theme.colors.surfaceSecondary },
  catImgFallback: { alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.brandTertiary },
  catName: { fontSize: 13, fontWeight: "600", color: theme.colors.onSurface, marginTop: 6, textAlign: "center" },
  catCount: { fontSize: 11, color: theme.colors.muted },
  grid: { flexDirection: "row", flexWrap: "wrap", marginHorizontal: -6 },
  trustRow: { flexDirection: "row", justifyContent: "space-around", marginTop: theme.spacing.xxl, paddingHorizontal: theme.spacing.lg },
  trust: { alignItems: "center", gap: 4, flex: 1 },
  trustTitle: { fontSize: 13, fontWeight: "700", color: theme.colors.onSurface },
  trustSub: { fontSize: 11, color: theme.colors.muted },
});
