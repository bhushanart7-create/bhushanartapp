import React, { useState } from "react";
import { View, Text, TextInput, StyleSheet, Pressable, ScrollView, KeyboardAvoidingView, Platform, ActivityIndicator, Linking } from "react-native";
import { Feather } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { Image } from "expo-image";
import { theme, serifFont } from "@/src/theme";
import { api, uploadImage } from "@/src/api";
import { ScreenHeader } from "@/src/components";

export default function Upload() {
  const router = useRouter();
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [imagePath, setImagePath] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [title, setTitle] = useState("");
  const [size, setSize] = useState("");
  const [medium, setMedium] = useState("");
  const [year, setYear] = useState("");
  const [description, setDescription] = useState("");
  const [asqa, setAsqa] = useState("");
  const [pickup, setPickup] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [permBlocked, setPermBlocked] = useState(false);

  const pickImage = async () => {
    setError(null);
    const current = await ImagePicker.getMediaLibraryPermissionsAsync();
    let status = current.status;
    let canAskAgain = current.canAskAgain;
    if (status !== "granted") {
      const req = await ImagePicker.requestMediaLibraryPermissionsAsync();
      status = req.status;
      canAskAgain = req.canAskAgain;
    }
    if (status !== "granted") {
      if (!canAskAgain) {
        setPermBlocked(true);
      } else {
        setError("Photo access is needed to select a painting image.");
      }
      return;
    }
    setPermBlocked(false);

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.8,
      allowsEditing: false,
    });
    if (result.canceled || !result.assets?.length) return;

    const asset = result.assets[0];
    setImageUri(asset.uri);
    setUploading(true);
    try {
      const name = asset.fileName || `painting_${Date.now()}.jpg`;
      const mime = asset.mimeType || "image/jpeg";
      const res = await uploadImage(asset.uri, name, mime);
      setImagePath(res.path);
    } catch (e: any) {
      setError(e.message || "Upload failed");
      setImageUri(null);
    } finally {
      setUploading(false);
    }
  };

  const onSubmit = async () => {
    setError(null);
    if (!imagePath) { setError("Please add a painting image."); return; }
    if (!title || !size || !medium || !year || !description || !asqa || !pickup) {
      setError("Please fill all fields.");
      return;
    }
    const yr = parseInt(year, 10);
    if (isNaN(yr) || yr < 1000 || yr > 2100) { setError("Enter a valid year."); return; }

    setSubmitting(true);
    try {
      await api("/paintings", {
        method: "POST",
        body: JSON.stringify({
          title, size, medium, year: yr, description,
          asqa_number: asqa, pickup_address: pickup, image_path: imagePath,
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
          {/* Image picker */}
          <Pressable testID="image-picker" style={styles.picker} onPress={pickImage} disabled={uploading}>
            {imageUri ? (
              <>
                <Image source={{ uri: imageUri }} style={styles.pickedImg} contentFit="cover" />
                {uploading && (
                  <View style={styles.uploadOverlay}>
                    <ActivityIndicator color="#fff" />
                    <Text style={styles.uploadingText}>Uploading…</Text>
                  </View>
                )}
                {!uploading && imagePath && (
                  <View style={styles.changeBadge}>
                    <Feather name="edit-2" size={12} color="#fff" />
                    <Text style={styles.changeText}>Change</Text>
                  </View>
                )}
              </>
            ) : (
              <View style={styles.pickerEmpty}>
                <Feather name="image" size={30} color={theme.colors.brand} />
                <Text style={styles.pickerText}>Tap to add painting image</Text>
                <Text style={styles.pickerHint}>JPG or PNG · up to 15MB</Text>
              </View>
            )}
          </Pressable>

          {permBlocked && (
            <View style={styles.permBox} testID="perm-blocked">
              <Text style={styles.permText}>Photo access is blocked. Enable it in Settings to add an image.</Text>
              <Pressable testID="open-settings" style={styles.permBtn} onPress={() => Linking.openSettings()}>
                <Text style={styles.permBtnText}>Open Settings</Text>
              </Pressable>
            </View>
          )}

          <Field label="Painting Title" value={title} onChange={setTitle} testID="p-title" />
          <View style={styles.row}>
            <Field label="Size" value={size} onChange={setSize} placeholder="e.g. 24 x 36 in" flex testID="p-size" />
            <Field label="Year" value={year} onChange={setYear} keyboardType="number-pad" placeholder="2024" flex testID="p-year" />
          </View>
          <Field label="Medium" value={medium} onChange={setMedium} placeholder="e.g. Oil on canvas" testID="p-medium" />
          <Field label="A.S.Q.A. Number" value={asqa} onChange={setAsqa} testID="p-asqa" />
          <Field label="Description" value={description} onChange={setDescription} multiline testID="p-desc" />
          <Field label="Pickup Address" value={pickup} onChange={setPickup} multiline testID="p-pickup" />

          {error && <Text testID="upload-error" style={styles.error}>{error}</Text>}
        </ScrollView>

        <View style={styles.footer}>
          <Pressable
            testID="submit-painting"
            style={({ pressed }) => [styles.cta, (pressed || submitting) && { opacity: 0.85 }]}
            onPress={onSubmit}
            disabled={submitting || uploading}
          >
            {submitting ? <ActivityIndicator color="#fff" /> : <Text style={styles.ctaText}>Submit for Review</Text>}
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
  picker: { height: 220, borderRadius: theme.radius.md, borderWidth: 2, borderStyle: "dashed", borderColor: theme.colors.borderStrong, backgroundColor: theme.colors.surfaceSecondary, overflow: "hidden", marginBottom: theme.spacing.lg },
  pickerEmpty: { flex: 1, alignItems: "center", justifyContent: "center", gap: 6 },
  pickerText: { color: theme.colors.onSurface, fontSize: 15, fontWeight: "600" },
  pickerHint: { color: theme.colors.muted, fontSize: 12 },
  pickedImg: { width: "100%", height: "100%" },
  uploadOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.4)", alignItems: "center", justifyContent: "center", gap: 8 },
  uploadingText: { color: "#fff", fontSize: 13 },
  changeBadge: { position: "absolute", bottom: 10, right: 10, flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: "rgba(0,0,0,0.6)", paddingHorizontal: 10, paddingVertical: 6, borderRadius: theme.radius.pill },
  changeText: { color: "#fff", fontSize: 12, fontWeight: "600" },
  permBox: { backgroundColor: "#F5E6E6", padding: theme.spacing.md, borderRadius: theme.radius.sm, marginBottom: theme.spacing.lg },
  permText: { color: theme.colors.error, fontSize: 13, marginBottom: theme.spacing.sm },
  permBtn: { backgroundColor: theme.colors.error, alignSelf: "flex-start", paddingHorizontal: theme.spacing.lg, paddingVertical: theme.spacing.sm, borderRadius: theme.radius.sm },
  permBtnText: { color: "#fff", fontWeight: "600", fontSize: 13 },
  field: { marginBottom: theme.spacing.md },
  row: { flexDirection: "row", gap: theme.spacing.md },
  label: { fontSize: 12, color: theme.colors.muted, marginBottom: theme.spacing.xs, letterSpacing: 0.5 },
  input: { minHeight: 52, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radius.md, paddingHorizontal: theme.spacing.lg, color: theme.colors.onSurface, fontSize: 15 },
  textarea: { minHeight: 84, paddingTop: theme.spacing.md, textAlignVertical: "top" },
  error: { color: theme.colors.error, fontSize: 13, marginTop: theme.spacing.sm },
  footer: { padding: theme.spacing.lg, borderTopWidth: 1, borderTopColor: theme.colors.divider, backgroundColor: theme.colors.surface },
  cta: { height: 56, borderRadius: theme.radius.md, backgroundColor: theme.colors.brandPrimary, alignItems: "center", justifyContent: "center" },
  ctaText: { color: theme.colors.onBrandPrimary, fontWeight: "600", fontSize: 16 },
});
