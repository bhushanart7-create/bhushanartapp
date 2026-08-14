import React, { useState, useCallback } from "react";
import { View, Text, StyleSheet, Pressable, ScrollView, RefreshControl, ActivityIndicator } from "react-native";
import { Image } from "expo-image";
import { Feather } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useFocusEffect } from "expo-router";
import { useAuth } from "@/src/auth";
import { theme, serifFont } from "@/src/theme";
import { api } from "@/src/api";
import { StatusPill, AuthImage } from "@/src/components";

type Stats = { total: number; approved: number; pending: number; rejected: number; unread_notifications: number };

export default function ArtistDashboard() {
  const router = useRouter();
  const { user, signOut } = useAuth();
  const [stats, setStats] = useState<Stats | null>(null);
  const [recent, setRecent] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const [s, p] = await Promise.all([
        api<Stats>("/artist/stats"),
        api<any[]>("/paintings"),
      ]);
      setStats(s);
      setRecent(p.slice(0, 4));
    } catch {
      // ignore
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const onRefresh = () => { setRefreshing(true); load(); };

  const statCards = [
    { label: "Submitted", value: stats?.total ?? 0, color: theme.colors.onSurface },
    { label: "Approved", value: stats?.approved ?? 0, color: theme.colors.success },
    { label: "Pending", value: stats?.pending ?? 0, color: theme.colors.warning },
    { label: "Rejected", value: stats?.rejected ?? 0, color: theme.colors.error },
  ];

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.colors.brand} />}
      >
        {/* Header */}
        <View style={styles.topbar}>
          <View>
            <Text style={styles.greetSmall}>Welcome back,</Text>
            <Text style={styles.greetName}>{user?.full_name}</Text>
          </View>
          <View style={styles.topActions}>
            <Pressable testID="notif-btn" style={styles.iconBtn} onPress={() => router.push("/artist/notifications")}>
              <Feather name="bell" size={20} color={theme.colors.onSurface} />
              {(stats?.unread_notifications ?? 0) > 0 && <View style={styles.dot} testID="notif-dot" />}
            </Pressable>
            <Pressable testID="profile-btn" style={styles.avatarBtn} onPress={() => router.push("/artist/profile")}>
              {user?.profile_photo_path ? (
                <AuthImage path={user.profile_photo_path} style={styles.avatar} />
              ) : (
                <View style={styles.avatar}>
                  <Feather name="user" size={18} color={theme.colors.onSurfaceSecondary} />
                </View>
              )}
            </Pressable>
          </View>
        </View>

        {/* Active banner */}
        <View style={styles.banner}>
          <View style={styles.bannerLeft}>
            <Feather name="check-circle" size={16} color={theme.colors.success} />
            <Text style={styles.bannerText}>Account Active · Registration Paid</Text>
          </View>
          <Pressable testID="view-payment" onPress={() => router.push("/artist/payment-details")}>
            <Text style={styles.bannerLink}>Details</Text>
          </Pressable>
        </View>

        {/* Stats grid */}
        <View style={styles.grid}>
          {statCards.map((c) => (
            <View key={c.label} style={styles.statCard} testID={`stat-${c.label.toLowerCase()}`}>
              <Text style={[styles.statValue, { color: c.color }]}>{loading ? "–" : c.value}</Text>
              <Text style={styles.statLabel}>{c.label}</Text>
            </View>
          ))}
        </View>

        {/* Quick actions */}
        <View style={styles.actionsRow}>
          <Pressable testID="quick-my-paintings" style={styles.actionCard} onPress={() => router.push("/artist/paintings")}>
            <Feather name="grid" size={20} color={theme.colors.brand} />
            <Text style={styles.actionText}>My Paintings</Text>
          </Pressable>
          <Pressable testID="quick-support" style={styles.actionCard} onPress={() => router.push("/artist/support")}>
            <Feather name="help-circle" size={20} color={theme.colors.brand} />
            <Text style={styles.actionText}>Support</Text>
          </Pressable>
        </View>

        {/* Recent */}
        <View style={styles.sectionHead}>
          <Text style={styles.sectionTitle}>Recent Submissions</Text>
          {recent.length > 0 && (
            <Pressable testID="see-all" onPress={() => router.push("/artist/paintings")}>
              <Text style={styles.seeAll}>See all</Text>
            </Pressable>
          )}
        </View>

        {loading ? (
          <ActivityIndicator style={{ marginTop: theme.spacing.xl }} color={theme.colors.brand} />
        ) : recent.length === 0 ? (
          <View style={styles.empty} testID="empty-state">
            <Image source={{ uri: theme.images.empty_gallery }} style={styles.emptyImg} contentFit="cover" />
            <Text style={styles.emptyTitle}>No paintings yet</Text>
            <Text style={styles.emptyText}>Submit your first artwork to begin your journey.</Text>
          </View>
        ) : (
          recent.map((p) => (
            <Pressable key={p.painting_id} testID={`painting-row-${p.painting_id}`} style={styles.pRow} onPress={() => router.push(`/artist/painting/${p.painting_id}`)}>
              <AuthImage path={p.image_path} style={styles.pThumb} />
              <View style={styles.pInfo}>
                <Text style={styles.pTitle} numberOfLines={1}>{p.title}</Text>
                <Text style={styles.pMeta} numberOfLines={1}>{p.medium} · {p.year}</Text>
                <StatusPill status={p.status} />
              </View>
              <Feather name="chevron-right" size={20} color={theme.colors.muted} />
            </Pressable>
          ))
        )}

        <Pressable testID="signout-btn" style={styles.signout} onPress={async () => { await signOut(); router.replace("/"); }}>
          <Feather name="log-out" size={16} color={theme.colors.muted} />
          <Text style={styles.signoutText}>Sign out</Text>
        </Pressable>
      </ScrollView>

      {/* FAB */}
      <Pressable testID="fab-submit" style={styles.fab} onPress={() => router.push("/artist/upload")}>
        <Feather name="plus" size={20} color={theme.colors.onBrandPrimary} />
        <Text style={styles.fabText}>Submit Painting</Text>
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.surface },
  scroll: { padding: theme.spacing.lg, paddingBottom: 110 },
  topbar: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: theme.spacing.lg },
  greetSmall: { color: theme.colors.muted, fontSize: 13 },
  greetName: { fontFamily: serifFont, fontSize: 26, color: theme.colors.onSurface, marginTop: 2 },
  topActions: { flexDirection: "row", alignItems: "center", gap: theme.spacing.sm },
  iconBtn: { width: 44, height: 44, borderRadius: theme.radius.md, borderWidth: 1, borderColor: theme.colors.border, alignItems: "center", justifyContent: "center" },
  dot: { position: "absolute", top: 10, right: 11, width: 8, height: 8, borderRadius: 4, backgroundColor: theme.colors.brand },
  avatarBtn: {},
  avatar: { width: 44, height: 44, borderRadius: theme.radius.md, backgroundColor: theme.colors.surfaceSecondary, alignItems: "center", justifyContent: "center" },
  banner: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", backgroundColor: "#E8F1EC", padding: theme.spacing.md, borderRadius: theme.radius.md, marginBottom: theme.spacing.lg },
  bannerLeft: { flexDirection: "row", alignItems: "center", gap: theme.spacing.sm },
  bannerText: { color: theme.colors.success, fontSize: 13, fontWeight: "600" },
  bannerLink: { color: theme.colors.success, fontSize: 13, fontWeight: "700", textDecorationLine: "underline" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.md, marginBottom: theme.spacing.lg },
  statCard: { width: "47%", flexGrow: 1, backgroundColor: theme.colors.surfaceSecondary, borderRadius: theme.radius.md, padding: theme.spacing.lg },
  statValue: { fontFamily: serifFont, fontSize: 34 },
  statLabel: { color: theme.colors.muted, fontSize: 13, marginTop: 2 },
  actionsRow: { flexDirection: "row", gap: theme.spacing.md, marginBottom: theme.spacing.xl },
  actionCard: { flex: 1, flexDirection: "row", alignItems: "center", gap: theme.spacing.sm, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radius.md, padding: theme.spacing.lg },
  actionText: { fontSize: 14, fontWeight: "600", color: theme.colors.onSurface },
  sectionHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: theme.spacing.md },
  sectionTitle: { fontFamily: serifFont, fontSize: 20, color: theme.colors.onSurface },
  seeAll: { color: theme.colors.brand, fontWeight: "600", fontSize: 13 },
  empty: { alignItems: "center", paddingVertical: theme.spacing.xl },
  emptyImg: { width: "100%", height: 160, borderRadius: theme.radius.md, marginBottom: theme.spacing.lg, opacity: 0.9 },
  emptyTitle: { fontFamily: serifFont, fontSize: 18, color: theme.colors.onSurface },
  emptyText: { color: theme.colors.muted, fontSize: 13, marginTop: 4, textAlign: "center" },
  pRow: { flexDirection: "row", alignItems: "center", gap: theme.spacing.md, paddingVertical: theme.spacing.md, borderBottomWidth: 1, borderBottomColor: theme.colors.divider },
  pThumb: { width: 60, height: 60, borderRadius: theme.radius.sm },
  pInfo: { flex: 1, gap: 4 },
  pTitle: { fontSize: 15, fontWeight: "600", color: theme.colors.onSurface },
  pMeta: { fontSize: 12, color: theme.colors.muted },
  signout: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 6, marginTop: theme.spacing.xl },
  signoutText: { color: theme.colors.muted, fontSize: 13 },
  fab: { position: "absolute", bottom: 24, alignSelf: "center", flexDirection: "row", alignItems: "center", gap: theme.spacing.sm, backgroundColor: theme.colors.brandPrimary, paddingHorizontal: theme.spacing.xl, height: 54, borderRadius: theme.radius.pill },
  fabText: { color: theme.colors.onBrandPrimary, fontWeight: "700", fontSize: 15 },
});
