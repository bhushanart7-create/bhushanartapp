import React, { useState, useEffect } from "react";
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, Pressable, Dimensions, Linking } from "react-native";
import { Image } from "expo-image";
import { Feather } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useLocalSearchParams } from "expo-router";
import { theme, serifFont } from "@/src/theme";
import { publicApi } from "@/src/api";
import { formatINR } from "@/src/components";
import { PaintingCard } from "@/src/PaintingCard";
import { useShop } from "@/src/shop";

const WHATSAPP = "919372531533";
const { width } = Dimensions.get("window");

export default function PublicPaintingDetail() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [p, setP] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [active, setActive] = useState(0);
  const { addToCart, isWishlisted, toggleWishlist } = useShop();

  useEffect(() => {
    publicApi<any>(`/public/paintings/${id}`).then(setP).catch(() => setP(null)).finally(() => setLoading(false));
  }, [id]);

  const enquire = () => {
    const msg = `Hi Bhushan Art, I'm interested in this painting:\n\n*${p.title}*\nArtist: ${p.artist_name}\nID: ${p.painting_id}\nPrice: ${formatINR(p.customer_price)}\n\nPlease share more details.`;
    Linking.openURL(`https://wa.me/${WHATSAPP}?text=${encodeURIComponent(msg)}`);
  };

  const cartItem = () => ({
    painting_id: p.painting_id, title: p.title, artist_name: p.artist_name,
    image: p.image || (p.images && p.images[0]) || "", customer_price: p.customer_price || 0,
  });
  const onAddToCart = () => { addToCart(cartItem()); router.push("/cart"); };
  const onBuyNow = () => { addToCart(cartItem()); router.push("/checkout"); };
  const onWishlist = async () => {
    try { await toggleWishlist(p.painting_id); }
    catch (e: any) { if (e.needLogin) router.push("/shop-login"); }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.root} edges={["top"]}>
        <ActivityIndicator style={{ marginTop: 60 }} color={theme.colors.brand} />
      </SafeAreaView>
    );
  }
  if (!p) {
    return (
      <SafeAreaView style={styles.root} edges={["top"]}>
        <TopBar router={router} />
        <View style={styles.emptyBox}>
          <Feather name="alert-circle" size={40} color={theme.colors.borderStrong} />
          <Text style={styles.emptyTitle}>Artwork unavailable</Text>
        </View>
      </SafeAreaView>
    );
  }

  const images: string[] = (p.images && p.images.length ? p.images : [p.image]).filter(Boolean);
  const sold = p.availability === "sold" || p.availability === "unavailable";

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <TopBar router={router} />
      <ScrollView contentContainerStyle={{ paddingBottom: 120 }}>
        <ScrollView
          horizontal pagingEnabled showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={(e) => setActive(Math.round(e.nativeEvent.contentOffset.x / width))}
        >
          {images.map((uri, i) => (
            <Image key={i} source={{ uri }} style={styles.hero} contentFit="cover" transition={200} testID={`detail-image-${i}`} />
          ))}
        </ScrollView>
        {images.length > 1 ? (
          <View style={styles.thumbRow}>
            {images.map((uri, i) => (
              <View key={i} style={[styles.dot, active === i && styles.dotActive]} />
            ))}
          </View>
        ) : null}

        <View style={styles.body}>
          <View style={styles.titleRow}>
            <Text style={styles.title}>{p.title}</Text>
            {sold ? <View style={styles.soldPill}><Text style={styles.soldPillText}>{p.availability === "sold" ? "Sold" : "Unavailable"}</Text></View> : <View style={styles.availPill}><Text style={styles.availPillText}>Available</Text></View>}
          </View>
          <Pressable onPress={() => router.push(`/artist-profile/${p.artist_id}`)}>
            <Text style={styles.artistLink}>by {p.artist_name}  ›</Text>
          </Pressable>

          {(p.category?.name || p.subcategory?.name) ? (
            <View style={styles.tagRow}>
              {p.category?.name ? <View style={styles.tag}><Text style={styles.tagText}>{p.category.name}</Text></View> : null}
              {p.subcategory?.name ? <View style={styles.tag}><Text style={styles.tagText}>{p.subcategory.name}</Text></View> : null}
            </View>
          ) : null}

          {/* Price breakdown */}
          <View style={styles.priceCard}>
            <Row label="Artist Price" value={formatINR(p.artist_price)} />
            <Row label={`Bhushan Art (${p.markup_percentage || 30}%)`} value={formatINR(p.markup_amount)} />
            <View style={styles.priceDivider} />
            <View style={styles.priceRow}>
              <Text style={styles.priceTotalLabel}>Customer Price</Text>
              <Text style={styles.priceTotal} testID="customer-price">{formatINR(p.customer_price)}</Text>
            </View>
          </View>

          <Section title="About the Artwork">
            <Text style={styles.para}>{p.description || "—"}</Text>
          </Section>
          {p.story ? (
            <Section title="Story & Inspiration">
              <Text style={styles.para}>{p.story}</Text>
            </Section>
          ) : null}

          <Section title="Details">
            <Detail label="Medium" value={p.medium} />
            {p.art_style ? <Detail label="Art Style" value={p.art_style} /> : null}
            <Detail label="Size" value={p.size} />
            {p.colour ? <Detail label="Colour" value={p.colour} /> : null}
            <Detail label="Year" value={p.year ? String(p.year) : undefined} />
            {p.product_type ? <Detail label="Type" value={p.product_type} /> : null}
          </Section>

          {/* Artist mini */}
          {p.artist ? (
            <Pressable style={styles.artistCard} onPress={() => router.push(`/artist-profile/${p.artist_id}`)} testID="detail-artist-card">
              {p.artist.profile_photo ? (
                <Image source={{ uri: p.artist.profile_photo }} style={styles.artistAvatar} contentFit="cover" />
              ) : (
                <View style={[styles.artistAvatar, styles.avatarFallback]}><Feather name="user" size={20} color={theme.colors.muted} /></View>
              )}
              <View style={{ flex: 1 }}>
                <Text style={styles.artistName}>{p.artist.display_name}</Text>
                {p.artist.bio ? <Text style={styles.artistBio} numberOfLines={2}>{p.artist.bio}</Text> : null}
              </View>
              <Feather name="chevron-right" size={20} color={theme.colors.muted} />
            </Pressable>
          ) : null}

          {p.more_by_artist?.length ? (
            <Section title={`More by ${p.artist_name}`}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: theme.spacing.md }}>
                {p.more_by_artist.map((m: any) => (
                  <View key={m.painting_id} style={{ width: 150 }}>
                    <PaintingCard item={m} onPress={() => router.replace(`/painting/${m.painting_id}`)} />
                  </View>
                ))}
              </ScrollView>
            </Section>
          ) : null}
        </View>
      </ScrollView>

      <View style={styles.footer}>
        {sold ? (
          <View style={styles.soldFooter}>
            <Text style={styles.soldFooterText}>This artwork is {p.availability === "sold" ? "sold" : "currently unavailable"}</Text>
            <Pressable testID="whatsapp-enquire" style={styles.waBtnFull} onPress={enquire}>
              <Feather name="message-circle" size={18} color="#fff" />
              <Text style={styles.waText}>Enquire on WhatsApp</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <View style={styles.footerRow}>
              <Pressable testID="wishlist-btn" style={styles.wishBtn} onPress={onWishlist}>
                <Feather name="heart" size={20} color={isWishlisted(p.painting_id) ? theme.colors.brand : theme.colors.onSurface} />
              </Pressable>
              <Pressable testID="add-cart" style={styles.cartBtn} onPress={onAddToCart}>
                <Feather name="shopping-bag" size={18} color={theme.colors.onSurface} />
                <Text style={styles.cartText}>Add to Cart</Text>
              </Pressable>
              <Pressable testID="buy-now" style={styles.buyBtn} onPress={onBuyNow}>
                <Text style={styles.buyText}>Buy Now</Text>
              </Pressable>
            </View>
            <Pressable testID="whatsapp-enquire" style={styles.waRow} onPress={enquire}>
              <Feather name="message-circle" size={16} color="#25D366" />
              <Text style={styles.waRowText}>Enquire on WhatsApp</Text>
            </Pressable>
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

function TopBar({ router }: { router: any }) {
  return (
    <View style={styles.topbar}>
      <Pressable testID="detail-back" onPress={() => router.back()} style={styles.iconBtn} hitSlop={10}>
        <Feather name="chevron-left" size={26} color={theme.colors.onSurface} />
      </Pressable>
    </View>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.priceRow}>
      <Text style={styles.priceLabel}>{label}</Text>
      <Text style={styles.priceValue}>{value}</Text>
    </View>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

function Detail({ label, value }: { label: string; value?: string }) {
  if (!value) return null;
  return (
    <View style={styles.detail}>
      <Text style={styles.dLabel}>{label}</Text>
      <Text style={styles.dValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.surface },
  topbar: { position: "absolute", top: 48, left: 8, zIndex: 10 },
  iconBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: "rgba(255,255,255,0.9)", alignItems: "center", justifyContent: "center" },
  hero: { width, height: width, backgroundColor: theme.colors.surfaceSecondary },
  thumbRow: { flexDirection: "row", justifyContent: "center", gap: 6, marginTop: theme.spacing.md },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: theme.colors.border },
  dotActive: { backgroundColor: theme.colors.brand, width: 18 },
  body: { padding: theme.spacing.lg },
  titleRow: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: theme.spacing.md },
  title: { fontFamily: serifFont, fontSize: 28, color: theme.colors.onSurface, flex: 1 },
  artistLink: { color: theme.colors.brand, fontSize: 15, marginTop: 4, fontWeight: "500" },
  tagRow: { flexDirection: "row", gap: theme.spacing.sm, marginTop: theme.spacing.md, flexWrap: "wrap" },
  tag: { backgroundColor: theme.colors.brandTertiary, paddingHorizontal: 12, paddingVertical: 5, borderRadius: theme.radius.pill },
  tagText: { color: theme.colors.onBrandTertiary, fontSize: 12, fontWeight: "600" },
  soldPill: { backgroundColor: theme.colors.surfaceTertiary, paddingHorizontal: 12, paddingVertical: 5, borderRadius: theme.radius.pill },
  soldPillText: { color: theme.colors.muted, fontSize: 12, fontWeight: "700" },
  availPill: { backgroundColor: "#E8F1EC", paddingHorizontal: 12, paddingVertical: 5, borderRadius: theme.radius.pill },
  availPillText: { color: theme.colors.success, fontSize: 12, fontWeight: "700" },
  priceCard: { backgroundColor: theme.colors.surfaceSecondary, borderRadius: theme.radius.md, padding: theme.spacing.lg, marginTop: theme.spacing.lg },
  priceRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 4 },
  priceLabel: { color: theme.colors.muted, fontSize: 14 },
  priceValue: { color: theme.colors.onSurface, fontSize: 14, fontWeight: "500" },
  priceDivider: { height: 1, backgroundColor: theme.colors.border, marginVertical: theme.spacing.sm },
  priceTotalLabel: { color: theme.colors.onSurface, fontSize: 16, fontWeight: "700" },
  priceTotal: { color: theme.colors.brand, fontSize: 24, fontWeight: "800", fontFamily: serifFont },
  section: { marginTop: theme.spacing.xl },
  sectionTitle: { fontSize: 12, fontWeight: "800", letterSpacing: 1, color: theme.colors.onSurfaceSecondary, textTransform: "uppercase", marginBottom: theme.spacing.md },
  para: { fontSize: 15, color: theme.colors.onSurface, lineHeight: 23 },
  detail: { flexDirection: "row", justifyContent: "space-between", paddingVertical: theme.spacing.sm, borderBottomWidth: 1, borderBottomColor: theme.colors.divider },
  dLabel: { fontSize: 14, color: theme.colors.muted },
  dValue: { fontSize: 14, color: theme.colors.onSurface, fontWeight: "500", maxWidth: "60%", textAlign: "right" },
  artistCard: { flexDirection: "row", alignItems: "center", gap: theme.spacing.md, padding: theme.spacing.md, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radius.md, marginTop: theme.spacing.xl },
  artistAvatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: theme.colors.surfaceSecondary },
  avatarFallback: { alignItems: "center", justifyContent: "center" },
  artistName: { fontSize: 15, fontWeight: "700", color: theme.colors.onSurface },
  artistBio: { fontSize: 12, color: theme.colors.muted, marginTop: 2 },
  footer: { position: "absolute", bottom: 0, left: 0, right: 0, padding: theme.spacing.lg, paddingBottom: theme.spacing.xl, borderTopWidth: 1, borderTopColor: theme.colors.divider, backgroundColor: theme.colors.surface },
  footerRow: { flexDirection: "row", gap: theme.spacing.sm, alignItems: "center" },
  wishBtn: { width: 52, height: 52, borderRadius: theme.radius.md, borderWidth: 1, borderColor: theme.colors.border, alignItems: "center", justifyContent: "center" },
  cartBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, height: 52, borderRadius: theme.radius.md, borderWidth: 1.5, borderColor: theme.colors.brand },
  cartText: { color: theme.colors.onSurface, fontWeight: "700", fontSize: 15 },
  buyBtn: { flex: 1, alignItems: "center", justifyContent: "center", height: 52, borderRadius: theme.radius.md, backgroundColor: theme.colors.brandPrimary },
  buyText: { color: theme.colors.onBrandPrimary, fontWeight: "700", fontSize: 15 },
  waRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, marginTop: theme.spacing.md },
  waRowText: { color: "#1B8F4D", fontWeight: "600", fontSize: 13 },
  soldFooter: { gap: theme.spacing.sm },
  soldFooterText: { textAlign: "center", color: theme.colors.muted, fontSize: 13 },
  waBtnFull: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, height: 52, borderRadius: theme.radius.md, backgroundColor: "#25D366" },
  waText: { color: "#fff", fontWeight: "700", fontSize: 16 },
  emptyBox: { flex: 1, alignItems: "center", justifyContent: "center", gap: 8 },
  emptyTitle: { fontFamily: serifFont, fontSize: 18, color: theme.colors.onSurface },
});
