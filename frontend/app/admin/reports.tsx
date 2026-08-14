import React, { useState } from "react";
import { View, Text, StyleSheet, Pressable, ScrollView, ActivityIndicator, Platform } from "react-native";
import { Feather } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import * as FileSystem from "expo-file-system/legacy";
import { theme } from "@/src/theme";
import { storage } from "@/src/utils/storage";
import { ScreenHeader } from "@/src/components";

export default function AdminReports() {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const download = async (key: string) => {
    setBusy(key);
    setMsg(null);
    setError(null);
    try {
      const t = await storage.secureGet<string>("artis_auth_token", "");
      const base = (process.env.EXPO_PUBLIC_BACKEND_URL || "").replace(/\/$/, "");
      const path = key === "catalog" ? "/api/admin/export/catalog" : key === "tickets" ? "/api/admin/export/tickets" : "/api/admin/export";
      const url = `${base}${path}?public_base=${encodeURIComponent(base)}`;
      const fname = key === "catalog" ? `bhushanart_catalog_${Date.now()}.xlsx` : key === "tickets" ? `bhushanart_tickets_${Date.now()}.xlsx` : `bhushanart_report_${Date.now()}.xlsx`;

      if (Platform.OS === "web") {
        const res = await fetch(url, { headers: { Authorization: `Bearer ${t}` } });
        if (!res.ok) throw new Error("Failed to generate report");
        const blob = await res.blob();
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = fname;
        link.click();
        setMsg("Report downloaded.");
      } else {
        const target = `${FileSystem.cacheDirectory}${fname}`;
        const res = await FileSystem.downloadAsync(url, target, { headers: { Authorization: `Bearer ${t}` } });
        const Sharing = await import("expo-sharing").catch(() => null as any);
        if (Sharing && (await Sharing.isAvailableAsync())) {
          await Sharing.shareAsync(res.uri, {
            mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            dialogTitle: "Artis Report",
          });
          setMsg("Report generated. Use the share sheet to save it.");
        } else {
          setMsg(`Report saved to: ${res.uri}`);
        }
      }
    } catch (e: any) {
      setError(e.message || "Export failed");
    } finally {
      setBusy(null);
    }
  };

  const reports = [
    { key: "all", title: "Complete Report", desc: "All artists + paintings with clickable image & photo URLs", icon: "database" },
    { key: "catalog", title: "Marketplace Catalog", desc: "Product-catalog format (SKU, images, HSN, GST...) with downloadable image URLs", icon: "shopping-bag" },
    { key: "tickets", title: "Support Tickets", desc: "All artist queries & full conversation history", icon: "message-square" },
  ];

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <ScreenHeader title="Excel Reports" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.intro}>
          Generate a spreadsheet (.xlsx) containing artist details, payments and painting records.
        </Text>

        {reports.map((r) => (
          <Pressable
            key={r.key}
            testID={`report-${r.key}`}
            style={styles.card}
            onPress={() => download(r.key)}
            disabled={!!busy}
          >
            <View style={styles.iconWrap}>
              <Feather name={r.icon as any} size={22} color={theme.colors.brand} />
            </View>
            <View style={styles.info}>
              <Text style={styles.title}>{r.title}</Text>
              <Text style={styles.desc}>{r.desc}</Text>
            </View>
            {busy === r.key ? (
              <ActivityIndicator color={theme.colors.brand} />
            ) : (
              <Feather name="download" size={20} color={theme.colors.muted} />
            )}
          </Pressable>
        ))}

        {msg && (
          <View style={styles.msgBox} testID="report-msg">
            <Feather name="check-circle" size={16} color={theme.colors.success} />
            <Text style={styles.msgText}>{msg}</Text>
          </View>
        )}
        {error && (
          <View style={styles.errBox} testID="report-error">
            <Feather name="alert-circle" size={16} color={theme.colors.error} />
            <Text style={styles.errText}>{error}</Text>
          </View>
        )}

        <View style={styles.note}>
          <Feather name="info" size={14} color={theme.colors.info} />
          <Text style={styles.noteText}>
            Image & video links in the sheet are public download URLs — tap any &quot;Open / Download&quot; link or
            paste the direct URL (see the &quot;Image &amp; Video URLs&quot; tab) into a browser to download the file.
            The Marketplace Catalog uses columns: SKU Id, Selling Price, MRP, Cost Price, Quantity, Packaging
            dimensions, GST %, Image 1-10 url, Video 1-2, Product Type, Size Type, Size, Colour, Description,
            Return/Exchange Condition, Size Chart and HSN Code.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.surface },
  scroll: { padding: theme.spacing.lg, paddingBottom: theme.spacing.xxl },
  intro: { color: theme.colors.onSurfaceSecondary, fontSize: 14, lineHeight: 21, marginBottom: theme.spacing.xl },
  card: { flexDirection: "row", alignItems: "center", gap: theme.spacing.md, padding: theme.spacing.lg, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radius.md, marginBottom: theme.spacing.md },
  iconWrap: { width: 48, height: 48, borderRadius: theme.radius.sm, backgroundColor: theme.colors.brandTertiary, alignItems: "center", justifyContent: "center" },
  info: { flex: 1 },
  title: { fontSize: 15, fontWeight: "600", color: theme.colors.onSurface },
  desc: { fontSize: 12, color: theme.colors.muted, marginTop: 2 },
  msgBox: { flexDirection: "row", alignItems: "center", gap: theme.spacing.sm, backgroundColor: "#E8F1EC", padding: theme.spacing.md, borderRadius: theme.radius.sm, marginTop: theme.spacing.md },
  msgText: { color: theme.colors.success, fontSize: 13, flex: 1 },
  errBox: { flexDirection: "row", alignItems: "center", gap: theme.spacing.sm, backgroundColor: "#F5E6E6", padding: theme.spacing.md, borderRadius: theme.radius.sm, marginTop: theme.spacing.md },
  errText: { color: theme.colors.error, fontSize: 13, flex: 1 },
  note: { flexDirection: "row", gap: theme.spacing.sm, marginTop: theme.spacing.xl, padding: theme.spacing.md, backgroundColor: "#F0F5F7", borderRadius: theme.radius.sm },
  noteText: { flex: 1, color: theme.colors.info, fontSize: 12, lineHeight: 18 },
});
