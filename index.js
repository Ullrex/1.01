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

  return {
    onLoad() {
      const runtime = metro.findByProps("jsx", "jsxs");
      const gear = asset("SettingsIcon");
      if (!runtime || !gear) return toast("Switcher: кнопку встроить не удалось");
      for (const method of ["jsx", "jsxs"]) {
        patches.push(patcher.after(method, runtime, (args, result) => {
          const props = args[1];
          if (!props || props.icon !== gear || !props.onPress) return result;
          return h(RN.View, { style: { flexDirection: "row", alignItems: "center" } },
            h(AccountButton), result);
        }));
      }
    },
    onUnload() {
      patches.splice(0).forEach((unpatch) => unpatch());
    },
    // Plugin settings page: lets you test switching even if the header button is missing
    settings: () => h(RN.View, { style: { padding: 16, alignItems: "flex-start" } }, h(AccountButton)),
  };
})()
