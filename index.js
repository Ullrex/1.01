(() => {
  const { metro, patcher, ui } = vendetta;
  const { React, ReactNative: RN } = metro.common;
  const h = React.createElement;
  const patches = [];
  const toast = (t) => ui.toasts.showToast(t);
  const asset = (n) => ui.assets.getAssetIDByName(n);

  // Built-in Discord multi-account modules: the plugin never reads tokens
  function getAccounts() {
    const store = metro.findByStoreName("MultiAccountStore");
    const list = store?.getValidUsers?.() ?? store?.getUsers?.() ?? [];
    return Array.from(list);
  }

  async function switchTo(id) {
    const actions = metro.findByProps("switchAccount");
    if (!actions) return toast("Switcher: switchAccount not found");
    try { await actions.switchAccount(id); }
    catch (e) { toast("Switcher: " + (e?.message ?? e)); }
  }

  function AccountButton() {
    const [open, setOpen] = React.useState(false);
    const me = metro.findByStoreName("UserStore")?.getCurrentUser?.()?.id;
    const icon = asset("UserIcon");
    const accounts = open ? getAccounts() : [];

    return h(RN.View, null,
      h(RN.Pressable, {
        onPress: () => setOpen(true),
        accessibilityLabel: "Switch account",
        hitSlop: 8,
        style: { padding: 8 },
      }, icon
        ? h(RN.Image, { source: icon, style: { width: 24, height: 24, tintColor: "#b5bac1" } })
        : h(RN.Text, { style: { fontSize: 20 } }, "👤")),
      h(RN.Modal, { visible: open, transparent: true, animationType: "fade", onRequestClose: () => setOpen(false) },
        h(RN.Pressable, {
          onPress: () => setOpen(false),
          style: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.6)" },
        },
          h(RN.View, { style: { backgroundColor: "#2b2d31", borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 16, paddingBottom: 32 } },
            accounts.length === 0
              ? h(RN.Text, { style: { color: "#dbdee1" } }, "Аккаунты не найдены")
              : accounts.map((a) => h(RN.Pressable, {
                  key: a.id,
                  disabled: a.id === me,
                  onPress: () => { setOpen(false); switchTo(a.id); },
                  style: { paddingVertical: 14 },
                }, h(RN.Text, { style: { color: "#f2f3f5", fontSize: 16 } },
                  (a.username ?? a.id) + (a.id === me ? "  ✓" : ""))))))));
  }

  const seen = new Set();
  const gearIds = () => ["SettingsIcon", "ic_settings", "ic_cog_24px", "ic_settings_24px"]
    .map(asset).filter((id) => id !== undefined);

  function Settings() {
    return h(RN.View, { style: { padding: 16, alignItems: "flex-start" } },
      h(AccountButton),
      h(RN.Text, { selectable: true, style: { color: "#dbdee1", marginTop: 16 } },
        "Диагностика:\n" + (Array.from(seen).join("\n") || "шестерёнка не найдена")));
  }

  return {
    onLoad() {
      // Turns on Discord's own multi-account screen (add / remember accounts)
      const flag = metro.findByProps("getCanUseMultiAccountMobile");
      if (flag) patches.push(patcher.after("getCanUseMultiAccountMobile", flag, () => true));
      seen.add("multi-account: " + (flag ? "включён" : "функция не найдена"));

      const runtime = metro.findByProps("jsx", "jsxs");
      const gears = gearIds();
      seen.add("значков шестерёнки: " + gears.length);
      if (!runtime || !gears.length) return;
      const isGear = (v) => gears.includes(v) || gears.includes(v?.props?.source);
      for (const method of ["jsx", "jsxs"]) {
        patches.push(patcher.after(method, runtime, (args, result) => {
          const [type, props] = args;
          if (!props || !(isGear(props.icon) || isGear(props.source))) return result;
          const name = type?.displayName ?? type?.name ?? type?.type?.name ?? type?.render?.name ?? "?";
          if (seen.size < 25) seen.add(name + " {" + Object.keys(props).join(",") + "}");
          if (!props.onPress || !isGear(props.icon)) return result;
          return h(RN.View, { key: result?.key, style: { flexDirection: "row", alignItems: "center" } },
            h(AccountButton), result);
        }));
      }
    },
    onUnload() {
      patches.splice(0).forEach((unpatch) => unpatch());
    },
    settings: Settings,
  };
})()
