import React, { useState } from "react";
import { View, Text, TextInput, ScrollView, TouchableOpacity, Alert, KeyboardAvoidingView, Platform } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useApp } from "../context";
import { api } from "../api";
import { Btn, Card, FocusLogo, SegmentedControl } from "../ui";

export function AuthScreen() {
  const { theme, login, signup } = useApp();
  const [mode, setMode] = useState<"login" | "signup" | "forgot">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [dpdpConsent, setDpdpConsent] = useState(false);
  const [emailConsent, setEmailConsent] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const submit = async () => {
    setErr(null);
    setInfo(null);
    if (mode === "signup" && !dpdpConsent) {
      setErr("Please review and accept the DPDP Privacy Notice to create an account.");
      return;
    }
    setBusy(true);
    try {
      if (mode === "login") {
        await login(email.trim(), password);
      } else if (mode === "signup") {
        await signup(name.trim(), email.trim(), password, { dpdpConsent, emailConsent });
      } else {
        await api("/api/auth/forgot", { method: "POST", body: JSON.stringify({ email: email.trim() }) });
        setInfo("If an account exists for that email, a password reset link has been sent.");
        Alert.alert("Check your inbox", "If an account exists, a reset link was sent.");
      }
    } catch (e: any) {
      setErr(e?.message || "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  const inputBoxStyle = {
    flexDirection: "row", alignItems: "center", gap: 10,
    backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1,
    borderRadius: 13, paddingHorizontal: 12, minHeight: 48,
  } as const;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg }}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 20 }}>
          <View style={{ alignItems: "center", marginBottom: 24 }}>
            <View style={{ marginBottom: 14 }}>
              <FocusLogo size={64} />
            </View>
            <Text style={{ color: theme.text, fontSize: 28, fontWeight: "800", letterSpacing: -0.6 }}>FocusFlow</Text>
            <Text style={{ color: theme.muted, fontSize: 13.5, marginTop: 4 }}>Focus timers · DSA & WebDev · Analytics</Text>
          </View>

          <Card elevated style={{ gap: 14 }}>
            {mode !== "forgot" && (
              <SegmentedControl
                value={mode}
                onChange={(m) => { setMode(m); setErr(null); setInfo(null); }}
                options={[
                  { id: "login", label: "Sign In" },
                  { id: "signup", label: "Create Account" },
                ]}
              />
            )}

            {err ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: `${theme.danger}1c`, borderColor: theme.danger, borderWidth: 1, borderRadius: 12, padding: 11 }}>
                <Ionicons name="alert-circle" size={17} color={theme.danger} />
                <Text style={{ color: theme.danger, fontSize: 13, flex: 1 }}>{err}</Text>
              </View>
            ) : null}
            {info ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: `${theme.success}1c`, borderColor: theme.success, borderWidth: 1, borderRadius: 12, padding: 11 }}>
                <Ionicons name="checkmark-circle" size={17} color={theme.success} />
                <Text style={{ color: theme.success, fontSize: 13, flex: 1 }}>{info}</Text>
              </View>
            ) : null}

            {mode === "signup" && (
              <View style={{ gap: 5 }}>
                <Text style={{ color: theme.muted, fontSize: 12, fontWeight: "600" }}>Name</Text>
                <View style={inputBoxStyle}>
                  <Ionicons name="person-outline" size={17} color={theme.muted} />
                  <TextInput value={name} onChangeText={setName} placeholder="Your name" placeholderTextColor={theme.muted} style={{ flex: 1, color: theme.text, fontSize: 15, paddingVertical: 11 }} />
                </View>
              </View>
            )}

            <View style={{ gap: 5 }}>
              <Text style={{ color: theme.muted, fontSize: 12, fontWeight: "600" }}>Email</Text>
              <View style={inputBoxStyle}>
                <Ionicons name="mail-outline" size={17} color={theme.muted} />
                <TextInput
                  value={email}
                  onChangeText={setEmail}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  placeholder="you@example.com"
                  placeholderTextColor={theme.muted}
                  style={{ flex: 1, color: theme.text, fontSize: 15, paddingVertical: 11 }}
                />
              </View>
            </View>

            {mode !== "forgot" && (
              <View style={{ gap: 5 }}>
                <Text style={{ color: theme.muted, fontSize: 12, fontWeight: "600" }}>Password</Text>
                <View style={inputBoxStyle}>
                  <Ionicons name="lock-closed-outline" size={17} color={theme.muted} />
                  <TextInput
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry={!showPw}
                    placeholder={mode === "signup" ? "Min 6 characters" : "Password"}
                    placeholderTextColor={theme.muted}
                    style={{ flex: 1, color: theme.text, fontSize: 15, paddingVertical: 11 }}
                  />
                  <TouchableOpacity onPress={() => setShowPw(!showPw)} hitSlop={8} style={{ padding: 4 }}>
                    <Ionicons name={showPw ? "eye-off-outline" : "eye-outline"} size={18} color={theme.muted} />
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {mode === "signup" && (
              <View style={{ backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1, borderRadius: 12, padding: 11, gap: 8 }}>
                <Text style={{ color: theme.text, fontSize: 12.5, fontWeight: "700" }}>DPDP Privacy Notice (v2025.1)</Text>
                <Text style={{ color: theme.muted, fontSize: 11.5, lineHeight: 17 }}>
                  Your name, email, study sessions &amp; optional expenses are processed solely for FocusFlow tracking. Withdraw or erase anytime in Settings.
                </Text>
                <TouchableOpacity onPress={() => setDpdpConsent(!dpdpConsent)} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Ionicons name={dpdpConsent ? "checkbox" : "square-outline"} size={20} color={dpdpConsent ? theme.accent : theme.muted} />
                  <Text style={{ color: theme.text, fontSize: 12, flex: 1 }}>Accept Privacy Notice (required)</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => setEmailConsent(!emailConsent)} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Ionicons name={emailConsent ? "checkbox" : "square-outline"} size={20} color={emailConsent ? theme.accent : theme.muted} />
                  <Text style={{ color: theme.muted, fontSize: 12, flex: 1 }}>Optional: daily streak &amp; weekly study emails</Text>
                </TouchableOpacity>
              </View>
            )}

            <Btn
              variant="primary"
              busy={busy}
              disabled={mode === "signup" && !dpdpConsent}
              label={mode === "login" ? "Sign In" : mode === "signup" ? "Create Account" : "Send Reset Link"}
              onPress={submit}
            />

            <TouchableOpacity
              onPress={() => { setMode(mode === "forgot" ? "login" : "forgot"); setErr(null); setInfo(null); }}
              style={{ paddingVertical: 6, alignItems: "center" }}
            >
              <Text style={{ color: theme.accentText, fontSize: 13.5, fontWeight: "700" }}>
                {mode === "forgot" ? "Back to Sign In" : "Forgot password?"}
              </Text>
            </TouchableOpacity>
          </Card>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
