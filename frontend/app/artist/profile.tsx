import React, { useState } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, TextInput, ActivityIndicator, Linking } from "react-native";
import { Feather } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { useAuth } from "@/src/auth";
import { theme, serifFont } from "@/src/theme";
import { api, uploadImage } from "@/src/api";
import { AuthImage, ScreenHeader } from "@/src/components";

export default function Profile() {
  const router = useRouter();
  const { user, refresh, signOut } = useAuth();
  const [editing, setEditing] = useState(false);
  const [bio, setBio] = useState(user?.bio || "");
  const [address, setAddress] = useState(user?.pickup_address || "");
  const [city, setCity] = useState(user?.city || "");
  const [state, setState] = useState(user?.state || "");
  const [pincode, setPincode] = useState(user?.pincode || "");
  const [saving, setSaving] = useState(false);
  const [photoUploading, setPhotoUploading] = useState(false);

  const changePhoto = async () => {
    const cur = await ImagePicker.getMediaLibraryPermissionsAsync();
    let status = cur.status;
    if (status !== "granted") {
      const req = await ImagePicker.requestMediaLibraryPermissionsAsync();
      status = req.status;
      if (status !== "granted") {
        if (!req.canAskAgain) Linking.openSettings();
        return;
      }
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.7, allowsEditing: true, aspect: [1, 1] });
    if (result.canceled || !result.assets?.length) return;
    const asset = result.assets[0];
    setPhotoUploading(true);
    try {
      const res = await uploadImage(asset.uri, asset.fileName || `avatar_${Date.now()}.jpg`, asset.mimeType || "image/jpeg");
      await api("/artist/profile", { method: "PATCH", body: JSON.stringify({ profile_photo_path: res.path }) });
      await refresh();
    } catch {
      // ignore
    } finally {
      setPhotoUploading(false);
    }
  };

  const save = async () => {
    setSaving(true);
    try {
      await api("/artist/profile", {
        method: "PATCH",
        body: JSON.stringify({ bio, pickup_address: address, city, state, pincode }),
      });
      await refresh();
      setEditing(false);
    } catch {
      // ignore
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <ScreenHeader
        title="My Profile"
        onBack={() => router.back()}
        right={!editing ? <Pressable testID="edit-btn" onPress={() => setEditing(true)}><Feather name="edit-2" size={18} color={theme.colors.brand} /></Pressable> : undefined}
      />
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.avatarWrap}>
          <Pressable testID="change-photo" onPress={changePhoto}>
            {user?.profile_photo_path ? (
              <AuthImage path={user.profile_photo_path} style={styles.avatar} />
            ) : (
              <View style={styles.avatar}><Feather name="user" size={36} color={theme.colors.muted} /></View>
            )}
            <View style={styles.camBadge}>
              {photoUploading ? <ActivityIndicator size="small" color="#fff" /> : <Feather name="camera" size={14} color="#fff" />}
            </View>
          </Pressable>
          <Text style={styles.name}>{user?.full_name}</Text>
          <Text style={styles.email}>{user?.email}</Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Contact</Text>
          <ReadRow icon="phone" label="Mobile" value={user?.mobile || "–"} />
          <ReadRow icon="check-circle" label="Payment" value={user?.payment_status === "paid" ? "Paid · ₹499" : "Pending"} />
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Artist Bio</Text>
          {editing ? (
            <TextInput testID="edit-bio" style={[styles.input, styles.textarea]} value={bio} onChangeText={setBio} multiline placeholder="Tell us about your practice..." placeholderTextColor={theme.colors.muted} />
          ) : (
            <Text style={styles.bioText}>{user?.bio || "No bio added yet."}</Text>
          )}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Pickup Address</Text>
          {editing ? (
            <>
              <TextInput testID="edit-address" style={[styles.input, styles.textarea]} value={address} onChangeText={setAddress} multiline placeholder="Address" placeholderTextColor={theme.colors.muted} />
              <View style={styles.row}>
                <TextInput testID="edit-city" style={[styles.input, { flex: 1 }]} value={city} onChangeText={setCity} placeholder="City" placeholderTextColor={theme.colors.muted} />
                <TextInput testID="edit-state" style={[styles.input, { flex: 1 }]} value={state} onChangeText={setState} placeholder="State" placeholderTextColor={theme.colors.muted} />
              </View>
              <TextInput testID="edit-pincode" style={styles.input} value={pincode} onChangeText={setPincode} placeholder="Pincode" keyboardType="number-pad" placeholderTextColor={theme.colors.muted} />
            </>
          ) : (
            <Text style={styles.bioText}>
              {[user?.pickup_address, user?.city, user?.state, user?.pincode].filter(Boolean).join(", ") || "No address added."}
            </Text>
          )}
        </View>

        {editing ? (
          <View style={styles.editActions}>
            <Pressable testID="cancel-edit" style={styles.cancelBtn} onPress={() => setEditing(false)}>
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
            <Pressable testID="save-profile" style={styles.saveBtn} onPress={save} disabled={saving}>
              {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveText}>Save Changes</Text>}
            </Pressable>
          </View>
        ) : (
          <Pressable testID="signout-btn" style={styles.signout} onPress={async () => { await signOut(); router.replace("/"); }}>
            <Feather name="log-out" size={16} color={theme.colors.error} />
            <Text style={styles.signoutText}>Sign out</Text>
          </Pressable>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function ReadRow({ icon, label, value }: { icon: any; label: string; value: string }) {
  return (
    <View style={styles.readRow}>
      <Feather name={icon} size={16} color={theme.colors.muted} />
      <Text style={styles.readLabel}>{label}</Text>
      <Text style={styles.readValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.surface },
  scroll: { padding: theme.spacing.lg, paddingBottom: theme.spacing.xxl },
  avatarWrap: { alignItems: "center", marginVertical: theme.spacing.lg },
  avatar: { width: 96, height: 96, borderRadius: 48, backgroundColor: theme.colors.surfaceSecondary, alignItems: "center", justifyContent: "center" },
  camBadge: { position: "absolute", bottom: 0, right: 0, width: 30, height: 30, borderRadius: 15, backgroundColor: theme.colors.brand, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: theme.colors.surface },
  name: { fontFamily: serifFont, fontSize: 24, color: theme.colors.onSurface, marginTop: theme.spacing.md },
  email: { color: theme.colors.muted, fontSize: 13, marginTop: 2 },
  section: { marginTop: theme.spacing.xl },
  sectionTitle: { fontSize: 13, fontWeight: "700", color: theme.colors.onSurfaceSecondary, letterSpacing: 0.8, marginBottom: theme.spacing.md },
  readRow: { flexDirection: "row", alignItems: "center", gap: theme.spacing.md, paddingVertical: theme.spacing.md, borderBottomWidth: 1, borderBottomColor: theme.colors.divider },
  readLabel: { color: theme.colors.muted, fontSize: 14 },
  readValue: { flex: 1, textAlign: "right", color: theme.colors.onSurface, fontSize: 14, fontWeight: "500" },
  bioText: { color: theme.colors.onSurfaceSecondary, fontSize: 14, lineHeight: 21 },
  input: { minHeight: 52, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radius.md, paddingHorizontal: theme.spacing.lg, color: theme.colors.onSurface, fontSize: 15, marginBottom: theme.spacing.md },
  textarea: { minHeight: 84, paddingTop: theme.spacing.md, textAlignVertical: "top" },
  row: { flexDirection: "row", gap: theme.spacing.md },
  editActions: { flexDirection: "row", gap: theme.spacing.md, marginTop: theme.spacing.xl },
  cancelBtn: { flex: 1, height: 52, borderRadius: theme.radius.md, borderWidth: 1, borderColor: theme.colors.border, alignItems: "center", justifyContent: "center" },
  cancelText: { color: theme.colors.onSurface, fontWeight: "600" },
  saveBtn: { flex: 2, height: 52, borderRadius: theme.radius.md, backgroundColor: theme.colors.brandPrimary, alignItems: "center", justifyContent: "center" },
  saveText: { color: theme.colors.onBrandPrimary, fontWeight: "600" },
  signout: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 6, marginTop: theme.spacing.xxl },
  signoutText: { color: theme.colors.error, fontSize: 14, fontWeight: "500" },
});
