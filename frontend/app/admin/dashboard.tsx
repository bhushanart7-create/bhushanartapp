import React, { useState, useCallback } from "react";
import { View, Text, StyleSheet, Pressable, ScrollView, RefreshControl, ActivityIndicator } from "react-native";
import { Feather } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useFocusEffect } from "expo-router";
import { useAuth } from "@/src/auth";
import { theme, serifFont } from "@/src/theme";
import { api } from "@/src/api";

export default function AdminDashboard() {
  const router = useRouter();
  const { signOut } = useAuth();
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const s = await api<any>("/admin/stats");
      setStats(s);
    } catch {
      // ignore
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const cards = [
    { label: "Total Artists", value: stats?.total_artists, icon: "users", color: theme.colors.onSurface },
    { label: "Paid", value: stats?.paid_registrations, icon: "check-circle", color: theme.colors.success },
    { label: "Pending Pay", value: stats?.pending_payments, icon: "clock", color: theme.colors.warning },
    { label: "Total Paintings", value: stats?.total_paintings, icon: "image", color: theme.colors.onSurface },
    { label: "Pending Review", value: stats?.pending_paintings, icon: "eye", color: theme.colors.warning },
    { label: "Approved", value: stats?.approved_paintings, icon: "thumbs-up", color: theme.colors.success },
    { label: "Rejected", value: stats?.rejected_paintings, icon: "x-circle", color: theme.colors.error },
    { label: "Open Tickets", value: stats?.open_tickets, icon: "message-circle", color: theme.colors.warning },
  ];

  const nav = [
    { label: "Manage Artists", desc: "View, search & filter artists", icon: "users", route: "/admin/artists" },
    { label: "Paintings", desc: "Review & approve submissions", icon: "image", route: "/admin/paintings", badge: stats?.pending_paintings },
    { label: "Catalog", desc: "Categories, subcategories & collections", icon: "grid", route: "/admin/categories" },
    { label: "Orders", desc: "Manage customer orders & delivery", icon: "shopping-cart", route: "/admin/orders" },
    { label: "View Marketplace", desc: "See the public storefront", icon: "shopping-bag", route: "/shop" },
    { label: "Support Tickets", desc: "Reply to artist queries", icon: "message-square", route: "/admin/tickets", badge: stats?.unanswered_tickets },
    { label: "Payments", desc: "Track registration payments", icon: "credit-card", route: "/admin/payments" },
    { label: "Excel Reports", desc: "Generate & download reports", icon: "file-text", route: "/admin/reports" },
  ];

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={theme.colors.brand} />}
      >
        <View style={styles.topbar}>
          <View>
            <Text style={styles.eyebrow}>ADMINISTRATION</Text>
            <Text style={styles.title}>Gallery Console</Text>
          </View>
          <Pressable testID="admin-signout" style={styles.iconBtn} onPress={async () => { await signOut(); router.replace("/"); }}>
            <Feather name="log-out" size={18} color={theme.colors.onSurface} />
          </Pressable>
        </View>

        {loading ? (
          <ActivityIndicator style={{ marginTop: 40 }} color={theme.colors.brand} />
        ) : (
          <>
            <View style={styles.grid}>
              {cards.map((c) => (
                <View key={c.label} style={styles.statCard} testID={`admin-stat-${c.label.toLowerCase().replace(/ /g, "-")}`}>
                  <Feather name={c.icon as any} size={16} color={theme.colors.muted} />
                  <Text style={[styles.statValue, { color: c.color }]}>{c.value ?? 0}</Text>
                  <Text style={styles.statLabel}>{c.label}</Text>
                </View>
              ))}
            </View>

            <Text style={styles.sectionTitle}>Management</Text>
            {nav.map((n) => (
              <Pressable key={n.route} testID={`nav-${n.route.split("/").pop()}`} style={styles.navRow} onPress={() => router.push(n.route as any)}>
                <View style={styles.navIcon}>
                  <Feather name={n.icon as any} size={20} color={theme.colors.brand} />
                </View>
                <View style={styles.navInfo}>
                  <Text style={styles.navLabel}>{n.label}</Text>
                  <Text style={styles.navDesc}>{n.desc}</Text>
                </View>
                {n.badge ? (
                  <View style={styles.badge}><Text style={styles.badgeText}>{n.badge}</Text></View>
                ) : null}
                <Feather name="chevron-right" size={20} color={theme.colors.muted} />
              </Pressable>
            ))}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.surface },
  scroll: { padding: theme.spacing.lg, paddingBottom: theme.spacing.xxl },
  topbar: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: theme.spacing.xl },
  eyebrow: { fontSize: 11, letterSpacing: 2, color: theme.colors.muted, fontWeight: "700" },
  title: { fontFamily: serifFont, fontSize: 30, color: theme.colors.onSurface, marginTop: 2 },
  iconBtn: { width: 44, height: 44, borderRadius: theme.radius.md, borderWidth: 1, borderColor: theme.colors.border, alignItems: "center", justifyContent: "center" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.md, marginBottom: theme.spacing.xl },
  statCard: { width: "47%", flexGrow: 1, backgroundColor: theme.colors.surfaceSecondary, borderRadius: theme.radius.md, padding: theme.spacing.lg, gap: 6 },
  statValue: { fontFamily: serifFont, fontSize: 30 },
  statLabel: { color: theme.colors.muted, fontSize: 12 },
  sectionTitle: { fontFamily: serifFont, fontSize: 20, color: theme.colors.onSurface, marginBottom: theme.spacing.md },
  navRow: { flexDirection: "row", alignItems: "center", gap: theme.spacing.md, padding: theme.spacing.md, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radius.md, marginBottom: theme.spacing.md },
  navIcon: { width: 44, height: 44, borderRadius: theme.radius.sm, backgroundColor: theme.colors.brandTertiary, alignItems: "center", justifyContent: "center" },
  navInfo: { flex: 1 },
  navLabel: { fontSize: 15, fontWeight: "600", color: theme.colors.onSurface },
  navDesc: { fontSize: 12, color: theme.colors.muted, marginTop: 2 },
  badge: { backgroundColor: theme.colors.brand, minWidth: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  badgeText: { color: "#fff", fontSize: 12, fontWeight: "700" },
});
