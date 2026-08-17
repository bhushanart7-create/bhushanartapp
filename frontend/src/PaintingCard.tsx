import React from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { Image } from "expo-image";
import { Feather } from "@expo/vector-icons";
import { theme, serifFont } from "@/src/theme";
import { formatINR } from "@/src/components";

export type PublicPainting = {
  painting_id: string;
  title: string;
  artist_name: string;
  image: string;
  customer_price?: number | null;
  availability?: string;
  medium?: string;
};

export function PaintingCard({ item, onPress }: { item: PublicPainting; onPress: () => void }) {
  const sold = item.availability === "sold" || item.availability === "unavailable";
  return (
    <Pressable testID={`painting-card-${item.painting_id}`} style={styles.card} onPress={onPress}>
      <View style={styles.imgWrap}>
        {item.image ? (
          <Image source={{ uri: item.image }} style={styles.img} contentFit="cover" transition={200} />
        ) : (
          <View style={[styles.img, styles.imgFallback]}>
            <Feather name="image" size={24} color={theme.colors.muted} />
          </View>
        )}
        {sold ? (
          <View style={styles.soldBadge}>
            <Text style={styles.soldText}>{item.availability === "sold" ? "SOLD" : "UNAVAILABLE"}</Text>
          </View>
        ) : null}
      </View>
      <View style={styles.body}>
        <Text style={styles.title} numberOfLines={1}>{item.title}</Text>
        <Text style={styles.artist} numberOfLines={1}>{item.artist_name}</Text>
        <Text style={styles.price}>{formatINR(item.customer_price)}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { flex: 1, borderRadius: theme.radius.md, overflow: "hidden", backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.border, marginBottom: theme.spacing.md },
  imgWrap: { position: "relative" },
  img: { width: "100%", aspectRatio: 1, backgroundColor: theme.colors.surfaceSecondary },
  imgFallback: { alignItems: "center", justifyContent: "center" },
  soldBadge: { position: "absolute", top: 8, left: 8, backgroundColor: "rgba(26,26,26,0.85)", paddingHorizontal: 8, paddingVertical: 3, borderRadius: theme.radius.sm },
  soldText: { color: "#fff", fontSize: 9, fontWeight: "800", letterSpacing: 0.5 },
  body: { padding: theme.spacing.md, gap: 3 },
  title: { fontFamily: serifFont, fontSize: 15, color: theme.colors.onSurface },
  artist: { fontSize: 12, color: theme.colors.muted },
  price: { fontSize: 15, fontWeight: "700", color: theme.colors.brand, marginTop: 2 },
});
