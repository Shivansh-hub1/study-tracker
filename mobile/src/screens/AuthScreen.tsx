import React, { useState } from "react";
import { View, Text, TextInput, ScrollView, TouchableOpacity, Alert, KeyboardAvoidingView, Platform } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useApp } from "../context";
import { api } from "../api";
import { Btn, Card } from "../ui";

export function AuthScreen() {
  const { theme, login, signup } = useApp();
  const [mode, setMode] = useState<"login" | "signup" | "forgot">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const submit = async () => {
    setErr(null);
    setInfo(null);
    setBusy(true);
    try {
      if (mode === "login") {
        await login(email.trim(), password);
      } else if (mode === "signup") {
        await signup(name.trim(), email.trim(), password);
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

  const inputStyle = {
    backgroundColor: theme.surface,
    borderColor: theme.border,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 11,
    color: theme.text,
    fontSize: 15,
  } as const;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg }}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 20 }}>
          <View style={{ alignItems: "center", marginBottom: 24 }}>
            <View style={{ width: 56, height: 56, borderRadius: 16, backgroundColor: theme.accent, alignItems: "center", justifyContent: "center", marginBottom: 12 }}>
              <Ionicons name="school" size={28} color="#fff" />
            </View>
            <Text style={{ color: theme.text, fontSize: 26, fontWeight: "800" }}>FocusFlow</Text>
            <Text style={{ color: theme.muted, fontSize: 13.5, marginTop: 4 }}>Study tracker · DSA & WebDev · SM-2</Text>
          </View>

          <Card>
            <View style={{ flexDirection: "row", gap: 6, marginBottom: 16, backgroundColor: theme.surface, padding: 4, borderRadius: 12 }}>
              {(["login", "signup"] as const).map((m) => (
                <TouchableOpacity
                  key={m}
                  onPress={() => { setMode(m); setErr(null); setInfo(null); }}
                  style={{
                    flex: 1, paddingVertical: 9, borderRadius: 9, alignItems: "center",
                    backgroundColor: mode === m ? theme.accent : "transparent",
                  }}
                >
                  <Text style={{ color: mode === m ? "#fff" : theme.muted, fontWeight: "700", fontSize: 13.5 }}>
                    {m === "login" ? "Sign In" : "Create Account"}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {err ? (
              <View style={{ backgroundColor: "#ef44441f", borderColor: theme.danger, borderWidth: 1, borderRadius: 10, padding: 10, marginBottom: 12 }}>
                <Text style={{ color: theme.danger, fontSize: 13 }}>{err}</Text>
              </View>
            ) : null}
            {info ? (
              <View style={{ backgroundColor: "#10b9811f", borderColor: theme.success, borderWidth: 1, borderRadius: 10, padding: 10, marginBottom: 12 }}>
                <Text style={{ color: theme.success, fontSize: 13 }}>{info}</Text>
              </View>
            ) : null}

            {mode === "signup" && (
              <View style={{ marginBottom: 12 }}>
                <Text style={{ color: theme.muted, fontSize: 12, fontWeight: "600", marginBottom: 5 }}>Name</Text>
                <TextInput value={name} onChangeText={setName} placeholder="Your name" placeholderTextColor={theme.muted} style={inputStyle} />
              </View>
            )}

            <View style={{ marginBottom: 12 }}>
              <Text style={{ color: theme.muted, fontSize: 12, fontWeight: "600", marginBottom: 5 }}>Email</Text>
              <TextInput
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                placeholder="you@example.com"
                placeholderTextColor={theme.muted}
                style={inputStyle}
              />
            </View>

            {mode !== "forgot" && (
              <View style={{ marginBottom: 14 }}>
                <Text style={{ color: theme.muted, fontSize: 12, fontWeight: "600", marginBottom: 5 }}>Password</Text>
                <View style={{ flexDirection: "row", alignItems: "center", ...inputStyle, paddingVertical: 0 }}>
                  <TextInput
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry={!showPw}
                    placeholder={mode === "signup" ? "Min 6 characters" : "Password"}
                    placeholderTextColor={theme.muted}
                    style={{ flex: 1, paddingVertical: 11, color: theme.text, fontSize: 15 }}
                  />
                  <TouchableOpacity onPress={() => setShowPw(!showPw)} style={{ padding: 6 }}>
                    <Ionicons name={showPw ? "eye-off" : "eye"} size={18} color={theme.muted} />
                  </TouchableOpacity>
                </View>
              </View>
            )}

            <Btn
              variant="primary"
              busy={busy}
              label={mode === "login" ? "Sign In" : mode === "signup" ? "Create Account" : "Send Reset Link"}
              onPress={submit}
            />

            <TouchableOpacity
              onPress={() => { setMode(mode === "forgot" ? "login" : "forgot"); setErr(null); setInfo(null); }}
              style={{ marginTop: 14, alignItems: "center" }}
            >
              <Text style={{ color: theme.accent, fontSize: 13, fontWeight: "600" }}>
                {mode === "forgot" ? "Back to Sign In" : "Forgot password?"}
              </Text>
            </TouchableOpacity>
          </Card>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
