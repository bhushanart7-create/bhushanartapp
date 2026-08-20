import React, { useState, useCallback } from "react";
import { View, Text, StyleSheet, FlatList, Pressable, ActivityIndicator } from "react-native";
import { Feather } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useFocusEffect } from "expo-router";
import { theme, serifFont } from "@/src/theme";
import { capi } from "@/src/api";
import { useShop } from "@/src/shop";
import { formatINR } from "@/src/components";
import { ShopHeader } from "@/src/ShopHeader";
import { OrderStatusBadge } from "@/src/OrderStatusBadge";

export default function OrdersScreen() {
  const router = useRouter();
  const { customer, logout } = useShop();
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useFocusEffect(useCallback(() => {
    if (!customer) { setLoading(false); return; }
    setLoading(true);
    capi<any[]>("/orders").then(setOrders).catch(() => setOrders([])).finally(() => setLoading(false));
  }, [customer]));

  if (!customer) {
    return (
      <SafeAreaView style={styles.root} edges={["top"]}>
        <ShopHeader showNav={false} />
        <View style={styles.empty}>
          <Feather name="user" size={44} color={theme.colors.borderStrong} />
          <Text style={styles.emptyTitle}>Sign in to view orders</Text>
          <Pressable style={styles.btn} onPress={() => router.push("/shop-login")}><Text style={styles.btnText}>Sign In</Text></Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <ShopHeader showNav={false} />
      <View style={styles.accountRow}>
        <View>
          <Text style={styles.hello}>Hi, {customer.full_name}</Text>
          <Text style={styles.email}>{customer.email}</Text>
        </View>
        <Pressable testID="logout" onPress={logout} style={styles.logout}><Text style={styles.logoutText}>Log out</Text></Pressable>
      </View>
      <Text style={styles.h1}>My Orders</Text>
      {loading ? <ActivityIndicator color={theme.colors.brand} style={{ marginTop: 30 }} /> : (
        <FlatList
          data={orders}
          keyExtractor={(o) => o.order_id}
          contentContainerStyle={{ padding: theme.spacing.lg, gap: theme.spacing.md }}
          ListEmptyComponent={<Text style={styles.none}>No orders yet.</Text>}
          renderItem={({ item }) => (
            <Pressable testID={`order-${item.order_id}`} style={styles.card} onPress={() => router.push(`/order/${item.order_id}`)}>
              <View style={styles.cardTop}>
                <Text style={styles.orderId}>{item.order_id}</Text>
                <OrderStatusBadge status={item.status} />
              </View>
              <Text style={styles.items}>{item.items.map((i: any) => i.title).join(", ")}</Text>
              <View style={styles.cardBot}>
                <Text style={styles.total}>{formatINR(item.total)}</Text>
                <Text style={styles.pay}>{item.payment_method.toUpperCase()}</Text>
              </View>
            </Pressable>
          )}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.surface },
  accountRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: theme.spacing.lg, paddingTop: theme.spacing.md },
  hello: { fontSize: 16, fontWeight: "700", color: theme.colors.onSurface },
  email: { fontSize: 12, color: theme.colors.muted },
  logout: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: theme.radius.pill, borderWidth: 1, borderColor: theme.colors.border },
  logoutText: { fontSize: 12, color: theme.colors.error, fontWeight: "600" },
  h1: { fontFamily: serifFont, fontSize: 24, color: theme.colors.onSurface, paddingHorizontal: theme.spacing.lg, marginTop: theme.spacing.md },
  card: { borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radius.md, padding: theme.spacing.md, gap: 6 },
  cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  orderId: { fontSize: 13, fontWeight: "700", color: theme.colors.onSurface },
  items: { fontSize: 13, color: theme.colors.muted },
  cardBot: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 4 },
  total: { fontSize: 16, fontWeight: "800", color: theme.colors.brand },
  pay: { fontSize: 11, color: theme.colors.muted, fontWeight: "700" },
  none: { textAlign: "center", color: theme.colors.muted, marginTop: 40 },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", gap: theme.spacing.md },
  emptyTitle: { fontFamily: serifFont, fontSize: 18, color: theme.colors.onSurface },
  btn: { paddingHorizontal: theme.spacing.xl, paddingVertical: theme.spacing.md, borderRadius: theme.radius.pill, backgroundColor: theme.colors.brandPrimary },
  btnText: { color: theme.colors.onBrandPrimary, fontWeight: "700" },
});
