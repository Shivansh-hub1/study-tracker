import React, { useCallback, useMemo, useState } from "react";
import { View, Text, ScrollView, RefreshControl, TextInput, Switch, Alert, TouchableOpacity } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useApp } from "../context";
import { api } from "../api";
import { useSWR } from "../swr";
import { fmtMinutes, TABULAR, timeAgo } from "../theme";
import {
  BadgePill, BottomSheetModal, Btn, Card, Chip, EmptyState,
  IconBtn, SectionTitle, StatTile,
} from "../ui";

const EMAIL_TEMPLATES = [
  { id: "streak", label: "Streak Risk" },
  { id: "progress", label: "Progress Recap" },
  { id: "welcome", label: "Welcome" },
  { id: "feedback", label: "Feedback" },
  { id: "comeback", label: "Come Back" },
  { id: "custom", label: "Custom" },
] as const;

export function AdminScreen() {
  const { theme, user, refreshFeatures, syncTick } = useApp();
  const isAdmin = user?.role === "admin";
  const usersSwr = useSWR<{ users: any[] }>(isAdmin ? "admin_users" : null, () => api("/api/admin/users"), { syncTick });
  const flagsSwr = useSWR<any>(isAdmin ? "admin_flags" : null, () => api("/api/admin/settings"), { syncTick });
  const users = usersSwr.data?.users || [];
  const flags = flagsSwr.data || { smartPlan: true, habits: false, planner: false };
  const loading = usersSwr.isLoading;
  const err = usersSwr.error;
  const [q, setQ] = useState("");

  const [viewData, setViewData] = useState<any | null>(null);
  const [viewUser, setViewUser] = useState<any | null>(null);

  const [editUser, setEditUser] = useState<any | null>(null);
  const [eName, setEName] = useState("");
  const [eEmail, setEEmail] = useState("");
  const [eRole, setERole] = useState<"user" | "admin">("user");
  const [ePass, setEPass] = useState("");
  const [eOptOut, setEOptOut] = useState(false);

  const [mailUser, setMailUser] = useState<any | null>(null);
  const [mTpl, setMTpl] = useState<string>("streak");
  const [mSubj, setMSubj] = useState("");
  const [mBody, setMBody] = useState("");
  const [mPreview, setMPreview] = useState<{ subject: string; text?: string; to?: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const onRefresh = useCallback(async () => {
    await Promise.allSettled([usersSwr.refresh(), flagsSwr.refresh()]);
  }, [usersSwr.refresh, flagsSwr.refresh]);

  const toggleFlag = async (feature: "smartPlan" | "habits" | "planner", value: boolean) => {
    flagsSwr.mutate((prev: any) => ({ ...(prev || { smartPlan: true, habits: false, planner: false }), [feature]: value }), { revalidate: false });
    try {
      await api("/api/admin/settings", { method: "POST", body: JSON.stringify({ feature, value }) });
      refreshFeatures().catch(() => {});
    } catch (e: any) {
      flagsSwr.mutate((prev: any) => ({ ...(prev || { smartPlan: true, habits: false, planner: false }), [feature]: !value }), { revalidate: false });
      Alert.alert("Error", e?.message || "Could not update feature toggle");
    }
  };

  const inspectUser = async (u: any) => {
    setViewUser(u);
    setViewData(null);
    try {
      setViewData(await api(`/api/admin/users/${u.id}`));
    } catch (e: any) {
      setViewUser(null);
      Alert.alert("Error", e?.message || "Could not load user details");
    }
  };

  const openEdit = (u: any) => {
    setEditUser(u);
    setEName(u.name || "");
    setEEmail(u.email || "");
    setERole(u.role === "admin" ? "admin" : "user");
    setEPass("");
    setEOptOut(!!u.emails_opt_out);
  };

  const saveEdit = async () => {
    if (!editUser) return;
    setBusy(true);
    try {
      const { user: updated } = await api(`/api/admin/users/${editUser.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: eName.trim(),
          email: eEmail.trim() || undefined,
          role: eRole,
          password: ePass || undefined,
          emailsOptOut: eOptOut,
        }),
      });
      usersSwr.mutate((prev) => ({
        users: (prev?.users || []).map((x: any) => (x.id === editUser.id ? { ...x, ...updated } : x)),
      }));
      setEditUser(null);
      Alert.alert("Saved", `${updated.name} updated.`);
    } catch (e: any) {
      Alert.alert("Update failed", e?.message || "Could not update user");
    } finally {
      setBusy(false);
    }
  };

  const openMail = (u: any) => {
    setMailUser(u);
    setMTpl("streak");
    setMSubj("");
    setMBody("");
    setMPreview(null);
  };

  const previewMail = async () => {
    if (!mailUser) return;
    setBusy(true);
    try {
      const qs = new URLSearchParams({ template: mTpl });
      if (mTpl === "custom") {
        qs.set("subject", mSubj);
        qs.set("body", mBody);
      }
      setMPreview(await api(`/api/admin/users/${mailUser.id}/email?${qs.toString()}`));
    } catch (e: any) {
      Alert.alert("Preview failed", e?.message || "Could not render template");
    } finally {
      setBusy(false);
    }
  };

  const sendMail = async () => {
    if (!mailUser) return;
    setBusy(true);
    try {
      const payload = mTpl === "custom" ? { template: mTpl, subject: mSubj, body: mBody } : { template: mTpl };
      const res = await api(`/api/admin/users/${mailUser.id}/email`, { method: "POST", body: JSON.stringify(payload) });
      setMailUser(null);
      Alert.alert("Sent", `Email delivered to ${res.to}`);
    } catch (e: any) {
      Alert.alert("Send failed", e?.message || "Could not send email");
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = (u: any) => {
    Alert.alert("Delete user permanently?", `Remove ${u.name} (${u.email}) and all of their subjects, sessions, and goals?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            await api(`/api/admin/users/${u.id}`, { method: "DELETE" });
            usersSwr.mutate((prev) => ({
              users: (prev?.users || []).filter((x: any) => x.id !== u.id),
            }));
          } catch (e: any) {
            Alert.alert("Error", e?.message || "Could not delete user");
          }
        },
      },
    ]);
  };

  const filtered = useMemo(
    () => users.filter((u) => `${u.name} ${u.email}`.toLowerCase().includes(q.trim().toLowerCase())),
    [users, q]
  );

  if (user?.role !== "admin" || err) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg, padding: 16, justifyContent: "center" }}>
        <Card>
          <EmptyState icon="shield-checkmark-outline" title="Admins only" hint={err || "Your account does not have admin access."} />
        </Card>
      </View>
    );
  }

  const totalSec = users.reduce((a, u) => a + (u.total_sec || 0), 0);
  const totalSessions = users.reduce((a, u) => a + (u.session_count || 0), 0);
  const activeToday = users.filter((u) => u.last_active_at && Date.now() - new Date(u.last_active_at).getTime() < 86400000).length;

  const inputStyle = {
    backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1,
    borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, color: theme.text, fontSize: 14.5,
  } as const;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.bg }}
      contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 36 }}
      refreshControl={<RefreshControl refreshing={usersSwr.isRefreshing} onRefresh={onRefresh} tintColor={theme.accent} />}
    >
      <View style={{ flexDirection: "row", gap: 10 }}>
        <StatTile label="USERS" value={String(users.length)} sub={`${activeToday} active 24h`} icon="people" color={theme.accent} />
        <StatTile label="SESSIONS" value={String(totalSessions)} sub={fmtMinutes(Math.round(totalSec / 60))} icon="pulse" color={theme.success} />
      </View>

      <Card>
        <SectionTitle title="App Feature Flags" />
        {(
          [
            { key: "smartPlan", label: "Smart Plan nudges", sub: "Shows next suggested revision/focus cards" },
            { key: "habits", label: "Habits tracker", sub: "Shows daily habit check-ins in More" },
            { key: "planner", label: "Weekly planner", sub: "Shows study block planner in More" },
          ] as const
        ).map((item, idx) => (
          <View
            key={item.key}
            style={{
              flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10,
              paddingVertical: 8, borderTopWidth: idx === 0 ? 0 : 0.75, borderTopColor: theme.border,
            }}
          >
            <View style={{ flex: 1 }}>
              <Text style={{ color: theme.text, fontWeight: "700", fontSize: 14 }}>{item.label}</Text>
              <Text style={{ color: theme.muted, fontSize: 12 }}>{item.sub}</Text>
            </View>
            <Switch value={flags[item.key]} onValueChange={(v) => toggleFlag(item.key, v)} trackColor={{ true: theme.accent }} />
          </View>
        ))}
      </Card>

      <View style={{ flexDirection: "row", alignItems: "center", backgroundColor: theme.card, borderColor: theme.border, borderWidth: 1, borderRadius: 14, paddingHorizontal: 12 }}>
        <Ionicons name="search-outline" size={17} color={theme.muted} />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder="Search users by name or email..."
          placeholderTextColor={theme.muted}
          style={{ flex: 1, paddingVertical: 11, paddingHorizontal: 8, color: theme.text, fontSize: 14.5 }}
        />
        {q ? (
          <TouchableOpacity onPress={() => setQ("")} hitSlop={8}>
            <Ionicons name="close-circle" size={17} color={theme.muted} />
          </TouchableOpacity>
        ) : null}
      </View>

      {filtered.length === 0 && !loading ? (
        <Card><EmptyState icon="people-outline" title="No matching users" hint="Try a different name or email query." /></Card>
      ) : (
        filtered.map((u) => {
          const online = u.last_active_at && Date.now() - new Date(u.last_active_at).getTime() < 15 * 60000;
          return (
            <Card key={u.id} style={{ gap: 10 }}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    {online ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.success }} /> : null}
                    <Text style={{ color: theme.text, fontWeight: "800", fontSize: 15 }} numberOfLines={1}>{u.name}</Text>
                    <BadgePill label={u.role === "admin" ? "Admin" : "User"} tone={u.role === "admin" ? "accent" : "muted"} />
                    {u.emails_opt_out ? <BadgePill label="Mail off" tone="warn" /> : null}
                  </View>
                  <Text style={{ color: theme.muted, fontSize: 12.5, marginTop: 2 }} numberOfLines={1}>{u.email}</Text>
                </View>
              </View>

              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Text style={[{ color: theme.muted, fontSize: 12 }, TABULAR]}>
                  {u.session_count || 0} sessions · {fmtMinutes(Math.round((u.total_sec || 0) / 60))} · {u.last_active_at ? timeAgo(u.last_active_at) : "never active"}
                </Text>
              </View>

              <View style={{ flexDirection: "row", gap: 8 }}>
                <IconBtn icon="eye-outline" label="View user details" onPress={() => inspectUser(u)} />
                <IconBtn icon="mail-outline" label="Email user" tone={u.emails_opt_out ? "surface" : "accent"} onPress={() => openMail(u)} />
                <IconBtn icon="create-outline" label="Edit user" onPress={() => openEdit(u)} />
                {u.id !== user.id ? <IconBtn icon="trash-outline" label="Delete user" tone="danger" onPress={() => confirmDelete(u)} /> : null}
              </View>
            </Card>
          );
        })
      )}

      <BottomSheetModal visible={!!viewUser} onClose={() => setViewUser(null)} title={viewUser?.name || "User Activity"} scrollable>
        {!viewData ? (
          <Text style={{ color: theme.muted, fontSize: 13.5 }}>Loading activity...</Text>
        ) : (
          <View style={{ gap: 12 }}>
            <Text style={{ color: theme.muted, fontSize: 12.5 }}>{viewData.user.email}</Text>
            <View style={{ flexDirection: "row", gap: 10 }}>
              <StatTile label="SESSIONS" value={String(viewData.totals.sessions)} color={theme.accent} />
              <StatTile label="STUDY TIME" value={fmtMinutes(Math.round((viewData.totals.total_sec || 0) / 60))} color={theme.success} />
            </View>
            {viewData.subjects?.length > 0 && (
              <View>
                <Text style={{ color: theme.text, fontWeight: "700", fontSize: 13.5, marginBottom: 6 }}>Subjects ({viewData.subjects.length})</Text>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                  {viewData.subjects.map((s: any) => (
                    <BadgePill key={s.id} label={s.name} tone="accent" />
                  ))}
                </View>
              </View>
            )}
            <View>
              <Text style={{ color: theme.text, fontWeight: "700", fontSize: 13.5, marginBottom: 6 }}>Recent Sessions</Text>
              {!viewData.recent?.length ? (
                <Text style={{ color: theme.muted, fontSize: 12.5 }}>No sessions recorded yet.</Text>
              ) : viewData.recent.map((r: any) => (
                <View key={r.id} style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 6, borderBottomWidth: 0.5, borderBottomColor: theme.border }}>
                  <Text style={{ color: theme.text, fontSize: 13, flex: 1 }} numberOfLines={1}>{r.subject_name || "General"} ({r.type})</Text>
                  <Text style={[{ color: theme.muted, fontSize: 12.5 }, TABULAR]}>{fmtMinutes(Math.round(r.duration_sec / 60))}</Text>
                </View>
              ))}
            </View>
          </View>
        )}
      </BottomSheetModal>

      <BottomSheetModal visible={!!editUser} onClose={() => setEditUser(null)} title={`Edit ${editUser?.name || "User"}`} scrollable>
        <Text style={{ color: theme.muted, fontSize: 12 }}>Name</Text>
        <TextInput value={eName} onChangeText={setEName} style={inputStyle} />
        <Text style={{ color: theme.muted, fontSize: 12 }}>Email</Text>
        <TextInput value={eEmail} onChangeText={setEEmail} keyboardType="email-address" autoCapitalize="none" style={inputStyle} />
        <Text style={{ color: theme.muted, fontSize: 12 }}>Role</Text>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Chip label="User" active={eRole === "user"} onPress={() => setERole("user")} />
          <Chip label="Admin" active={eRole === "admin"} onPress={() => setERole("admin")} />
        </View>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <Text style={{ color: theme.text, fontSize: 13.5, fontWeight: "600", flex: 1 }}>Receive automated emails</Text>
          <Switch value={!eOptOut} onValueChange={(v) => setEOptOut(!v)} trackColor={{ true: theme.accent }} />
        </View>
        <Text style={{ color: theme.muted, fontSize: 12 }}>Reset password (optional, min 6 chars)</Text>
        <TextInput value={ePass} onChangeText={setEPass} placeholder="Leave blank to keep current" placeholderTextColor={theme.muted} style={inputStyle} />
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Btn label="Cancel" onPress={() => setEditUser(null)} style={{ flex: 1 }} />
          <Btn label="Save Changes" variant="primary" busy={busy} onPress={saveEdit} style={{ flex: 1 }} />
        </View>
      </BottomSheetModal>

      <BottomSheetModal visible={!!mailUser} onClose={() => setMailUser(null)} title={`Email ${mailUser?.name || ""}`} scrollable>
        {mailUser?.emails_opt_out ? <BadgePill label="Automated & manual emails disabled for this user" tone="warn" /> : null}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {EMAIL_TEMPLATES.map((t) => (
            <Chip key={t.id} label={t.label} active={mTpl === t.id} onPress={() => { setMTpl(t.id); setMPreview(null); }} />
          ))}
        </ScrollView>
        {mTpl === "custom" && (
          <>
            <TextInput value={mSubj} onChangeText={setMSubj} placeholder="Email subject" placeholderTextColor={theme.muted} style={inputStyle} />
            <TextInput value={mBody} onChangeText={setMBody} multiline numberOfLines={4} placeholder="Email body (blank line = new paragraph)" placeholderTextColor={theme.muted} style={[inputStyle, { minHeight: 96, textAlignVertical: "top" }]} />
          </>
        )}
        {mPreview ? (
          <View style={{ backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1, borderRadius: 12, padding: 12, gap: 6 }}>
            <Text style={{ color: theme.accentText, fontSize: 12.5, fontWeight: "700" }}>{mPreview.subject}</Text>
            <Text style={{ color: theme.muted, fontSize: 12.5 }}>{mPreview.text || "Ready to send HTML email."}</Text>
          </View>
        ) : null}
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Btn label="Preview" variant="tonal" busy={busy} onPress={previewMail} style={{ flex: 1 }} />
          <Btn label="Send Email" variant="primary" disabled={!!mailUser?.emails_opt_out} busy={busy} onPress={sendMail} style={{ flex: 1 }} />
        </View>
      </BottomSheetModal>
    </ScrollView>
  );
}
