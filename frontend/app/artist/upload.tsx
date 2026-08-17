import React, { useState, useEffect } from "react";
import { View, Text, TextInput, StyleSheet, Pressable, ScrollView, KeyboardAvoidingView, Platform, ActivityIndicator, Linking } from "react-native";
import { Feather } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { Image } from "expo-image";
import { theme } from "@/src/theme";
import { api, uploadImage, publicApi } from "@/src/api";
import { ScreenHeader, Dropdown, formatINR } from "@/src/components";

type Media = { uri: string; path: string | null; uploading: boolean; kind: "image" | "video" };

export default function Upload() {
  const router = useRouter();
  const [images, setImages] = useState<Media[]>([]);
  const [videos, setVideos] = useState<Media[]>([]);
  const [permBlocked, setPermBlocked] = useState(false);

  // Basic
  const [title, setTitle] = useState("");
  const [size, setSize] = useState("");
  const [medium, setMedium] = useState("");
  const [year, setYear] = useState("");
  const [sku, setSku] = useState("");
  const [description, setDescription] = useState("");
  const [story, setStory] = useState("");
  const [artStyle, setArtStyle] = useState("");
  const [pickup, setPickup] = useState("");
  // Classification
  const [cats, setCats] = useState<any[]>([]);
  const [categoryId, setCategoryId] = useState("");
  const [subcategoryId, setSubcategoryId] = useState("");
  const [isAvailable, setIsAvailable] = useState(true);
  // Pricing
  const [sellingPrice, setSellingPrice] = useState("");
  const [mrp, setMrp] = useState("");
  const [costPrice, setCostPrice] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [gst, setGst] = useState("");
  // Packaging
  const [pl, setPl] = useState("");
  const [pb, setPb] = useState("");
  const [ph, setPh] = useState("");
  const [pw, setPw] = useState("");
  // Product details
  const [productType, setProductType] = useState("Painting");
  const [sizeType, setSizeType] = useState("");
  const [colour, setColour] = useState("");
  const [hsn, setHsn] = useState("");
  const [returnCond, setReturnCond] = useState("");
  const [sizeChart, setSizeChart] = useState("");

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    publicApi<any[]>("/public/categories").then(setCats).catch(() => {});
  }, []);

  const selectedCat = cats.find((c) => c.category_id === categoryId);
  const customerPreview = (() => {
    const v = Number(sellingPrice);
    if (!sellingPrice || isNaN(v) || v <= 0) return null;
    return Math.round(v * 1.3 * 100) / 100;
  })();

  const ensurePermission = async () => {
    const cur = await ImagePicker.getMediaLibraryPermissionsAsync();
    let status = cur.status;
    let canAskAgain = cur.canAskAgain;
    if (status !== "granted") {
      const req = await ImagePicker.requestMediaLibraryPermissionsAsync();
      status = req.status;
      canAskAgain = req.canAskAgain;
    }
    if (status !== "granted") {
      if (!canAskAgain) setPermBlocked(true);
      else setError("Media access is needed to add images or video.");
      return false;
    }
    setPermBlocked(false);
    return true;
  };

  const doUpload = async (asset: ImagePicker.ImagePickerAsset, kind: "image" | "video", index: number, setter: React.Dispatch<React.SetStateAction<Media[]>>) => {
    try {
      const name = asset.fileName || `${kind}_${Date.now()}.${kind === "video" ? "mp4" : "jpg"}`;
      const mime = asset.mimeType || (kind === "video" ? "video/mp4" : "image/jpeg");
      const res = await uploadImage(asset.uri, name, mime);
      setter((prev) => prev.map((m, i) => (i === index ? { ...m, path: res.path, uploading: false } : m)));
    } catch (e: any) {
      setError(e.message || "Upload failed");
      setter((prev) => prev.filter((_, i) => i !== index));
    }
  };

  const addImages = async () => {
    setError(null);
    if (!(await ensurePermission())) return;
    const remaining = 10 - images.length;
    if (remaining <= 0) { setError("You can add up to 10 images."); return; }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"], quality: 0.8, allowsMultipleSelection: true, selectionLimit: remaining,
    });
    if (result.canceled || !result.assets?.length) return;
    const start = images.length;
    const newItems: Media[] = result.assets.map((a) => ({ uri: a.uri, path: null, uploading: true, kind: "image" }));
    setImages((prev) => [...prev, ...newItems]);
    result.assets.forEach((a, i) => doUpload(a, "image", start + i, setImages));
  };

  const addVideo = async () => {
    setError(null);
    if (videos.length >= 2) { setError("You can add up to 2 videos."); return; }
    if (!(await ensurePermission())) return;
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["videos"], quality: 0.8, videoMaxDuration: 60,
    });
    if (result.canceled || !result.assets?.length) return;
    const a = result.assets[0];
    const start = videos.length;
    setVideos((prev) => [...prev, { uri: a.uri, path: null, uploading: true, kind: "video" }]);
    doUpload(a, "video", start, setVideos);
  };

  const removeImage = (i: number) => setImages((prev) => prev.filter((_, idx) => idx !== i));
  const removeVideo = (i: number) => setVideos((prev) => prev.filter((_, idx) => idx !== i));

  const anyUploading = images.some((m) => m.uploading) || videos.some((m) => m.uploading);

  const onSubmit = async () => {
    setError(null);
    const readyImages = images.filter((m) => m.path);
    if (readyImages.length === 0) { setError("Please add at least one painting image."); return; }
    if (anyUploading) { setError("Please wait for uploads to finish."); return; }
    if (!title || !size || !medium || !year || !description || !pickup) {
      setError("Please fill Title, Medium, Year, Size, Description and Pickup Address.");
      return;
    }
    const yr = parseInt(year, 10);
    if (isNaN(yr) || yr < 1000 || yr > 2100) { setError("Enter a valid year."); return; }

    const num = (v: string) => (v.trim() === "" ? undefined : Number(v));
    setSubmitting(true);
    try {
      await api("/paintings", {
        method: "POST",
        body: JSON.stringify({
          title, size, medium, year: yr, description,
          story: story || undefined,
          art_style: artStyle || undefined,
          pickup_address: pickup,
          image_path: readyImages[0].path,
          extra_image_paths: readyImages.slice(1).map((m) => m.path),
          video_paths: videos.filter((m) => m.path).map((m) => m.path),
          category_id: categoryId || undefined,
          subcategory_id: subcategoryId || undefined,
          is_available: isAvailable,
          sku_id: sku || undefined,
          selling_price: num(sellingPrice),
          mrp: num(mrp),
          cost_price: num(costPrice),
          quantity: num(quantity),
          pkg_length: num(pl),
          pkg_breadth: num(pb),
          pkg_height: num(ph),
          pkg_weight: num(pw),
          gst_percent: num(gst),
          product_type: productType || undefined,
          size_type: sizeType || undefined,
          colour: colour || undefined,
          return_condition: returnCond || undefined,
          size_chart: sizeChart || undefined,
          hsn_code: hsn || undefined,
        }),
      });
      router.replace("/artist/paintings");
    } catch (e: any) {
      setError(e.message || "Submission failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <ScreenHeader title="Submit Painting" onBack={() => router.back()} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">

          <Text style={styles.section}>Images (up to 10)</Text>
          <View style={styles.mediaGrid}>
            {images.map((m, i) => (
              <View key={`img-${i}`} style={styles.thumbWrap} testID={`image-thumb-${i}`}>
                <Image source={{ uri: m.uri }} style={styles.thumb} contentFit="cover" />
                {m.uploading ? (
                  <View style={styles.thumbOverlay}><ActivityIndicator color="#fff" size="small" /></View>
                ) : (
                  <Pressable testID={`remove-image-${i}`} style={styles.removeBtn} onPress={() => removeImage(i)}>
                    <Feather name="x" size={12} color="#fff" />
                  </Pressable>
                )}
                {i === 0 && <View style={styles.mainBadge}><Text style={styles.mainBadgeText}>Main</Text></View>}
              </View>
            ))}
            {images.length < 10 && (
              <Pressable testID="add-image" style={styles.addTile} onPress={addImages}>
                <Feather name="plus" size={22} color={theme.colors.brand} />
                <Text style={styles.addTileText}>Add</Text>
              </Pressable>
            )}
          </View>

          <Text style={styles.section}>Videos (up to 2, optional)</Text>
          <View style={styles.mediaGrid}>
            {videos.map((m, i) => (
              <View key={`vid-${i}`} style={styles.thumbWrap} testID={`video-thumb-${i}`}>
                <View style={[styles.thumb, styles.videoThumb]}>
                  <Feather name="video" size={22} color={theme.colors.onSurfaceSecondary} />
                </View>
                {m.uploading ? (
                  <View style={styles.thumbOverlay}><ActivityIndicator color="#fff" size="small" /></View>
                ) : (
                  <Pressable testID={`remove-video-${i}`} style={styles.removeBtn} onPress={() => removeVideo(i)}>
                    <Feather name="x" size={12} color="#fff" />
                  </Pressable>
                )}
              </View>
            ))}
            {videos.length < 2 && (
              <Pressable testID="add-video" style={styles.addTile} onPress={addVideo}>
                <Feather name="video" size={20} color={theme.colors.brand} />
                <Text style={styles.addTileText}>Add</Text>
              </Pressable>
            )}
          </View>

          {permBlocked && (
            <View style={styles.permBox} testID="perm-blocked">
              <Text style={styles.permText}>Media access is blocked. Enable it in Settings to add files.</Text>
              <Pressable testID="open-settings" style={styles.permBtn} onPress={() => Linking.openSettings()}>
                <Text style={styles.permBtnText}>Open Settings</Text>
              </Pressable>
            </View>
          )}

          <Text style={styles.section}>Painting Details</Text>
          <Field label="Painting Title *" value={title} onChange={setTitle} testID="p-title" />
          <View style={styles.row}>
            <Field label="Size *" value={size} onChange={setSize} placeholder="24 x 36 in" flex testID="p-size" />
            <Field label="Year *" value={year} onChange={setYear} keyboardType="number-pad" placeholder="2024" flex testID="p-year" />
          </View>
          <Field label="Medium *" value={medium} onChange={setMedium} placeholder="Oil on canvas" testID="p-medium" />
          <View style={styles.row}>
            <Field label="Sku Id (optional)" value={sku} onChange={setSku} flex testID="p-sku" />
            <Field label="Art Style" value={artStyle} onChange={setArtStyle} placeholder="Abstract, Realism…" flex testID="p-artstyle" />
          </View>
          <View style={styles.row}>
            <Field label="Colour" value={colour} onChange={setColour} flex testID="p-colour" />
            <Field label="Size Type" value={sizeType} onChange={setSizeType} placeholder="Free / Standard" flex testID="p-sizetype" />
          </View>
          <Field label="Product Type" value={productType} onChange={setProductType} testID="p-producttype" />
          <Field label="Description *" value={description} onChange={setDescription} multiline testID="p-desc" />
          <Field label="Story & Inspiration" value={story} onChange={setStory} multiline testID="p-story" />

          <Text style={styles.section}>Category & Availability</Text>
          <Dropdown
            label="Category" testID="p-category" placeholder="Select a category"
            value={categoryId}
            options={cats.map((c) => ({ label: c.name, value: c.category_id }))}
            onChange={(v) => { setCategoryId(v); setSubcategoryId(""); }}
          />
          <Dropdown
            label="Subcategory" testID="p-subcategory" placeholder="Select a subcategory"
            value={subcategoryId} disabled={!selectedCat}
            options={(selectedCat?.subcategories || []).map((s: any) => ({ label: s.name, value: s.subcategory_id }))}
            onChange={setSubcategoryId}
          />
          <View style={styles.toggleRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.toggleLabel}>Available for Sale</Text>
              <Text style={styles.toggleHint}>If on, this goes live for purchase once the admin approves it.</Text>
            </View>
            <Pressable testID="p-available" onPress={() => setIsAvailable((v) => !v)} style={[styles.switch, isAvailable && styles.switchOn]}>
              <View style={[styles.knob, isAvailable && styles.knobOn]} />
            </Pressable>
          </View>

          <Text style={styles.section}>Pricing</Text>
          <View style={styles.row}>
            <Field label="Your Price (₹) · Artist" value={sellingPrice} onChange={setSellingPrice} keyboardType="decimal-pad" flex testID="p-selling" />
            <Field label="MRP (₹)" value={mrp} onChange={setMrp} keyboardType="decimal-pad" flex testID="p-mrp" />
          </View>
          {customerPreview !== null ? (
            <View style={styles.priceHint} testID="customer-price-preview">
              <Feather name="info" size={14} color={theme.colors.info} />
              <Text style={styles.priceHintText}>
                Customer will see <Text style={{ fontWeight: "800" }}>{formatINR(customerPreview)}</Text> (your price + 30% Bhushan Art).
              </Text>
            </View>
          ) : null}
          <View style={styles.row}>
            <Field label="Cost Price (₹)" value={costPrice} onChange={setCostPrice} keyboardType="decimal-pad" flex testID="p-cost" />
            <Field label="Quantity" value={quantity} onChange={setQuantity} keyboardType="number-pad" flex testID="p-qty" />
          </View>
          <View style={styles.row}>
            <Field label="GST %" value={gst} onChange={setGst} keyboardType="decimal-pad" flex testID="p-gst" />
            <Field label="HSN Code" value={hsn} onChange={setHsn} flex testID="p-hsn" />
          </View>

          <Text style={styles.section}>Packaging</Text>
          <View style={styles.row}>
            <Field label="Length (cm)" value={pl} onChange={setPl} keyboardType="decimal-pad" flex testID="p-pl" />
            <Field label="Breadth (cm)" value={pb} onChange={setPb} keyboardType="decimal-pad" flex testID="p-pb" />
          </View>
          <View style={styles.row}>
            <Field label="Height (cm)" value={ph} onChange={setPh} keyboardType="decimal-pad" flex testID="p-ph" />
            <Field label="Weight (kg)" value={pw} onChange={setPw} keyboardType="decimal-pad" flex testID="p-pw" />
          </View>

          <Text style={styles.section}>Other</Text>
          <Field label="Return / Exchange Condition" value={returnCond} onChange={setReturnCond} multiline testID="p-return" />
          <Field label="Size Chart (text or link)" value={sizeChart} onChange={setSizeChart} testID="p-sizechart" />
          <Field label="Pickup Address *" value={pickup} onChange={setPickup} multiline testID="p-pickup" />

          {error && <Text testID="upload-error" style={styles.error}>{error}</Text>}
        </ScrollView>

        <View style={styles.footer}>
          <Pressable
            testID="submit-painting"
            style={({ pressed }) => [styles.cta, (pressed || submitting || anyUploading) && { opacity: 0.7 }]}
            onPress={onSubmit}
            disabled={submitting || anyUploading}
          >
            {submitting ? <ActivityIndicator color="#fff" /> : (
              <Text style={styles.ctaText}>{anyUploading ? "Uploading media…" : "Submit for Review"}</Text>
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Field({ label, value, onChange, placeholder, multiline, keyboardType, flex, testID }: any) {
  return (
    <View style={[styles.field, flex && { flex: 1 }]}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        testID={testID}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={theme.colors.muted}
        keyboardType={keyboardType}
        multiline={multiline}
        numberOfLines={multiline ? 3 : 1}
        style={[styles.input, multiline && styles.textarea]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.surface },
  scroll: { padding: theme.spacing.lg, paddingBottom: theme.spacing.xxl },
  section: { fontSize: 13, fontWeight: "700", color: theme.colors.onSurfaceSecondary, letterSpacing: 0.8, marginTop: theme.spacing.lg, marginBottom: theme.spacing.md, textTransform: "uppercase" },
  mediaGrid: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.sm },
  thumbWrap: { width: 84, height: 84, borderRadius: theme.radius.sm, overflow: "hidden", position: "relative" },
  thumb: { width: "100%", height: "100%", backgroundColor: theme.colors.surfaceSecondary },
  videoThumb: { alignItems: "center", justifyContent: "center" },
  thumbOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.4)", alignItems: "center", justifyContent: "center" },
  removeBtn: { position: "absolute", top: 4, right: 4, width: 22, height: 22, borderRadius: 11, backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center" },
  mainBadge: { position: "absolute", bottom: 0, left: 0, right: 0, backgroundColor: "rgba(0,0,0,0.55)", paddingVertical: 2, alignItems: "center" },
  mainBadgeText: { color: "#fff", fontSize: 10, fontWeight: "700" },
  addTile: { width: 84, height: 84, borderRadius: theme.radius.sm, borderWidth: 2, borderStyle: "dashed", borderColor: theme.colors.borderStrong, alignItems: "center", justifyContent: "center", gap: 2 },
  addTileText: { color: theme.colors.brand, fontSize: 12, fontWeight: "600" },
  permBox: { backgroundColor: "#F5E6E6", padding: theme.spacing.md, borderRadius: theme.radius.sm, marginTop: theme.spacing.md },
  permText: { color: theme.colors.error, fontSize: 13, marginBottom: theme.spacing.sm },
  permBtn: { backgroundColor: theme.colors.error, alignSelf: "flex-start", paddingHorizontal: theme.spacing.lg, paddingVertical: theme.spacing.sm, borderRadius: theme.radius.sm },
  permBtnText: { color: "#fff", fontWeight: "600", fontSize: 13 },
  field: { marginBottom: theme.spacing.md },
  row: { flexDirection: "row", gap: theme.spacing.md },
  label: { fontSize: 12, color: theme.colors.muted, marginBottom: theme.spacing.xs, letterSpacing: 0.3 },
  input: { minHeight: 50, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radius.md, paddingHorizontal: theme.spacing.lg, color: theme.colors.onSurface, fontSize: 15 },
  textarea: { minHeight: 80, paddingTop: theme.spacing.md, textAlignVertical: "top" },
  error: { color: theme.colors.error, fontSize: 13, marginTop: theme.spacing.md },
  toggleRow: { flexDirection: "row", alignItems: "center", gap: theme.spacing.md, marginTop: theme.spacing.sm },
  toggleLabel: { fontSize: 15, fontWeight: "600", color: theme.colors.onSurface },
  toggleHint: { fontSize: 12, color: theme.colors.muted, marginTop: 2 },
  switch: { width: 52, height: 30, borderRadius: 15, backgroundColor: theme.colors.surfaceTertiary, padding: 3, justifyContent: "center" },
  switchOn: { backgroundColor: theme.colors.success },
  knob: { width: 24, height: 24, borderRadius: 12, backgroundColor: "#fff" },
  knobOn: { alignSelf: "flex-end" },
  priceHint: { flexDirection: "row", gap: 8, alignItems: "center", backgroundColor: "#EAF1F4", padding: theme.spacing.md, borderRadius: theme.radius.sm, marginTop: theme.spacing.xs },
  priceHintText: { flex: 1, fontSize: 13, color: theme.colors.info, lineHeight: 18 },
  footer: { padding: theme.spacing.lg, borderTopWidth: 1, borderTopColor: theme.colors.divider, backgroundColor: theme.colors.surface },
  cta: { height: 56, borderRadius: theme.radius.md, backgroundColor: theme.colors.brandPrimary, alignItems: "center", justifyContent: "center" },
  ctaText: { color: theme.colors.onBrandPrimary, fontWeight: "600", fontSize: 16 },
});
