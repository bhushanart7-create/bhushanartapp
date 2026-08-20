import React, { useState, useCallback, useEffect } from "react";
import { View, Text, StyleSheet, Pressable, FlatList, ActivityIndicator, TextInput, Modal, ScrollView } from "react-native";
import { Feather } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useLocalSearchParams } from "expo-router";
import { theme, serifFont } from "@/src/theme";
import { publicApi } from "@/src/api";
import { PaintingCard } from "@/src/PaintingCard";
import { Dropdown, formatINR } from "@/src/components";

const SORTS = [
  { label: "Newest", value: "newest" },
  { label: "Price: Low → High", value: "price_low" },
  { label: "Price: High → Low", value: "price_high" },
  { label: "Popular", value: "popularity" },
];

type Cat = { category_id: string; name: string; subcategories: { subcategory_id: string; name: string }[] };

export default function Marketplace() {
  const router = useRouter();
  const params = useLocalSearchParams<{ category_id?: string; subcategory_id?: string }>();
  const [items, setItems] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("newest");
  const [filterOpen, setFilterOpen] = useState(false);

  const [cats, setCats] = useState<Cat[]>([]);
  const [categoryId, setCategoryId] = useState<string>(params.category_id || "");
  const [subcategoryId, setSubcategoryId] = useState<string>(params.subcategory_id || "");
  const [medium, setMedium] = useState("");
  const [priceMin, setPriceMin] = useState("");
  const [priceMax, setPriceMax] = useState("");

  useEffect(() => {
    publicApi<Cat[]>("/public/categories").then(setCats).catch(() => {});
  }, []);

  const buildParams = useCallback((p: number) => ({
    q: search, sort, page: p, limit: 12,
    category_id: categoryId, subcategory_id: subcategoryId, medium,
    price_min: priceMin, price_max: priceMax,
  }), [search, sort, categoryId, subcategoryId, medium, priceMin, priceMax]);

  const load = useCallback(async (p = 1, append = false) => {
    if (append) setLoadingMore(true); else setLoading(true);
    try {
      const res = await publicApi<any>("/public/marketplace", buildParams(p));
      setTotal(res.total); setPages(res.pages); setPage(res.page);
      setItems((prev) => (append ? [...prev, ...res.items] : res.items));
    } catch {
      if (!append) setItems([]);
    } finally {
      setLoading(false); setLoadingMore(false);
    }
  }, [buildParams]);

  useEffect(() => { load(1, false); }, [sort]);

  const applyFilters = () => { setFilterOpen(false); load(1, false); };
  const clearFilters = () => {
    setCategoryId(""); setSubcategoryId(""); setMedium(""); setPriceMin(""); setPriceMax("");
  };

  const activeFilters = [categoryId, subcategoryId, medium, priceMin, priceMax].filter(Boolean).length;
  const selectedCat = cats.find((c) => c.category_id === categoryId);

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <View style={styles.header}>
        <Pressable testID="mkt-back" onPress={() => router.back()} style={styles.iconBtn} hitSlop={10}>
          <Feather name="chevron-left" size={26} color={theme.colors.onSurface} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.eyebrow}>BHUSHAN ART</Text>
          <Text style={styles.title}>Discover Art</Text>
        </View>
      </View>

      <View style={styles.searchRow}>
        <View style={styles.searchBox}>
          <Feather name="search" size={16} color={theme.colors.muted} />
          <TextInput
            testID="mkt-search"
            style={styles.searchInput}
            placeholder="Search paintings, artists…"
            placeholderTextColor={theme.colors.muted}
            value={search}
            onChangeText={setSearch}
            returnKeyType="search"
            onSubmitEditing={() => load(1, false)}
          />
          {search ? (
            <Pressable onPress={() => { setSearch(""); load(1, false); }} hitSlop={10}>
              <Feather name="x" size={16} color={theme.colors.muted} />
            </Pressable>
          ) : null}
        </View>
        <Pressable testID="mkt-filter-btn" style={styles.filterBtn} onPress={() => setFilterOpen(true)}>
          <Feather name="sliders" size={18} color={theme.colors.onSurface} />
          {activeFilters > 0 ? <View style={styles.filterDot}><Text style={styles.filterDotText}>{activeFilters}</Text></View> : null}
        </Pressable>
      </View>

      <View style={styles.sortRow}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: theme.spacing.sm, paddingHorizontal: theme.spacing.lg }}>
          {SORTS.map((s) => (
            <Pressable key={s.value} testID={`sort-${s.value}`} onPress={() => setSort(s.value)} style={[styles.chip, sort === s.value && styles.chipActive]}>
              <Text style={[styles.chipText, sort === s.value && styles.chipTextActive]}>{s.label}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      {loading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={theme.colors.brand} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(i) => i.painting_id}
          numColumns={2}
          columnWrapperStyle={{ gap: theme.spacing.md }}
          contentContainerStyle={styles.list}
          ListHeaderComponent={<Text style={styles.resultCount}>{total} artwork{total === 1 ? "" : "s"}</Text>}
          renderItem={({ item }) => (
            <PaintingCard item={item} onPress={() => router.push(`/painting/${item.painting_id}`)} />
          )}
          ListEmptyComponent={
            <View style={styles.empty} testID="mkt-empty">
              <Feather name="image" size={40} color={theme.colors.borderStrong} />
              <Text style={styles.emptyTitle}>No artworks found</Text>
              <Text style={styles.emptySub}>Try adjusting your search or filters.</Text>
            </View>
          }
          ListFooterComponent={
            page < pages ? (
              <Pressable testID="mkt-load-more" style={styles.loadMore} onPress={() => load(page + 1, true)} disabled={loadingMore}>
                {loadingMore ? <ActivityIndicator color={theme.colors.brand} /> : <Text style={styles.loadMoreText}>Load more</Text>}
              </Pressable>
            ) : null
          }
        />
      )}

      <Modal visible={filterOpen} transparent animationType="slide" onRequestClose={() => setFilterOpen(false)}>
        <View style={styles.modalRoot}>
          <Pressable style={styles.modalBackdrop} onPress={() => setFilterOpen(false)} />
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <View style={styles.sheetHead}>
              <Text style={styles.sheetTitle}>Filters</Text>
              <Pressable testID="filter-clear" onPress={clearFilters}><Text style={styles.clearText}>Clear All</Text></Pressable>
            </View>
            <ScrollView style={{ maxHeight: 460 }}>
              <Dropdown
                label="Category" testID="filter-category" placeholder="All categories"
                value={categoryId}
                options={[{ label: "All categories", value: "" }, ...cats.map((c) => ({ label: c.name, value: c.category_id }))]}
                onChange={(v) => { setCategoryId(v); setSubcategoryId(""); }}
              />
              <Dropdown
                label="Subcategory" testID="filter-subcategory" placeholder="All subcategories"
                value={subcategoryId} disabled={!selectedCat}
                options={[{ label: "All subcategories", value: "" }, ...(selectedCat?.subcategories || []).map((s) => ({ label: s.name, value: s.subcategory_id }))]}
                onChange={setSubcategoryId}
              />
              <Text style={styles.fLabel}>Medium</Text>
              <TextInput testID="filter-medium" style={styles.fInput} placeholder="e.g. Oil, Acrylic" placeholderTextColor={theme.colors.muted} value={medium} onChangeText={setMedium} />
              <Text style={styles.fLabel}>Price range (₹)</Text>
              <View style={{ flexDirection: "row", gap: theme.spacing.md }}>
                <TextInput testID="filter-price-min" style={[styles.fInput, { flex: 1 }]} placeholder="Min" placeholderTextColor={theme.colors.muted} keyboardType="number-pad" value={priceMin} onChangeText={setPriceMin} />
                <TextInput testID="filter-price-max" style={[styles.fInput, { flex: 1 }]} placeholder="Max" placeholderTextColor={theme.colors.muted} keyboardType="number-pad" value={priceMax} onChangeText={setPriceMax} />
              </View>
            </ScrollView>
            <Pressable testID="filter-apply" style={styles.applyBtn} onPress={applyFilters}>
              <Text style={styles.applyText}>Show results</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.surface },
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: theme.spacing.md, paddingVertical: theme.spacing.sm },
  iconBtn: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  eyebrow: { fontSize: 10, letterSpacing: 2, color: theme.colors.muted, fontWeight: "700" },
  title: { fontFamily: serifFont, fontSize: 26, color: theme.colors.onSurface },
  searchRow: { flexDirection: "row", gap: theme.spacing.md, paddingHorizontal: theme.spacing.lg, paddingBottom: theme.spacing.md },
  searchBox: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, height: 46, borderRadius: theme.radius.md, borderWidth: 1, borderColor: theme.colors.border, paddingHorizontal: theme.spacing.md, backgroundColor: theme.colors.surfaceSecondary },
  searchInput: { flex: 1, color: theme.colors.onSurface, fontSize: 14 },
  filterBtn: { width: 46, height: 46, borderRadius: theme.radius.md, borderWidth: 1, borderColor: theme.colors.border, alignItems: "center", justifyContent: "center" },
  filterDot: { position: "absolute", top: -4, right: -4, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: theme.colors.brand, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 },
  filterDotText: { color: "#fff", fontSize: 10, fontWeight: "800" },
  sortRow: { paddingBottom: theme.spacing.sm },
  chip: { height: 34, paddingHorizontal: theme.spacing.lg, borderRadius: theme.radius.pill, borderWidth: 1, borderColor: theme.colors.border, alignItems: "center", justifyContent: "center" },
  chipActive: { backgroundColor: theme.colors.surfaceInverse, borderColor: theme.colors.surfaceInverse },
  chipText: { fontSize: 13, color: theme.colors.onSurfaceSecondary, fontWeight: "500" },
  chipTextActive: { color: theme.colors.onSurfaceInverse, fontWeight: "600" },
  list: { padding: theme.spacing.lg, gap: theme.spacing.md, paddingBottom: theme.spacing.xxl },
  resultCount: { fontSize: 13, color: theme.colors.muted, marginBottom: theme.spacing.md },
  empty: { alignItems: "center", marginTop: 60, gap: 8 },
  emptyTitle: { fontFamily: serifFont, fontSize: 18, color: theme.colors.onSurface, marginTop: 8 },
  emptySub: { fontSize: 13, color: theme.colors.muted },
  loadMore: { height: 48, borderRadius: theme.radius.md, borderWidth: 1, borderColor: theme.colors.border, alignItems: "center", justifyContent: "center", marginTop: theme.spacing.sm },
  loadMoreText: { color: theme.colors.brand, fontWeight: "600" },
  modalRoot: { flex: 1, justifyContent: "flex-end" },
  modalBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.4)" },
  sheet: { backgroundColor: theme.colors.surface, borderTopLeftRadius: theme.radius.lg, borderTopRightRadius: theme.radius.lg, padding: theme.spacing.xl, paddingBottom: theme.spacing.xxl },
  sheetHandle: { width: 40, height: 4, borderRadius: 2, backgroundColor: theme.colors.borderStrong, alignSelf: "center", marginBottom: theme.spacing.lg },
  sheetHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: theme.spacing.md },
  sheetTitle: { fontFamily: serifFont, fontSize: 22, color: theme.colors.onSurface },
  clearText: { color: theme.colors.brand, fontWeight: "600", fontSize: 14 },
  fLabel: { fontSize: 12, color: theme.colors.muted, marginBottom: theme.spacing.xs, marginTop: theme.spacing.sm },
  fInput: { minHeight: 48, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radius.md, paddingHorizontal: theme.spacing.lg, color: theme.colors.onSurface, fontSize: 15, marginBottom: theme.spacing.sm },
  applyBtn: { height: 54, borderRadius: theme.radius.md, backgroundColor: theme.colors.brandPrimary, alignItems: "center", justifyContent: "center", marginTop: theme.spacing.md },
  applyText: { color: theme.colors.onBrandPrimary, fontWeight: "700", fontSize: 16 },
});
