import React from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, Linking } from "react-native";
import { Feather } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { theme, serifFont } from "@/src/theme";
import { ShopHeader } from "@/src/ShopHeader";

const WHATSAPP = "919372531533";

export default function ContactScreen() {
  const contacts = [
    { icon: "message-circle", label: "WhatsApp", value: "+91 93725 31533", action: () => Linking.openURL(`https://wa.me/${WHATSAPP}`) },
    { icon: "phone", label: "Phone", value: "+91 93725 31533", action: () => Linking.openURL("tel:+919372531533") },
    { icon: "mail", label: "Email", value: "admin@bhushanart.com", action: () => Linking.openURL("mailto:admin@bhushanart.com") },
    { icon: "mail", label: "Email", value: "bhushanart7@gmail.com", action: () => Linking.openURL("mailto:bhushanart7@gmail.com") },
  ];
  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <ShopHeader />
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.h1}>Get in Touch</Text>
        <Text style={styles.sub}>We're here to help with orders, artworks and artist enquiries.</Text>

        {contacts.map((c, i) => (
          <Pressable key={i} testID={`contact-${i}`} style={styles.card} onPress={c.action}>
            <View style={styles.iconWrap}><Feather name={c.icon as any} size={20} color={theme.colors.brand} /></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>{c.label}</Text>
              <Text style={styles.value}>{c.value}</Text>
            </View>
            <Feather name="chevron-right" size={20} color={theme.colors.muted} />
          </Pressable>
        ))}

        <Pressable testID="contact-whatsapp-cta" style={styles.waBtn} onPress={() => Linking.openURL(`https://wa.me/${WHATSAPP}`)}>
          <Feather name="message-circle" size={20} color="#fff" />
          <Text style={styles.waText}>Chat with us on WhatsApp</Text>
        </Pressable>

        <View style={styles.brandFoot}>
          <Text style={styles.brandName}>BHUSHAN ART</Text>
          <Text style={styles.brandSub}>India's No. 1 Art Marketplace</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.surface },
  scroll: { padding: theme.spacing.lg, paddingBottom: theme.spacing.xxl },
  h1: { fontFamily: serifFont, fontSize: 28, color: theme.colors.onSurface },
  sub: { fontSize: 14, color: theme.colors.muted, marginTop: 4, marginBottom: theme.spacing.xl },
  card: { flexDirection: "row", alignItems: "center", gap: theme.spacing.md, padding: theme.spacing.md, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radius.md, marginBottom: theme.spacing.md },
  iconWrap: { width: 44, height: 44, borderRadius: 22, backgroundColor: theme.colors.brandTertiary, alignItems: "center", justifyContent: "center" },
  label: { fontSize: 12, color: theme.colors.muted },
  value: { fontSize: 16, fontWeight: "600", color: theme.colors.onSurface },
  waBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, height: 54, borderRadius: theme.radius.md, backgroundColor: "#25D366", marginTop: theme.spacing.md },
  waText: { color: "#fff", fontWeight: "700", fontSize: 16 },
  brandFoot: { alignItems: "center", marginTop: theme.spacing.xxl },
  brandName: { fontFamily: serifFont, fontSize: 20, color: theme.colors.brand, letterSpacing: 1 },
  brandSub: { fontSize: 11, color: theme.colors.muted, letterSpacing: 1 },
});
