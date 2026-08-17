import React, { useState, useCallback } from "react";
import { View, Text, StyleSheet, Pressable, ScrollView, ActivityIndicator, TextInput, Modal, Alert, KeyboardAvoidingView, Platform } from "react-native";
import { Feather } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useFocusEffect } from "expo-router";
import { theme, serifFont } from "@/src/theme";
import { api } from "@/src/api";
import { ScreenHeader, Dropdown } from "@/src/components";

type Tab = "categories" | "subcategories" | "collections";
const TABS: { key: Tab; label: string }[] = [
  { key: "categories", label: "Categories" },
  { key: "subcategories", label: "Subcategories" },
  { key: "collections", label: "Collections" },
];

export default function AdminCatalog() {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("categories");
  const [cats, setCats] = useState<any[]>([]);
  const [subs, setSubs] = useState<any[]>([]);
  const [cols, setCols] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [order, setOrder] = useState("0");
  const [parentCat, setParentCat] = useState("");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [c, s, cl] = await Promise.all([
        api<any[]>("/admin/categories"),
        api<any[]>("/admin/subcategories"),
        api<any[]>("/admin/collections"),
      ]);
      setCats(c); setSubs(s); setCols(cl);
    } catch { /* ignore */ } finally { setLoading(false); }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const openCreate = () => {
    setEditing(null); setName(""); setDesc(""); setOrder("0");
    setParentCat(cats[0]?.category_id || ""); setErr(null); setModalOpen(true);
  };
  const openEdit = (item: any) => {
    setEditing(item); setName(item.name); setDesc(item.description || "");
    setOrder(String(item.display_order ?? 0)); setParentCat(item.category_id || "");
    setErr(null); setModalOpen(true);
  };

  const save = async () => {
    if (!name.trim()) { setErr("Name is required."); return; }
    if (tab === "subcategories" && !parentCat) { setErr("Please choose a parent category."); return; }
    setSaving(true); setErr(null);
    const base: any = { name: name.trim(), description: desc, display_order: parseInt(order, 10) || 0 };
    try {
      if (tab === "categories") {
        if (editing) await api(`/admin/categories/${editing.category_id}`, { method: "PATCH", body: JSON.stringify(base) });
        else await api("/admin/categories", { method: "POST", body: JSON.stringify(base) });
      } else if (tab === "subcategories") {
        base.category_id = parentCat;
        if (editing) await api(`/admin/subcategories/${editing.subcategory_id}`, { method: "PATCH", body: JSON.stringify(base) });
        else await api("/admin/subcategories", { method: "POST", body: JSON.stringify(base) });
      } else {
        if (editing) await api(`/admin/collections/${editing.collection_id}`, { method: "PATCH", body: JSON.stringify(base) });
        else await api("/admin/collections", { method: "POST", body: JSON.stringify(base) });
      }
      setModalOpen(false); await load();
    } catch (e: any) { setErr(e.message || "Save failed"); } finally { setSaving(false); }
  };

  const toggleActive = async (item: any) => {
    const payload: any = { name: item.name, description: item.description || "", display_order: item.display_order || 0, is_active: !item.is_active };
    if (tab === "categories") await api(`/admin/categories/${item.category_id}`, { method: "PATCH", body: JSON.stringify(payload) });
    else if (tab === "subcategories") { payload.category_id = item.category_id; await api(`/admin/subcategories/${item.subcategory_id}`, { method: "PATCH", body: JSON.stringify(payload) }); }
    else await api(`/admin/collections/${item.collection_id}`, { method: "PATCH", body: JSON.stringify(payload) });
    await load();
  };

  const remove = (item: any) => {
    const id = item.category_id || item.subcategory_id || item.collection_id;
    const ep = tab === "categories" ? "categories" : tab === "subcategories" ? "subcategories" : "collections";
    Alert.alert("Delete", `Delete "${item.name}"? If it's in use it will be deactivated instead.`, [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: async () => { await api(`/admin/${ep}/${id}`, { method: "DELETE" }); await load(); } },
    ]);
  };

  const list = tab === "categories" ? cats : tab === "subcategories" ? subs : cols;
  const catName = (cid: string) => cats.find((c) => c.category_id === cid)?.name || "—";

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <ScreenHeader title="Catalog" onBack={() => router.back()} right={
        <Pressable testID="catalog-add" onPress={openCreate} hitSlop={10}><Feather name="plus" size={22} color={theme.colors.brand} /></Pressable>
      } />

      <View style={styles.tabs}>
        {TABS.map((t) => (
          <Pressable key={t.key} testID={`tab-${t.key}`} style={[styles.tab, tab === t.key && styles.tabActive]} onPress={() => setTab(t.key)}>
            <Text style={[styles.tabText, tab === t.key && styles.tabTextActive]}>{t.label}</Text>
          </Pressable>
        ))}
      </View>

      {loading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={theme.colors.brand} />
      ) : (
        <ScrollView contentContainerStyle={styles.scroll}>
          {list.length === 0 ? (
            <Text style={styles.empty}>Nothing here yet. Tap + to add.</Text>
          ) : list.map((item: any) => {
            const id = item.category_id || item.subcategory_id || item.collection_id;
            return (
              <View key={id} style={[styles.card, !item.is_active && styles.cardInactive]} testID={`cat-item-${id}`}>
                <View style={{ flex: 1 }}>
                  <View style={styles.rowTop}>
                    <Text style={styles.cardName}>{item.name}</Text>
                    {!item.is_active ? <View style={styles.inactivePill}><Text style={styles.inactiveText}>Inactive</Text></View> : null}
                  </View>
                  {tab === "subcategories" ? <Text style={styles.cardMeta}>in {catName(item.category_id)}</Text> : null}
                  <Text style={styles.cardMeta}>
                    {tab === "categories" ? `${item.subcategory_count || 0} subcategories · ` : ""}
                    {item.painting_count || 0} paintings · order {item.display_order || 0}
                  </Text>
                </View>
                <Pressable style={styles.actBtn} onPress={() => toggleActive(item)} hitSlop={8} testID={`toggle-${id}`}>
                  <Feather name={item.is_active ? "eye" : "eye-off"} size={18} color={item.is_active ? theme.colors.success : theme.colors.muted} />
                </Pressable>
                <Pressable style={styles.actBtn} onPress={() => openEdit(item)} hitSlop={8} testID={`edit-${id}`}>
                  <Feather name="edit-2" size={17} color={theme.colors.info} />
                </Pressable>
                <Pressable style={styles.actBtn} onPress={() => remove(item)} hitSlop={8} testID={`delete-${id}`}>
                  <Feather name="trash-2" size={17} color={theme.colors.error} />
                </Pressable>
              </View>
            );
          })}
        </ScrollView>
      )}

      <Modal visible={modalOpen} transparent animationType="slide" onRequestClose={() => setModalOpen(false)}>
        <KeyboardAvoidingView style={styles.modalRoot} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <Pressable style={styles.backdrop} onPress={() => setModalOpen(false)} />
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>{editing ? "Edit" : "New"} {tab === "categories" ? "Category" : tab === "subcategories" ? "Subcategory" : "Collection"}</Text>
            <ScrollView style={{ maxHeight: 420 }}>
              {tab === "subcategories" ? (
                <Dropdown label="Parent Category" testID="parent-cat" value={parentCat}
                  options={cats.map((c) => ({ label: c.name, value: c.category_id }))} onChange={setParentCat} />
              ) : null}
              <Text style={styles.label}>Name *</Text>
              <TextInput testID="cat-name" style={styles.input} value={name} onChangeText={setName} placeholder="Name" placeholderTextColor={theme.colors.muted} />
              <Text style={styles.label}>Description</Text>
              <TextInput testID="cat-desc" style={[styles.input, styles.textarea]} value={desc} onChangeText={setDesc} multiline placeholder="Optional" placeholderTextColor={theme.colors.muted} />
              <Text style={styles.label}>Display Order</Text>
              <TextInput testID="cat-order" style={styles.input} value={order} onChangeText={setOrder} keyboardType="number-pad" />
              {err ? <Text style={styles.err}>{err}</Text> : null}
            </ScrollView>
            <Pressable testID="cat-save" style={styles.saveBtn} onPress={save} disabled={saving}>
              {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveText}>{editing ? "Save changes" : "Create"}</Text>}
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.surface },
  tabs: { flexDirection: "row", paddingHorizontal: theme.spacing.lg, gap: theme.spacing.sm, paddingVertical: theme.spacing.md, borderBottomWidth: 1, borderBottomColor: theme.colors.divider },
  tab: { flex: 1, height: 38, borderRadius: theme.radius.pill, borderWidth: 1, borderColor: theme.colors.border, alignItems: "center", justifyContent: "center" },
  tabActive: { backgroundColor: theme.colors.surfaceInverse, borderColor: theme.colors.surfaceInverse },
  tabText: { fontSize: 13, color: theme.colors.onSurfaceSecondary, fontWeight: "500" },
  tabTextActive: { color: theme.colors.onSurfaceInverse, fontWeight: "700" },
  scroll: { padding: theme.spacing.lg, paddingBottom: theme.spacing.xxl },
  empty: { textAlign: "center", color: theme.colors.muted, marginTop: 40 },
  card: { flexDirection: "row", alignItems: "center", gap: theme.spacing.sm, padding: theme.spacing.md, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radius.md, marginBottom: theme.spacing.md },
  cardInactive: { backgroundColor: theme.colors.surfaceSecondary, opacity: 0.75 },
  rowTop: { flexDirection: "row", alignItems: "center", gap: 8 },
  cardName: { fontSize: 15, fontWeight: "700", color: theme.colors.onSurface },
  cardMeta: { fontSize: 12, color: theme.colors.muted, marginTop: 2 },
  inactivePill: { backgroundColor: theme.colors.surfaceTertiary, paddingHorizontal: 8, paddingVertical: 2, borderRadius: theme.radius.pill },
  inactiveText: { fontSize: 10, color: theme.colors.muted, fontWeight: "700" },
  actBtn: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  modalRoot: { flex: 1, justifyContent: "flex-end" },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.4)" },
  sheet: { backgroundColor: theme.colors.surface, borderTopLeftRadius: theme.radius.lg, borderTopRightRadius: theme.radius.lg, padding: theme.spacing.xl, paddingBottom: theme.spacing.xxl },
  sheetHandle: { width: 40, height: 4, borderRadius: 2, backgroundColor: theme.colors.borderStrong, alignSelf: "center", marginBottom: theme.spacing.lg },
  sheetTitle: { fontFamily: serifFont, fontSize: 22, color: theme.colors.onSurface, marginBottom: theme.spacing.md },
  label: { fontSize: 12, color: theme.colors.muted, marginBottom: theme.spacing.xs, marginTop: theme.spacing.sm },
  input: { minHeight: 50, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radius.md, paddingHorizontal: theme.spacing.lg, color: theme.colors.onSurface, fontSize: 15 },
  textarea: { minHeight: 70, paddingTop: theme.spacing.md, textAlignVertical: "top" },
  err: { color: theme.colors.error, fontSize: 13, marginTop: theme.spacing.md },
  saveBtn: { height: 54, borderRadius: theme.radius.md, backgroundColor: theme.colors.brandPrimary, alignItems: "center", justifyContent: "center", marginTop: theme.spacing.lg },
  saveText: { color: theme.colors.onBrandPrimary, fontWeight: "700", fontSize: 16 },
});
