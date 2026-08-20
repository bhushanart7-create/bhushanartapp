import React from "react";
import { View, Text, StyleSheet, ScrollView, Pressable } from "react-native";
import { Image } from "expo-image";
import { Feather } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { theme, serifFont } from "@/src/theme";
import { useShop } from "@/src/shop";
import { formatINR } from "@/src/components";
import { ShopHeader } from "@/src/ShopHeader";

export default function CartScreen() {
  const router = useRouter();
  const { cart, setQty, removeFromCart, cartTotal } = useShop();

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <ShopHeader showNav={false} />
      <Text style={styles.h1}>Your Cart</Text>
      {cart.length === 0 ? (
        <View style={styles.empty} testID="cart-empty">
          <Feather name="shopping-bag" size={44} color={theme.colors.borderStrong} />
          <Text style={styles.emptyTitle}>Your cart is empty</Text>
          <Pressable style={styles.shopBtn} onPress={() => router.push("/marketplace")}>
            <Text style={styles.shopBtnText}>Browse Paintings</Text>
          </Pressable>
        </View>
      ) : (
        <>
          <ScrollView contentContainerStyle={styles.list}>
            {cart.map((c) => (
              <View key={c.painting_id} style={styles.item} testID={`cart-item-${c.painting_id}`}>
                {c.image ? <Image source={{ uri: c.image }} style={styles.img} contentFit="cover" /> :
                  <View style={[styles.img, styles.imgFallback]}><Feather name="image" size={20} color={theme.colors.muted} /></View>}
                <View style={{ flex: 1 }}>
                  <Text style={styles.title} numberOfLines={1}>{c.title}</Text>
                  <Text style={styles.artist}>{c.artist_name}</Text>
                  <Text style={styles.price}>{formatINR(c.customer_price)}</Text>
                  <View style={styles.qtyRow}>
                    <Pressable testID={`dec-${c.painting_id}`} style={styles.qtyBtn} onPress={() => setQty(c.painting_id, c.quantity - 1)}><Feather name="minus" size={14} color={theme.colors.onSurface} /></Pressable>
                    <Text style={styles.qty}>{c.quantity}</Text>
                    <Pressable testID={`inc-${c.painting_id}`} style={styles.qtyBtn} onPress={() => setQty(c.painting_id, c.quantity + 1)}><Feather name="plus" size={14} color={theme.colors.onSurface} /></Pressable>
                  </View>
                </View>
                <Pressable testID={`rm-${c.painting_id}`} onPress={() => removeFromCart(c.painting_id)} hitSlop={8}>
                  <Feather name="trash-2" size={18} color={theme.colors.error} />
                </Pressable>
              </View>
            ))}
          </ScrollView>
          <View style={styles.footer}>
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Subtotal</Text>
              <Text style={styles.totalValue}>{formatINR(cartTotal)}</Text>
            </View>
            <Text style={styles.shipNote}>Free shipping applied</Text>
            <Pressable testID="go-checkout" style={styles.checkoutBtn} onPress={() => router.push("/checkout")}>
              <Text style={styles.checkoutText}>Proceed to Checkout</Text>
            </Pressable>
          </View>
        </>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.surface },
  h1: { fontFamily: serifFont, fontSize: 26, color: theme.colors.onSurface, padding: theme.spacing.lg, paddingBottom: theme.spacing.sm },
  list: { paddingHorizontal: theme.spacing.lg, paddingBottom: theme.spacing.lg, gap: theme.spacing.md },
  item: { flexDirection: "row", gap: theme.spacing.md, padding: theme.spacing.md, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radius.md },
  img: { width: 72, height: 72, borderRadius: theme.radius.sm, backgroundColor: theme.colors.surfaceSecondary },
  imgFallback: { alignItems: "center", justifyContent: "center" },
  title: { fontSize: 15, fontWeight: "600", color: theme.colors.onSurface },
  artist: { fontSize: 12, color: theme.colors.muted },
  price: { fontSize: 15, fontWeight: "700", color: theme.colors.brand, marginTop: 2 },
  qtyRow: { flexDirection: "row", alignItems: "center", gap: theme.spacing.md, marginTop: theme.spacing.sm },
  qtyBtn: { width: 30, height: 30, borderRadius: 15, borderWidth: 1, borderColor: theme.colors.border, alignItems: "center", justifyContent: "center" },
  qty: { fontSize: 15, fontWeight: "700", minWidth: 20, textAlign: "center" },
  footer: { padding: theme.spacing.lg, borderTopWidth: 1, borderTopColor: theme.colors.divider },
  totalRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  totalLabel: { fontSize: 16, color: theme.colors.onSurface },
  totalValue: { fontSize: 22, fontWeight: "800", color: theme.colors.brand, fontFamily: serifFont },
  shipNote: { fontSize: 12, color: theme.colors.success, marginTop: 2 },
  checkoutBtn: { height: 54, borderRadius: theme.radius.md, backgroundColor: theme.colors.brandPrimary, alignItems: "center", justifyContent: "center", marginTop: theme.spacing.md },
  checkoutText: { color: theme.colors.onBrandPrimary, fontWeight: "700", fontSize: 16 },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", gap: theme.spacing.md },
  emptyTitle: { fontFamily: serifFont, fontSize: 18, color: theme.colors.onSurface },
  shopBtn: { paddingHorizontal: theme.spacing.xl, paddingVertical: theme.spacing.md, borderRadius: theme.radius.pill, backgroundColor: theme.colors.brandPrimary },
  shopBtnText: { color: theme.colors.onBrandPrimary, fontWeight: "700" },
});
