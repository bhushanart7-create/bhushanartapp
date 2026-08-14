import React, { useState, useCallback } from "react";
import { View, Text, StyleSheet, FlatList, ActivityIndicator, Pressable } from "react-native";
import { Feather } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useFocusEffect } from "expo-router";
import { theme, serifFont } from "@/src/theme";
import { api } from "@/src/api";
import { ScreenHeader } from "@/src/components";

const KIND_ICON: Record<string, { icon: any; color: string; bg: string }> = {
  success: { icon: "check-circle", color: theme.colors.success, bg: "#E8F1EC" },
  error: { icon: "x-circle", color: theme.colors.error, bg: "#F5E6E6" },
  info: { icon: "info", color: theme.colors.info, bg: "#F0F5F7" },
};

export default function Notifications() {
  const router = useRouter();
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const res = await api<{ items: any[] }>("/notifications");
      setItems(res.items);
      await api("/notifications/read-all", { method: "POST" });
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <ScreenHeader title="Notifications" onBack={() => router.back()} />
      {loading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={theme.colors.brand} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(i) => i.notification_id}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <View style={styles.empty} testID="notif-empty">
              <Feather name="bell-off" size={30} color={theme.colors.muted} />
              <Text style={styles.emptyText}>No notifications yet.</Text>
            </View>
          }
          renderItem={({ item }) => {
            const k = KIND_ICON[item.kind] || KIND_ICON.info;
            return (
              <View style={styles.row} testID={`notif-${item.notification_id}`}>
                <View style={[styles.iconWrap, { backgroundColor: k.bg }]}>
                  <Feather name={k.icon} size={16} color={k.color} />
                </View>
                <View style={styles.content}>
                  <Text style={styles.title}>{item.title}</Text>
                  <Text style={styles.body}>{item.body}</Text>
                  <Text style={styles.time}>{new Date(item.created_at).toLocaleString()}</Text>
                </View>
              </View>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.surface },
  list: { padding: theme.spacing.lg },
  row: { flexDirection: "row", gap: theme.spacing.md, paddingVertical: theme.spacing.md, borderBottomWidth: 1, borderBottomColor: theme.colors.divider },
  iconWrap: { width: 36, height: 36, borderRadius: theme.radius.sm, alignItems: "center", justifyContent: "center" },
  content: { flex: 1 },
  title: { fontSize: 15, fontWeight: "600", color: theme.colors.onSurface },
  body: { fontSize: 13, color: theme.colors.onSurfaceSecondary, marginTop: 2, lineHeight: 19 },
  time: { fontSize: 11, color: theme.colors.muted, marginTop: 6 },
  empty: { alignItems: "center", paddingVertical: 60, gap: theme.spacing.md },
  emptyText: { color: theme.colors.muted, fontSize: 14 },
});
