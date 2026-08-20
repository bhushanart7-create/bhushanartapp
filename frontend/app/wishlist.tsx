import React, { useState, useCallback } from "react";
import { View, Text, StyleSheet, FlatList, Pressable, ActivityIndicator } from "react-native";
import { Feather } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useFocusEffect } from "expo-router";
import { theme, serifFont } from "@/src/theme";
import { capi } from "@/src/api";
import { useShop } from "@/src/shop";
import { PaintingCard } from "@/src/PaintingCard";
import { ShopHeader } from "@/src/ShopHeader";

export default function WishlistScreen() {
  const router = useRouter();
  const { customer } = useShop();
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useFocusEffect(useCallback(() => {
    if (!customer) { setLoading(false); return; }
    setLoading(true);
    capi<any[]>("/customer/wishlist").then(setItems).catch(() => setItems([])).finally(() => setLoading(false));
  }, [customer]));

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <ShopHeader showNav={false} />
      <Text style={styles.h1}>Wishlist</Text>
      {!customer ? (
        <View style={styles.empty}>
          <Feather name="heart" size={44} color={theme.colors.borderStrong} />
          <Text style={styles.emptyTitle}>Sign in to save favourites</Text>
          <Pressable style={styles.btn} onPress={() => router.push("/shop-login")}><Text style={styles.btnText}>Sign In</Text></Pressable>
        </View>
      ) : loading ? (
        <ActivityIndicator color={theme.colors.brand} style={{ marginTop: 40 }} />
      ) : items.length === 0 ? (
        <View style={styles.empty}>
          <Feather name="heart" size={44} color={theme.colors.borderStrong} />
          <Text style={styles.emptyTitle}>No favourites yet</Text>
          <Pressable style={styles.btn} onPress={() => router.push("/marketplace")}><Text style={styles.btnText}>Browse Art</Text></Pressable>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(i) => i.painting_id}
          numColumns={2}
          columnWrapperStyle={{ gap: theme.spacing.md, paddingHorizontal: theme.spacing.lg }}
          contentContainerStyle={{ paddingVertical: theme.spacing.lg, gap: theme.spacing.md }}
          renderItem={({ item }) => <PaintingCard item={item} onPress={() => router.push(`/painting/${item.painting_id}`)} />}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.surface },
  h1: { fontFamily: serifFont, fontSize: 26, color: theme.colors.onSurface, padding: theme.spacing.lg, paddingBottom: theme.spacing.sm },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", gap: theme.spacing.md },
  emptyTitle: { fontFamily: serifFont, fontSize: 18, color: theme.colors.onSurface },
  btn: { paddingHorizontal: theme.spacing.xl, paddingVertical: theme.spacing.md, borderRadius: theme.radius.pill, backgroundColor: theme.colors.brandPrimary },
  btnText: { color: theme.colors.onBrandPrimary, fontWeight: "700" },
});
