import React, { useState, useEffect } from "react";
import { View, Text, Pressable, StyleSheet, ActivityIndicator, Modal, ScrollView } from "react-native";
import { Image } from "expo-image";
import { Feather } from "@expo/vector-icons";
import { theme } from "@/src/theme";
import { fileUrl } from "@/src/api";

export function formatINR(n?: number | null): string {
  if (n === undefined || n === null || isNaN(Number(n))) return "—";
  return "₹" + Number(n).toLocaleString("en-IN", { maximumFractionDigits: 0 });
}

export type Option = { label: string; value: string };

export function Dropdown({
  label, value, options, onChange, placeholder = "Select", testID, disabled,
}: {
  label?: string; value?: string | null; options: Option[];
  onChange: (v: string) => void; placeholder?: string; testID?: string; disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.value === value);
  return (
    <View style={{ marginBottom: theme.spacing.md }}>
      {label ? <Text style={ddStyles.label}>{label}</Text> : null}
      <Pressable
        testID={testID}
        style={[ddStyles.control, disabled && { opacity: 0.5 }]}
        onPress={() => !disabled && setOpen(true)}
      >
        <Text style={[ddStyles.value, !selected && { color: theme.colors.muted }]} numberOfLines={1}>
          {selected ? selected.label : placeholder}
        </Text>
        <Feather name="chevron-down" size={18} color={theme.colors.muted} />
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={ddStyles.backdrop} onPress={() => setOpen(false)}>
          <View style={ddStyles.sheet}>
            <Text style={ddStyles.sheetTitle}>{label || placeholder}</Text>
            <ScrollView style={{ maxHeight: 360 }}>
              {options.length === 0 ? (
                <Text style={ddStyles.emptyOpt}>No options</Text>
              ) : options.map((o) => (
                <Pressable
                  key={o.value}
                  testID={`${testID}-opt-${o.value}`}
                  style={ddStyles.opt}
                  onPress={() => { onChange(o.value); setOpen(false); }}
                >
                  <Text style={[ddStyles.optText, o.value === value && { color: theme.colors.brand, fontWeight: "700" }]}>{o.label}</Text>
                  {o.value === value ? <Feather name="check" size={16} color={theme.colors.brand} /> : null}
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const ddStyles = StyleSheet.create({
  label: { fontSize: 12, color: theme.colors.muted, marginBottom: theme.spacing.xs, letterSpacing: 0.3 },
  control: { minHeight: 50, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radius.md, paddingHorizontal: theme.spacing.lg, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  value: { fontSize: 15, color: theme.colors.onSurface, flex: 1, marginRight: 8 },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "center", padding: theme.spacing.xl },
  sheet: { backgroundColor: theme.colors.surface, borderRadius: theme.radius.lg, padding: theme.spacing.lg },
  sheetTitle: { fontSize: 16, fontWeight: "700", color: theme.colors.onSurface, marginBottom: theme.spacing.md },
  opt: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: theme.spacing.md, borderBottomWidth: 1, borderBottomColor: theme.colors.divider },
  optText: { fontSize: 15, color: theme.colors.onSurface },
  emptyOpt: { color: theme.colors.muted, paddingVertical: theme.spacing.md },
});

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
