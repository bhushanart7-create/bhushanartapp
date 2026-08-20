import React from "react";
import { View, Text, Pressable, StyleSheet, ScrollView } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useRouter, usePathname } from "expo-router";
import { theme, serifFont } from "@/src/theme";
import { useShop } from "@/src/shop";

const NAV = [
  { label: "Home", route: "/shop" },
  { label: "Paintings", route: "/marketplace" },
  { label: "Categories", route: "/categories" },
  { label: "Artists", route: "/artists" },
  { label: "Contact", route: "/contact" },
  { label: "Support", route: "/support-shop" },
];

export function ShopHeader({ showNav = true }: { showNav?: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const { cartCount, customer } = useShop();

  return (
    <View style={styles.wrap}>
      <View style={styles.top}>
        <Pressable onPress={() => router.push("/shop")} hitSlop={8}>
          <Text style={styles.brand}>BHUSHAN ART</Text>
          <Text style={styles.tag}>INDIA'S NO. 1 ART MARKETPLACE</Text>
        </Pressable>
        <View style={styles.icons}>
          <Pressable testID="hdr-wishlist" style={styles.iconBtn} onPress={() => router.push("/wishlist")} hitSlop={8}>
            <Feather name="heart" size={20} color={theme.colors.onSurface} />
          </Pressable>
          <Pressable testID="hdr-cart" style={styles.iconBtn} onPress={() => router.push("/cart")} hitSlop={8}>
            <Feather name="shopping-bag" size={20} color={theme.colors.onSurface} />
            {cartCount > 0 ? <View style={styles.badge}><Text style={styles.badgeText}>{cartCount}</Text></View> : null}
          </Pressable>
          <Pressable testID="hdr-account" style={styles.iconBtn} onPress={() => router.push(customer ? "/orders" : "/shop-login")} hitSlop={8}>
            <Feather name="user" size={20} color={theme.colors.onSurface} />
          </Pressable>
        </View>
      </View>
      {showNav ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.nav}>
          {NAV.map((n) => {
            const active = pathname === n.route;
            return (
              <Pressable key={n.route} testID={`nav-${n.label}`} onPress={() => router.push(n.route as any)} style={styles.navItem}>
                <Text style={[styles.navText, active && styles.navTextActive]}>{n.label}</Text>
                {active ? <View style={styles.navUnderline} /> : null}
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: theme.colors.surface, borderBottomWidth: 1, borderBottomColor: theme.colors.divider },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: theme.spacing.lg, paddingTop: theme.spacing.sm, paddingBottom: theme.spacing.sm },
  brand: { fontFamily: serifFont, fontSize: 20, color: theme.colors.brand, letterSpacing: 1 },
  tag: { fontSize: 8, letterSpacing: 1.5, color: theme.colors.muted, fontWeight: "700" },
  icons: { flexDirection: "row", gap: theme.spacing.xs },
  iconBtn: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  badge: { position: "absolute", top: 4, right: 2, minWidth: 16, height: 16, borderRadius: 8, backgroundColor: theme.colors.brand, alignItems: "center", justifyContent: "center", paddingHorizontal: 3 },
  badgeText: { color: "#fff", fontSize: 9, fontWeight: "800" },
  nav: { paddingHorizontal: theme.spacing.lg, gap: theme.spacing.lg, paddingBottom: theme.spacing.sm },
  navItem: { alignItems: "center" },
  navText: { fontSize: 14, color: theme.colors.onSurfaceSecondary, fontWeight: "500" },
  navTextActive: { color: theme.colors.brand, fontWeight: "700" },
  navUnderline: { height: 2, width: "100%", backgroundColor: theme.colors.brand, marginTop: 3, borderRadius: 2 },
});
