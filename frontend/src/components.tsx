import React, { useState, useEffect } from "react";
import { View, Text, Pressable, StyleSheet, ActivityIndicator } from "react-native";
import { Image } from "expo-image";
import { Feather } from "@expo/vector-icons";
import { theme } from "@/src/theme";
import { fileUrl } from "@/src/api";

export function StatusPill({ status }: { status: string }) {
  const map: Record<string, { bg: string; fg: string; icon: any }> = {
    approved: { bg: "#E8F1EC", fg: theme.colors.success, icon: "check-circle" },
    pending: { bg: "#FBF1DE", fg: theme.colors.warning, icon: "clock" },
    rejected: { bg: "#F5E6E6", fg: theme.colors.error, icon: "x-circle" },
    paid: { bg: "#E8F1EC", fg: theme.colors.success, icon: "check-circle" },
    success: { bg: "#E8F1EC", fg: theme.colors.success, icon: "check-circle" },
    failed: { bg: "#F5E6E6", fg: theme.colors.error, icon: "x-circle" },
    created: { bg: "#FBF1DE", fg: theme.colors.warning, icon: "clock" },
    open: { bg: "#FBF1DE", fg: theme.colors.warning, icon: "message-circle" },
    answered: { bg: "#E8F1EC", fg: theme.colors.success, icon: "corner-up-left" },
    closed: { bg: theme.colors.surfaceTertiary, fg: theme.colors.muted, icon: "check" },
  };
  const s = map[status] || { bg: theme.colors.surfaceSecondary, fg: theme.colors.muted, icon: "circle" };
  return (
    <View style={[pillStyles.pill, { backgroundColor: s.bg }]} testID={`status-pill-${status}`}>
      <Feather name={s.icon} size={12} color={s.fg} />
      <Text style={[pillStyles.text, { color: s.fg }]}>{status.charAt(0).toUpperCase() + status.slice(1)}</Text>
    </View>
  );
}

const pillStyles = StyleSheet.create({
  pill: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 10, paddingVertical: 5, borderRadius: theme.radius.pill, alignSelf: "flex-start" },
  text: { fontSize: 11, fontWeight: "700", letterSpacing: 0.3 },
});

export function AuthImage({ path, style, testID }: { path?: string | null; style?: any; testID?: string }) {
  const [uri, setUri] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    if (!path) { setUri(null); return; }
    fileUrl(path).then((u) => { if (active) setUri(u); });
    return () => { active = false; };
  }, [path]);

  if (!path || failed) {
    return (
      <View style={[style, { alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surfaceTertiary }]} testID={testID}>
        <Feather name="image" size={22} color={theme.colors.muted} />
      </View>
    );
  }
  if (!uri) {
    return (
      <View style={[style, { alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surfaceSecondary }]} testID={testID}>
        <ActivityIndicator size="small" color={theme.colors.muted} />
      </View>
    );
  }
  return <Image source={{ uri }} style={style} contentFit="cover" onError={() => setFailed(true)} testID={testID} />;
}

export function ScreenHeader({ title, onBack, right }: { title: string; onBack?: () => void; right?: React.ReactNode }) {
  return (
    <View style={hStyles.header}>
      {onBack ? (
        <Pressable testID="header-back" onPress={onBack} style={hStyles.iconBtn} hitSlop={10}>
          <Feather name="chevron-left" size={26} color={theme.colors.onSurface} />
        </Pressable>
      ) : <View style={hStyles.iconBtn} />}
      <Text style={hStyles.title} numberOfLines={1}>{title}</Text>
      <View style={hStyles.iconBtn}>{right}</View>
    </View>
  );
}

const hStyles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: theme.spacing.lg, paddingVertical: theme.spacing.md, backgroundColor: theme.colors.surface, borderBottomWidth: 1, borderBottomColor: theme.colors.divider },
  iconBtn: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  title: { flex: 1, textAlign: "center", fontSize: 17, fontWeight: "600", color: theme.colors.onSurface },
});
